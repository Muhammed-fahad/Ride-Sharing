mock_provider "google" {
  mock_data "google_project" {
    defaults = { number = "123456789012" }
  }
  mock_resource "google_cloud_run_v2_service" {
    defaults = { uri = "https://consumer.example.invalid" }
  }
  mock_resource "google_service_account" {
    defaults = { email = "fixture@synthetic-dev.iam.gserviceaccount.com", name = "projects/synthetic-dev/serviceAccounts/fixture@synthetic-dev.iam.gserviceaccount.com" }
  }
}
variables {
  project_id            = "synthetic-dev"
  image_digest          = "asia-south1-docker.pkg.dev/synthetic-dev/wayfolk-dev/events@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  notification_channels = ["projects/synthetic-dev/notificationChannels/123456"]
}
run "isolated_dev" {
  command = plan
  assert {
    condition     = google_cloud_run_v2_service.consumer.ingress == "INGRESS_TRAFFIC_INTERNAL_ONLY" && google_cloud_run_v2_service.consumer.template[0].scaling[0].min_instance_count == 0 && google_cloud_run_v2_service.consumer.template[0].scaling[0].max_instance_count == 3
    error_message = "Only bounded, internal event delivery is allowed."
  }
  assert {
    condition     = google_pubsub_subscription.events.dead_letter_policy[0].max_delivery_attempts == 8 && length(google_monitoring_alert_policy.backlog) == 2
    error_message = "Review retry and backlog controls."
  }
  assert {
    condition     = google_firestore_database.events.delete_protection_state == "DELETE_PROTECTION_ENABLED" && google_firestore_database.events.point_in_time_recovery_enablement == "POINT_IN_TIME_RECOVERY_ENABLED"
    error_message = "Event recovery protections are required."
  }
}
run "reject_mutable_image" {
  command = plan
  variables {
    image_digest = "untrusted:latest"
  }
  expect_failures = [var.image_digest]
}
