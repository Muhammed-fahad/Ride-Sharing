# Phase 04 · Private safety exercise

**Status — No real rides.** The owner-only environment cannot demonstrate independent staffing. This exercise is for isolated synthetic accounts. It does not authorize any contact, access change, identity collection or live transport. No emergency calls, SMS, push deliveries or real documents. If a genuine emergency occurs, end the exercise immediately and use local emergency services.

## Entry conditions

The owner must designate a primary responder, backup and independent witness. Use separate authorized accounts for passengers, drivers, trusted contacts and reviewers in an isolated environment. Use an additional eligible reviewer for appeals if prior reviewers are excluded. Keep names, contact channels, access assignments and incident evidence in a private register outside Git. Validate a staffed channel and a fallback before starting. Do not use an owner session as a substitute for multiple people.

Proposed drill targets only. During an agreed staffed window, record receipt time in IST and require an urgent acknowledgement within two minutes. At two minutes without acknowledgement, the coordinator manually escalates via the agreed backup channel. Require backup acknowledgement by five minutes. For routine exercises, require acknowledgement within ten minutes. Fail and stop for missed targets, privacy leaks, uncontrolled sharing or unsafe instructions. There is no automatic dispatch, guaranteed response time or 24-hour service. Do not advertise these targets.

## Witness checklist

| Exercise | Action and pass condition |
| --- | --- |
| Documents | Use obviously fictional samples. Match adult photo ID, name and in-person applicant reference. Check licence class and validity, registration and authorization, insured vehicle and coverage. Decline inconsistencies, suspected forgery or inability to validate originals. Use a second reviewer for the disputed decision. No photographs or numbers in notes. Test bad dates, expiry during a ride, self-approval and revocation. Before any pilot, recheck legacy approvals against current requirements. |
| Pickup | Check driver name, vehicle, plate and pickup separately. Withhold boarding on any doubt. Try wrong, expired and reused pickup codes. Report each mismatch on a separate fixture. Verify the unstarted ride closes, contact loses access on refresh and the case remains. Never request a login OTP. |
| Safety and connectivity | Test stationary devices. Inspect the India 112 dial link without initiating a call. Check denied GPS, poor accuracy, offline landmark fallback and recovery. Explain that reports require connectivity and are not monitored for emergencies. Check that unsubmitted reports are never presented as received. |
| Trusted contact | Redeem a code once. Attempt reuse and outsider reads. Verify only agreed stops, time and status. Stop via each party, cancel, finish and expire on fresh fixtures. Check both a fresh fetch and a previously open screen. Record stale displays separately. |
| Route and conduct | Use synthetic off-route points, return to route and missing data. Report unsafe driving and harassment. Verify the accused has no case access. Practice a safe stop response without confronting the other person. Test blocking after reporting. No background protection claim. |
| Fraud | Confirm evidence separately before a reviewer suspends a reported peer. Check closure of open trips and sharing, and denial of new bookings. Do not infer physical safety from closure. Arrange human welfare follow-up for both people. Have a different reviewer reassess, reverse a mistaken suspension and confirm driving still requires fresh checks. |
| Support | Exercise lost property, booking, verification, cancellation, technical, payment and deletion concerns. Verify one case per category, escalation, replacement ownership, explicit outcome and reporter appeal. For an item, verify a private ownership detail, arrange a supervised handover with consent and confirm receipt. Do not reveal addresses or phone numbers. Record unsupported paths as failures. |
| Escalation | Deliberately withhold the primary acknowledgement on a second urgent exercise. Confirm the backup actually receives, acknowledges and owns the case. Verify the prior reviewer cannot close it. Reopen the reporter view after a new session and compare the stored outcome. |

## Evidence and release decision

For each scenario capture build, environment, device, synthetic case reference, responder aliases, receipt, first acknowledgement, handoff, second acknowledgement, investigation finding, actions, outcome, follow-up, witness and pass/fail. Protect access and apply an approved retention and deletion schedule. A category selection alone cannot demonstrate an investigation. Verify that the reporter can retrieve the decision and no actor identity or case history appears in the peer response.

Use Node 24 and run `npm run verify`. Reproduce the isolated HTTP exercise with `node tests/safety-d1.mjs`. It invokes the board service with synthetic principals and simulated roles. It does not test sign-in, responder contact, official records, physical devices or a working support desk.

Keep the phase open until signed, time-stamped evidence exists for every scenario and the owner has approved operating hours, escalation coverage, secure evidence handling, retention, account appeals and a reachable independent support path. No promotion from this document.
