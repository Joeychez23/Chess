# SERVER MODULE OUTPUTS: WHAT THE ROOT MODULE CAN READ BACK

output "instance_profile_name" {
  value = aws_iam_instance_profile.server_profile.name # PICK THIS UNDER "IAM INSTANCE PROFILE" WHEN LAUNCHING THE INSTANCE
}

output "role_name" {
  value = aws_iam_role.server_role.name # THE MONITORING MODULE'S LOG POLICY ATTACHES TO IT, SO TERRAFORM MAKES THE ROLE FIRST
}
