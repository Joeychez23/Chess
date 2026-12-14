# DATA SERVICE MODULE VARIABLES: WHAT THE ROOT MODULE PASSES IN

variable "aws_region" {
  default = "us-west-2" # Chess-Stockfish & THE TABLES
}
variable "server_security_group_id" {
  type = string # Chess-Stockfish'S GROUP, THE ONLY ONE LET IN
}
variable "availability_zone_id" {
  type = string # Chess-Stockfish'S ZONE (A ZONE ID LIKE usw2-az2, THE SAME ZONE IN EVERY ACCOUNT)
}
variable "subnet_cidr" {
  type = string # A FREE RANGE IN THE DEFAULT VPC (aws ec2 describe-subnets)
}
variable "private_ip" {
  type = string # INSIDE subnet_cidr, NOT ITS FIRST 4 OR LAST ADDRESS (AWS KEEPS THOSE)
}
variable "key_name" {
  type = string # THE EC2 KEY PAIR FOR SSH (THROUGH Chess-Stockfish)
}
variable "role_name" {
  default = "EC2_Chess_DataService"
}
variable "instance_type" {
  default = "t3.micro"
}
variable "port" {
  default = 8090 # DATA_SERVICE_PORT
}
variable "table_arns" {
  type = list(string) # chess_db, user_db, report_db & puzzle_db, THE ROLE & THE ENDPOINT ARE LIMITED TO THEM
}
variable "maintenance" {
  type    = bool
  default = false # true ADDS THE UPKEEP NAT GATEWAY (terraform/README.md -> Data service instance)
}

variable "username_index_arn" {
  description = "The username-search index (player search), Queried by the data service"
  type        = string
}

variable "rating_index_arn" {
  description = "The rating-board index (the leaderboard), also Queried by the data service"
  type        = string
}

variable "live_index_arn" {
  description = "The live-games index on chess_db (the live games list), also Queried by the data service"
  type        = string
}

variable "chess_table_arn" {
  type        = string
  description = "chess_db, the data service can Scan it for a deleted player's games"
}

variable "user_table_arn" {
  type        = string
  description = "user_db, the data service can Scan it for the blocked lists a deleted player is on"
}

variable "report_table_arn" {
  type        = string
  description = "report_db, the data service can Scan it for the admin's report list and a deleted player's reports"
}

variable "puzzle_table_arn" {
  type        = string
  description = "puzzle_db, the data service can Query it for a player's attempts and a band's puzzles"
}

variable "due_index_arn" {
  description = "The due-games index on chess_db (the deadline warnings), also Queried by the data service"
  type        = string
}
