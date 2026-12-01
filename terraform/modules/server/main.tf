# ---------------------------------------------------------------- #
# Server Module
# THE CHESS SERVER'S DNS RECORDS AND ITS IAM ROLE (THE INSTANCE ITSELF WAS MADE IN THE CONSOLE)
# ---------------------------------------------------------------- #

provider "aws" {
  region = "us-east-1" # IAM AND ROUTE 53 ARE GLOBAL
}

data "aws_route53_zone" "route53_domain" {
  name = var.root_domain_name
}

# ---------------------------------------------------------------- #
# DNS (chess + engine -> the EC2 instance's Elastic IP)
# ---------------------------------------------------------------- #
# THE CHESS SERVER AND chess-engine-api RUN ON THE SAME INSTANCE
resource "aws_route53_record" "server_A_records" {
  for_each        = toset(var.server_domain_names)
  allow_overwrite = true # THE ENGINE'S RECORD WAS MADE IN THE CONSOLE, TERRAFORM TAKES IT OVER
  zone_id         = data.aws_route53_zone.route53_domain.zone_id
  name            = each.value
  type            = "A"
  ttl             = 300
  records         = [var.server_ip]
}

# ---------------------------------------------------------------- #
# IAM Role (Chess-Stockfish's, with no DynamoDB access since #250)
# ---------------------------------------------------------------- #
# THE ROLE AND PROFILE WERE MADE IN THE CONSOLE, IMPORT THEM BEFORE THE FIRST apply (terraform/README.md).
# ITS DYNAMODB POLICY IS GONE: THE CHESS SERVER CALLS THE DATA SERVICE (#249), THE ONLY INSTANCE THAT CAN USE THE TABLES (modules/data_service).
# THE ROLE & PROFILE STAY, SO NOTHING CHANGES ON THE INSTANCE
resource "aws_iam_role" "server_role" {
  name        = var.role_name
  description = "Allows EC2 instances to call AWS services on your behalf." # THE CONSOLE'S DEFAULT, KEPT SO plan SHOWS NO CHANGE
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ec2.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

# WHAT EC2 ATTACHES TO THE INSTANCE (SAME NAME AS THE ROLE)
resource "aws_iam_instance_profile" "server_profile" {
  name = var.role_name
  role = aws_iam_role.server_role.name
}

# ---------------------------------------------------------------- #
# Email (SES, #121): THE CHESS SERVER SENDS THE NOTIFICATION EMAILS
# ---------------------------------------------------------------- #
# THE SITE'S DOMAIN AS THE SENDER (EMAIL_FROM IN server/.env IS AN ADDRESS ON IT). A NEW ACCOUNT IS IN THE SES SANDBOX:
# IT ONLY SENDS TO VERIFIED ADDRESSES UNTIL AWS IS ASKED TO MOVE IT OUT (terraform/README.md -> Email)
resource "aws_sesv2_email_identity" "site" {
  email_identity = var.server_domain_names[0]
}

# DKIM: THE THREE CNAMES SES ASKS FOR, IT SIGNS EVERY EMAIL & THE IDENTITY SHOWS VERIFIED ONCE THEY RESOLVE
resource "aws_route53_record" "ses_dkim" {
  count   = 3
  zone_id = data.aws_route53_zone.route53_domain.zone_id
  name    = "${aws_sesv2_email_identity.site.dkim_signing_attributes[0].tokens[count.index]}._domainkey.${var.server_domain_names[0]}"
  type    = "CNAME"
  ttl     = 1800
  records = ["${aws_sesv2_email_identity.site.dkim_signing_attributes[0].tokens[count.index]}.dkim.amazonses.com"]
}

# DMARC: MAIL PROVIDERS WANT ONE ON A SENDING DOMAIN. p=none ONLY ASKS FOR REPORTS, DKIM ABOVE IS WHAT PASSES IT
resource "aws_route53_record" "ses_dmarc" {
  zone_id = data.aws_route53_zone.route53_domain.zone_id
  name    = "_dmarc.${var.server_domain_names[0]}"
  type    = "TXT"
  ttl     = 1800
  records = ["v=DMARC1; p=none"]
}

# THE SERVER'S ROLE CAN SEND FROM THAT IDENTITY & NOTHING ELSE
resource "aws_iam_role_policy" "server_send_email" {
  name = "send-notification-email"
  role = aws_iam_role.server_role.name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "ses:SendEmail"
      Resource = aws_sesv2_email_identity.site.arn
    }]
  })
}
