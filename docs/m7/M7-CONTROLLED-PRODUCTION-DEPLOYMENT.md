# M7 — Controlled Production Deployment & Post-Deployment Verification

## Safety boundary
M7 tooling is validation-only. It does not call clasp, GitHub deployment APIs, Apps Script APIs, Google Drive APIs, or mutate production data. A successful `prepare` creates a manifest; it does not deploy.

## Phase 0 — Freeze and identify release candidate
1. Freeze source changes after the M6-authorized commit.
2. Record the exact Git commit and keep the staging environment unchanged.
3. Confirm the production GAS project/deployment and production PWA repository/branch independently. Never copy staging endpoints into production config by assumption.
4. Build and package the candidate from the frozen commit:

```cmd
python tools\build.py
python tools\package-deployments.py --strict
```

5. Re-run the M6 strict gate against staging using explicit staging URLs. Archive the resulting `dist/m6/M6-PREDEPLOY-REPORT.json`.

## Phase 1 — Production backup (mandatory)
Before any production change, create and verify:
- A complete, dated copy/export of the production spreadsheet data, including tenant/master/transaction/batch data.
- A record of the currently deployed Apps Script version and deployment ID; retain that version.
- The current production PWA Git commit SHA and a known-good rollback commit.
- Verify backup readability and restore procedure in a safe copy, not over live production.

Fill `docs/m7/PRODUCTION-BACKUP-EVIDENCE.template.json` into a private working file, set `restore_tested: true` only after actual verification, and keep the backup reference private. Do not commit secrets, customer data, or public Drive links.

## Phase 2 — Prepare release manifest
After the latest successful M6 report and backup evidence exist:

```cmd
python tools\m7-release.py prepare --m6-report dist\m6\M6-PREDEPLOY-REPORT.json --backup-evidence path\to\PRODUCTION-BACKUP-EVIDENCE.json --prepared-by een
```

This verifies M6 authorization, backup evidence, package hashes and ZIP CRC, then writes `dist/m7/M7-RELEASE-MANIFEST.json`. It does not deploy.

## Phase 3 — Explicit operator approval and deployment
The operator must separately approve the exact release ID and target production resources. Only then may the operator use the organization's normal controlled deployment process:

1. Deploy GAS backend as a new version. Do not delete/overwrite the previous version. Record the new version/deployment ID.
2. Confirm production `pwa-config.js` points to the intended production GAS `/exec` URL, not staging. Do not expose secrets.
3. Deploy the matching PWA commit to production Pages/hosting. Record commit SHA and deployment URL.
4. Verify the served production PWA bundle corresponds byte-for-byte to the release candidate (or compare the deployed commit/build artifact).
5. Do not run database setup/migrations, repair engines, bulk stock updates, or transactions as part of deployment unless a separately reviewed migration plan requires them.

## Phase 4 — Post-deployment verification
Use a dedicated test tenant/account and non-material test products where possible. Avoid creating financial/stock mutations in live business tenants. If a real sale is required to validate transaction semantics, use an approved controlled test procedure and reconcile/void it according to the pharmacy's policy.

Copy `docs/m7/PRODUCTION-TEST-EVIDENCE.template.json` to `dist/m7/PRODUCTION-TEST-EVIDENCE.json`; record all 17 checks honestly. Required checks cover login/tenant isolation, master data, desktop/mobile scanner, offline lookup, server price/stock validation, exactly-once sale, duplicate protection, batch/FEFO, reports, sessions, console/network, system integrity, and rollback readiness.

```cmd
python tools\m7-release.py verify --evidence dist\m7\PRODUCTION-TEST-EVIDENCE.json
```

A PASS report means the supplied human evidence is complete; the script does not itself test the live application.

## Phase 5 — Rollback decision
Trigger rollback for authentication outage, cross-tenant data exposure, duplicate/incorrect financial transaction, stock corruption, critical scanner/cashier outage, or failed integrity verification.
- PWA: revert production Pages to the recorded known-good commit.
- GAS: publish a new deployment pointing to the recorded previous Apps Script version; do not assume editing source rolls back an existing deployment.
- Data: restore only under incident command after preserving current state and assessing transactions made since backup. Never blindly overwrite live spreadsheet data.
- After rollback, verify login, tenant isolation, transaction integrity and stock reconciliation; record incident and recovery evidence.

## Exit criteria
M7 is complete only when production deployment versions/commit are recorded, all 17 post-deployment checks PASS, no critical incident remains open, integrity checks pass, and rollback assets are confirmed. `prepare` alone is not a deployment or production verification.
