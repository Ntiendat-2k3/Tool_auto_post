# Lịch "Tự nhiên" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Thêm quy tắc hẹn lịch "Tự nhiên" (số bài/ngày ngẫu nhiên ổn định, giờ ngẫu nhiên trong khung), giãn cách toàn hệ thống giữa các trang, và độ lệch ngẫu nhiên cho quy tắc cũ.

**Architecture:** Thuật toán nằm thuần trong `modules/scheduling/`: file mới `natural-slot.ts` (nhánh natural) và `pacing.ts` (giãn cách toàn hệ thống + độ lệch). `nextRuleSlot` nhận thêm `pacing`, `pageId`, `rng`; `planSchedule` chuyển tiếp chúng. Bốn chỗ lập lịch (posts preview/create, targets.schedule, inbox.plan, reschedule-missed) nạp `Pacing` qua một hàm `loadPacing`. Thiếu nguồn pacing thì coi như tắt (0), nên test cũ không đổi.

**Tech Stack:** TypeScript, zod (`@tap/shared`), `@date-fns/tz`, Hono, Drizzle/Postgres, React + antd, vitest.

**Spec:** `docs/superpowers/specs/2026-12-19-lich-tu-nhien-xoay-vong-admin-design.md` (mục 6, ràng buộc mục 8–10)

## Global Constraints

- Múi giờ mặc định `Asia/Ho_Chi_Minh`; "ngày D" luôn tính theo giờ VN.
- `postsPerDay.min/max` int 1..10, `max >= min`; `windows` ≥ 1, `start < end`, không chồng nhau; `minGapMinutes` int 30..720.
- Mặc định UI của "Tự nhiên": 2–3 bài/ngày; khung 07:00–09:00, 11:00–13:00, 19:00–22:00; `minGapMinutes` **120**; `quietHours` bật.
- Setting `globalGapMinutes` mặc định **4** (0 = tắt); `jitterMinutes` mặc định **15** (0 = tắt). Cả hai int 0..60.
- Độ lệch chỉ cộng về sau, trong [0, jitterMinutes]; không áp cho `natural`.
- Giờ đã hẹn không bị tính lại khi mở trang; chỉ tính khi lập lịch bài mới hoặc dời bài quá hạn.
- Tối đa 14 ngày tìm chỗ; hết → `ScheduleError('no_slots')`.
- Test: chỉ happy-path (yêu cầu người dùng) + các case "Xong khi" ở 6.6.
- Chữ trên UI bằng tiếng Việt; commit kết thúc bằng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Quyết định của người viết kế hoạch (ngoài spec)

1. **`globalBusy` mang `pageId` và gồm cả bài đã đăng.** Kiểu `{ pageId: string; at: Date }[]`; `at` = `scheduled_at` cho `queued|publishing|scheduled_on_fb`, = `published_at` cho `published`, trong cửa sổ [now − 1 ngày, now + 15 ngày]. Lý do: `busyByPage` bỏ bài đã đăng, nên nếu chỉ dùng nó thì nhánh natural sẽ đếm thiếu bài hôm nay (đăng lúc 08:00 xong là "mất") và đăng thêm, vượt hạn mức. Nhánh natural dùng `busy ∪ (globalBusy của chính trang)` để đếm và tính `minGap`.
2. **Khung cố định + độ lệch:** một khung coi là đã bận nếu có bài của trang trong [giờ khung, giờ khung + jitterMinutes]; nếu không thì bài đã lệch 09:07 sẽ không chặn khung 09:00 và khung bị đặt hai lần.
3. **Xem trước quy tắc chưa lưu:** `preview` hiện có chỉ đọc quy tắc đã lưu, nên thêm `POST /api/rules/preview` `{ pageId, rule }` → `{ times: string[] }` (các giờ dự kiến trong 3 ngày tới).
4. Sửa luôn các chuỗi còn nhắc "nhóm" ở những file đụng tới (`posts.service.ts:192`, `targets.service.ts:339`, `alerts/checks/no-rule-with-pending.ts:14`).

