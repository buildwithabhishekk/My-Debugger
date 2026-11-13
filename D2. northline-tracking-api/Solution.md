# Solution and evaluation key (SPOILERS)

Do not open this until you have submitted your own investigation. It sits outside the repo ZIP on purpose.

The repo contains three independent defects. Report 4 (`limit=500` returns 400) is **not** a defect: the README documents `limit` as 1 to 100 and the acceptance criteria say not to change it.

---

## Defect 1: cursor pagination skips rows that share a `createdAt` (Pagination)

**Where:** `src/modules/shipments/shipment.repository.ts`, `list()`.

**Root cause.** The query orders by `[createdAt desc, id desc]`, a proper compound key. The cursor carries both values (`{c, i}` in `src/lib/cursor.ts`). The `where` clause only uses the first half:

```ts
...(cursor ? { createdAt: { lt: cursor.createdAt } } : {}),
```

With a strict `<` on `createdAt` alone, every row that has the same `createdAt` as the last row of the previous page is skipped. Rows sharing a timestamp are common here because `createMany` (partner import) and the seed give a whole batch one timestamp.

**Why the symptoms occurred.**
- The seed has three batches of 30 rows with identical `createdAt`.
- With `limit=20` the page boundary falls inside a batch, and the remaining 10 rows of that batch are never returned.
- Result: 20 + 20 + 20 = 60 rows over 4 pages, instead of 100.
- `limit=100` hides the bug on this data set, because everything fits on the first page.

**Hypotheses that are wrong.**
- The `take: limit + 1` / `hasMore` logic is correct.
- Cursor encoding is fine. The column is `timestamp(3)` and ISO strings round-trip at millisecond precision.
- The `[createdAt, id]` index and the `orderBy` are correct.
- Duplicates are not the issue. The symptom is missing rows.

**Evidence that should have led you there.**
- `SELECT "createdAt", count(*) FROM "Shipment" GROUP BY 1 ORDER BY 1 DESC` shows three timestamps with 30 rows each.
- Missing rows are all `PARTNER-*`.
- A walk with `limit=1` or `limit=7` is also incomplete, while `limit=100` is complete.

**Minimal fix.**
```diff
-        ...(cursor ? { createdAt: { lt: cursor.createdAt } } : {}),
+        ...(cursor
+          ? {
+              OR: [
+                { createdAt: { lt: cursor.createdAt } },
+                { createdAt: cursor.createdAt, id: { lt: cursor.id } },
+              ],
+            }
+          : {}),
```
With the existing `@@index([createdAt, id])` this stays index friendly. No API or response change.

**Regression test.** Insert 5 shipments with an identical `createdAt` and walk with `limit=2`. Assert 5 unique tracking codes in a stable order. Better still, walk every limit from 1 to 7. The existing pagination test passes on the buggy code because it uses distinct timestamps.

---

## Defect 2: `.partial()` on a schema with `.default()` fields (Input validation)

**Where:** `src/modules/shipments/shipment.schemas.ts`.

```ts
export const updateShipmentSchema = shipmentFields
  .omit({ originHub: true, weightGrams: true })
  .partial();
```

**Root cause.** `shipmentFields` has `serviceLevel: z.enum(...).default('STANDARD')` and `signatureRequired: z.boolean().default(false)`. In **Zod 4**, `.partial()` wraps each field in an optional, and defaults inside an optional are applied when the key is absent (this differs from Zod 3, where an absent key stayed `undefined`). So:

```
updateShipmentSchema.parse({ destinationHub: 'HYD-01' })
// { destinationHub: 'HYD-01', serviceLevel: 'STANDARD', signatureRequired: false }
```

The service passes the parsed object straight to `prisma.shipment.update({ data })`, so both fields are overwritten on every PATCH.

**Why the symptoms occurred.** An ops reroute with only `destinationHub` silently downgrades the service level and drops the signature requirement. The PATCH response shows it, but nothing logs or errors.

**Hypotheses that are wrong.**
- Prisma `@default` does not apply on `update`.
- Prisma ignores `undefined` fields in `data`, so this is not an "undefined overwrites" problem. The values are really `'STANDARD'` and `false`.
- The validation middleware stores the parsed output in `res.locals.input`, and that is the correct place to read it.
- Create is correct. Defaults are meant to apply there.

**Evidence that should have led you there.**
- The PATCH request body has one field, while the response changes three.
- `console.log` or a unit test of `updateShipmentSchema.parse({destinationHub:'HYD-01'})` shows extra keys appearing out of nowhere.

**Minimal fix.** Keep the defaults on the create path only. For example, define the update fields without defaults:

```diff
-export const updateShipmentSchema = shipmentFields
-  .omit({ originHub: true, weightGrams: true })
-  .partial();
+export const updateShipmentSchema = z
+  .object({
+    customerRef: z.string().trim().min(1).max(64),
+    recipientEmail: z.email(),
+    destinationHub: hubCode,
+    serviceLevel: z.enum(SERVICE_LEVELS),
+    signatureRequired: z.boolean(),
+  })
+  .partial();
```

