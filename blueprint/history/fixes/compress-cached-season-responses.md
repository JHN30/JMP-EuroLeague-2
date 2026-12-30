# Fix: Compress cached season responses

**Type:** Fix
**Status:** verified
**Branch:** fix/compress-cached-season-responses

Batch 5 covers PERF-05 in the root `findings.md`. Start from local `live` with Batches 1 through 4.

## The problem

`backend/src/response-cache.ts` keeps the full JSON string and sends it unchanged even when the caller accepts gzip. Local Express cache hits with `Accept-Encoding: br, gzip` returned these sizes. The gzip column is a local Node level 6 estimate for the same bytes.

| GET under `/api/seasons/E2025` | Current bytes | Gzip bytes | Reduction |
| --- | ---: | ---: | ---: |
| `/shots?phase=RS` | 1,516,863 | 358,511 | 76% |
| `/season-stats?phase=RS&mode=perGame&limit=500` | 718,582 | 91,133 | 87% |

The goals are fewer retained cache bytes and smaller transfers from Express to gzip-capable callers. [Loading performance F-20](../history/fixes/loading-performance.md) recorded Cloudflare serving Brotli in production. Keep static assets, live streams and global middleware unchanged. These measurements make no prediction about browser speed or Neon transfer.

## The fix

- For cacheable 200 JSON of at least 16 KiB (UTF-8), try asynchronous `node:zlib` gzip once per cache fill. Retain only the smaller representation. Count its actual bytes against the existing 100 MiB and 1,000-entry caps. Keep small responses plain.
- Use one canonical key and one pending result across GET, HEAD and all encodings. Preserve query validation, Records aliases, absolute TTL and expiry order. Moving hits to the back would break the current expiry sweep. Leave LRU out of this batch.
- Select the encoding per request, including the first request and each waiter. Respect quality values and exclusions. Send stored gzip directly when preferred. Otherwise use the original bytes on a miss or asynchronously decompress a gzip hit for identity. Never retain a second plain copy or repeat a database read for a different encoding.
- Merge `Accept-Encoding` into `Vary` alongside `Origin`. Set `Content-Encoding: gzip` only for gzip and match the length to the selected bytes. Preserve JSON content type, browser cache policy, `X-Cache`, and Express's existing ETag and 304 behavior. Local conditional GET already returns 304.
- On compression failure, serve plain JSON when acceptable. Release waiters on failure or disconnect. Preserve the current handling of non-200 responses. Never cache an error or send a coding the caller refused.

## Build steps

- [x] Update storage and delivery in `backend/src/response-cache.ts`. *Done when:* a mixed cold burst runs the route and gzip once, gzip hits reuse the stored bytes, and identity callers receive byte-identical JSON.
- [x] Extend `frontend/e2e/api-response-cache.spec.js` and record before/after measurements. *Done when:* the checks below pass and each large sample uses at least 60% fewer bytes on the wire with gzip and in the retained body.
- [x] Repair F-39: a failed gzip counts for the whole fill. *Done when:* a forced failure with several gzip-only callers calls gzip once, later hits do not retry, and the next fill recovers.
- [x] Repair F-40: test cold fills without a warm cache. *Done when:* `frontend/e2e/response-cache-fill.spec.js` requires one MISS, one route run and one gzip for a held burst started by gzip and by identity.

## Verify

1. Confirm `/api/health` reports `"target":"local"` before probing or running tests. Use Node HTTP for raw bytes because browser clients can decode automatically. Record wire bytes, retained body bytes, cold MISS time and median warm HIT time for both samples and encodings. Report the cost of identity hits and cold compression.
2. Start cold in each request order. Mix concurrent gzip and identity requests, then repeat warm. Gunzip and compare bytes with identity. Check absent `Accept-Encoding`, `gzip;q=0`, explicit identity preference, and a small response such as `/teams`. Verify `Vary`, lengths, bodyless HEAD, and bodyless 304 on matching `If-None-Match` for each encoding.
3. Check expiry, byte accounting on eviction, failed compression and a disconnected first caller with a waiter. Use a focused local probe if needed. Confirm no stuck requests or cached errors.
4. Run `npm run build` at the root. From `frontend/` run `npx playwright test response-cache-fill.spec.js api-response-cache.spec.js api-security-headers.spec.js records-api.spec.js` against the local database.

## Results

