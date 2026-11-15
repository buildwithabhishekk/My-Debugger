# Freight Ledger Core (`freight-ledger-core`)

Internal backend service responsible for auditing ocean carrier waybill vouchers (linehaul, demurrage, detention, and port surcharges) and executing treasury settlement batches against carrier credit ceilings.

## Tech Stack

- **Runtime:** Node.js 22 LTS
- **Language:** TypeScript 5.7
- **Framework:** Express 5 (`^5.0.1`)
- **Database:** PostgreSQL 17 (Docker Compose)
- **ORM:** Prisma 6 (`^6.4.1`)
- **Validation:** Zod (`^3.24.2`)
- **Test Runner:** Vitest + Supertest

## Local Setup & Execution

### 1. Start PostgreSQL Container

```bash
docker compose up -d
```

Verify the container is healthy:

```bash
docker compose ps
```

### 2. Configure Environment

```bash
cp .env.example .env
```

### 3. Install Dependencies & Initialize Database

```bash
npm install
npm run db:generate
npm run db:migrate
npm run db:seed
```

### 4. Run the Application

Development server:

```bash
npm run dev
```

Production build:

```bash
npm run build
npm start
```

### 5. Run Tests

```bash
npm test
```

## API Endpoints

- `GET /healthz` — Service liveness probe.
- `GET /api/v1/ledger/vouchers` — Cursor-paginated waybill voucher audit feed (`limit`, `cursor`, `carrierScac`, `status`, `includeDisputed`, `expeditedOnly`).
- `GET /api/v1/ledger/vouchers/:voucherId` — Retrieve full voucher details including charge line items and settlement batch metadata.
- `PATCH /api/v1/ledger/vouchers/:voucherId/audit` — Record an audit decision (`APPROVE`, `DISPUTE`, or `CLEAR_DISPUTE`) on a waybill voucher.
- `POST /api/v1/ledger/settlement-batches` — Create and execute an atomic settlement batch for one or more `APPROVED` vouchers belonging to an active carrier account.