## Review Focus

1. **Bài đã đăng hôm nay vẫn tính vào hạn mức** — trang 2 bài/ngày đã đăng 1 bài sáng nay, lập bài mới chiều nay thì chỉ thêm 1, không thêm 2. (Test ở Task 2.)
2. **Lập lại lịch nhiều lần không đổi hạn mức** — gọi hai lần cùng (trang, ngày) cho cùng `q`, khác `rng` chỉ đổi giờ. (Task 1.)
3. **Khung cố định với bài đã lệch giờ không bị đặt trùng.** (Task 3.)
4. **Giãn cách toàn hệ thống đẩy mốc vào giờ đêm** — interval có `quietHours` bị đẩy qua 23:00 phải ra 06:00, không ra 23:03. (Task 3.)
5. **Lập một bài cho nhiều trang cùng lúc** — các trang trong cùng một lần `planSchedule` cũng phải cách nhau `globalGapMinutes`. (Task 4.)

---

### Task 1: Schema "Tự nhiên" và bộ gieo ngẫu nhiên ổn định

**Files:**
- Modify: `packages/shared/src/rules/schedule-rule.schema.ts`
- Test: `packages/shared/src/rules/schedule-rule.schema.test.ts`
- Create: `apps/server/src/modules/scheduling/seeded.ts`
- Test: `apps/server/src/modules/scheduling/seeded.test.ts`

**Interfaces:**
- Produces: `naturalRuleSchema`, `NATURAL_DEFAULTS` (export từ `@tap/shared`), `ScheduleRule` giờ là union 3 loại; `seededUnit(pageId: string, ymd: string): number` trong [0,1); `dailyQuota(rule: NaturalRule, pageId: string, ymd: string): number`. Kiểu `NaturalRule = Extract<ScheduleRule, { type: 'natural' }>` export từ shared.

- [ ] **Step 1: Viết test schema**

```ts
it('nhận quy tắc tự nhiên mặc định', () => {
  expect(scheduleRuleSchema.safeParse(NATURAL_DEFAULTS).success).toBe(true)
})
it('từ chối max < min, khung chồng nhau, start >= end', () => {
  const bad = (p: object) =>
    scheduleRuleSchema.safeParse({ ...NATURAL_DEFAULTS, ...p }).success
  expect(bad({ postsPerDay: { min: 3, max: 2 } })).toBe(false)
  expect(bad({ windows: [{ start: '07:00', end: '09:00' }, { start: '08:30', end: '10:00' }] })).toBe(false)
  expect(bad({ windows: [{ start: '09:00', end: '09:00' }] })).toBe(false)
})
```

`NATURAL_DEFAULTS` = `{ type: 'natural', postsPerDay: { min: 2, max: 3 }, windows: [07:00–09:00, 11:00–13:00, 19:00–22:00], minGapMinutes: 120, firstPostImmediately: false, quietHours: true }`.

- [ ] **Step 2: Chạy, thấy FAIL** — `pnpm vitest run packages/shared/src/rules` → FAIL (`NATURAL_DEFAULTS` không tồn tại).

- [ ] **Step 3: Thêm `naturalRuleSchema` vào union** theo spec 6.1, dùng `.superRefine` cho max ≥ min và khung (sắp theo `start`, mỗi khung `start < end` và `start >= end` của khung trước).

- [ ] **Step 4: Viết test `seeded.test.ts`**

```ts
it('cùng trang, cùng ngày ⇒ cùng giá trị; luôn trong [0,1)', () => {
  expect(seededUnit('p1', '2026-12-20')).toBe(seededUnit('p1', '2026-12-20'))
  for (const d of ['2026-12-20', '2026-12-21', '2026-12-22'])
    expect(seededUnit('p1', d)).toBeGreaterThanOrEqual(0), expect(seededUnit('p1', d)).toBeLessThan(1)
})
it('dailyQuota nằm trong [min, max] và ổn định', () => {
  const q = dailyQuota(NATURAL_DEFAULTS, 'p1', '2026-12-20')
  expect([2, 3]).toContain(q)
  expect(dailyQuota(NATURAL_DEFAULTS, 'p1', '2026-12-20')).toBe(q)
})
```

