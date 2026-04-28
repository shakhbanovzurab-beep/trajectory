# Integrations incident runbook

## Symptom → Probable cause → Action

### "Mass `oauth_refresh_failures` spike"
- Most likely: upstream outage (Google Identity, Azure AD).
- Check: vendor status page + `external_api_errors_total{provider=...}`.
- Action:
  1. Circuit breaker opens automatically after 5 failures in 60 s (300 s
     reset). Let it ride; don't force-close.
  2. If > 30 min of sustained failure, disable the flag
     `integrations.<provider>_calendar` (Phase 5 feature flag) so new
     syncs don't pile up. Re-enable when vendor recovers.

### "Google sync stopped after quota exhaustion"
- Quota: 500/100s/user, 1M/day/project.
- Dashboard: `trajectory_rate_limit_remaining{provider="google"}` hits 0.
- Action: the token bucket in `services/calendar/rate_limiter.py` already
  shed traffic; wait for refill. If the whole project quota is gone,
  request an increase via Google Cloud console.

### "Microsoft Graph subscription `missed` event"
- Graph sometimes drops notifications. We trigger a full sync on receipt
  of `missed` via `handle_external_notification_job`. Re-check the
  integration's `calendar_sync_state.consecutive_failures` — anything > 0
  warrants a manual `sync_integration_job` enqueue.

### "Webhook DLQ growing (`trajectory_dlq_size{source='webhook'}` ≠ 0)"
- A downstream endpoint is down or rejecting us permanently (4xx).
- Query `dead_letters where source='webhook' and replayed_at is null`.
- Action:
  1. Inspect a sample row's `job_args.url` + `error_text`.
  2. If permanent (404/410), disable the owning `outbound_webhook`.
  3. If transient, clear `status='dlq'` on the deliveries and re-enqueue
     via an admin endpoint (Phase 4 ships the replay surface).

### "Refresh token permanently expired on many accounts"
- Vendor rotated keys or user revoked consent.
- Action: alert the employers (`status='expired'` surfaces in UI as
  "Reconnect" button). `oauth_refresh_failures_total{reason='invalid_grant'}`
  jumps — set a Grafana alert threshold at 10 / minute.

### "ICS emails look wrong in Outlook"
- Outlook 2016 requires `METHOD` in both `Calendar` prop and MIME
  `Content-Type`. `ics_builder.build_invite` sets both — if it regresses,
  check the test `test_invite_has_request_method_and_stable_uid`.

## Paging rules (Grafana → PagerDuty)

- `oauth_refresh_failures_total` rate > 10/min for 5 min → Warning.
- `dlq_size{source="webhook"}` > 100 for 10 min → Warning.
- `external_api_errors_total{status="circuit_open"}` > 0 for 15 min → Warning.
- Trajectory API error rate on `/api/integrations/*` > 5 % for 5 min → **Page**.
