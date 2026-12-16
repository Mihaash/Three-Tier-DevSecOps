terraform {
  backend "s3" {
    bucket         = "three-tier-project1-mickey"
    region         = "us-west-2"
    key            = "three-tier-devsecops-project/jenkins-server-terraform/terraform.tfstate"
    dynamodb_table = "lock-file"
    encrypt        = true
  }

  required_version = ">= 0.13.0"

  required_providers {
    aws = {
      version = ">= 2.7.0"
      source  = "hashicorp/aws"
    }
  }
}
