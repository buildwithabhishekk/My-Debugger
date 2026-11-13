# Northline Freight: tracking API handover

## Business context

Northline is a regional courier. This service records parcels, ingests hub scans and emails
recipients on delivery or a failed delivery attempt. You have inherited it from a team that has
moved on. It was released to production this week, and several reports have come in since.
They may or may not be related.

## Expected behaviour

- The API is documented in `README.md`.
- Lists are newest first and cursor-paginated.
- `PATCH` changes shipment details.
- A `DELIVERED` or `DELIVERY_FAILED` scan queues a notification. A background worker sends it and marks it `SENT`.
- The service is redeployed regularly with SIGTERM.

## Reports

### 1. Ops (dashboard export)

The nightly export pages through `GET /v1/shipments` with the default page size.

- It collected 60 shipments, but `/v1/shipments/summary` reports 100.
- The export script finished with `pages=4 collected=60 unique=60`.
- The few missing ones we spot-checked were all partner imports. Fetching them by tracking code works fine.

```
GET /v1/shipments/summary
{"total":100,"byStatus":[{"status":"OUT_FOR_DELIVERY","count":6},{"status":"IN_TRANSIT","count":2},{"status":"EXCEPTION","count":1},{"status":"CREATED","count":91}]}
```

### 2. Support (customer complaint)

Shipment `NL0000020001` is an overnight, signature-required parcel.

- Ops rerouted it with `PATCH /v1/shipments/NL0000020001` and body `{"destinationHub":"HYD-01"}`.
- The customer's tracking page now shows it as a standard shipment with no signature requirement.

```
GET before:  ..."destinationHub":"BLR-01","serviceLevel":"OVERNIGHT","signatureRequired":true,"status":"IN_TRANSIT"...
PATCH 200:   ..."destinationHub":"HYD-01","serviceLevel":"STANDARD","signatureRequired":false,"status":"IN_TRANSIT"...
```

### 3. SRE (post-rollout)

Two customers say they never got their delivery email after the last rollout, which was a
`docker compose stop api` and restart. Both notification rows are still `SENDING` 40 minutes
after the new container came up.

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

### 4. Partner integration team

`GET /v1/shipments?limit=500` returns a 400 and they would like that to work.

## Setup

```bash
cp .env.example .env
npm install
docker compose up -d db
npm run db:migrate && npm run db:seed
npm run dev          # http://localhost:3000
```

- Tests: `npm test` (22 tests, all passing today) and `npm run typecheck`.
- SIGTERM: `docker compose --profile app up --build -d`, then `docker compose stop api`. Ctrl+C (SIGINT) also works locally.
- Endpoints, configuration and seed data layout are in `README.md`.

## Acceptance criteria

- Walking `GET /v1/shipments` with any `limit` from 1 to 100 returns every shipment exactly once, newest first. The last page has `hasMore: false` and `nextCursor: null`, and the total equals `/summary`.
- A `PATCH` changes only the fields present in the request body. Create-time defaults still apply on `POST`.
- After SIGTERM or SIGINT while notifications are being sent, the process exits with code 0 within `SHUTDOWN_TIMEOUT_MS`. No notification is left in `SENDING`: each is either `SENT` or back in `PENDING`.
- Existing API contracts stay unchanged: the `limit` range, the error envelope, status codes and response shapes.
- The existing 22 tests still pass.

## Constraints

- Keep the smallest appropriate change. Do not rewrite modules.
- No new runtime dependencies.
- Do not edit existing migrations. A new migration is allowed if you can justify it.
- Do not change the `limit` maximum of 100.

## Deliverables

1. Your reproduction steps and evidence.
2. Root-cause explanations.
3. The diff.
4. Regression tests that fail before your fix.
5. Why each fix is correct.

Time box: about two hours.
