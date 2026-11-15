# PortLedger Engineering — Reference Diagnosis & Solution Guide (`solution.md`)

> **CONFIDENTIAL — INTERVIEWER / POST-SUBMISSION REVIEW ONLY**
>
> Open this document only after completing your independent investigation, implementation, and regression test suite.

## 1. Executive Summary of Root Causes

The `freight-ledger-core` repository contains **three interconnected production defects** spanning **Express 5 request lifecycle & Zod input validation**, **composite keyset pagination in Prisma/PostgreSQL**, and **PostgreSQL transactional concurrency control**:

| Defect ID | Topic Area | Primary Files Involved | Summary of Underlying Root Cause | 
| ----- | ----- | ----- | ----- | 
| **Defect 1 (A & B)** | Express 5 Request Lifecycle & Input Validation | `src/middleware/validate-request.ts`, `src/schemas/voucher.schemas.ts` | **(1A)** In Express 5, `req.query` is a getter property on `IncomingMessage` that parses the raw query string on every access rather than a mutable plain object reference. Calling `Object.assign(req.query, parsedQuery)` mutates a transient object that is immediately discarded on the next `req.query` read, and throws a `TypeError` when Zod tries to overwrite omitted keys with `undefined` or when properties cannot be assigned. **(1B)** `z.coerce.boolean()` uses JavaScript's `Boolean(val)` constructor, which evaluates the non-empty string `"false"` to `true`. | 
| **Defect 2** | Composite Cursor Pagination | `src/repositories/voucher.repository.ts`, `src/utils/cursor.ts` | The feed orders by `[{ berthArrivalAt: 'desc' }, { id: 'asc' }]` (non-unique timestamp + unique tie-breaker UUID), where `berthArrivalAt` is non-unique across rows, yet `findMany` uses single-column Prisma `cursor: { id: filter.cursor.id }` or relies on Prisma's native cursor across mixed sort directions (`DESC` + `ASC`), causing PostgreSQL tuple comparison issues or incorrect row slicing when boundary timestamps collide. Worse, because Defect 1A prevented `limit` from being coerced to a `number`, `filter.limit + 1` performed string concatenation (`"2" + 1 === "21"`), causing Prisma to fetch `take: 21` (or fail type expectations). | 
| **Defect 3** | Prisma ORM & Database Concurrency Control | `src/services/settlement.service.ts` | `executeSettlementBatch` performs all validation reads (`carrierAccount.findUnique`, `waybillVoucher.findMany`, and credit ceiling calculation) **outside** the database transaction (and without row-level locking under `READ COMMITTED`), creating a classic Time-of-Check to Time-of-Use (TOCTOU) race condition when two settlement workers execute concurrently. | 

## 2. Detailed Root Cause Analysis & Fixes

### Defect 1: Express 5 `req.query` Getter Semantics & Zod Boolean Coercion

#### Why the Observed Symptoms Occurred

1. **Express 5 `req.query` Getter Behavior (`src/middleware/validate-request.ts`):**

   * In Express 4, `req.query` was populated once by query-parsing middleware as an ordinary mutable property on `req`.

   * In **Express 5**, `req.query` is defined as a **getter** on the request prototype (`Object.defineProperty(req, 'query', { get() { ... } })`) that re-parses the URL query string each time `req.query` is accessed.

   * In `src/middleware/validate-request.ts`:

     ```
     const parsedQuery = schemas.query.parse(req.query);
     Object.assign(req.query, parsedQuery);
     
     ```

     When `Object.assign(req.query, parsedQuery)` executes, `req.query` returns a freshly allocated object from the getter, mutates that temporary object, and discards it. When `controller.listVouchers` subsequently accesses `req.query`, the getter runs again and returns the **raw, unvalidated, uncoerced strings** (e.g. `{ includeDisputed: "false", carrierScac: "maeu", limit: "2" }`)—and any defaults (`limit: 10`, `includeDisputed: true`) are completely absent!

   * Even worse: when `filter.limit` arrives in `VoucherRepository.findFeedPage` as the string `"2"` instead of number `2`, `take: filter.limit + 1` evaluates `"2" + 1` as `"21"` (or `NaN`/type mismatch), and in `VoucherService.listVoucherFeed`, `records.length > query.limit` compares `8 > "2"`, while `items.slice(0, "2")` behavior and `pageInfo.limit` leak raw string types.

2. **Zod `z.coerce.boolean()` Trap (`src/schemas/voucher.schemas.ts`):**

   * In `voucherFeedQuerySchema`, `includeDisputed` and `expeditedOnly` are defined with `z.coerce.boolean()`.

   * In Zod, `z.coerce.boolean()` simply runs `Boolean(input)` under the hood. In JavaScript, `Boolean("false") === true` because `"false"` is a non-empty string!

   * Therefore, even after fixing `req.query` storage, passing `?includeDisputed=false` coerces `includeDisputed` to `true`, causing disputed vouchers to remain visible.