- [ ] **Step 5: Chạy, thấy FAIL**, rồi cài `seeded.ts`: FNV-1a 32-bit trên chuỗi `` `${pageId}|${ymd}` ``, chia cho 2^32; `dailyQuota = min + floor(seededUnit * (max - min + 1))`.

- [ ] **Step 6: Chạy `pnpm vitest run packages/shared/src/rules apps/server/src/modules/scheduling/seeded.test.ts` → PASS; `pnpm typecheck`** → lỗi chỉ ở các chỗ `switch` trên `rule.type` chưa xử lý `natural` (ghi danh sách; Task 2/7 xử lý). Nếu typecheck chặn commit thì thêm tạm `throw new ScheduleError('no_slots')` cho nhánh natural trong `nextRuleSlot`, và `describeRule` trả `'Tự nhiên'`.

- [ ] **Step 7: Commit** — `feat(rules): thêm quy tắc lịch tự nhiên`

---

### Task 2: Thuật toán nhánh `natural`

**Files:**
- Create: `apps/server/src/modules/scheduling/pacing.ts` (chỉ kiểu ở task này)
- Create: `apps/server/src/modules/scheduling/natural-slot.ts`
- Test: `apps/server/src/modules/scheduling/natural-slot.test.ts`
- Modify: `apps/server/src/modules/scheduling/next-rule-slot.ts`

**Interfaces:**
- Consumes: `NaturalRule`, `dailyQuota` (Task 1).
- Produces:
  ```ts
  // pacing.ts
  export type BusyEntry = { pageId: string; at: Date }
  export type Pacing = { globalBusy: BusyEntry[]; globalGapMinutes: number; jitterMinutes: number }
  export const NO_PACING: Pacing = { globalBusy: [], globalGapMinutes: 0, jitterMinutes: 0 }
  // natural-slot.ts
  export function nextNaturalSlot(input: {
    rule: NaturalRule; pageId: string; now: Date; busy: Date[]
    pacing: Pacing; rng: () => number; timeZone: string
  }): Date
  // next-rule-slot.ts — NextRuleSlotInput thêm:
  pageId?: string; pacing?: Pacing; rng?: () => number
  ```
  `nextRuleSlot` với `rule.type === 'natural'` gọi `nextNaturalSlot` (sau nhánh `firstPostImmediately` chung); thiếu `pageId` thì dùng `''`, thiếu `rng` thì `Math.random`, thiếu `pacing` thì `NO_PACING`.

Thuật toán (spec 6.2) — phần signature và test không tự quyết định:

```
own = busy ∪ { e.at | e ∈ pacing.globalBusy, e.pageId === pageId }   // khử trùng theo phút
for day = 0..13 (ngày D theo tz, bắt đầu từ ngày của now):
  q = dailyQuota(rule, pageId, ymd(D)); n = |own trong D|; if n >= q: continue
  axis = các windows của D ghép nối (phút), L = tổng phút; segLen = L / q
  seg(i) = các phút có vị trí trên trục ∈ [i*segLen, (i+1)*segLen)
  filled = {chỉ số đoạn chứa một bài own của D}
  for k in [đoạn trống theo thứ tự]:
    cand = phút ∈ seg(k), >= now, |t - o| >= minGap ∀o∈own,
           |t - g.at| >= globalGap ∀g∈globalBusy, không trong giờ đêm nếu quietHours
    if cand không rỗng: return cand[floor(rng() * cand.length)]
throw ScheduleError('no_slots')
```

- [ ] **Step 1: Viết test** (dùng `vn()` như `next-rule-slot.test.ts`; quy tắc `R = { ...NATURAL_DEFAULTS, postsPerDay: { min: 2, max: 2 } }` để hạn mức cố định 2; `rng = () => 0` cho giờ sớm nhất của tập ứng viên)

