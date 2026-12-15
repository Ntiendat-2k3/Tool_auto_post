# Kho Nội dung nâng cao, Kho Link & Spintax mở rộng (Đợt 1) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mở rộng module `pools`, `spintax`, `inbox`, `composer` và giao diện `Kho nội dung` với kho `random`/`sequential` (Khớp STT), import `.txt`/`.csv`, gắn `Link Pool`, quy tắc định dạng link theo domain, gán `contentMode` hàng loạt cho Page/Nhóm và Spintax mở rộng (`[r0..r8]`, `[n]`, `[w]`, `[d]`, `[t]`, `{caption}`, `{link}`).

**Architecture:** Toàn bộ logic tính toán thuần (spintax, tách block dòng trắng, parser `.txt`/`.csv`, tái tạo link theo domain, trích STT từ tên tệp, chèn link trước hashtag) nằm trong `packages/shared` để cả `server` và `web` dùng chung. Phía `apps/server` mở rộng 3 bảng Drizzle (`content_pools`, `pool_items`, `pool_assignments`) tương thích ngược dữ liệu v1, lưu `linkFormatRules` trong `settings` (key-value), và cập nhật `pools`, `inbox`, `posts`, `targets` theo khuôn `routes → service → repository`.

**Tech Stack:** TypeScript 7, Zod, Drizzle ORM + Postgres 17, Hono, React 19 + Ant Design + TanStack Query, Vitest, Biome.

**Spec:** `docs/superpowers/specs/2026-12-15-kho-noi-dung-link-spintax-design.md`

## Global Constraints
- Mọi tính toán ngày/giờ cho `[d]` và `[t]` dùng múi giờ `Asia/Ho_Chi_Minh`.
- Các hàm thuần trong `packages/shared` không truy cập DB hay biến môi trường.
- Tương thích ngược dữ liệu v1: mọi kho cũ có `strategy = 'random'`, mọi `pool_items` cũ có `seq = null`, mọi `pool_assignments` v1 có `kind = 'caption' AND pool_id IS NOT NULL` được backfill `mode = 'random'`.
- Không cho phép trùng `seq` trong cùng một kho khi `seq IS NOT NULL` (`UNIQUE (pool_id, seq) WHERE seq IS NOT NULL`).
- Chế độ `sequential` không khớp được STT hoặc tệp thiếu số đầu → chuyển file vào `_bo_qua` và ghi `inbox_recent`, không fallback sang câu khác.
- Không chép code hay asset từ `_reference/`.
- Mọi task kết thúc với unit/DB/UI test pass, không để lại lỗi `pnpm lint` (`biome check .`) hay `pnpm typecheck`.

## Review Focus
- **Import `.csv` có dấu phẩy/xuống dòng trong dấu ngoặc kép và BOM UTF-8 từ Excel:** `parseSequentialImport` phải bóc BOM, parse chuẩn CSV quoted fields và báo lỗi `400` nêu rõ số dòng nếu thiếu STT nguyên dương `>= 1`. *(Kiểm bằng test ở Task 2)*
- **Tên tệp có subdomain, hashtag cuối và placeholder `{link}`:** `restoreLinksInText` khớp cả subdomain khi bật `includeSubdomains`, còn `composeCaptionWithLink` chèn link trước cụm `#hashtag` cuối bài và thay `{link}` tại chỗ không chèn lặp. *(Kiểm bằng test ở Task 3)*
- **Kho rỗng hoặc thiếu `seq` trong `inbox`:** `sequential` thiếu số/thiếu `seq` → `_bo_qua` + `inbox_recent`; `random` rỗng → fallback tên tệp; `Link Pool` rỗng → đăng caption không link kèm ghi chú ở `inbox_recent`. *(Kiểm bằng test ở Task 7)*
- **`{caption}` và `{link}` trong comment:** `{caption}` lấy phần chữ gốc **trước khi nối link** và bỏ hết `#hashtag`; `{link}` ưu tiên `Comment Pool.linkedLinkPoolId` rồi fallback kho `link` của Page/Nhóm và **chỉ tăng `usedRound`** khi comment thực sự chứa `{link}`. *(Kiểm bằng test ở Task 1 & Task 7)*
- **Xoá `Link Pool` đang được gắn hoặc chọn "Dùng chung với nhóm trang":** xoá `Link Pool` tự đặt `NULL` ở `linked_link_pool_id` và `pool_assignments.link_pool_id`; chọn kế thừa nhóm trên Page phải `DELETE` dòng `pool_assignments` của Page. *(Kiểm bằng DB test ở Task 4 & Task 5)*

---

### Task 1: Spintax mở rộng trong `packages/shared`

**Files:**
- Create: `packages/shared/src/spintax/emoji-sets.ts`
- Modify: `packages/shared/src/spintax/render-spintax.ts:1-59`
- Modify: `packages/shared/src/spintax/render-spintax.test.ts`

**Interfaces:**
- Consumes: `renderSpintax(text: string, rng?: () => number)` hiện có.
- Produces:
  - `EMOJI_SETS: Record<'r0'|'r1'|'r2'|'r3'|'r4'|'r5'|'r6'|'r7'|'r8', readonly string[]>`
  - `SpintaxContext = { now?: Date; caption?: string; link?: string }`
  - `stripHashtags(text: string): string`
  - `renderSpintax(text: string, rng?: () => number, context?: SpintaxContext): string`

- [ ] **Step 1: Write the failing test**

Trong `packages/shared/src/spintax/render-spintax.test.ts`, thêm các test:

```ts
it('thay [r], [r0..r8], [n], [w], [d], [t] theo rng và Asia/Ho_Chi_Minh', () => {
  const fixed = new Date('2026-08-27T02:05:03.000Z') // 09:05:03 +07:00
  const out = renderSpintax('[n][w] [d] [t] [r1] [r]', () => 0, { now: fixed })
  expect(out).toMatch(/^0a 27\/08\/2026 09:05:03 .+ .+$/)
  expect(EMOJI_SETS.r1).toContain(out.split(' ')[3])
})

it('thay {caption} (bỏ hashtag) và {link}, giữ nguyên \\[r] và [HD]', () => {
  const out = renderSpintax('\\[r] [HD] {caption} -> {link}', () => 0, {
    caption: 'Phim hay #phimhay #review',
    link: 'https://s.shopee.vn/abc',
  })
  expect(out).toBe('[r] [HD] Phim hay -> https://s.shopee.vn/abc')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run packages/shared/src/spintax/render-spintax.test.ts`
Expected: FAIL (thiếu `EMOJI_SETS` và tham số `context` chưa được xử lý).

- [ ] **Step 3: Implement `emoji-sets.ts` và mở rộng `render-spintax.ts`**

1. Tạo `packages/shared/src/spintax/emoji-sets.ts` xuất `EMOJI_SETS` gồm 9 mảng (`r0` trang trí, `r1` mặt cười, `r2` tim, `r3` tay, `r4` thiên nhiên, `r5` đồ ăn, `r6` thời tiết, `r7` động vật, `r8` đồ vật/nhấn mạnh, mỗi mảng tối thiểu 10 emoji) và `ALL_EMOJIS`.
2. Trong `render-spintax.ts`:
   - Thêm `stripHashtags(text: string): string` (xoá token `(^|\s)#[\p{L}\p{N}_]+` rồi chuẩn hoá khoảng trắng thừa, giữ xuống dòng giữa các đoạn).
   - Cập nhật `renderSpintax(text, rng = Math.random, context = {})`:
     - Khi gặp `\` + ký tự kế tiếp: ghi nguyên ký tự sau `\` (tránh biến `\[r]` thành emoji).
     - Sau/trong lượt phân giải `{...}`:
       - `{caption}` (không có `|`): nếu `context.caption !== undefined` thì thay bằng `stripHashtags(context.caption)`, ngược lại giữ nguyên `{caption}` (hoặc `''` nếu truyền rỗng).
       - `{link}` (không có `|`): nếu `context.link !== undefined` thì thay bằng `context.link`.
       - Nếu `{...}` không có `|` và không phải `caption`/`link` đã cung cấp trong `context` (hoặc có `|`): dùng logic `splitOptions` như cũ (chú ý `{foo}` có 1 nhánh sẽ trả `foo` như v1 nếu không phải `{caption}`/`{link}` có context).
     - Khi gặp `[...]`: chỉ thay đúng `[r]`, `[r0]`..`[r8]`, `[n]`, `[w]`, `[d]`, `[t]`; định dạng `[d]` là `DD/MM/YYYY` và `[t]` là `HH:mm:ss` theo `Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', ... })`; mọi `[HD]`, `[1080p]` giữ nguyên.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run packages/shared/src/spintax/render-spintax.test.ts`
Expected: PASS tất cả test cũ và mới.

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/spintax/emoji-sets.ts packages/shared/src/spintax/render-spintax.ts packages/shared/src/spintax/render-spintax.test.ts
git commit -m "feat(shared): extend spintax with emoji sets, dynamic tokens, caption and link placeholders"
```

---

### Task 2: Pure Pool Parsers (tách block dòng trắng, `.txt`/`.csv` STT, trích STT tên tệp)

**Files:**
- Create: `packages/shared/src/pools/pool-parsers.ts`
- Create: `packages/shared/src/pools/pool-parsers.test.ts`
- Modify: `packages/shared/src/index.ts`

**Interfaces:**
- Consumes: `@tap/shared` package barrel.
- Produces:
  - `SequentialItemInput = { seq: number; text: string }`
  - `SequentialParseResult = { ok: true; items: SequentialItemInput[] } | { ok: false; invalidLines: number[]; message: string }`
  - `parsePoolBlocks(rawText: string): string[]`
  - `parseSequentialImport(rawText: string, format: 'txt' | 'csv'): SequentialParseResult`
  - `extractSeqFromFilename(filename: string): number | null`

- [ ] **Step 1: Write the failing test**

Tạo `packages/shared/src/pools/pool-parsers.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import {
  extractSeqFromFilename,
  parsePoolBlocks,
  parseSequentialImport,
} from './pool-parsers'

describe('parsePoolBlocks', () => {
  it('tách theo 1 dòng trắng, giữ xuống dòng đơn bên trong block', () => {
    expect(parsePoolBlocks('A1\nA2\n\n  \nB1\r\n\r\nC1')).toEqual(['A1\nA2', 'B1', 'C1'])
  })
})

