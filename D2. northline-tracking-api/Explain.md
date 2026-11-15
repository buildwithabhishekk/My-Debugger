# Debugging worksheet

- **Symptom (exact, copied):**
  - The nightly export pages through `GET /v1/shipments` with the default page size. It collected 60 shipments, but `/v1/shipments/summary` reports 100.
  - Shipment `NL0000020001` is an overnight, signature-required parcel. Ops rerouted it with `PATCH /v1/shipments/NL0000020001` and body `{"destinationHub":"HYD-01"}`. The customer's tracking page now shows it as a standard shipment with no signature requirement.
  - Two customers say they never got their delivery email after the last rollout, which was a `docker compose stop api` and restart. Both notification rows are still `SENDING` 40 minutes after the new container came up.
  - `GET /v1/shipments?limit=500` returns a 400.

- **Expected vs actual behavior:**

1. Expected
   - Lists are newest first and cursor-paginated.
   - `PATCH` changes shipment details.
   - A `DELIVERED` or `DELIVERY_FAILED` scan queues a notification. A background worker sends it and marks it `SENT`.

2. Actual:
   - The nightly export pages through `GET /v1/shipments` with the default page size. It collected 60 shipments, but `/v1/shipments/summary` reports 100.
   - Shipment `NL0000020001` is an overnight, signature-required parcel. Ops rerouted it with `PATCH /v1/shipments/NL0000020001` and body `{"destinationHub":"HYD-01"}`. The customer's tracking page now shows it as a standard shipment with no signature requirement.
   - Two customers say they never got their delivery email after the last rollout, which was a `docker compose stop api` and restart. Both notification rows are still `SENDING` 40 minutes after the new container came up.
   - `GET /v1/shipments?limit=500` returns a 400.

- **Impact / scope (who, how many, which paths, money/data/security?):**
  - Paths affected: GET /v1/shipments, PATCH /v1/shipments/NL0000020001, GET /v1/shipments?limit=500.
  - There seems to be some shutdown handling issues.

- **First observed (time, environment, version):**

  ```
      GET /v1/shipments/summary
      {"total":100,"byStatus":[{"status":"OUT_FOR_DELIVERY","count":6},{"status":"IN_TRANSIT","count":2},{"status":"EXCEPTION","count":1},{"status":"CREATED","count":91}]}
  ```

  ```
      GET before:  ..."destinationHub":"BLR-01","serviceLevel":"OVERNIGHT","signatureRequired":true,"status":"IN_TRANSIT"...
      PATCH 200:   ..."destinationHub":"HYD-01","serviceLevel":"STANDARD","signatureRequired":false,"status":"IN_TRANSIT"...
  ```

  ```
      {"level":"info","time":"2026-11-13T03:10:22.300Z","msg":"notification dispatch started","trackingCode":"NL0000020007","attempt":1}
      {"level":"info","time":"2026-11-13T03:10:22.300Z","msg":"notification dispatch started","trackingCode":"NL0000020008","attempt":1}
      {"level":"info","time":"2026-11-13T03:10:23.584Z","msg":"shutdown signal received","signal":"SIGTERM"}
      {"level":"info","time":"2026-11-13T03:10:23.584Z","msg":"http server closed"}
      {"level":"info","time":"2026-11-13T03:10:23.584Z","msg":"notification worker stopped"}
      {"level":"info","time":"2026-11-13T03:10:23.587Z","msg":"database disconnected"}
      {"level":"info","time":"2026-11-13T03:10:23.587Z","msg":"shutdown complete"}
  ```

  ```
      trackingCode | status  | attempts | processed
      NL0000020007 | SENDING |        1 | f
      NL0000020008 | SENDING |        1 | f
  ```

- **Recent changes (deploys, config, migrations, dependencies, traffic):**

Nothing as of now.

- **Reproduction steps (smallest failing case):**

## Facts / evidence (each with source + time)

1.
2.

## Hypotheses (ranked)

| #   | I believe X because Y | Evidence for | Evidence against | Test cost |
| --- | --------------------- | ------------ | ---------------- | --------- |
|     |                       |              |                  |           |
|     |                       |              |                  |           |
|     |                       |              |                  |           |

## Discriminating tests (prediction written BEFORE running)

| Test | If H1 true, I expect | If H2 true, I expect | Result |
| ---- | -------------------- | -------------------- | ------ |
|      |                      |                      |        |
|      |                      |                      |        |

- **Root cause and confidence:**

- **Fix (smallest safe change):**

- **Verification (original repro, before/after):**

- **Regression tests added:**

- **Prevention (owner + measurable completion):**

- **Remaining risks / what I did not check:**

---

---