```ts
it('ngày trống: bài đầu rơi vào đoạn đầu, trong khung', () => {
  expect(slot({ now: vn('2026-12-20T05:00'), busy: [] })).toEqual(vn('2026-12-20T07:00'))
})
it('đoạn đầu đã có bài ⇒ bài sau ở đoạn thứ hai, cách >= minGap', () => {
  // L = 420 phút, q = 2 ⇒ đoạn 2 bắt đầu ở phút 210 của trục = 12:30
  expect(slot({ now: vn('2026-12-20T05:00'), busy: [vn('2026-12-20T07:00')] })).toEqual(vn('2026-12-20T12:30'))
})
it('đủ hạn mức ⇒ sang ngày sau', () => {
  const busy = [vn('2026-12-20T07:00'), vn('2026-12-20T19:00')]
  expect(slot({ now: vn('2026-12-20T05:00'), busy })).toEqual(vn('2026-12-21T07:00'))
})
it('bài đã đăng (chỉ có trong globalBusy của trang) vẫn tính hạn mức', () => {
  const pacing = { ...NO_PACING, globalBusy: [{ pageId: 'p1', at: vn('2026-12-20T07:10') }] }
  const r = slot({ now: vn('2026-12-20T10:00'), busy: [], pacing })
  expect(r.getTime()).toBeGreaterThanOrEqual(vn('2026-12-20T12:30').getTime())
  expect(r.getTime() - vn('2026-12-20T07:10').getTime()).toBeGreaterThanOrEqual(120 * 60_000)
})
it('tôn trọng globalGap với bài trang khác', () => {
  const pacing = { ...NO_PACING, globalGapMinutes: 4, globalBusy: [{ pageId: 'p2', at: vn('2026-12-20T07:00') }] }
  expect(slot({ now: vn('2026-12-20T05:00'), busy: [], pacing })).toEqual(vn('2026-12-20T07:04'))
})
it('14 ngày kín ⇒ no_slots', () => {
  const busy = Array.from({ length: 14 }, (_, d) => [7, 19].map((h) => vnAt(d, h))).flat()
  expect(() => slot({ now: vn('2026-12-20T05:00'), busy })).toThrow(ScheduleError)
})
```

`slot(over)` gọi `nextNaturalSlot({ rule: R, pageId: 'p1', pacing: NO_PACING, rng: () => 0, timeZone: 'Asia/Ho_Chi_Minh', ...over })`; `vnAt(d, h)` = ngày 2026-12-20 + d, giờ h.

- [ ] **Step 2: Chạy `pnpm vitest run apps/server/src/modules/scheduling/natural-slot.test.ts` → FAIL** (module không có).

- [ ] **Step 3: Cài `pacing.ts` (kiểu + `NO_PACING`) và `natural-slot.ts`** theo khối thuật toán trên; nối vào `nextRuleSlot`.

- [ ] **Step 4: Chạy `pnpm vitest run apps/server/src/modules/scheduling` → PASS** (test cũ của interval/fixed không đổi).

- [ ] **Step 5: Commit** — `feat(scheduling): thuật toán lịch tự nhiên`

---

### Task 3: Độ lệch và giãn cách toàn hệ thống cho interval/fixed

**Files:**
- Modify: `apps/server/src/modules/scheduling/pacing.ts`, `next-rule-slot.ts`
- Test: `apps/server/src/modules/scheduling/next-rule-slot.test.ts`

**Interfaces:**
- Consumes: `Pacing`, `NO_PACING` (Task 2).
- Produces: `pushPastGlobalGap(ms: number, pacing: Pacing, shift: (ms: number) => number): number` trong `pacing.ts`: tăng từng phút cho tới khi `|ms - g.at| >= globalGapMinutes` với mọi `g`, mỗi bước áp lại `shift` (giờ đêm); tối đa 24×60 bước.

