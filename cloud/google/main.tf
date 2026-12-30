# Dev only. The project, enabled APIs, registry and monitoring channel are
# external prerequisites. This stack never grants anonymous invocation.
data "google_project" "dev" { project_id = var.project_id }
locals {
  region       = "asia-south1"
  prefix       = "wayfolk-dev"
  subscription = "projects/${var.project_id}/subscriptions/wayfolk-dev-events"
  agent        = "serviceAccount:service-${data.google_project.dev.number}@gcp-sa-pubsub.iam.gserviceaccount.com"
}
resource "google_service_account" "role" {
  for_each     = toset(["events", "push", "relay"])
  account_id   = "${local.prefix}-${each.key}"
  display_name = "Wayfolk Dev ${each.key}"
}
resource "google_firestore_database" "events" {
  name                              = local.prefix
  location_id                       = local.region
  type                              = "FIRESTORE_NATIVE"
  delete_protection_state           = "DELETE_PROTECTION_ENABLED"
  point_in_time_recovery_enablement = "POINT_IN_TIME_RECOVERY_ENABLED"
}
resource "google_firestore_field" "ttl" {
  database   = google_firestore_database.events.name
  collection = "signals"
  field      = "expires"
  ttl_config {}
  index_config {}
}
resource "google_project_iam_custom_role" "create" {
  role_id     = "wayfolkDevSignalInsert"
  title       = "Wayfolk Dev event insertion"
  permissions = ["datastore.entities.create"]
}
resource "google_project_iam_member" "insert" {
  role    = google_project_iam_custom_role.create.name
  project = var.project_id
  member  = "serviceAccount:${google_service_account.role["events"].email}"
  condition {
    title      = "OnlyWayfolkEventDatabase"
    expression = "resource.name == 'projects/${var.project_id}/databases/wayfolk-dev' || resource.name.startsWith('projects/${var.project_id}/databases/wayfolk-dev/')"
  }
}
resource "google_cloud_run_v2_service" "consumer" {
  name                = "wayfolk-dev-events"
  location            = local.region
  ingress             = "INGRESS_TRAFFIC_INTERNAL_ONLY"
  deletion_protection = true
  lifecycle {
    precondition {
      condition     = startswith(var.image_digest, "asia-south1-docker.pkg.dev/${var.project_id}/")
      error_message = "Deploy images from this Dev project only."
    }
  }
  template {
    service_account                  = google_service_account.role["events"].email
    timeout                          = "15s"
    max_instance_request_concurrency = 32
    scaling {
      min_instance_count = 0
      max_instance_count = 3
    }
    containers {
      image = var.image_digest
      env {
        name  = "SUBSCRIPTION"
        value = local.subscription
      }
      env {
        name  = "PROJECT_ID"
        value = var.project_id
      }
      resources {
        limits   = { cpu = "1", memory = "512Mi" }
        cpu_idle = true
      }
    }
  }
}
resource "google_cloud_run_v2_service_iam_member" "invoke" {
  location = local.region
  name     = google_cloud_run_v2_service.consumer.name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.role["push"].email}"
}
resource "google_service_account_iam_member" "oidc" {
  service_account_id = google_service_account.role["push"].name
  role               = "roles/iam.serviceAccountTokenCreator"
  member             = local.agent
}
resource "google_pubsub_topic" "stream" {
  for_each = toset(["events", "quarantine"])
  name     = "${local.prefix}-${each.key}"
  message_storage_policy { allowed_persistence_regions = [local.region] }
}
resource "google_pubsub_topic_iam_member" "publish" {
  topic  = google_pubsub_topic.stream["events"].name
  role   = "roles/pubsub.publisher"
  member = "serviceAccount:${google_service_account.role["relay"].email}"
}
resource "google_pubsub_topic_iam_member" "deadletter" {
  topic  = google_pubsub_topic.stream["quarantine"].name
  role   = "roles/pubsub.publisher"
  member = local.agent
}
resource "google_pubsub_subscription" "quarantine" {
  name                       = "wayfolk-dev-quarantine"
  topic                      = google_pubsub_topic.stream["quarantine"].id
  message_retention_duration = "604800s"
  expiration_policy { ttl = "" }
}
resource "google_pubsub_subscription" "events" {
  name                       = "wayfolk-dev-events"
  topic                      = google_pubsub_topic.stream["events"].id
  ack_deadline_seconds       = 30
  message_retention_duration = "604800s"
  expiration_policy { ttl = "" }
  push_config {
    push_endpoint = "${google_cloud_run_v2_service.consumer.uri}/events"
    oidc_token {
      service_account_email = google_service_account.role["push"].email
      audience              = google_cloud_run_v2_service.consumer.uri
    }
  }
  retry_policy {
    minimum_backoff = "10s"
    maximum_backoff = "300s"
  }
  dead_letter_policy {
    dead_letter_topic     = google_pubsub_topic.stream["quarantine"].id
    max_delivery_attempts = 8
  }
  depends_on = [google_cloud_run_v2_service_iam_member.invoke, google_service_account_iam_member.oidc, google_pubsub_topic_iam_member.deadletter, google_pubsub_subscription.quarantine, google_project_iam_member.insert]
}
resource "google_pubsub_subscription_iam_member" "forward" {
  subscription = google_pubsub_subscription.events.name
  role         = "roles/pubsub.subscriber"
  member       = local.agent
}
resource "google_monitoring_alert_policy" "backlog" {
  for_each              = { events = google_pubsub_subscription.events.name, quarantine = google_pubsub_subscription.quarantine.name }
  display_name          = "Wayfolk Dev ${each.key} delivery delay"
  combiner              = "OR"
  notification_channels = var.notification_channels
  conditions {
    display_name = "Oldest unacknowledged signal"
    condition_threshold {
      filter          = "resource.type = \"pubsub_subscription\" AND resource.label.subscription_id = \"${each.value}\" AND metric.type = \"pubsub.googleapis.com/subscription/oldest_unacked_message_age\""
      duration        = "120s"
      comparison      = "COMPARISON_GT"
      threshold_value = each.key == "events" ? 300 : 0
      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_MAX"
      }
    }
  }
}
