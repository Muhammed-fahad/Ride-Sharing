# Wayfolk environments

Use dev for sprint work. The test and production branches stay at this setup checkpoint until the owner approves each promotion separately. Keep main as the initial repository landing page.

- [Development](https://github.com/Muhammed-fahad/Ride-Sharing/tree/dev) receives verified sprint changes.
- Test receives a reviewed development revision after owner approval.
- Production receives the tested revision after separate release approval.

Branches track code. They do not provision servers or databases. Keep credentials, databases and telemetry destinations separate for each deployment. Never commit credentials, user records or local state.
