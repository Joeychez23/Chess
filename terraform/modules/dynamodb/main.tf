# ---------------------------------------------------------------- #
# DynamoDB Module
# THE FOUR TABLES: chess_db (GAMES), user_db (PLAYERS), report_db (REPORTS) AND puzzle_db (PUZZLES)
# ---------------------------------------------------------------- #

provider "aws" {
  region = var.aws_region
}

# ---------------------------------------------------------------- #
# Chess Table (one item per game)
# ---------------------------------------------------------------- #
# MADE BY TERRAFORM IN us-west-2 (terraform/README.md -> Moving the tables to us-west-2)
resource "aws_dynamodb_table" "chess_table" {
  name                        = var.chess_table_name
  billing_mode                = "PAY_PER_REQUEST" # NOTHING TO RUN OUT OF, BUT NO CAP ON THE BILL (#361). THE BUDGET IS IN modules/monitoring
  hash_key                    = "game_id"         # SEARCH KEY
  deletion_protection_enabled = true              # AWS REFUSES delete-table (CONSOLE, CLI, SDK) UNTIL IT IS TURNED OFF (#648)

  attribute {
    name = "game_id"
    type = "S"
  }

  attribute {
    name = "live" # ONLY ON A WATCHABLE FRIEND GAME THAT'S GOING
    type = "S"
  }

  attribute {
    name = "live_at" # ITS LAST MOVE (EPOCH SECONDS)
    type = "N"
  }

  attribute {
    name = "due" # ONLY ON AN OPEN FRIEND GAME WITH A MOVE DEADLINE WHOSE WARNING HASN'T GONE OUT
    type = "S"
  }

  attribute {
    name = "warn_at" # WHEN ITS DEADLINE WARNING IS DUE (EPOCH SECONDS)
    type = "N"
  }

  # LIVE GAMES (#106): ONLY GAMES WITH live = "friend" (A WATCHABLE FRIEND GAME THAT'S GOING, updateGame IN data-service/db). NO PLAYER ID IS PROJECTED
  global_secondary_index {
    name            = "live-games"
    hash_key        = "live" # ALWAYS "friend"
    range_key       = "live_at"
    projection_type = "INCLUDE"
    # MUST MATCH LIVE_FIELDS IN data-service/db/db.watch.js (LESS game_id, THE TABLE KEY IS ALWAYS PROJECTED): THE NAMES & WHAT overdue READS
    non_key_attributes = ["white_name", "black_name", "game_board", "move_deadline", "turn_started_at", "white_ms", "black_ms", "abort_at"]
  }

  # DEADLINE WARNINGS (#121): ONLY GAMES WITH due = "friend" (updateGame IN data-service/db), THE DATA SERVICE TAKES THE ONES WHOSE warn_at HAS PASSED.
  # KEYS ONLY: NO PLAYER ID IS PROJECTED
  global_secondary_index {
    name            = "due-games"
    hash_key        = "due" # ALWAYS "friend"
    range_key       = "warn_at"
    projection_type = "KEYS_ONLY"
  }

  ttl {
    attribute_name = "expireAt" # SET BY THE DATA SERVICE (expireTime() IN data-service/db/db.client.js), 25 DAYS AFTER THE LAST MOVE (EPOCH SECONDS)
    enabled        = true
  }

  point_in_time_recovery {
    enabled = true # CAN BE RESTORED TO ANY SECOND IN THE LAST 35 DAYS (terraform/README.md -> Restoring a table)
  }

  lifecycle {
    prevent_destroy = true # HOLDS LIVE GAMES, TERRAFORM WILL REFUSE TO DELETE OR REPLACE IT
  }
}

