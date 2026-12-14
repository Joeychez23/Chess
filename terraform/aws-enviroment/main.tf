# ---------------------------------------------------------------- #
# AWS Environment
# THE ROOT MODULE: THE ASSETS CDN, THE TABLES, THE CHESS SERVER'S DNS & ROLE, THE DATA SERVICE AND THE ALERTS (terraform/README.md)
# ---------------------------------------------------------------- #

terraform {
  required_version = ">= 1.11.0" # use_lockfile NEEDS IT

  # THE STATE LIVES IN S3, NOT ON ONE MACHINE (terraform/README.md -> State)
  backend "s3" {
    bucket       = "aws-prac-chess-tfstate" # MADE BY HAND, VERSIONED, NOT PUBLIC
    key          = "aws-enviroment/terraform.tfstate"
    region       = "us-west-2"
    encrypt      = true
    use_lockfile = true # A .tflock OBJECT NEXT TO THE STATE STOPS TWO APPLIES AT ONCE
  }

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.18.0"
    }
  }
}



module "cloudfront_module" {
  source           = "../modules/cloudfront"
  aws_region       = "us-west-2"
  s3_name          = local.s3_name
  root_domain_name = local.root_domain_name
  domain_name      = local.domain_name
}

module "dynamodb_module" {
  source           = "../modules/dynamodb"
  aws_region       = "us-west-2" # NEXT TO Chess-Stockfish (NEW TABLES, THE us-east-1 ONES WERE LEFT BEHIND, terraform/README.md -> Moving the tables to us-west-2)
  chess_table_name = local.chess_table_name
  user_table_name  = local.user_table_name
}

module "server_module" {
  source              = "../modules/server"
  root_domain_name    = local.root_domain_name
  server_ip           = local.server_ip
  server_domain_names = local.server_domain_names
  role_name           = local.server_role_name
}

module "data_service_module" {
  source                   = "../modules/data_service"
  server_security_group_id = local.server_security_group_id
  availability_zone_id     = local.server_zone_id
  subnet_cidr              = local.data_service_subnet_cidr
  private_ip               = local.data_service_ip
  key_name                 = local.key_name
  table_arns               = module.dynamodb_module.table_arns
  username_index_arn       = module.dynamodb_module.username_index_arn
  rating_index_arn         = module.dynamodb_module.rating_index_arn
  live_index_arn           = module.dynamodb_module.live_index_arn
  due_index_arn            = module.dynamodb_module.due_index_arn
  chess_table_arn          = module.dynamodb_module.chess_table_arn
  user_table_arn           = module.dynamodb_module.user_table_arn
  report_table_arn         = module.dynamodb_module.report_table_arn
  puzzle_table_arn         = module.dynamodb_module.puzzle_table_arn
  maintenance              = var.maintenance
}

module "monitoring_module" {
  source           = "../modules/monitoring"
  alert_email      = var.alert_email
  site_domain_name = local.server_domain_names[0]
  table_names      = [local.chess_table_name, local.user_table_name, local.puzzle_table_name]
  server_role_name = local.server_role_name
}

# WHERE THE ALERTS GO. SET IT IN terraform.auto.tfvars (NOT COMMITTED): alert_email = "you@example.com"
variable "alert_email" {
  type = string
}

# terraform apply -var maintenance=true: THE DATA SERVICE CAN REACH THE INTERNET (THROUGH A NAT GATEWAY) TO INSTALL OR UPDATE.
# A PLAIN terraform apply TURNS IT OFF AGAIN (terraform/README.md -> Data service instance)
variable "maintenance" {
  type    = bool
  default = false
}

output "instance_profile_name" {
  value = module.server_module.instance_profile_name
}

output "data_service_private_ip" {
  value = module.data_service_module.private_ip
}

output "data_service_endpoint_id" {
  value = module.data_service_module.vpc_endpoint_id
}