describe('parseSequentialImport', () => {
  it('parse .txt tiền tố N. giữ nhiều dòng', () => {
    const res = parseSequentialImport('1. Dòng 1\nDòng 2\n\n7. Bài số 7', 'txt')
    expect(res).toEqual({
      ok: true,
      items: [
        { seq: 1, text: 'Dòng 1\nDòng 2' },
        { seq: 7, text: 'Bài số 7' },
      ],
    })
  })

  it('parse .csv có BOM, dấu phẩy và xuống dòng trong ngoặc kép', () => {
    const csv = '\uFEFFSTT,NoiDung\n1,"Xin chào, cả nhà\nDòng 2"\n2,Đơn giản'
    const res = parseSequentialImport(csv, 'csv')
    expect(res).toEqual({
      ok: true,
      items: [
        { seq: 1, text: 'Xin chào, cả nhà\nDòng 2' },
        { seq: 2, text: 'Đơn giản' },
      ],
    })
  })

  it('trả lỗi kèm số dòng/block khi thiếu STT nguyên dương', () => {
    const res = parseSequentialImport('1. Hợp lệ\n\nKhông có số', 'txt')
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.invalidLines).toEqual([2])
  })
})

describe('extractSeqFromFilename', () => {
  it('lấy số nguyên dương đầu tên tệp (bỏ thư mục)', () => {
    expect(extractSeqFromFilename('C:/inbox/07_phim-hay.mp4')).toBe(7)
    expect(extractSeqFromFilename('12-clip.mov')).toBe(12)
    expect(extractSeqFromFilename('0_khong-hop-le.mp4')).toBeNull()
    expect(extractSeqFromFilename('phim-hay.mp4')).toBeNull()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run packages/shared/src/pools/pool-parsers.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `pool-parsers.ts` và export từ `packages/shared/src/index.ts`**

- `parsePoolBlocks`: tách bằng `/\r?\n[ \t]*\r?\n/`, trim từng phần, bỏ chuỗi rỗng.
- `parseSequentialImport`:
  - Bỏ BOM `\uFEFF`.
  - `'txt'`: tách bằng `parsePoolBlocks`, match `/^(\d+)\.\s*([\s\S]*)$/`. Kiểm tra `seq >= 1` và `text.trim() !== ''`; gom index block lỗi (1-based) vào `invalidLines`.
  - `'csv'`: viết state-machine parser RFC-4180 đọc các dòng `string[][]` (hỗ trợ `""` escape và `\n` bên trong `"..."`). Nếu dòng đầu có cột 0 không phải `/^\d+$/` và giống header (`stt`, `no`, `id`, `#`...), bỏ qua dòng header; các dòng sau yêu cầu cột 0 là số nguyên dương `>= 1` và cột 1 trim khác rỗng, sai thì ghi số dòng (1-based) vào `invalidLines`. Nếu có `invalidLines.length > 0` trả `{ ok: false, invalidLines, message: ... }`.
- `extractSeqFromFilename`: lấy phần tên file cuối (`split(/[/\\]/).pop()`), match `/^0*([1-9]\d*)(?:[^0-9]|$)/` -> `Number(m[1])` hoặc `null`.
- Export tất cả từ `packages/shared/src/index.ts`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run packages/shared/src/pools/pool-parsers.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/pools/pool-parsers.ts packages/shared/src/pools/pool-parsers.test.ts packages/shared/src/index.ts
git commit -m "feat(shared): add blank-line block parser, sequential txt/csv importer, and filename seq extractor"
```

---

### Task 3: Pure Link Helpers & Shared Schemas (`pool.schema.ts` + `link-format.ts`)

**Files:**
- Create: `packages/shared/src/pools/link-format.ts`
- Create: `packages/shared/src/pools/link-format.test.ts`
- Modify: `packages/shared/src/pools/pool.schema.ts:1-27`
- Modify: `packages/shared/src/index.ts`

**Interfaces:**
- Produces in `pool.schema.ts`:
  - `POOL_STRATEGIES = ['random', 'sequential'] as const`
  - `CONTENT_MODES = ['filename', 'random', 'sequential', 'filename_link', 'filename_link_inline'] as const`
  - `poolDto` mở rộng: `{ id, kind, name, strategy, linkedLinkPoolId, itemCount }`
  - `poolItemDto` mở rộng: `{ id, text, seq }`
  - `poolAssignmentDto` mở rộng: `{ ownerType, ownerId, kind, poolId, mode, linkPoolId }`
  - `linkFormatRuleSchema = z.object({ domain: z.string().min(1), prefix: z.string(), includeSubdomains: z.boolean() })`
- Produces in `link-format.ts`:
  - `suggestLinkRuleFromUrl(url: string): LinkFormatRule | null`
  - `restoreLinksInText(text: string, rules: LinkFormatRule[]): string`
  - `composeCaptionWithLink(caption: string, link: string | null, inline: boolean): string`
  - `isValidHttpUrl(line: string): boolean`

- [ ] **Step 1: Write the failing test**

Tạo `packages/shared/src/pools/link-format.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import {
  composeCaptionWithLink,
  restoreLinksInText,
  suggestLinkRuleFromUrl,
} from './link-format'

describe('suggestLinkRuleFromUrl', () => {
  it('tách domain và đoạn cố định trước slug cuối', () => {
    expect(suggestLinkRuleFromUrl('https://phim.sbs/article/ten-bai-viet')).toEqual({
      domain: 'phim.sbs',
      prefix: 'article',
      includeSubdomains: true,
    })
    expect(suggestLinkRuleFromUrl('https://share.google?q=ABC')).toEqual({
      domain: 'share.google',
      prefix: '?q=',
      includeSubdomains: true,
    })
  })
})

describe('restoreLinksInText', () => {
  it('dựng lại URL từ tên tệp bị lược dấu và khớp cả subdomain', () => {
    const rules = [{ domain: 'phim.sbs', prefix: 'article', includeSubdomains: true }]
    expect(restoreLinksInText('Phim hay httpsusa247.phim.sbsco-gai-nam-ay', rules))
      .toBe('Phim hay https://usa247.phim.sbs/co-gai-nam-ay')
    expect(restoreLinksInText('Phim hay httpsphim.sbsarticleco-gai-nam-ay', rules))
      .toBe('Phim hay https://phim.sbs/article/co-gai-nam-ay')
  })
})

describe('composeCaptionWithLink', () => {
  it('thay {link} tại chỗ hoặc chèn trước khối hashtag cuối', () => {
    expect(composeCaptionWithLink('Áo đẹp {link} #thoitrang', 'https://a.vn/1', false))
      .toBe('Áo đẹp https://a.vn/1 #thoitrang')
    expect(composeCaptionWithLink('Áo đẹp quá #thoitrang #sale', 'https://a.vn/1', false))
      .toBe('Áo đẹp quá\nhttps://a.vn/1\n#thoitrang #sale')
    expect(composeCaptionWithLink('Phim hay P1 #phim', 'https://a.vn/1', true))
      .toBe('Phim hay P1 https://a.vn/1\n#phim')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run packages/shared/src/pools/link-format.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `link-format.ts`, cập nhật `pool.schema.ts` và export từ `packages/shared/src/index.ts`**

1. Trong `link-format.ts`:
   - `suggestLinkRuleFromUrl`: parse bằng `new URL(url.trim())`; nếu `pathname` có nhiều segment thì `prefix` là các segment trước segment cuối (không gồm `/`); nếu có query `?key=val` thì giữ `?key=`; trả `{ domain: hostname.replace(/^www\./, ''), prefix, includeSubdomains: true }`.
   - `restoreLinksInText`: escape domain & prefix trong regex tìm token bắt đầu bằng `(https?)(?:([a-z0-9-]+)\.)?${domain}(?:${prefix})?([^\s]+)` (khi `includeSubdomains = true`), dựng lại `${scheme}://${sub ? sub + '.' : ''}${domain}/${prefix ? cleanPrefix + '/' : ''}${slug}` (xử lý riêng khi `prefix` bắt đầu bằng `?`).
   - `composeCaptionWithLink(caption, link, inline)`: nếu `!link` trả `caption`; nếu `caption.includes('{link}')` thay tất cả `{link}` bằng `link`; ngược lại tách khối `#hashtag` cuối chuỗi (`/(\s+(?:#[^\s#]+\s*)+)$/`), ghép `body + (inline ? ' ' : '\n') + link + (hashtags ? '\n' + hashtags.trim() : '')` (nếu `body` rỗng thì `link + ...`).
2. Cập nhật `packages/shared/src/pools/pool.schema.ts` với `POOL_STRATEGIES`, `CONTENT_MODES`, `poolStrategySchema`, `contentModeSchema`, `linkFormatRuleSchema`, và thêm các trường mới vào `poolDto`, `poolItemDto`, `poolAssignmentDto`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run packages/shared/src/pools/link-format.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/pools/link-format.ts packages/shared/src/pools/link-format.test.ts packages/shared/src/pools/pool.schema.ts packages/shared/src/index.ts
git commit -m "feat(shared): add domain link-format helpers, caption-link composer, and extended pool schemas"
```

---

### Task 4: Drizzle Schema & Migration (`content_pools`, `pool_items`, `pool_assignments`)

**Files:**
- Modify: `apps/server/src/db/schema/content-pools.ts:1-11`
- Modify: `apps/server/src/db/schema/pool-items.ts:1-14`
- Modify: `apps/server/src/db/schema/pool-assignments.ts:1-16`
- Create: `apps/server/src/db/migrations/0005_*.sql` (sinh qua `drizzle-kit generate` + bổ sung backfill & partial unique index)
- Modify: `apps/server/src/modules/pools/pools.repository.db.test.ts`

**Interfaces:**
- Produces SQL columns:
  - `content_pools.strategy` (`text NOT NULL DEFAULT 'random'`)
  - `content_pools.linked_link_pool_id` (`uuid REFERENCES content_pools(id) ON DELETE SET NULL`)
  - `pool_items.seq` (`integer`) + `UNIQUE INDEX pool_items_pool_seq_uidx ON pool_items(pool_id, seq) WHERE seq IS NOT NULL`
  - `pool_assignments.pool_id` (nullable), `pool_assignments.mode` (`text`), `pool_assignments.link_pool_id` (`uuid REFERENCES content_pools(id) ON DELETE SET NULL`)

- [ ] **Step 1: Write the failing DB test**

Trong `apps/server/src/modules/pools/pools.repository.db.test.ts`, thêm test kiểm tra ràng buộc schema mới:
- Chèn 2 dòng cùng `(pool_id, seq = 1)` ném lỗi unique constraint (`23505`).
- Chèn 2 dòng cùng `pool_id` với `seq = null` thành công.
- Xoá `Link Pool` đang gắn qua `linkedLinkPoolId` hoặc `poolAssignments.linkPoolId` tự đặt cột liên kết thành `null` (`ON DELETE SET NULL`).

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run apps/server/src/modules/pools/pools.repository.db.test.ts`
Expected: FAIL (chưa có cột `strategy`, `linkedLinkPoolId`, `seq`, `mode`, `linkPoolId`).

- [ ] **Step 3: Cập nhật Drizzle schemas, sinh migration và migrate**

1. Sửa `content-pools.ts`, `pool-items.ts`, `pool-assignments.ts` đúng các cột và `uniqueIndex('pool_items_pool_seq_uidx').on(t.poolId, t.seq).where(sql`${t.seq} is not null`)` (dùng `AnyPgColumn` cho self-FK `linkedLinkPoolId`).
2. Chạy `pnpm --filter server db:generate`.
3. Kiểm tra file `.sql` vừa sinh trong `apps/server/src/db/migrations/`: thêm câu lệnh backfill ở cuối migration:
   ```sql
   UPDATE "pool_assignments" SET "mode" = 'random' WHERE "kind" = 'caption' AND "pool_id" IS NOT NULL AND "mode" IS NULL;
   ```
4. Chạy `pnpm --filter server db:migrate` (đảm bảo Postgres đang chạy qua `pnpm db:up` nếu kiểm DB local).

- [ ] **Step 4: Run DB test to verify it passes**

Run: `pnpm exec vitest run apps/server/src/modules/pools/pools.repository.db.test.ts`
Expected: PASS (hoặc nếu Postgres chưa bật trên CI thì chạy `pnpm db:up` rồi chạy lại để xác nhận pass thật).

- [ ] **Step 5: Commit**

```bash
git add apps/server/src/db/schema/ apps/server/src/db/migrations/ apps/server/src/modules/pools/pools.repository.db.test.ts
git commit -m "feat(db): extend pool schemas for strategy, seq, linked link pools, and content modes"
```

---

### Task 5: `PoolsRepository` & `PoolsService` mở rộng

**Files:**
- Modify: `apps/server/src/modules/pools/pools.repository.ts:1-210`
- Modify: `apps/server/src/modules/pools/pools.service.ts:1-174`
- Modify: `apps/server/src/modules/pools/pools.service.test.ts`
- Modify: `apps/server/src/modules/pools/pools.repository.db.test.ts`

**Interfaces:**
- Consumes: `parsePoolBlocks`, `parseSequentialImport`, `composeCaptionWithLink`, `renderSpintax`, `pickRotating`.
- Produces on `PoolsRepository` & `PoolsService`:
  - `create(kind, name, strategy?)`
  - `update(id, { name?, strategy?, linkedLinkPoolId? })`
  - `replaceItems(poolId, texts)` (đặt `seq = null`)
  - `importSequential(poolId, items: SequentialItemInput[], mode: 'append' | 'replace'): Promise<{ added: number; updated: number; total: number }>`
  - `clearItems(poolId): Promise<void>`
  - `assign({ ownerType, ownerId, kind, poolId, mode?, linkPoolId? })` (`poolId = null && mode = null` ⇒ `DELETE`)
  - `assignBulk({ ownerType, ownerIds, kind, poolId, mode?, linkPoolId? })`
  - `getEffectiveContentConfig(pageId): Promise<{ mode: ContentMode | null; pool: PoolDto | null; linkPool: PoolDto | null }>`
  - `getItemBySeq(poolId, seq): Promise<PoolItemRow | null>`
  - `pickSequential(poolId, seq): Promise<string | null>`
  - `pickFromPool(poolId): Promise<string | null>` (cho `Link Pool` gắn kèm)
  - `peekMany(pageIds, kind)` (tôn trọng `effectiveContentConfig`, bỏ qua `filename*` / `sequential` cho `caption`, nối `linkedLinkPoolId` nếu có)
  - `summaryForPage(pageId)` trả về thêm `contentMode` & `linkedLinkPoolName`

- [ ] **Step 1: Write the failing tests**

Trong `pools.service.test.ts` và `pools.repository.db.test.ts`, thêm unit + DB test cho:
1. `create` với `strategy = 'sequential'`; `update` đổi `strategy` không làm mất items; `update` gán `linkedLinkPoolId` từ chối `400` nếu kho đích không phải `kind = 'link'`.
2. `importSequential`: chế độ `append` upsert khi trùng `seq`, `replace` xoá sạch rồi chèn mới; `clearItems` xoá toàn bộ items.
3. `assign`: khi `kind = 'caption'` và `mode = null, poolId = null` thì xoá dòng gán Page để kế thừa lại từ Nhóm; `mode = 'filename_link'` lưu `linkPoolId` và giữ `poolId = null`.
4. `peekMany(pageIds, 'caption')`: khi `mode = 'filename'` hoặc `'sequential'` trả `null`; khi `mode = 'random'` + `linkedLinkPoolId` thì ghép thêm link trước `#hashtag`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run apps/server/src/modules/pools/pools.service.test.ts apps/server/src/modules/pools/pools.repository.db.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement mở rộng `pools.repository.ts` và `pools.service.ts`**

- Cập nhật `load()` trong `pools.repository.ts` trả về đủ `strategy` và `linkedLinkPoolId`, `listItems()` trả `{ id, text, seq }` sắp xếp theo `seq NULLS LAST, createdAt, id`.
- Thêm `replaceItems`, `importSequential` (trong `db.transaction` dùng `onConflictDoUpdate` trên `(poolId, seq)` với partial target `where: sql\`seq is not null\``), `clearItems`, `getItemBySeq`, `getPoolItems(poolId)`, `getEffectiveContentConfig(pageId)` (ưu tiên Page rồi Group).
- Cập nhật `pools.service.ts`: giữ `pick`, `peekMany`, `consume`, `summaryForPage` tương thích mọi caller cũ, đồng thời xử lý đúng `linkedLinkPoolId` (chỉ bốc link khi cần).

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run apps/server/src/modules/pools/pools.service.test.ts apps/server/src/modules/pools/pools.repository.db.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/server/src/modules/pools/pools.repository.ts apps/server/src/modules/pools/pools.service.ts apps/server/src/modules/pools/pools.service.test.ts apps/server/src/modules/pools/pools.repository.db.test.ts
git commit -m "feat(server): support pool strategies, sequential upsert, linked link pools, and effective content config"
```

---

### Task 6: HTTP Routes mới (`pools.routes.ts`, `link-format.service.ts`, `pages.routes.ts`)

**Files:**
- Create: `apps/server/src/modules/pools/link-format.service.ts`
- Modify: `apps/server/src/modules/pools/pools.routes.ts:1-52`
- Modify: `apps/server/src/modules/pages/pages.routes.ts:65-70`
- Modify: `apps/server/src/container.ts`
- Modify: `apps/server/src/app.ts`
- Create: `apps/server/src/modules/pools/pools.routes.test.ts`

**Interfaces:**
- Consumes: `SettingsRepository` (lưu JSON dưới key `'linkFormatRules'`), `linkFormatRuleSchema`, `suggestLinkRuleFromUrl`, `restoreLinksInText`, `renderSpintax`.
- Produces HTTP endpoints trên `/api/pools`:
  - `POST /api/pools` (`{ kind, name, strategy? }`)
  - `PATCH /api/pools/:id` (`{ name?, strategy?, linkedLinkPoolId? }`)
  - `POST /api/pools/:id/items/replace` (`{ rawText }` hoặc `{ texts }`)
  - `POST /api/pools/:id/items/import` (`{ rawText, format: 'txt'|'csv', mode: 'append'|'replace' }`)
  - `DELETE /api/pools/:id/items`
  - `PUT /api/pools/assign` (`{ ownerType, ownerId, kind, poolId, mode?, linkPoolId? }`)
  - `PUT /api/pools/assign-bulk` (`{ ownerType, ownerIds, kind, poolId, mode?, linkPoolId? }`)
  - `GET /api/pools/link-format` & `PUT /api/pools/link-format` (`{ list: LinkFormatRule[] }`)
  - `POST /api/pools/link-format/test` (`{ text: string }`) → `{ suggested: LinkFormatRule | null, restored: string }`
  - `POST /api/pools/spintax-preview` (`{ text, count?, caption?, link? }`) → `{ variants: string[] }`

- [ ] **Step 1: Write the failing route tests**

Tạo `apps/server/src/modules/pools/pools.routes.test.ts` dùng `app.request(...)` (fake services/repo) kiểm:
- Khai báo `link-format`, `assign-bulk`, `spintax-preview` trước `/:id` không bị nuốt thành `:id`.
- `POST /api/pools/:id/items/import` trả `400` khi CSV/TXT thiếu STT hợp lệ.
- `PUT /api/pools/link-format` lưu và `POST /api/pools/link-format/test` trả cả `suggested` và `restored`.
- `POST /api/pools/spintax-preview` trả đúng `count` biến thể (mặc định 5, max 20).

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run apps/server/src/modules/pools/pools.routes.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `link-format.service.ts`, cập nhật `pools.routes.ts`, `container.ts`, `app.ts`**

- Tạo `link-format.service.ts` đọc/ghi key `'linkFormatRules'` từ `SettingsRepository` (lọc và chuẩn hoá domain lowercase, bỏ protocol thừa nếu người dùng lỡ nhập).
- Mở rộng `poolsRoutes(svc, linkFormat)` đặt mọi static path (`/assignments`, `/assign`, `/assign-bulk`, `/link-format`, `/link-format/test`, `/spintax-preview`) **trước** `/:id`.
- Cập nhật `container.ts` tạo `linkFormat` service và truyền vào `createApp`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run apps/server/src/modules/pools/pools.routes.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/server/src/modules/pools/link-format.service.ts apps/server/src/modules/pools/pools.routes.ts apps/server/src/modules/pools/pools.routes.test.ts apps/server/src/container.ts apps/server/src/app.ts
git commit -m "feat(server): add pool import/replace/clear, bulk assign, link-format, and spintax preview routes"
```

---

### Task 7: Tích hợp `inbox.service.ts`, `posts.service.ts` & `targets.service.ts`

**Files:**
- Modify: `apps/server/src/modules/inbox/inbox.service.ts:101-340`
- Modify: `apps/server/src/modules/inbox/inbox.service.test.ts`
- Modify: `apps/server/src/modules/posts/posts.service.ts:25-185`
- Modify: `apps/server/src/modules/posts/posts.service.test.ts`
- Modify: `apps/server/src/modules/posts/targets.service.ts:229-245`
- Modify: `apps/server/src/modules/posts/targets.service.test.ts`
- Modify: `apps/server/src/index.ts` & `apps/server/src/worker.ts` (truyền thêm `linkFormat` vào `createInboxService`)

**Interfaces:**
- Consumes: `PoolsService.getEffectiveContentConfig`, `PoolsService.pickSequential`, `PoolsService.pickFromPool`, `LinkFormatService.getRules`, `restoreLinksInText`, `composeCaptionWithLink`, `extractSeqFromFilename`, `renderSpintax`.
- Produces:
  - `inbox.service.ts`:
    - `mode === 'sequential'`: trích `seq = extractSeqFromFilename(filePath)`; thiếu `seq` hoặc thiếu item trong kho → `park(..., SKIPPED_DIR, ...)` (`_bo_qua`) và ghi `inbox_recent` (`bỏ qua: không tìm thấy STT ...`).
    - `mode === 'random'` (fallback tên tệp nếu kho rỗng) hoặc `sequential` có `linkedLinkPoolId`: bốc link từ `linkedLinkPoolId` (nếu rỗng giữ caption không link + ghi chú), ghép bằng `composeCaptionWithLink(baseCaption, link, false)`.
    - `mode === 'filename_link'` / `'filename_link_inline'`: phục hồi link trong tên tệp qua `restoreLinksInText`, bốc link từ `linkPoolId`, ghép qua `composeCaptionWithLink(fromName, link, mode === 'filename_link_inline')`.
    - `comment`: tách `baseCaption` (trước khi ghép link), giải `{caption}` (cắt `#hashtag`) và `{link}` (chỉ bốc/tiêu thụ link khi chuỗi comment sau render spintax nhánh chọn chứa `{link}`, ưu tiên `CommentPool.linkedLinkPoolId` → fallback kho `link` của Page/Group).
  - `posts.service.ts` & `targets.service.ts`: truyền `SpintaxContext` (`{ now, caption, link }`) vào `renderSpintax` khi tạo target và reroll `freshVariant`.

- [ ] **Step 1: Write the failing tests**

1. Trong `inbox.service.test.ts`, thêm test cho:
   - `mode = 'sequential'` khớp `07_clip.mp4` lấy đúng item `seq = 7`; `clip.mp4` hoặc thiếu `seq` chuyển sang `_bo_qua` và ghi `recent` (không tạo bài, không fallback).
   - `mode = 'filename_link'` & `'filename_link_inline'` chèn link từ `Link Pool` trước `#hashtag`; `Link Pool` rỗng vẫn tạo bài không có link.
   - `mode = 'random'` + `linkedLinkPoolId` tự nối link trước `#hashtag`, đồng thời comment chứa `{caption} {link}` lấy `caption` gốc (không chứa link, không hashtag) và chỉ `pickFromPool` link khi comment thật sự dùng `{link}`.
   - Tên tệp chứa link bị lược dấu (`httpsphim.sbsarticleabc`) được `restoreLinksInText` dựng lại đúng URL.
2. Trong `posts.service.test.ts` & `targets.service.test.ts`:
   - `posts.service`: `peekMany` với `caption` kèm `linkedLinkPoolId` và comment `{caption}`.
   - `targets.service.freshVariant`: truyền `now` và `caption` vào `renderSpintax`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run apps/server/src/modules/inbox/inbox.service.test.ts apps/server/src/modules/posts/posts.service.test.ts apps/server/src/modules/posts/targets.service.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement cập nhật trên `inbox.service.ts`, `posts.service.ts`, `targets.service.ts`, `index.ts`, `worker.ts`**

- Chú ý giữ backward-compatible cho các call site test cũ trong `inbox.service.test.ts` bằng optional deps (nếu không truyền `getEffectiveContentConfig` / `linkFormat` thì hoạt động đúng như v1).

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run apps/server/src/modules/inbox/inbox.service.test.ts apps/server/src/modules/posts/posts.service.test.ts apps/server/src/modules/posts/targets.service.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/server/src/modules/inbox/ apps/server/src/modules/posts/ apps/server/src/index.ts apps/server/src/worker.ts
git commit -m "feat(server): integrate content modes, sequential STT, domain link restore, and comment placeholders in inbox and posts"
```

---

### Task 8: Web API Client & Giao diện Quản lý Kho nâng cao

**Files:**
- Modify: `apps/web/src/features/pools/pools.api.ts:1-156`
- Modify: `apps/web/src/features/pools/ui/PoolList.tsx:1-202`
- Modify: `apps/web/src/features/pools/ui/PoolItemsEditor.tsx:1-225`
- Create: `apps/web/src/features/pools/ui/LinkFormatPanel.tsx`
- Create: `apps/web/src/features/pools/ui/SpintaxReference.tsx`
- Modify: `apps/web/src/routes/kho-noi-dung.tsx:1-226`
- Modify/Create: `apps/web/src/features/pools/ui/PoolItemsEditor.test.tsx`, `apps/web/src/features/pools/ui/LinkFormatPanel.test.tsx`

**Interfaces:**
- Consumes: `@tap/shared` (`parsePoolBlocks`, `parseSequentialImport`, `linkFormatRuleSchema`, `isValidHttpUrl`, `renderSpintax`, `EMOJI_SETS`).
- Produces:
  - `pools.api.ts`: thêm hooks & mutations `useLinkFormat()`, `updatePool()`, `replacePoolItems()`, `importPoolItems()`, `clearPoolItems()`, `assignBulk()`, `saveLinkFormat()`, `testLinkFormat()`, `previewSpintax()`.
  - `PoolList.tsx`: hiển thị badge chiến lược (`Ngẫu nhiên` / `Khớp STT`) và badge liên kết `Link Pool`, cho phép chọn chiến lược khi tạo kho và nút đổi cột `Ngẫu nhiên ↔ Khớp STT` có `Popconfirm`.
  - `PoolItemsEditor.tsx`: chuyển tách block theo **1 dòng trắng** (`parsePoolBlocks`) với bộ đếm live, thêm nút **Thay thế tất cả**, **Xoá sạch**, nhập/import `.txt`/`.csv` (`append` / `replace`) khi kho là `sequential` (hiển thị badge `STT N`), cảnh báo URL lạ trên kho `link`, và gắn `Link Pool` trực tiếp khi đang xem kho `caption` / `comment` (hoặc chọn các kho `caption`/`comment` từ kho `link`).
  - `LinkFormatPanel.tsx`: nhập link mẫu tự tách, bảng chỉnh sửa `Domain | Đoạn cố định | Cả subdomain`, nút Lưu và ô **Thử ngay** với tên tệp mẫu.
  - `SpintaxReference.tsx`: bảng tra cứu `{a|b}`, `{caption}`, `{link}`, `[r0..r8]`, `[n]`, `[w]`, `[d]`, `[t]`, `\[r]` + ô thử 5 kết quả ngẫu nhiên.

- [ ] **Step 1: Write the failing UI tests**

1. Cập nhật `PoolItemsEditor.test.tsx`:
   - Kiểm tra đếm block cách nhau **1 dòng trắng** (xuống dòng đơn vẫn là 1 mục).
   - Kiểm tra bấm "Thay thế tất cả" gọi `onReplace`, và kho `sequential` hiện badge `STT N` + cho chọn file `.txt`/`.csv` gọi `onImport`.
2. Tạo `LinkFormatPanel.test.tsx`:
   - Nhập URL mẫu → bấm Thêm → điền dòng `{ domain, prefix, includeSubdomains }` vào bảng; nhập tên tệp thử → gọi `onTest` và hiển thị `restored`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run apps/web/src/features/pools/ui/`
Expected: FAIL.

- [ ] **Step 3: Implement `pools.api.ts`, `PoolList.tsx`, `PoolItemsEditor.tsx`, `LinkFormatPanel.tsx`, `SpintaxReference.tsx`, và gắn vào `kho-noi-dung.tsx`**

- Giữ nguyên bảng màu `usePalette()` / Ant Design và layout responsive hiện tại của `kho-noi-dung.tsx`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run apps/web/src/features/pools/ui/`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/pools/ apps/web/src/routes/kho-noi-dung.tsx
git commit -m "feat(web): upgrade pool manager UI with strategy switching, block/csv import, domain link rules, and spintax tester"
```

---

### Task 9: Web Gán Content Mode, Gán hàng loạt & `PoolNote` trên Composer + Verification tổng

**Files:**
- Modify: `apps/web/src/features/pools/ui/PoolAssign.tsx:1-234`
- Create: `apps/web/src/features/pools/ui/BulkContentConfigModal.tsx`
- Create: `apps/web/src/features/pools/ui/PoolAssign.test.tsx`
- Modify: `apps/web/src/features/composer/ui/PoolNote.tsx:1-93`
- Modify: `apps/web/src/features/composer/ui/ComposerForm.tsx`
- Modify: `apps/web/src/routes/kho-noi-dung.tsx`

**Interfaces:**
- Consumes: `usePoolMutations().assignBulk`, `CONTENT_MODES`, `PoolSummary` (có thêm `contentMode`, `linkedLinkPoolName`).
- Produces:
  - `PoolAssign.tsx`: với `kind === 'caption'`, cho chọn đủ chế độ: *Dùng chung với nhóm* (khi `ownerType === 'page'`), *Tên tệp*, *Kho Ngẫu nhiên*, *Kho Khớp STT*, *Tên tệp + Link* (kèm checkbox *Link chung 1 dòng*). Tự lọc danh sách kho theo chiến lược tương ứng và cảnh báo nếu kho đang gán lệch chiến lược hoặc đang trống.
  - `BulkContentConfigModal.tsx`: modal gán `contentMode` + kho cho nhiều Page hoặc nhiều Nhóm cùng lúc, có ô tìm kiếm và ô dán danh sách ID (phân tách bằng phẩy/xuống dòng/khoảng trắng, báo số ID khớp & không tìm thấy).
  - `PoolNote.tsx`: hiển thị đúng ghi chú ở Composer khi trang đang đặt `filename*` hoặc `sequential` (nhắc chế độ hiện tại áp dụng cho thư mục nhập) và hiển thị tên `Link Pool` nếu có `linkedLinkPoolName`.

- [ ] **Step 1: Write the failing UI test**

Tạo `apps/web/src/features/pools/ui/PoolAssign.test.tsx`:
- Khi chọn `kind = 'caption'` và `ownerType = 'page'`: chọn "Dùng chung với nhóm" gửi `{ poolId: null, mode: null, linkPoolId: null }`; chọn "Tên tệp + Link" + tick "Link chung 1 dòng" gửi `{ mode: 'filename_link_inline', poolId: null, linkPoolId: '<id>' }`.
- Khi chọn "Kho Khớp STT" chỉ liệt kê các kho có `strategy === 'sequential'`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run apps/web/src/features/pools/ui/PoolAssign.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `PoolAssign.tsx`, `BulkContentConfigModal.tsx`, `PoolNote.tsx`, `ComposerForm.tsx`, và nút mở modal ở `kho-noi-dung.tsx`**

- Đảm bảo `PoolAssign` hỗ trợ tốt cả 3 loại `caption` (đầy đủ mode), `comment` và `link`.

- [ ] **Step 4: Run UI tests & toàn bộ kiểm tra dự án**

Run:
```bash
pnpm lint
pnpm typecheck
pnpm test
```
Expected: tất cả PASS (`0` errors ở Biome, TypeScript, và toàn bộ Vitest suite).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/pools/ apps/web/src/features/composer/ apps/web/src/routes/kho-noi-dung.tsx
git commit -m "feat(web): add content mode selector, bulk page/group assignment modal, and updated composer pool notes"
```