Thứ tự trong nhánh interval/fixed: tính mốc như cũ → cộng `floor(rng() * (jitterMinutes + 1))` phút → `shift` (giờ đêm) → `pushPastGlobalGap`. Khung cố định coi là bận nếu có `busy` trong [giờ khung, giờ khung + jitterMinutes] (quyết định 2).

- [ ] **Step 1: Viết test**

```ts
const pacing = (p: Partial<Pacing>) => ({ ...NO_PACING, ...p })
it('interval: cộng độ lệch trong [0, jitter]', () => {
  const r = nextRuleSlot({ ...base, rule: interval(120), now: vn('2026-12-08T09:00'),
    lastScheduled: vn('2026-12-08T09:00'), pacing: pacing({ jitterMinutes: 15 }), rng: () => 0.99 })
  expect(r).toEqual(vn('2026-12-08T11:15'))
})
it('interval: trùng bài trang khác thì đẩy qua globalGap', () => {
  const r = nextRuleSlot({ ...base, rule: interval(120), now: vn('2026-12-08T09:00'),
    lastScheduled: vn('2026-12-08T09:00'), rng: () => 0,
    pacing: pacing({ globalGapMinutes: 4, globalBusy: [{ pageId: 'x', at: vn('2026-12-08T11:02') }] }) })
  expect(r).toEqual(vn('2026-12-08T11:06'))
})
it('giãn cách đẩy qua 23:00 với quietHours ⇒ 06:00 hôm sau', () => {
  const r = nextRuleSlot({ ...base, rule: interval(120, { quietHours: true }), now: vn('2026-12-08T20:00'),
    lastScheduled: vn('2026-12-08T20:58'), rng: () => 0,
    pacing: pacing({ globalGapMinutes: 4, globalBusy: [{ pageId: 'x', at: vn('2026-12-08T22:58') }] }) })
  expect(r).toEqual(vn('2026-12-09T06:00'))
})
it('fixed_slots: bài đã lệch 09:37 vẫn chặn khung 09:30', () => {
  const r = nextRuleSlot({ ...base, rule: FIXED /* 09:30, 20:00 mọi ngày */, now: vn('2026-12-08T08:00'),
    lastScheduled: null, busy: [vn('2026-12-08T09:37')], rng: () => 0, pacing: pacing({ jitterMinutes: 15 }) })
  expect(r).toEqual(vn('2026-12-08T20:00'))
})
```

- [ ] **Step 2: Chạy `pnpm vitest run apps/server/src/modules/scheduling/next-rule-slot.test.ts` → 4 test mới FAIL.**

- [ ] **Step 3: Cài** `pushPastGlobalGap` và nối vào `nextRuleSlot`.

- [ ] **Step 4: Chạy `pnpm vitest run apps/server/src/modules/scheduling` → PASS.**

- [ ] **Step 5: Commit** — `feat(scheduling): độ lệch và giãn cách giữa các trang`

---

### Task 4: Settings, nguồn dữ liệu và nối vào bốn chỗ lập lịch

**Files:**
- Modify: `packages/shared/src/settings/settings.schema.ts`, `apps/server/src/modules/settings/settings.service.ts` (+ test)
- Modify: `apps/server/src/modules/scheduling/pacing.ts`, `plan-schedule.ts` (+ `plan-schedule.test.ts`)
- Modify: `apps/server/src/modules/posts/posts.repository.ts` (`busyAll`)
- Modify: `apps/server/src/modules/posts/posts.service.ts`, `targets.service.ts`, `apps/server/src/modules/inbox/inbox.service.ts`, `apps/server/src/jobs/reschedule-missed.ts`, `apps/server/src/jobs/publish-target.ts` (chỉ chuyển deps cho reschedule)
- Modify: `apps/server/src/index.ts`, `apps/server/src/worker.ts` (nối deps)