#### Production Fix

1. In `src/middleware/validate-request.ts`, either override the `query` property on the `req` instance using `Object.defineProperty(req, 'query', { value: parsedQuery, writable: true, enumerable: true, configurable: true })` (or attach validated data to a dedicated `req.validated` property read by controllers). Using `Object.defineProperty` on `req` preserves full compatibility with existing controllers reading `req.query`:

   ```
   if (schemas.query) {
     const parsedQuery = schemas.query.parse(req.query);
     Object.defineProperty(req, 'query', {
       value: parsedQuery,
       writable: true,
       enumerable: true,
       configurable: true
     });
   }
   
   ```

2. In `src/schemas/voucher.schemas.ts`, replace `z.coerce.boolean()` with an explicit query-string boolean parser that handles `"true"`, `"false"`, `"1"`, `"0"`, and boolean literals:

   ```
   const booleanQueryParam = (defaultValue: boolean) =>
     z
       .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
       .optional()
       .transform((val) => {
         if (val === undefined) return defaultValue;
         if (typeof val === 'boolean') return val;
         return val === 'true' || val === '1';
       });
   
   ```

### Defect 2: Deterministic Keyset Pagination Across Mixed Sort Directions (`berthArrivalAt DESC, id ASC`)

#### Why the Observed Symptoms Occurred

In `src/repositories/voucher.repository.ts`, `findFeedPage` orders records by:

```
orderBy: [
  { berthArrivalAt: 'desc' },
  { id: 'asc' }
]

```

And attempts to paginate using Prisma's built-in `cursor`:

```
...(filter.cursor
  ? {
      skip: 1,
      cursor: {
        id: filter.cursor.id
      }
    }
  : {})

```

When multiple rows share the exact same `berthArrivalAt` timestamp (such as `WB-2026-9002`, `WB-2026-9003`, `WB-2026-9004`, and `WB-2026-9005`, which all arrived at `2026-03-08T08:00:00.000Z`), Prisma's cursor generation with mixed sort directions (`berthArrivalAt DESC`, `id ASC`) or single-column cursor lookup fails to apply the strict lexicographical keyset predicate:

* We want strictly rows that come **after** `(cursorDate, cursorId)` in `(berthArrivalAt DESC, id ASC)` order.

* Mathematically, row `(berthArrivalAt, id)` comes after `(cursorDate, cursorId)` when:
  

  $$
  \text{berthArrivalAt} < \text{cursorDate} \quad \lor \quad (\text{berthArrivalAt} = \text{cursorDate} \land \text{id} > \text{cursorId})
  $$

#### Production Fix

In `src/repositories/voucher.repository.ts`, apply the explicit composite keyset filter in `where.AND` using both `cursor.berthArrivalAt` and `cursor.id` (which `encodeLedgerCursor` already encodes into the cursor token!), and remove the single-field Prisma `cursor`/`skip: 1` clause:

```
if (filter.cursor) {
  const cursorDate = new Date(filter.cursor.berthArrivalAt);
  where.AND = [
    {
      OR: [
        {
          berthArrivalAt: {
            lt: cursorDate
          }
        },
        {
          berthArrivalAt: cursorDate,
          id: {
            gt: filter.cursor.id
          }
        }
      ]
    }
  ];
}

```

This guarantees exact, index-backed `(berthArrivalAt, id)` keyset pagination with zero skipped or duplicated rows across identical berth timestamps.

### Defect 3: TOCTOU Race Condition in Settlement Batch Execution

#### Why the Observed Symptoms Occurred

In `src/services/settlement.service.ts`, `executeSettlementBatch` performs the following sequence:

1. Reads `carrierAccount` via `this.db.carrierAccount.findUnique(...)` **outside** the transaction.

2. Reads target `waybillVouchers` via `this.db.waybillVoucher.findMany(...)` **outside** the transaction.

3. Checks `voucher.status !== VoucherStatus.APPROVED` and `projectedSettledTotal > carrier.creditLimitCents` in memory using those stale reads.

4. Enters `this.db.$transaction(async (tx) => { ... })` and blindly inserts the `SettlementBatch`, runs `updateMany` on `waybillVoucher`, and increments `settledTotalCents`.

When two requests for `HLCU` arrive concurrently:

* Both read `carrier.settledTotalCents = 11000000` (`$110,000.00`) before either transaction commits.

* Worker 1 computes `11000000 + 2400000 = 13400000 <= 15000000` (passes check).