# ---------------------------------------------------------------- #
# User Table (one item per user)
# ---------------------------------------------------------------- #
# MADE BY TERRAFORM IN us-west-2 (terraform/README.md -> Moving the tables to us-west-2)
resource "aws_dynamodb_table" "user_table" {
  name                        = var.user_table_name
  billing_mode                = "PAY_PER_REQUEST" # NOTHING TO RUN OUT OF, BUT NO CAP ON THE BILL (#361). THE BUDGET IS IN modules/monitoring
  hash_key                    = "user_id"         # SEARCH KEY (AUTH0 USER ID)
  deletion_protection_enabled = true              # AWS REFUSES delete-table (CONSOLE, CLI, SDK) UNTIL IT IS TURNED OFF (#648)

  attribute {
    name = "user_id"
    type = "S"
  }

  attribute {
    name = "search_group"
    type = "S"
  }

  attribute {
    name = "search_name"
    type = "S"
  }

  attribute {
    name = "board"
    type = "S"
  }

  attribute {
    name = "rating"
    type = "N"
  }

  # PLAYER SEARCH (#120): ONLY THE username#<name> ITEMS HAVE THESE KEYS, BEGINS_WITH ON THE NAME IN LOWERCASE.
  # IT HOLDS THE NAMES BUT NOT owner_id, SO A SEARCH CAN'T RETURN AN AUTH0 ID
  global_secondary_index {
    name               = "username-search"
    hash_key           = "search_group" # ALWAYS "all"
    range_key          = "search_name"
    projection_type    = "INCLUDE"
    non_key_attributes = ["username"]
  }

  # LEADERBOARD (#69): ONLY ROWS WITH board = "rating" (10+ RATED GAMES, rateGame IN data-service/db). NO EMAIL OR ID IS PROJECTED BEYOND THE KEY
  global_secondary_index {
    name               = "rating-board"
    hash_key           = "board" # ALWAYS "rating"
    range_key          = "rating"
    projection_type    = "INCLUDE"
    non_key_attributes = ["username", "rated_games"]
  }

  point_in_time_recovery {
    enabled = true # CAN BE RESTORED TO ANY SECOND IN THE LAST 35 DAYS (terraform/README.md -> Restoring a table)
  }

  lifecycle {
    prevent_destroy = true # HOLDS LIVE USERS, TERRAFORM WILL REFUSE TO DELETE OR REPLACE IT
  }
}

# ---------------------------------------------------------------- #
# Report Table (one item per report, #110)
# ---------------------------------------------------------------- #
# A REPORTED CHAT MESSAGE OR PLAYER, WITH THE MESSAGES AROUND IT. ONLY THE DATA SERVICE READS IT (GET /reports, ADMINS)
resource "aws_dynamodb_table" "report_table" {
  name                        = "report_db"
  billing_mode                = "PAY_PER_REQUEST"
  hash_key                    = "report_id" # <game_id>#<reporter's color>#<message time | "player">: ONE REPORT PER PLAYER PER MESSAGE
  deletion_protection_enabled = true        # AWS REFUSES delete-table (CONSOLE, CLI, SDK) UNTIL IT IS TURNED OFF (#648)

  attribute {
    name = "report_id"
    type = "S"
  }

  ttl {
    attribute_name = "expires_at" # 90 DAYS AFTER THE REPORT (EPOCH SECONDS)
    enabled        = true
  }

  point_in_time_recovery {
    enabled = true
  }

  lifecycle {
    prevent_destroy = true # HOLDS OPEN REPORTS, TERRAFORM WILL REFUSE TO DELETE OR REPLACE IT
  }
}

# ---------------------------------------------------------------- #
# Puzzle Table (puzzles, their bands and players' attempts, #134)
# ---------------------------------------------------------------- #
# p#<id> / p: A PUZZLE. b#<band>[#<theme>] / <8 hex>: A POINTER TO PICK ONE IN A RANGE. u#<user_id> / <puzzle id>: AN OLD RATED ATTEMPT (UNREAD)
# u#<user_id> / a#<puzzle id>: A PUZZLE MET IN A GAUNTLET. u#<user_id> / g#<ms>#<8 hex>: A FINISHED GAUNTLET'S CARD, EXPIRES 21 DAYS ON UNLESS SAVED
resource "aws_dynamodb_table" "puzzle_table" {
  name                        = "puzzle_db"
  billing_mode                = "PAY_PER_REQUEST"
  hash_key                    = "pk"
  range_key                   = "sk"
  deletion_protection_enabled = true # AWS REFUSES delete-table (CONSOLE, CLI, SDK) UNTIL IT IS TURNED OFF (#648)

  attribute {
    name = "pk"
    type = "S"
  }

  attribute {
    name = "sk"
    type = "S"
  }

  ttl {
    attribute_name = "expires_at" # UNSAVED GAUNTLET CARDS, 21 DAYS AFTER THE RUN ENDED (EPOCH SECONDS)
    enabled        = true
  }

  point_in_time_recovery {
    enabled = true
  }

  lifecycle {
    prevent_destroy = true # HOLDS PLAYERS' ATTEMPTS, TERRAFORM WILL REFUSE TO DELETE OR REPLACE IT
  }
}