**Interfaces:**
- Consumes: `Pacing`, `NO_PACING`, `BusyEntry`.
- Produces:
  - `settingsSchema` + `settingsResponseSchema`: `globalGapMinutes`, `jitterMinutes` (int 0..60, mặc định 4 và 15); `SchedulingParams` thêm hai trường đó.
  - `posts.repository.busyAll(from: Date, to: Date): Promise<BusyEntry[]>` (quyết định 1).
  - `pacing.ts`: `export type PacingSource = { busyAll(from: Date, to: Date): Promise<BusyEntry[]>; getSchedulingParams(): Promise<Pick<SchedulingParams, 'globalGapMinutes' | 'jitterMinutes'>> }` và `loadPacing(src: PacingSource | undefined, now: Date): Promise<Pacing>` (thiếu `src` ⇒ `NO_PACING`; cửa sổ [now − 1 ngày, now + 15 ngày]).
  - `PlanScheduleInput` thêm `pacing?: Pacing`; `planByRule` truyền `pageId`, `pacing`, `rng` vào `nextRuleSlot` và sau mỗi trang đẩy `{ pageId, at: scheduledAt }` vào bản sao `globalBusy`.
  - Deps tuỳ chọn `pacing?: PacingSource` thêm vào: `createPostsService`, `createTargetsService`, `createInboxService`, `RescheduleMissedDeps` (+ `rng?: () => number`), và `PublishTargetDeps` (để chuyển cho reschedule).
  - `inbox.service.ts`: bỏ hằng `JITTER_MINUTES` và đoạn cộng lệch sau `planSchedule` (độ lệch giờ nằm trong `nextRuleSlot`).

- [ ] **Step 1: Viết test**

```ts
// settings.service.test.ts
it('mặc định globalGapMinutes 4, jitterMinutes 15', async () => {
  const v = await svc.get()
  expect([v.globalGapMinutes, v.jitterMinutes]).toEqual([4, 15])
})
// plan-schedule.test.ts
it('nhiều trang cùng lúc cách nhau globalGap', () => {
  const [a, b] = planSchedule({ mode: 'rule', pageIds: ['p1', 'p2'], now: vn('2026-12-08T09:00'),
    spacing: { minMinutes: 0, maxMinutes: 0 }, slotsByPage: {},
    rulesByPage: { p1: interval(60), p2: interval(60) }, lastByPage: { p1: vn('2026-12-08T09:00'), p2: vn('2026-12-08T09:00') },
    busyByPage: {}, rng: () => 0, pacing: { ...NO_PACING, globalGapMinutes: 4 } })
  expect(b.scheduledAt.getTime() - a.scheduledAt.getTime()).toBe(4 * 60_000)
})
```

- [ ] **Step 2: Chạy `pnpm vitest run apps/server/src/modules/settings apps/server/src/modules/scheduling/plan-schedule.test.ts` → FAIL.**

- [ ] **Step 3: Cài** settings (schema, `toScheduling`, `update` ghi hai key), `busyAll`, `loadPacing`, `planSchedule`.

- [ ] **Step 4: Nối bốn chỗ lập lịch:** mỗi chỗ gọi `loadPacing(deps.pacing, now)` một lần rồi truyền `pacing` (posts.service ở cả `preview` và `create`; reschedule-missed truyền `pageId`, `pacing`, `rng` vào `nextRuleSlot`). Nối `pacing: { busyAll: postsRepo.busyAll, getSchedulingParams: settingsService.getSchedulingParams }` ở `index.ts` và `worker.ts`. Sửa chuỗi "nhóm" (quyết định 4).

- [ ] **Step 5: Chạy `pnpm typecheck && pnpm vitest run apps/server packages -t '^(?!.*pickSequential)'` → PASS.** Test inbox nào khẳng định độ lệch 0–12 phút cũ thì đổi sang kết quả khi không có pacing (lệch 0) — ghi ruling.

- [ ] **Step 6: Commit** — `feat(scheduling): nạp giãn cách và độ lệch từ cài đặt`

---

### Task 5: Giãn cách toàn hệ thống lúc đăng

**Files:**
- Modify: `apps/server/src/modules/posts/publish.repository.ts`, `apps/server/src/jobs/publish-target.ts`
- Test: `apps/server/src/jobs/publish-target.test.ts`

