terraform {
  required_version = ">= 1.9.0, < 2.0.0"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.50.0"
    }
  }
}
variable "project_id" {
  type = string
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project_id))
    error_message = "Use a separate Google Cloud Dev project."
  }
}
variable "image_digest" {
  type = string
  validation {
    condition     = can(regex("^asia-south1-docker[.]pkg[.]dev/[a-z0-9-]+/wayfolk-dev/events@sha256:[0-9a-f]{64}$", var.image_digest))
    error_message = "Supply the reviewed Artifact Registry image by digest."
  }
}
variable "notification_channels" {
  type = list(string)
  validation {
    condition     = length(var.notification_channels) > 0
    error_message = "Configure an approved monitoring destination before enabling this stack."
  }
}
provider "google" {
  project = var.project_id
  region  = "asia-south1"
}
