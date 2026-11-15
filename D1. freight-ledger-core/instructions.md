# PortLedger Engineering — Senior Backend Debugging Assessment

**Repository:** `freight-ledger-core`  
**Time Allocation:** 90–120 Minutes  
**Environment:** Node.js 22 LTS, TypeScript 5.7, Express 5, Prisma 6, PostgreSQL 17, Zod, Vitest

## 1. Business Context

Welcome to **PortLedger**. Our platform automates maritime freight invoice auditing and carrier settlement payouts for global ocean freight forwarders.

Ocean carriers (Maersk `MAEU`, Hapag-Lloyd `HLCU`, Ocean Network Express `ONEY`) transmit electronic waybill vouchers containing base ocean linehaul charges alongside variable port surcharges (demurrage, chassis detention, port congestion, and bunker fuel adjustments).

The `freight-ledger-core` microservice powers two core operational workflows:

1. **Maritime Audit Desk Feed (`GET /api/v1/ledger/vouchers` & `PATCH /api/v1/ledger/vouchers/:voucherId/audit`):**
   Freight auditors filter and page through incoming waybill vouchers ordered by vessel berth arrival timestamp (`berthArrivalAt DESC, id ASC`), inspect charge line items, place dispute holds on unverified surcharges, or approve vouchers for disbursement.
2. **Treasury Settlement Execution (`POST /api/v1/ledger/settlement-batches`):**
   Once vouchers are marked `APPROVED` with no active dispute holds, treasury settlement workers group them into settlement batches and disburse funds—provided the carrier account is `ACTIVE` and the cumulative settled payout (`settledTotalCents + batchTotalCents`) does not exceed the carrier's credit ceiling (`creditLimitCents`).

## 2. User-Facing Bug Reports (Symptoms Observed in Production)

Following Tuesday's deployment of `v1.4.2`, three high-priority incident tickets were escalated by the Maritime Audit Desk and Treasury Operations teams. **No root causes have been identified yet—only the following end-user and operational symptoms:**

### Incident 1: Audit Queue Filters & Page Limits Ignored (`FL-418`)
**Reported by:** Maritime Audit Desk UI Team  
**Symptom:**
- When an auditor toggles **"Hide Disputed Vouchers"** in the dashboard, the web client sends `GET /api/v1/ledger/vouchers?includeDisputed=false&limit=2`.
- Despite `includeDisputed=false` being present in the query string, vouchers with `status: "DISPUTED"` (such as `WB-2026-9003`) are still returned in the response payload.
- When an auditor filters by lowercase carrier SCAC code (`?carrierScac=maeu`), the API returns an empty list (`[]`) instead of normalizing to `MAEU` as defined in the schema.
- Passing `?limit=2` returns all 8 seeded vouchers in a single response array (`data.length === 8`) with `hasNextPage: false`, rather than capping the page at 2 items.
- Furthermore, when passing an invalid query parameter (e.g. `?limit=-5` or `?status=INVALID_STATE`), the API returns `500 INTERNAL_SERVER_ERROR` instead of `400 PAYLOAD_VALIDATION_ERROR`.

### Incident 2: Missing & Inconsistent Vouchers Across Cursor Pages (`FL-419`)
**Reported by:** Partner EDI Integration Team  
**Symptom:**
- Multiple vessels frequently arrive at a port berth in the same automated hourly EDI window (for example, four seeded vouchers share `berthArrivalAt = 2026-03-08T08:00:00.000Z`).
- When iterating through `GET /api/v1/ledger/vouchers` page-by-page using `limit` and `pageInfo.nextCursor`, the feed either skips vouchers that share the same `berthArrivalAt` timestamp as the boundary item or returns records in an inconsistent sequence across page boundaries.

### Incident 3: Carrier Credit Ceiling Breached & Duplicate Batch Payouts Under Concurrent Requests (`FL-422`)
**Reported by:** Treasury Operations  
**Symptom:**
- Two treasury worker instances triggered `POST /api/v1/ledger/settlement-batches` within a few milliseconds of each other for carrier `HLCU` (Hapag-Lloyd, `creditLimitCents = 15000000` / `$150,000.00`, starting `settledTotalCents = 11000000` / `$110,000.00`):
  - Worker A submitted `BATCH-HLCU-01` for voucher `WB-2026-9004` (`approvedCents = 2400000` / `$24,000.00`).
  - Worker B simultaneously submitted `BATCH-HLCU-02` for voucher `WB-2026-9005` (`approvedCents = 2500000` / `$25,000.00`).
- Individually, either batch would fit within `HLCU`'s remaining `$40,000.00` credit headroom (`$110k + $24k = $134k <= $150k`, or `$110k + $25k = $135k <= $150k`), but combined they total `$159,000.00` (`15900000` cents), exceeding the `$150,000.00` ceiling by `$9,000.00`.
- Both HTTP requests returned `201 Created`, leaving `HLCU` with `settled_total_cents = 15900000` in PostgreSQL.
- In a separate retry incident, two workers concurrently submitted different batch references containing the **same** approved voucher ID, and both batches succeeded, double-counting the voucher's payout toward `settled_total_cents`.

## 3. Evidence & Operational Logs

### Evidence A — HTTP Request & Response (`GET /api/v1/ledger/vouchers`)

Request:
```http
GET /api/v1/ledger/vouchers?includeDisputed=false&limit=2 HTTP/1.1
Host: localhost:4020
Accept: application/json
x-request-id: req-audit-99210
```