An alternative that avoids duplicating field definitions is to split `shipmentFields` into default-free base fields and add the defaults in the create schema only.

**Regression test.** Insert a shipment with `serviceLevel: 'OVERNIGHT'` and `signatureRequired: true`, `PATCH` only `destinationHub`, then assert both are unchanged. Optionally add a schema-level test that the parsed output contains only the supplied keys. The existing PATCH test only asserts `destinationHub` and `customerRef`, which is why it passed.

---

## Defect 3: shutdown does not drain the notification worker (Graceful shutdown)

**Where:** `src/modules/notifications/notification.worker.ts` (`stop()`), used by `src/lifecycle/shutdown.ts`.

**Root cause.**
- `stop()` is `async`, so the shutdown sequence `await`s it and logs "notification worker stopped". But it only clears the interval and sets a flag.
- Ticks are started with `setInterval(() => { void this.tick(); }, ...)`, so in-flight work is not tracked anywhere.
- `registerShutdown` then calls `$disconnect()` and `process.exit(0)`, which kills the process while the gateway call is still pending.
- `claimPending` already moved the row `PENDING` → `SENDING`, and only `PENDING` rows are ever claimed. A killed job is therefore stranded forever.

**Why the symptoms occurred.**
- Logs show `dispatch started` with no matching `dispatched`, and a clean "shutdown complete" with exit code 0.
- Rows stay `SENDING` with `attempts=1`.
- Customers never get the email.

**Hypotheses that are wrong.**
- Signal handling is fine: the handlers are registered and the Dockerfile uses exec-form `CMD`, so Node is PID 1 and receives SIGTERM.
- `server.close()` order is fine. Node 22 closes idle keep-alive connections, and the HTTP server closed immediately in the logs.
- Prisma does not throw "connection closed" here. The process is simply exited first.
- The force-exit timer is not involved. Shutdown finished in about 3 ms.

**Evidence that should have led you there.**
- Start/finish log asymmetry for the in-flight jobs.
- Stale `SENDING` rows plus the claim query's `WHERE "status" = 'PENDING'`.
- Reproducing with `EMAIL_GATEWAY_LATENCY_MS=3000` and sending SIGTERM within the 3 s window.

**Minimal fix.** Track in-flight ticks and have `stop()` await them (bounded by the existing `SHUTDOWN_TIMEOUT_MS` force-exit):

```diff
   private stopping = false;
+  private inflight = new Set<Promise<unknown>>();
 ...
-    this.timer = setInterval(() => {
-      void this.tick();
-    }, this.options.pollMs);
+    this.timer = setInterval(() => {
+      const run = this.tick();
+      this.inflight.add(run);
+      void run.finally(() => this.inflight.delete(run));
+    }, this.options.pollMs);
 ...
     if (this.timer) {
       clearInterval(this.timer);
       this.timer = null;
     }
+    await Promise.allSettled([...this.inflight]);
```

I verified this fix in a scratch copy: both in-flight jobs ended `SENT`, the process exited cleanly and the logs showed the dispatches finishing before "notification worker stopped".

**Acceptable extra hardening (not required).** Reclaim stale `SENDING` rows via a lease timeout so that a hard kill (SIGKILL, OOM) is also recoverable. Any such reclaim must account for the at-least-once duplicate-send risk, and a good answer will say so.

**Regression test.**
1. Use a gateway stub whose `send()` returns a promise you control.
2. Create a `PENDING` job, `start()` the worker with a short `pollMs`, and wait until `send` has been called.
3. Call `const stopped = worker.stop()` and assert it has **not** resolved.
4. Resolve the gateway promise, then `await stopped` and assert the job is `SENT`.

On the buggy code `stop()` resolves immediately, so the test fails. A process-level test that spawns the server, delivers SIGTERM mid-dispatch and asserts no `SENDING` rows is a stronger option.

---

## Why the existing tests are green

- Pagination test: distinct `createdAt` values.
- PATCH test: only asserts the patched field and an untouched `customerRef`.
- Worker tests: call `tick()` directly and never exercise `start()` / `stop()`.

## Scoring notes

| Signal | What strong work looks like |
|---|---|
| Reproduction | Walks all pages and compares against `/summary`. Diffs a PATCH request body against its response. Triggers SIGTERM inside the gateway latency window. |
| Investigation | Checks `createdAt` collisions in SQL and runs the Zod schema in isolation. Reads the worker's claim query and the shutdown order. |
| Root cause | Names the tie-break missing from `where` (not `orderBy`), Zod 4 default-in-optional behaviour, and the un-awaited in-flight work. |
| Fix quality | Small, targeted diffs. No changes to the `limit` maximum, the response envelopes or the claim query. |
| Regression tests | Each one fails on the original code. |
| Judgement | Treats Report 4 as by-design and says why. |

Common weak answers: raising or removing the `limit` maximum, adding `.strict()` or `.required()` to the PATCH schema, deleting the defaults from the create path, adding `setTimeout` sleeps before `process.exit`, or marking every `SENDING` row `PENDING` on boot without discussing duplicate sends.
