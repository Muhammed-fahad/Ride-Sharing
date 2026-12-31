# Wayfolk repository workflow

Work in dev. At the end of each sprint, run npm run verify on Node 24 and the affected browser checks. Review tracked files for credentials, personal data and environment-specific identifiers. Keep private team records and agent profiles outside this public repository.

Publish the verified application changes to Muhammed-fahad/Ride-Sharing on dev. Check the latest remote head first. Preserve incoming changes, never force-push, and verify the resulting remote revision. Report its link, check results and any remaining gaps. If access fails, explicitly report that the sprint was not synced.

Keep test, production and main unchanged unless the owner explicitly approves a promotion. Test requires a reviewed dev revision. Production requires test sign-off and separate release approval. Never deploy from a sprint completion request alone.

## Every phase and task

1. Review the existing implementation, latest checkpoint, affected dependencies and previous test evidence. Identify remaining gaps and preserve each issue in REQUIREMENTS_TRACEABILITY.md. Record scope changes and reasons. Never silently drop an issue.
2. Define observable acceptance criteria before implementation. Include existing behavior that must continue working, failure and recovery cases, and relevant safety and privacy limits.
3. Implement the change. Add a regression test for each fixed defect where practical. Document any coverage gap and the alternative check.
4. Run automated, integration and applicable browser or device checks. Independently verify the result against the criteria using a separate review or reproduction. Record the method and outcome. If verification fails, fix the issue and repeat the checks.
5. Update GitHub dev only for changes that pass their defined criteria. Verify the remote revision. For authorized private deployments, verify the deployed version, audience and affected behavior. A successful build or deployment alone cannot establish functional correctness.
6. Record the revision, environment, checks, results, evidence, remaining risks and dependencies in the acceptance matrix and relevant project records. Distinguish simulations, manual requests, scheduled executions and real-device results. Mark a task complete only when evidence supports every acceptance criterion.
7. Keep blocked work visible with its dependency, next action and release impact. Continue independent work while waiting. Verified subtasks may close while their parent phase stays open.

Customer safety takes priority over launch speed. Keep unsafe capabilities disabled. Never commit customer data or credentials, including in logs, screenshots and test fixtures. Use synthetic records and sanitized evidence. Obtain explicit authorization before provisioning paid infrastructure. Test and production each require separate approval.