**Interfaces:**
- Consumes: `SchedulingParams.globalGapMinutes` (Task 4).
- Produces: `PublishRepository.lastPublishedElsewhere(pageId: string): Promise<Date | null>` — `max(published_at)` của target `published` thuộc trang khác. `PublishTargetDeps.settings.getSchedulingParams` trả thêm `globalGapMinutes`.

Ở bước 4 của `publish-target.ts`, sau kiểm tra cùng trang và chỉ khi `publishMode === 'tool'`: nếu `globalGapMinutes > 0` và `lastElsewhere + globalGapMinutes > t0` thì dời tới `t0 + (globalGapMinutes + rng() * globalGapMinutes)` phút, `update` + `enqueue` như nhánh cùng trang, log `dời giờ giãn cách giữa các trang`.

- [ ] **Step 1: Viết test**

```ts
it('trang khác vừa đăng 1 phút trước ⇒ dời bài, không đăng', async () => {
  const s = setup({ params: { globalGapMinutes: 4 } })
  s.targets.lastPublishedElsewhere = async () => new Date(T0.getTime() - 60_000)
  await run(s)
  expect(s.published).toHaveLength(0)
  expect(s.enqueued[0]?.at.getTime()).toBeGreaterThanOrEqual(T0.getTime() + 4 * 60_000)
})
```

(Dùng helper `setup`/`run` sẵn có trong file test; điều chỉnh tên cho khớp.)

- [ ] **Step 2: Chạy `pnpm vitest run apps/server/src/jobs/publish-target.test.ts` → FAIL.**

- [ ] **Step 3: Cài** `lastPublishedElsewhere` và nhánh dời ở bước 4; cập nhật các fake `PublishRepository` trong test cho có hàm mới (trả `null`).

- [ ] **Step 4: Chạy `pnpm typecheck && pnpm vitest run apps/server/src/jobs` → PASS.**

- [ ] **Step 5: Commit** — `feat(publish): giãn cách giữa các trang lúc đăng`

---

### Task 6: API xem trước quy tắc

**Files:**
- Modify: `apps/server/src/modules/rules/rules.service.ts`, `rules.routes.ts` (+ `rules.routes.test.ts` hoặc `rules.service.test.ts`)
- Modify: `apps/server/src/app.ts`/`container.ts` nếu cần nối deps

**Interfaces:**
- Consumes: `nextRuleSlot`, `loadPacing`, `PacingSource`.
- Produces: `RulesService.preview(pageId: string, rule: unknown, days?: number): Promise<{ times: string[] }>` (zod `scheduleRuleSchema`, sai ⇒ `HttpError(400)`), route `POST /api/rules/preview` body `{ pageId, rule }`. Mô phỏng: gọi `nextRuleSlot` lặp lại, mỗi lần đẩy kết quả vào `busy`, dừng khi kết quả vượt `now + days` ngày (mặc định 3) hoặc 20 lần; `busy` ban đầu từ `busyByPage([pageId])`. Deps mới của rules service: `busyByPage`, `pacing?: PacingSource`, `now?`, `rng?`.

- [ ] **Step 1: Viết test**

```ts
it('xem trước quy tắc tự nhiên 2 bài/ngày trong 3 ngày', async () => {
  const svc = makeSvc({ now: vn('2026-12-20T05:00'), busy: [] })
  const { times } = await svc.preview('p1', { ...NATURAL_DEFAULTS, postsPerDay: { min: 2, max: 2 } })
  expect(times).toHaveLength(6)
})
```

- [ ] **Step 2: Chạy → FAIL. Step 3: Cài. Step 4: Chạy `pnpm typecheck && pnpm vitest run apps/server/src/modules/rules` → PASS.**

- [ ] **Step 5: Commit** — `feat(rules): xem trước giờ đăng của quy tắc`

---

### Task 7: Giao diện

