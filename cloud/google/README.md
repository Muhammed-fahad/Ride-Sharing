# Wayfolk Google Cloud deployment package

This package prepares a separate, internal Dev event path in Mumbai. The running application continues to use the owner-only Worker, D1 and local event totals. No application data leaves Dev through this package unless an authorized relay is explicitly configured later. No cloud account, credential file, production gateway or public endpoint is included.

## Components

```mermaid
flowchart TD
  SQL[Guarded transaction] --> Q[D1 event outbox]
  Q --> Lease[One minute lease]
  Lease --> Local[Local daily counts]
  Lease -. Optional relay .-> Topic[Google Pub/Sub]
  Topic --> Consumer[Internal Cloud Run service]
  Consumer --> Docs[Firestore event documents]
  Topic --> Quarantine[Dead letter subscription]
  Quarantine --> Monitor[Cloud Monitoring]
  Topic --> Monitor
```

The solid Google edges describe Terraform resources. The dashed edge requires a trusted workload identity. Keep the current Dev consumer local. An automatic switch risks losing relay events while the local drain still acknowledges them.

## Validate without Google credentials

Use Terraform 1.11.4 from this directory. Run the following checks only. The test file uses a mocked Google provider and plan-only runs.

```sh
terraform fmt -check
terraform init -input=false -backend=false -lockfile=readonly
terraform validate
terraform test
node --test consumer/consumer.test.mjs
```

The image build context is the consumer subdirectory. The container uses the standard Cloud Run port and a non-root runtime. CI uses no cloud credentials. Validate a reviewed base image digest, vulnerability scan, SBOM and image provenance before any future upload.

## Future provisioning boundary

A separate approved Dev project, enabled IAM, Pub/Sub, Cloud Run, Firestore, Artifact Registry and Monitoring APIs, the Pub/Sub service identity, reviewed billing controls, a private registry named wayfolk-dev, a digest-pinned image, an approved monitoring channel and protected Terraform state are prerequisites. No infrastructure apply runs in CI. A zero minimum instance count is not a spending cap. Storage, logging, messages, network and backup retention can incur charges.

1. Use a separate Dev project with no public invokers. Review the plan for a single regional consumer, two topics, two subscriptions, named database, backup and TTL settings, two backlog alarms and three distinct workload identities. Validate IAM conditions and organization policies in the target project before connecting the relay.
2. Run a synthetic publish from an authorized workload with the relay identity. The publisher in publish.mjs expects a function returning a short-lived access token. The Cloud Run invocation must use the push identity and the base service URI as audience. Do not create service-account key files.
3. Verify a valid message produces one document even after a duplicate. Test invalid schema, timeouts, retry, quarantine and a real alarm acknowledgement. Firestore holds anonymous event documents for 30 days plus provider deletion lag. Inspect oldest unacknowledged message age separately from quarantine size.
4. For a future cutover, use the same publisher for every drain call, including scheduled and payment processing. Disable the old local-only acknowledger before enabling relay traffic. Test the lease race in an isolated environment. Do not run two independent consumers with different delivery policies against one outbox.
5. On failure, stop the new relay, retain unacknowledged events, recover the approved prior image and reconcile event IDs. Requeue only reviewed quarantined rows with their original IDs after the cause is fixed. Replay within seven days. Never replay a booking or a charge to recover a reporting signal.

## Data and failure boundaries

A signal has only a random 128-bit event ID, version 1, a fixed kind and creation time in milliseconds. The only kinds are hold, confirmed, released and ledger. The counts describe database transitions, including possible migrations. They are unsuitable for payment totals or audit of individual journeys. No ride identifiers, coordinates, names, amounts, payment references, phone numbers or application credentials are permitted.

The live Worker has no Google identity and the Cloud Run container serves only the event contract. A full Cloud Run migration still requires replacing hosted identity and D1 adapters, demonstrating booking consistency under failover, and independently verifying the data migration. This package does not upload assets, run live transfers or provision a distributed driver cache.
