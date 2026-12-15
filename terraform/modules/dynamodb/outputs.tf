# DYNAMODB MODULE OUTPUTS: WHAT THE ROOT MODULE CAN READ BACK

output "username_index_arn" {
  value = "${aws_dynamodb_table.user_table.arn}/index/username-search" # PLAYER SEARCH, THE DATA SERVICE CAN Query THIS
}

output "rating_index_arn" {
  value = "${aws_dynamodb_table.user_table.arn}/index/rating-board" # THE LEADERBOARD, THE DATA SERVICE CAN ALSO Query THIS
}

output "live_index_arn" {
  value = "${aws_dynamodb_table.chess_table.arn}/index/live-games" # THE LIVE GAMES LIST, THE DATA SERVICE CAN ALSO Query THIS
}

output "table_arns" {
  value = [aws_dynamodb_table.chess_table.arn, aws_dynamodb_table.user_table.arn, aws_dynamodb_table.report_table.arn, aws_dynamodb_table.puzzle_table.arn] # THE DATA SERVICE'S POLICIES ARE LIMITED TO THESE
}

output "table_names" {
  value = [aws_dynamodb_table.chess_table.name, aws_dynamodb_table.user_table.name, aws_dynamodb_table.report_table.name, aws_dynamodb_table.puzzle_table.name] # EVERY TABLE, EACH GETS A THROTTLING ALARM (modules/monitoring)
}

output "chess_table_arn" {
  value = aws_dynamodb_table.chess_table.arn # THE DATA SERVICE CAN ALSO Scan THIS (DELETE MY ACCOUNT FINDS THE PLAYER'S GAMES)
}

output "user_table_arn" {
  value = aws_dynamodb_table.user_table.arn # THE DATA SERVICE CAN ALSO Scan THIS (DELETE MY ACCOUNT TAKES THE PLAYER OFF BLOCKED LISTS)
}

output "report_table_arn" {
  value = aws_dynamodb_table.report_table.arn # THE DATA SERVICE CAN ALSO Scan THIS (THE ADMIN'S REPORT LIST, DELETE MY ACCOUNT'S REPORTS)
}

output "puzzle_table_arn" {
  value = aws_dynamodb_table.puzzle_table.arn # THE DATA SERVICE CAN ALSO Query THIS (A PLAYER'S ATTEMPTS, A BAND'S POINTERS)
}

output "due_index_arn" {
  value = "${aws_dynamodb_table.chess_table.arn}/index/due-games" # THE DEADLINE WARNINGS, THE DATA SERVICE CAN ALSO Query THIS
}
