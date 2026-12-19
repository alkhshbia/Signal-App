# Climate gateway operational runbook

**Scope:** Climate Earth Engine/CHIRPS gateway, import worker, server-owned evaluation, Signal publication, and repeatable evidence.  
**Status:** Prepared locally; durable deployment and live acceptance remain open.  
**Related implementation:** `feat/climate-remediation-execution`

## Safety rules

Never place DHIS2 PATs, Earth Engine service-account JSON, provider credentials, or raw provider responses in Git, DataStore, Tracker values, screenshots, tickets, or logs. Use the configured secret manager and redact request bodies before collecting evidence. Climate must remain disabled until the gateway route, credentials, organisation-unit scope, permissions, and rollback procedure have been approved.

## Gateway health

Check the deployed stable HTTPS URL with `GET /health`. Confirm only safe readiness information is returned, including service availability and version if configured; do not expose credentials, provider payloads, or DataStore contents. A health failure is a deployment incident, not evidence that the provider is unavailable. Check process status, restart history, redacted logs, DHIS2 connectivity, Earth Engine route configuration, and secret expiry separately.

## Credential rotation

Create replacement credentials in the approved secret manager, verify least privilege, update the runtime secret reference, restart or reload the gateway according to the deployment platform, and run the health and route-connectivity checks. Keep the old credential valid only for the approved overlap window, then revoke it. Record secret version identifiers and timestamps, never secret values.

## Approved route failure

Keep external Climate processing disabled. Confirm the configured route identifier, route health, provider response category, and recent source revision. Do not switch to a browser-side provider call or an unapproved route. If a previously accepted source revision exists, preserve it and report the source as stale or unavailable according to policy. Re-enable only after the approved route passes a synthetic check.

## Provider timeout or rate limit

Classify the failure as provider-timeout or rate-limit. Allow the worker scheduler to apply bounded exponential backoff and a capped attempt count. Preserve the import ID, source revision, checkpoint, and correlation ID. Do not create a Signal from an incomplete provider response. After exhaustion, confirm the item is represented by an opaque quarantine/dead-letter record.

## Partial import

Inspect the import state, checkpoint, processed count, accepted count, duplicate count, rejected count, unmapped count, and quarantined count. Resume from the durable checkpoint rather than restarting the entire source range. Confirm replay does not duplicate observations, evaluations, Signals, or evidence events. If the checkpoint is inconsistent, stop the worker and preserve the import for operator review.

## Cancellation

Use the authenticated cancel action for the import. Confirm the cancellation state is persisted, the worker checks it before provider calls and between batches, already accepted records remain intact, and no later batches are processed. Record the import ID, actor, time, and final state. Do not delete partial records as a substitute for cancellation.

## Retry exhaustion and quarantine replay

Review the bounded administrator summary without retrieving raw provider bodies. Check reason category, attempt count, source revision, payload hash, and timestamps. Replay only after the route, mapping, or data defect is understood. Replay is idempotent and must preserve the quarantine reference. Verify the resulting import state and ensure a successful replay does not create duplicate publications.

## Duplicate publication

Use the publication idempotency key to query the server-owned publication ledger. A duplicate request should return the existing publication result without a second Tracker write. If Tracker succeeded but ledger persistence failed, use the reconciliation operation and keep the record in a reconciliation-required state until confirmed. Never manually create a second Signal to compensate for an uncertain response.

## Tracker reconciliation

Compare the server-owned publication record with the Tracker tracked entity and repeatable evidence event using the observation, evaluation, rule version, source revision, and idempotency key. Reconcile only with an authenticated operator action. Record the result, operator, time, and correlation ID. Do not edit historical evidence in place; corrections append linked evidence.

## Disable procedure

Disable the Climate policy or source before changing route credentials or metadata. Verify that new imports, evaluations, and publications are rejected or held according to policy and that no provider call occurs while disabled. Existing observations and evidence remain readable to authorized users. Capture the policy revision and a no-provider-call test result.

## Restore procedure

Confirm the cause is resolved, credentials and route references are valid, mappings and rules are enabled, and the intended organisation-unit scope is present. Run a synthetic import first, then a controlled real-data period. Verify observation and evaluation persistence, matched-rule eligibility, one Signal, repeatable evidence, replay idempotency, and workflow-controlled Alert behavior before broad enablement.

## Data retention

Retain normalized observations, evaluations, publication evidence, correction links, import states, checkpoints, quarantine summaries, and operational evidence according to the approved retention policy. Do not retain raw provider bodies or secrets beyond the minimum approved diagnostic window. Deletion or archival must preserve the audit references needed to reconstruct a publication and its corrections.

## Incident evidence

Every incident record should include the exact gateway version, deployment identifier, app version, metadata revision, route identifier, import ID, publication idempotency key, correlation ID, actor role, organisation-unit scope, timestamps, safe error categories, state transitions, and remediation result. Attach command output or API responses only after redaction. Distinguish local synthetic evidence from live DHIS2/Tracker evidence.

## Current release gate

This runbook is documentation evidence only. It does not prove CLM-050 deployment, CLM-051 synthetic acceptance against a durable runtime, CLM-052 live Tracker acceptance, or CLM-053 handoff closure.