* Worker 2 computes `11000000 + 2500000 = 13500000 <= 15000000` (passes check).

* Both transactions commit, incrementing `settledTotalCents` twice to `15900000` (`$159,000.00`) and breaching the `$150,000.00` credit ceiling.

* Similarly, if two concurrent requests include the same `voucherId`, both see `status === 'APPROVED'` before the transaction and settle the same voucher twice.

#### Production Fix

Move the entire read-validate-write lifecycle **inside** `this.db.$transaction(async (tx) => { ... })` and acquire a pessimistic row lock (`SELECT ... FOR UPDATE`) on the `carrier_accounts` row (or use `Serializable` isolation / conditional atomic updates) so concurrent settlement batches for the same carrier serialize cleanly:

```
return this.db.$transaction(async (tx) => {
  // 1. Lock the carrier account row for the duration of the transaction
  const lockedCarriers = await tx.$queryRaw<
    Array<{
      id: string;
      scac_code: string;
      status: AccountStatus;
      credit_limit_cents: number;
      settled_total_cents: number;
    }>
  >`
    SELECT id, scac_code, status, credit_limit_cents, settled_total_cents
    FROM carrier_accounts
    WHERE scac_code = ${input.carrierScac}
    FOR UPDATE
  `;

  const carrierRow = lockedCarriers[0];
  if (!carrierRow) {
    throw new ResourceNotFoundError('CarrierAccount', input.carrierScac);
  }

  if (carrierRow.status !== AccountStatus.ACTIVE) {
    throw new LedgerStateConflictError(
      `Carrier account ${carrierRow.scac_code} is not eligible for settlement in status ${carrierRow.status}`,
      {
        scacCode: carrierRow.scac_code,
        accountStatus: carrierRow.status
      }
    );
  }

  const existingBatch = await tx.settlementBatch.findUnique({
    where: { batchReference: input.batchReference }
  });

  if (existingBatch) {
    throw new LedgerStateConflictError(
      `Settlement batch '${input.batchReference}' already exists`,
      {
        batchReference: input.batchReference,
        batchId: existingBatch.id
      }
    );
  }

  const uniqueVoucherIds = Array.from(new Set(input.voucherIds));

  // 2. Fetch vouchers inside the locked transaction (or lock them FOR UPDATE as well)
  const vouchers = await tx.waybillVoucher.findMany({
    where: { id: { in: uniqueVoucherIds } },
    orderBy: { berthArrivalAt: 'asc' }
  });

  if (vouchers.length !== uniqueVoucherIds.length) {
    const foundIds = new Set(vouchers.map((v) => v.id));
    const missingIds = uniqueVoucherIds.filter((id) => !foundIds.has(id));
    throw new ResourceNotFoundError('WaybillVoucher', missingIds.join(', '));
  }

  for (const voucher of vouchers) {
    if (voucher.carrierAccountId !== carrierRow.id) {
      throw new LedgerStateConflictError(
        `Voucher ${voucher.waybillNumber} does not belong to carrier ${carrierRow.scac_code}`,
        {
          waybillNumber: voucher.waybillNumber,
          voucherId: voucher.id,
          carrierScac: carrierRow.scac_code
        }
      );
    }

    if (voucher.status !== VoucherStatus.APPROVED) {
      throw new LedgerStateConflictError(
        `Voucher ${voucher.waybillNumber} is in status ${voucher.status} and cannot be settled`,
        {
          waybillNumber: voucher.waybillNumber,
          voucherId: voucher.id,
          status: voucher.status
        }
      );
    }

    if (voucher.disputeHoldReason !== null) {
      throw new LedgerStateConflictError(
        `Voucher ${voucher.waybillNumber} still carries an active dispute hold reason`,
        {
          waybillNumber: voucher.waybillNumber,
          voucherId: voucher.id,
          disputeHoldReason: voucher.disputeHoldReason
        }
      );
    }
  }

  const batchTotalCents = vouchers.reduce((sum, v) => sum + v.approvedCents, 0);
  const projectedSettledTotal = carrierRow.settled_total_cents + batchTotalCents;

  if (projectedSettledTotal > carrierRow.credit_limit_cents) {
    throw new CreditCeilingExceededError(
      carrierRow.scac_code,
      projectedSettledTotal,
      carrierRow.credit_limit_cents
    );
  }

  const now = new Date();

  const createdBatch = await tx.settlementBatch.create({
    data: {
      batchReference: input.batchReference,
      carrierAccountId: carrierRow.id,
      status: BatchStatus.COMPLETED,
      totalPayoutCents: batchTotalCents,
      voucherCount: vouchers.length,
      initiatedBy: input.initiatedBy,
      completedAt: now
    }
  });

  // 3. Guarded updateMany ensuring status is still APPROVED
  const updatedVouchers = await tx.waybillVoucher.updateMany({
    where: {
      id: { in: uniqueVoucherIds },
      status: VoucherStatus.APPROVED
    },
    data: {
      status: VoucherStatus.SETTLED,
      settledAt: now,
      settlementBatchId: createdBatch.id
    }
  });

  if (updatedVouchers.count !== uniqueVoucherIds.length) {
    throw new LedgerStateConflictError(
      'One or more vouchers changed state concurrently during settlement execution'
    );
  }

  await tx.carrierAccount.update({
    where: { id: carrierRow.id },
    data: {
      settledTotalCents: {
        increment: batchTotalCents
      }
    }
  });

  return tx.settlementBatch.findUniqueOrThrow({
    where: { id: createdBatch.id },
    include: {
      carrierAccount: true,
      vouchers: {
        orderBy: { waybillNumber: 'asc' }
      }
    }
  });
});

```

