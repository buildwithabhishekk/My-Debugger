# Northline Tracking API

Shipment tracking and customer notification service for Northline Freight, a regional
courier. It records parcels, ingests hub scan events, and emails recipients when a parcel is
delivered or a delivery attempt fails.

Stack: TypeScript 5.9, Node.js 22, Express 5, Prisma 7 (PostgreSQL via `@prisma/adapter-pg`),
Zod 4, Vitest.

## Prerequisites

- Node.js 22.12 or newer
- Docker with Docker Compose

## Setup

```bash
cp .env.example .env
npm install                      # also runs `prisma generate`
docker compose up -d db          # PostgreSQL 17 on localhost:5432 (databases: northline, northline_test)
npm run db:migrate               # applies prisma/migrations
npm run db:seed                  # loads the deterministic demo data set (re-runnable, wipes tables first)
npm run dev                      # http://localhost:3000
```

Other scripts:

| Script | Purpose |
|---|---|
| `npm run build` | Compile to `dist/` |
| `npm start` | Run the compiled server (`dist/server.js`) |
| `npm run typecheck` | Type-check sources, tests and tooling |
| `npm test` | Run the Vitest suite against the `northline_test` database |

The test suite resets and migrates the `northline_test` database itself; the database
container only needs to be running.

### Running the API in a container

To run the service the way it runs in the deployed environment:

```bash
docker compose --profile app up --build -d
docker compose --profile app run --rm api npx prisma migrate deploy
docker compose --profile app run --rm -e DATABASE_URL=postgresql://northline:northline@db:5432/northline api npx tsx prisma/seed.ts
docker compose logs -f api
```

`docker compose stop api` sends SIGTERM to the process, as a rollout would. On Windows, running
the API through Docker is the simplest way to deliver SIGTERM; Ctrl+C (SIGINT) works when
running locally.

## Configuration

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `DATABASE_URL` | – | PostgreSQL connection string |
| `SHUTDOWN_TIMEOUT_MS` | `10000` | Hard limit for graceful shutdown before the process force-exits |
| `NOTIFICATION_POLL_MS` | `2000` | How often the notification worker looks for pending jobs |
| `NOTIFICATION_BATCH_SIZE` | `10` | Max notifications claimed per poll |
| `NOTIFICATION_MAX_ATTEMPTS` | `3` | Delivery attempts before a notification is marked `FAILED` |
| `EMAIL_GATEWAY_LATENCY_MS` | `2500` | Latency of the simulated email gateway |

The email provider is replaced by a simulated gateway in this repository. It accepts every
message after `EMAIL_GATEWAY_LATENCY_MS` and writes a log line.

## API

All bodies are JSON. Errors use the envelope
`{ "error": { "code", "message", "details?", "requestId" } }`. Every response carries an
`x-request-id` header; a caller-supplied `x-request-id` (max 64 chars) is honoured.

| Method | Path | Description |
|---|---|---|
| `GET` | `/healthz` | Liveness probe |
| `GET` | `/v1/shipments` | List shipments, newest first. Query: `limit` (1–100, default 20), `cursor`, `status`, `serviceLevel` |
| `GET` | `/v1/shipments/summary` | Total shipments and counts per status |
| `POST` | `/v1/shipments` | Create a shipment |
| `POST` | `/v1/shipments/import` | Bulk-create up to 500 shipments (used by partner imports) |
| `GET` | `/v1/shipments/:trackingCode` | Shipment detail with scan history |
| `PATCH` | `/v1/shipments/:trackingCode` | Update `customerRef`, `recipientEmail`, `destinationHub`, `serviceLevel`, `signatureRequired` |
| `POST` | `/v1/shipments/:trackingCode/scans` | Record a hub scan |

List responses look like:

```json
{
  "data": [ { "trackingCode": "NL0000020010", "status": "EXCEPTION", "...": "..." } ],
  "page": { "hasMore": true, "nextCursor": "eyJjIjoi..." }
}
```

Pass `page.nextCursor` back as `?cursor=` to fetch the next page. `nextCursor` is `null` on the
last page.

Scan types: `PICKED_UP`, `ARRIVED_HUB`, `DEPARTED_HUB`, `OUT_FOR_DELIVERY`, `DELIVERED`,
`DELIVERY_FAILED`. `DELIVERED` and `DELIVERY_FAILED` scans queue a customer notification.
Delivered shipments accept no further scans or updates.

### Example requests

```bash
curl -s localhost:3000/v1/shipments?limit=20
curl -s localhost:3000/v1/shipments/NL0000020001
curl -s -X PATCH localhost:3000/v1/shipments/NL0000020001 \
  -H 'content-type: application/json' -d '{"destinationHub":"HYD-01"}'
curl -s -X POST localhost:3000/v1/shipments/NL0000020004/scans \
  -H 'content-type: application/json' -d '{"type":"DELIVERED","hubCode":"BLR-01"}'
```

## Notification worker

`src/modules/notifications/notification.worker.ts` runs inside the API process. Every poll it
claims `PENDING` jobs (`PENDING` → `SENDING`), sends them through the email gateway, and marks
them `SENT`. A failed send returns the job to `PENDING` until `NOTIFICATION_MAX_ATTEMPTS` is
reached, after which it becomes `FAILED`.

## Seed data

`npm run db:seed` loads 100 shipments:

- `NL0000010001`–`NL0000010090`: partner-imported shipments (`PARTNER-*` customer refs), loaded in three import batches
- `NL0000020001`–`NL0000020010`: front-desk shipments in assorted states (two in transit, six out for delivery, one created, one exception)

## Layout

```
prisma/                    schema, migrations, seed
src/
  app.ts                   Express app factory
  server.ts                process bootstrap
  config/                  environment parsing
  lib/                     logger, prisma client, errors, cursor + tracking-code helpers
  lifecycle/               signal handling
  middleware/              request id, request log, validation, errors
  modules/
    shipments/             routes, controller, service, repository, schemas
    scans/                 scan ingestion
    notifications/         worker, repository, email gateway
tests/                     Vitest + Supertest suite
```