Measured on 2026-12-30 with a separate backend on the local database, medians (cold: 5 fresh servers before, 3 after; warm: 40 hits per server). Gzip hits retain exactly the bytes they send.

| Sample | Accept-Encoding | Wire bytes | Retained bytes | Cold MISS ms | Warm HIT ms |
| --- | --- | ---: | ---: | ---: | ---: |
| `/shots` | `br, gzip` | 1,516,863 → 358,511 | 1,516,863 → 358,511 | 217 → 307 | 4.3 → 1.9 |
| `/shots` | `identity` | 1,516,863 (same) | as above | 214 → 285 | 4.3 → 13.7 |
| `/season-stats` | `br, gzip` | 718,582 → 91,133 | 718,582 → 91,133 | 123 → 160 | 2.1 → 1.0 |
| `/season-stats` | `identity` | 718,582 (same) | as above | 120 → 182 | 2.1 → 6.3 |

Timed alone, gzip takes about 50 ms for `/shots` and 9 ms for `/season-stats`; the rest of the cold difference is not explained by it. Gunzip takes about 7 ms and 3 ms.

A caller that refuses both gzip and plain JSON gets an empty 406. A focused local probe with fake routes covered expiry, eviction accounting, failed compression, uncached errors and a first caller that disconnects before or during compression.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":5556,"specSha256":"470326d421aa23da9311d0cf768f9e83cf28c4ecf42de8b981dceb29db513fbb","branch":"refs/heads/fix/compress-cached-season-responses","head":"1a5587f5797b4107459338efa0d44f4fe24c49c1","baseRef":"refs/heads/live","baseCommit":"1a5587f5797b4107459338efa0d44f4fe24c49c1","sourceTree":"4b021c7488f3f133dc63c1e87b1abdac52d8dac7","absentOptional":[]} -->

## Findings

### compress-cached-season-responses/F-39 [P2] closed - A failed gzip fill retries compression for every gzip-only waiter

**File:** backend/src/response-cache.ts:89-117
**Found:** 2026-12-30 by /audit (scope: current, lens: performance)
**Why it matters:** A failed gzip attempt and a small plain response both produce a null gzip field. Each caller refusing identity then starts its own compression. In an isolated Express probe with forced gzip failure, one large response with five gzip-only waiters ran the route once but called gzip six times. A later gzip-only hit made a seventh attempt. The requests settled correctly, but the failing path multiplies work when the compressor is already failing.
**Suggested fix:** Distinguish a failed fill from a skipped or non-beneficial compression. Share the failed outcome with waiters, return plain JSON where accepted and 406 where no representation is available. Allow recovery on a later fill. Keep the gzip-only path for small responses. Verify the call count with a forced failure and mixed callers.
**Resolution:** Repaired and re-reviewed on 2026-12-30. The stored answer and pending result both carry `gzipFailed`. The audit repeated the original forced failure with five gzip-only waiters. One route execution and one gzip attempt served the whole burst. Plain-capable callers received 200, gzip-only callers received 406, and a later gzip-only hit returned an empty 406 without another attempt. After simulated expiry the next fill returned valid gzip with exactly one new attempt. The small-response and failure recovery tests passed.

### compress-cached-season-responses/F-40 [P3] closed - The mixed encoding test can pass without exercising a cold fill

**File:** frontend/e2e/api-response-cache.spec.js:147-159
**Found:** 2026-12-30 by /audit (scope: current, lens: tests)
**Why it matters:** The test draws from 400 limits and permits zero misses. With a warm key it only exercises hits. It also always submits gzip first. The audit's isolated cold runs passed in both orders, but the test cannot reliably detect a regression specific to identity starting a fill.
**Suggested fix:** Keep the existing wire checks. Use a fresh cache for each order in a focused middleware test or probe, hold the first route until waiters join, then require one MISS, one route call, one gzip operation and matching decoded bytes for all callers.
**Resolution:** Repaired and re-reviewed on 2026-12-30. frontend/e2e/response-cache-fill.spec.js:80-110 holds the first route until all callers have arrived and uses a distinct cold key for each request order. Both gzip-first and identity-first runs required one MISS, four HITs, one route execution, one gzip attempt and matching decoded bytes. All 37 targeted tests passed. Repeating the four isolated tests twice with one worker passed all eight runs. A separate audit probe confirmed both orders.
