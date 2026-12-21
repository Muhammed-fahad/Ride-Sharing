# Wayfolk repository workflow

Work in dev. At the end of each sprint, run npm run verify on Node 24 and the affected browser checks. Review tracked files for credentials, personal data and environment-specific identifiers. Keep private team records and agent profiles outside this public repository.

Publish the verified application changes to Muhammed-fahad/Ride-Sharing on dev. Check the latest remote head first. Preserve incoming changes, never force-push, and verify the resulting remote revision. Report its link, check results and any remaining gaps. If access fails, explicitly report that the sprint was not synced.

Keep test, production and main unchanged unless the owner explicitly approves a promotion. Test requires a reviewed dev revision. Production requires test sign-off and separate release approval. Never deploy from a sprint completion request alone.
