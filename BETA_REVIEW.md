# Wayfolk controlled beta review

Current decision is **hold**. Keep access unchanged. Use synthetic accounts and development data until the owner approves a specific cohort and revision. This document grants no approval.

## Before inviting participants

1. Freeze the candidate GitHub revision. An independent reviewer should reproduce a full trip in both directions with two separate accounts, then try another community and a revoked session. Check pickup privacy, one seat allocation per request, booking history, disputes and cancellation.
2. On physical Android and iPhone devices test small screens, landscape, large text, TalkBack and VoiceOver, reduced motion, denied permissions, low battery and a locked screen. Verify that a lost response followed by a reconnect produces one booking. Compare both histories before attempting another request.
3. With stationary testers or passengers, validate GPS accuracy and stale fixes. Revoke sharing and verify that the other phone loses access. Check SOS dialler presentation without placing an emergency call. Rehearse support escalation, incident handling and restoration using OPERATIONS.md.
4. Obtain security, privacy, legal and support review for the proposed operating area. Confirm insurance, verification, consent, withdrawal, deletion, contact hours and the emergency limitations presented to participants. Exclude live payments until payment and commercial approval. Check all earlier open requirements before signing off.
5. Record approval for the exact cohort, time window and build. Before granting access, record each person's voluntary consent privately. Allow withdrawal without penalty. Keep identifying records, screenshots and raw feedback outside the repository.

## Pilot measures and stop conditions

Count unique invited, consenting and active testers over one fixed window. Only consenting testers can be active. Count one attempt per distinct booking intent, even after repeated network requests. Count confirmations once, cancellations after confirmation and completed rides separately. Count unique feedback respondents among active testers. Ask where booking became confusing, whether the pickup felt safe and whether final status matched expectations. Record unexpected costs or missed notifications.

Pause enrollment on a privacy leak, unauthorized access, duplicate booking, unreliable safety control or unresolved severe incident. Notify the designated responder, preserve redacted evidence, reconcile affected trips and require independent retesting before resuming. Stop if consent or support coverage lapses. Obtain separate approval for testing and production promotion.

## Private evidence check

Run the following from the reviewed checkout. Supply the candidate's GitHub commit SHA, not a local snapshot identifier.

```sh
node scripts/beta-review.mjs beta "$CANDIDATE_SHA" < "$PRIVATE_SUMMARY"
node scripts/beta-review.mjs release "$CANDIDATE_SHA" < "$PRIVATE_SUMMARY"
```

The private JSON object contains revision, checks and counts. Put the full 40-character revision in revision. For each check, use a private evidence reference in the format EV- followed by 4–10 digits. Use the following keys.

| Stage | Required entries |
|---|---|
| Beta checks | independentQA, security, androidDevice, iphoneDevice, poorNetwork, locationRevocation, safetyDrill, supportDrill, restore, privacy, legal, consentProcess, ownerApproval |
| Additional release checks | storeReview, feedbackReview, incidentClosure, rollback, testSignoff, releaseApproval |
| Beta counts | blockers |
| Additional release counts | invited, consented, active, attempts, confirmed, cancelled, completed, feedback |

The checker exits with 2 for invalid input, 1 for missing evidence or blockers and 0 for a summary ready for human review. It cannot authenticate evidence references, assess testimonial quality or verify individual consent. A reviewer must inspect the source records and confirm the candidate SHA and document scope. The checker cannot change access, send invitations or deploy a build.

## Evidence integrity

Use a distinct nonzero evidence reference for each required check. Before enrollment only blockers is needed. If any pilot measure is submitted, include all counts, even zeros. Reviewers must independently match the references to the same build and cohort. A syntactically valid reference cannot prove approval.