Observed Response (`200 OK`):
```json
{
  "data": [
    {
      "id": "a0000000-0000-4000-8000-000000000001",
      "waybillNumber": "WB-2026-9001",
      "status": "APPROVED",
      "berthArrivalAt": "2026-03-10T14:00:00.000Z"
    },
    {
      "id": "a0000000-0000-4000-8000-000000000002",
      "waybillNumber": "WB-2026-9002",
      "status": "APPROVED",
      "berthArrivalAt": "2026-03-08T08:00:00.000Z"
    },
    {
      "id": "a0000000-0000-4000-8000-000000000003",
      "waybillNumber": "WB-2026-9003",
      "status": "DISPUTED",
      "berthArrivalAt": "2026-03-08T08:00:00.000Z"
    },
    {
      "id": "a0000000-0000-4000-8000-000000000004",
      "waybillNumber": "WB-2026-9004",
      "status": "APPROVED",
      "berthArrivalAt": "2026-03-08T08:00:00.000Z"
    }
  ],
  "pageInfo": {
    "limit": "2",
    "hasNextPage": false,
    "nextCursor": null
  },
  "requestId": "req-audit-99210"
}
```
*(All 8 rows are returned in `data`; truncated above for readability.)*

### Evidence B — PostgreSQL State After Concurrent Settlement Requests

```text
freight_ledger_db=# SELECT scac_code, credit_limit_cents, settled_total_cents
freight_ledger_db-# FROM carrier_accounts
freight_ledger_db-# WHERE scac_code = 'HLCU';
 scac_code | credit_limit_cents | settled_total_cents
-----------+--------------------+---------------------
 HLCU      |           15000000 |            15900000
(1 row)

freight_ledger_db=# SELECT batch_reference, status, total_payout_cents, voucher_count, completed_at
freight_ledger_db-# FROM settlement_batches
freight_ledger_db-# WHERE batch_reference LIKE 'BATCH-HLCU-%';
 batch_reference |  status   | total_payout_cents | voucher_count |       completed_at
-----------------+-----------+--------------------+---------------+---------------------------
 BATCH-HLCU-01   | COMPLETED |            2400000 |             1 | 2026-03-12 11:04:19.214+00
 BATCH-HLCU-02   | COMPLETED |            2500000 |             1 | 2026-03-12 11:04:19.216+00
(2 rows)
```

## 4. Environment Setup & Test Commands

### Step 1: Extract the Repository & Start PostgreSQL
```bash
unzip freight-ledger-core.zip
cd freight-ledger-core
docker compose up -d
```

### Step 2: Configure Environment & Initialize Database
```bash
cp .env.example .env
npm install
npm run db:generate
npm run db:migrate
npm run db:seed
```

### Step 3: Available Commands
| Command | Description |
| :--- | :--- |
| `npm test` | Runs the Vitest integration test suite once (`vitest run`) |
| `npm run test:watch` | Runs Vitest in interactive watch mode |
| `npm run dev` | Starts the Express 5 server in watch mode on port `4020` |
| `npm run build` | Compiles TypeScript (`tsc`) to `dist/` |
| `npm run db:seed` | Resets and re-seeds the PostgreSQL database with deterministic test data |

## 5. Acceptance Criteria & Constraints

### Acceptance Criteria
1. **Query Validation & Coercion (`GET /api/v1/ledger/vouchers`):**
   - Validated and coerced query parameters (`limit`, `includeDisputed`, `expeditedOnly`, `carrierScac`, `status`, `cursor`) must take effect downstream in controllers, services, and repositories.
   - Boolean query flags (`?includeDisputed=false`, `?expeditedOnly=false`) must accurately parse `"false"` / `"0"` to boolean `false` and `"true"` / `"1"` to boolean `true`.
   - Invalid query parameters, path parameters, or request bodies must consistently return `400 PAYLOAD_VALIDATION_ERROR`.
2. **Deterministic Cursor Pagination (`GET /api/v1/ledger/vouchers`):**
   - Paging across `GET /api/v1/ledger/vouchers` with any `limit` (`1..50`) and `cursor` must return every matching voucher exactly once in strict `(berthArrivalAt DESC, id ASC)` order, even when multiple vouchers share identical `berthArrivalAt` timestamps.
3. **Concurrency-Safe Settlement Execution (`POST /api/v1/ledger/settlement-batches`):**
   - Concurrent settlement batch requests for the same carrier or overlapping vouchers must be serialized or atomically guarded so that:
     - A carrier's `settledTotalCents` never exceeds `creditLimitCents` (returning `422 CREDIT_CEILING_EXCEEDED` for the conflicting batch).
     - No voucher can be settled more than once across concurrent batches (returning `409 LEDGER_STATE_CONFLICT` if a voucher is no longer in `APPROVED` status).
4. **Regression Test Suite:**
   - Add automated integration tests in `tests/ledger.integration.test.ts` reproducing and verifying all fixed behaviors, and ensure `npm test` passes cleanly.

### Constraints
- **Do NOT** downgrade Express (`^5.0.1`), Prisma (`^6.4.1`), or Zod (`^3.24.2`).
- **Do NOT** change endpoint paths, HTTP status codes, response envelope keys (`data`, `pageInfo`, `error`), or database table/column names in `prisma/schema.prisma`.
- **Do NOT** open `solution.md` until you have completed your investigation, implemented your fix, and written your regression tests.