## 3. Recommended Regression Tests (`tests/ledger.integration.test.ts`)

Your regression test suite should verify all three scenarios:

1. **Query Coercion & Filtering Test:**

   * Request `GET /api/v1/ledger/vouchers?includeDisputed=false&carrierScac=maeu&limit=2`.

   * Assert `res.status === 200`, `res.body.data.length === 2`, `res.body.pageInfo.limit === 2`, `res.body.pageInfo.hasNextPage === true`, and verify that walking all pages for `carrierScac=maeu&includeDisputed=false` never returns `WB-2026-9003` (`DISPUTED`).

2. **Composite Keyset Pagination Across Identical Timestamps Test:**

   * Page through `GET /api/v1/ledger/vouchers?limit=2` using `nextCursor` until `hasNextPage === false`.

   * Collect all returned `waybillNumber` values across the 4 pages and assert that all 8 seeded vouchers are returned in exact `berthArrivalAt DESC, id ASC` order (`WB-2026-9001` through `WB-2026-9008`) with zero duplicates or omissions.

3. **Concurrent Settlement Credit Ceiling & Double-Settlement Test:**

   * Fire two concurrent `POST /api/v1/ledger/settlement-batches` requests via `Promise.all` for carrier `HLCU` (`BATCH-HLCU-01` with `WB-2026-9004` for `$24,000` and `BATCH-HLCU-02` with `WB-2026-9005` for `$25,000`).

   * Assert that exactly **one** request returns `201 Created` and the other returns `422 CREDIT_CEILING_EXCEEDED`.

   * Query ` prisma.carrierAccount.findUnique({ where: { scacCode: 'HLCU' } })` and verify `settledTotalCents` is either `13400000` or `13500000` (never `15900000`).

## 4. Self-Evaluation Rubric (100 Points Total)

| Dimension | Score (/10) | Criteria for 10/10 | 
| ----- | ----- | ----- | 
| **1. Repository Comprehension** | /10 | Traced request flow cleanly from `app.ts` → `validateRequest` → `VoucherController` → `VoucherService` / `SettlementService` → `VoucherRepository` / Prisma. | 
| **2. Reproduction** | /10 | Reproduced all 3 reported incidents via failing integration tests or HTTP requests before modifying application code. | 
| **3. Investigation Discipline** | /10 | Inspected runtime values of `req.query`, generated SQL/cursor behavior, and transaction boundaries rather than guessing. | 
| **4. Root Cause Identification** | /10 | Identified all three root causes: Express 5 `req.query` getter + `z.coerce.boolean()`, non-unique timestamp cursor pagination, and TOCTOU settlement race condition. | 
| **5. Technical Understanding** | /10 | Accurately explained why `Object.assign(req.query, ...)` fails in Express 5, why `Boolean("false")` is `true`, and why `READ COMMITTED` allows concurrent read-skew without `FOR UPDATE`. | 
| **6. Fix Quality** | /10 | Minimal, idiomatic changes in `validate-request.ts`, `voucher.schemas.ts`, `voucher.repository.ts`, and `settlement.service.ts` with zero contract breakage. | 
| **7. Regression Testing** | /10 | Added deterministic tests covering boolean/number query coercion, multi-page cursor traversal across identical timestamps, and `Promise.all` concurrent settlement batches. | 
| **8. Edge Cases** | /10 | Handled concurrent settlement of the *same* voucher ID (`updateMany` count check or voucher row lock) as well as credit ceiling exhaustion across different vouchers. | 
| **9. Engineering Judgement** | /10 | Avoided unnecessary architectural rewrites, preserved API envelopes and Prisma schema conventions. | 
| **10. Explanation Quality** | /10 | Clearly articulated the causal chain from code defect to production symptom and defended why each fix prevents recurrence. | 