**Files:**
- Modify: `apps/web/src/features/pages/ui/RulePanel.tsx` (+ `RulePanel.test.tsx` nếu có, nếu không thì tạo)
- Modify: `apps/web/src/features/pages/rules.api.ts` (`useRulePreview`)
- Modify: `apps/web/src/routes/cai-dat.tsx` (hai ô cài đặt), `apps/web/src/features/settings/settings.api.ts` nếu có schema riêng

**Interfaces:**
- Consumes: `NATURAL_DEFAULTS`, `naturalRuleSchema` (Task 1); `POST /api/rules/preview` (Task 6); settings `globalGapMinutes`, `jitterMinutes` (Task 4).
- Produces: `previewRule(pageId: string, rule: ScheduleRule): Promise<{ times: string[] }>` và `useRulePreview(pageId: string | null, rule: ScheduleRule | null)` (TanStack Query, key `['rule-preview', pageId, rule]`, `enabled` khi rule hợp lệ); `describeRule` cho natural trả `` `Tự nhiên · ${min}–${max} bài/ngày` `` (min = max thì một số).

UI (spec 6.5): `Segmented` thêm "Tự nhiên". Khi chọn: hai `InputNumber` "Số bài/ngày từ … đến …" (1..10), danh sách khung (hai `TimePicker` HH:mm + nút xoá, nút "Thêm khung"), `InputNumber` "Cách nhau tối thiểu (phút)" (30..720). Giá trị ban đầu = `NATURAL_DEFAULTS`. Quy tắc mới (chưa có `value`) đặt `quietHours` mặc định bật. Cảnh báo (màu amber) khi `tổng phút các khung / postsPerDay.max < minGapMinutes`: "Khung giờ hẹp: với {max} bài/ngày, mỗi bài chỉ có khoảng {n} phút. Hãy giảm khoảng cách xuống ≤ {n} phút hoặc mở rộng khung." Khối "Dự kiến 3 ngày tới" liệt kê `times` dạng `dd/MM HH:mm` (chỉ hiện khi có `pageId`).
Cài đặt: hai ô số "Giãn cách giữa các trang (phút)" và "Lệch giờ ngẫu nhiên (phút)" (0..60, 0 = tắt).

- [ ] **Step 1: Viết test RulePanel**

```tsx
it('chọn Tự nhiên rồi lưu ⇒ gửi quy tắc mặc định', async () => {
  const onSave = vi.fn()
  render(<RulePanel value={null} onSave={onSave} /* các prop bắt buộc khác như test hiện có */ />)
  await user.click(screen.getByText('Tự nhiên'))
  await user.click(screen.getByRole('button', { name: /lưu/i }))
  expect(onSave).toHaveBeenCalledWith(NATURAL_DEFAULTS)
})
```

- [ ] **Step 2: Chạy `pnpm vitest run apps/web/src/features/pages` → FAIL. Step 3: Cài UI + `useRulePreview` + ô cài đặt.**

- [ ] **Step 4: Chạy `pnpm typecheck && pnpm vitest run apps/web` → PASS; biome trên file đã sửa sạch.**

- [ ] **Step 5: Commit** — `feat(web): quy tắc lịch tự nhiên và cài đặt giãn cách`

---

### Task 8: Kiểm tra cuối

- [ ] **Step 1:** `pnpm typecheck && pnpm vitest run -t '^(?!.*pickSequential)'` → toàn bộ PASS (test `pickSequential` đã lỗi sẵn trên main, xem ledger giai đoạn 1).
- [ ] **Step 2:** `pnpm exec biome check` trên các file đã đổi trong nhánh → không lỗi.
- [ ] **Step 3:** Trên app đang chạy: `curl -s -X POST localhost:3000/api/rules/preview -H 'content-type: application/json' -d '{"pageId":"<id trang thật>","rule":<NATURAL_DEFAULTS>}'` → `times` có 6–9 mốc, đều nằm trong 07–09, 11–13, 19–22 giờ VN; `GET /api/settings` có `globalGapMinutes: 4`, `jitterMinutes: 15`.
