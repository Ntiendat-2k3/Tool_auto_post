# Kế hoạch A: Khung monorepo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dựng khung monorepo (web SPA + API + worker + Postgres) có lát cắt `/api/health` chạy xuyên suốt, làm nền cho Kế hoạch B.

**Architecture:** pnpm workspaces gồm `apps/web` (Vite + React + Ant Design + TanStack Router/Query), `apps/server` (Hono, 2 điểm vào `index.ts` cho API và `worker.ts` cho pg-boss) và `packages/shared` (Zod, dùng thẳng từ source, không build). Postgres 17 chạy bằng Docker Compose. Service nhận phụ thuộc qua tham số để test không cần DB.

**Tech Stack:** Node 26.12.1, pnpm, TypeScript, Vite, React 19, antd 6, @tanstack/react-router (file-based) + @tanstack/react-query, Hono + @hono/node-server, drizzle-orm + pg + drizzle-kit, pg-boss 12, Zod 4, Vitest, Biome, tsx, Docker Compose (postgres:17).

**Spec:** `docs/superpowers/specs/2026-12-07-monorepo-skeleton-design.md`, có các điều chỉnh ở mục 3 và 6.1 của `docs/superpowers/specs/2026-12-08-dang-bai-facebook-design.md`.

## Global Constraints
- Node **26.12.1**. Node 26 **không còn corepack** ⇒ cài pnpm bằng `npm i -g pnpm` và ghim `"packageManager"` trong `package.json` gốc.
- Postgres 17 chạy bằng **Docker Compose**, service `db`, cổng `5432`. Không cài Postgres trực tiếp.
- Cổng mặc định: web `5173`, server `3000`. Server chỉ bind `127.0.0.1`.
- `packages/shared` dùng thẳng từ source (`"exports": { ".": "./src/index.ts" }`), không có bước build.
- Mỗi file một trách nhiệm. Không viết abstraction chưa có chỗ dùng. Chỉ tạo atom hay molecule khi có chỗ dùng thật.
- Module server theo khuôn `*.routes.ts → *.service.ts → *.repository.ts`, không gọi tắt qua tầng. `shared/` phía web không import `features/`.
- Service nhận phụ thuộc qua tham số, ví dụ `createHealthService({ pingDb })`. Phần nối dây nằm ở `app.ts`.
- Không sao chép code hay asset từ `_reference/`.
- Thư mục `data/` và `.env` nằm trong `.gitignore`.
- Lấy phiên bản thư viện ổn định mới nhất lúc cài. Với pg-boss 12, đọc README của đúng bản đó vì API của nó đổi giữa các bản lớn.

## Review Focus
- **Docker Desktop chưa chạy** khi gọi `pnpm dev`: server vẫn phải lên, và `/api/health` trả `db: "error"` chứ không làm server crash. Có test ở Task 3.
- **`.env` thiếu hoặc sai `DATABASE_URL`:** server dừng ngay với thông báo chỉ rõ biến nào sai, không chạy tiếp với giá trị `undefined`. Có test ở Task 3.
- **API không trả lời** (server chưa bật): trang Tổng quan hiện trạng thái lỗi, không màn trắng. Có test ở Task 5.
- **Worker nhận Ctrl+C** khi pg-boss đang chạy: tắt gọn, không treo tiến trình. Kiểm tra thủ công ở Task 4.
- **Dọn file sinh tự động:** `routeTree.gen.ts` và `migrations/` không bị Biome báo lỗi format. Kiểm tra ở Task 6.

---

### Task 1: Công cụ monorepo và Postgres

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `biome.json`, `vitest.config.ts`, `docker-compose.yml`, `.env.example`
- Modify: `.gitignore` (thêm `data/`)

**Interfaces:**
- Produces: các script gốc `pnpm dev | typecheck | lint | test | db:up`. `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/tool_auto_post`.

- [ ] **Step 1:** `npm i -g pnpm`, rồi chạy `pnpm --version` để xác nhận đã cài.
- [ ] **Step 2:** Tạo `pnpm-workspace.yaml` (`apps/*`, `packages/*`), `package.json` gốc.
  - Có `"private": true` và `"packageManager": "pnpm@<bản vừa cài>"`.
  - devDeps: `typescript`, `@biomejs/biome`, `vitest`.
  - Scripts:
    - `typecheck`: `pnpm -r typecheck`
    - `lint`: `biome check .`
    - `test`: `vitest run`
    - `db:up`: `docker compose up -d db`
- [ ] **Step 3:** Tạo `tsconfig.base.json` (strict, `module`/`moduleResolution` là `bundler`, `target` ES2023, `noUncheckedIndexedAccess`).
- [ ] **Step 4:** Tạo `biome.json`, bỏ qua `**/routeTree.gen.ts`, `**/migrations/**`, `**/dist/**`, `_reference/**`, `data/**`.
- [ ] **Step 5:** Tạo `vitest.config.ts` với `test.projects: ['packages/*', 'apps/*']`.
- [ ] **Step 6:** Tạo `docker-compose.yml`:
  - service `db`, image `postgres:17`;
  - env `POSTGRES_USER=postgres`, `POSTGRES_PASSWORD=postgres`, `POSTGRES_DB=tool_auto_post`;
  - port `127.0.0.1:5432:5432`, volume có tên `pgdata`;
  - healthcheck `pg_isready`.
- [ ] **Step 7:** Tạo `.env.example` với `DATABASE_URL` như trên và `PORT=3000`. Copy thành `.env`.
- [ ] **Step 8:** Chạy `pnpm install`, rồi `pnpm db:up`, rồi `docker compose ps`. Expected: `db` ở trạng thái `healthy`.
- [ ] **Step 9:** Chạy `pnpm lint`. Expected: không có lỗi.
- [ ] **Step 10:** Commit `chore: công cụ monorepo, biome, vitest, postgres compose`.

### Task 2: `packages/shared` với schema health

**Files:**
- Create: `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/src/index.ts`, `packages/shared/src/health/health.schema.ts`
- Test: `packages/shared/src/health/health.schema.test.ts`

**Interfaces:**
- Produces:
  - `healthResponseSchema`: `z.object({ api: z.literal('ok'), db: z.enum(['ok','error']), checkedAt: z.iso.datetime() })`.
  - `type HealthResponse = z.infer<typeof healthResponseSchema>`.
  - Package tên `@tap/shared`.

- [ ] **Step 1: Write the failing test.**
  - `healthResponseSchema.parse({ api:'ok', db:'error', checkedAt: new Date().toISOString() })` không ném lỗi.
  - `.safeParse({ api:'ok', db:'down', checkedAt:'x' }).success === false`.
- [ ] **Step 2:** Chạy `pnpm vitest run packages/shared`. Expected: FAIL (module không tồn tại).
- [ ] **Step 3:** Viết schema, export từ `src/index.ts`. `package.json` có `"exports": { ".": "./src/index.ts" }`, script `typecheck: tsc --noEmit`, dependency `zod`.
- [ ] **Step 4:** Chạy lại test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(shared): schema health`.

### Task 3: Server API với health

**Files:**
- Create:
  - `apps/server/package.json`, `apps/server/tsconfig.json`, `apps/server/drizzle.config.ts`
  - `src/config/env.ts`, `src/db/client.ts`, `src/db/schema/index.ts`
  - `src/lib/http-error.ts`
  - `src/modules/health/health.service.ts`, `src/modules/health/health.routes.ts`
  - `src/app.ts`, `src/index.ts`
- Test: `src/config/env.test.ts`, `src/modules/health/health.service.test.ts`, `src/app.test.ts`

**Interfaces:**
- Consumes: `healthResponseSchema` (Task 2).
- Produces:
  - `parseEnv(raw: Record<string,string|undefined>): Env`, với `Env = { DATABASE_URL: string; PORT: number }`. Hàm này ném lỗi kèm tên biến sai. Kế hoạch B sẽ thêm biến vào đây.
  - `export const env = parseEnv(process.env)`.
  - `createDb(url: string): { db: NodePgDatabase; pool: Pool; ping(): Promise<void> }`.
  - `createHealthService(deps: { pingDb: () => Promise<void>; now?: () => Date }): { check(): Promise<HealthResponse> }`.
  - `healthRoutes(svc): Hono`, mount tại `/api/health`.
  - `HttpError(status: number, code: string, message: string)` và `errorHandler: ErrorHandler` (trả `{ error: { code, message } }`).
  - `createApp(deps: { health: HealthService }): Hono`. Kế hoạch B thêm dependency vào `deps`.

- [ ] **Step 1: Write the failing tests.**
  - `parseEnv({})` ném lỗi có chứa `DATABASE_URL`.
  - `parseEnv({ DATABASE_URL:'postgres://a', PORT:'3000' }).PORT === 3000`.
  - `createHealthService({ pingDb: async()=>{}, now:()=>new Date('2026-01-01T00:00:00Z') }).check()` trả `{ api:'ok', db:'ok', checkedAt:'2026-01-01T00:00:00.000Z' }`.
  - `pingDb` ném lỗi ⇒ `db: 'error'` (không ném ra ngoài).
  - `createApp(...)`, rồi `app.request('/api/health')` ⇒ status 200 và body khớp `healthResponseSchema`.
  - `app.request('/api/khong-co')` ⇒ 404 dạng `{ error: { code: 'not_found' } }`.
- [ ] **Step 2:** Chạy `pnpm vitest run apps/server`. Expected: FAIL.
- [ ] **Step 3:** Cài deps: `hono`, `@hono/node-server`, `drizzle-orm`, `pg`, `zod`, `@tap/shared` (`workspace:*`); dev: `drizzle-kit`, `tsx`, `@types/pg`, `@types/node`.
- [ ] **Step 4:** Viết `env.ts`, `client.ts` (`ping` = `select 1`), `schema/index.ts` (để trống, chỉ có `export {}`), `http-error.ts`, health service/routes, `app.ts`.
  - `index.ts` gọi `serve({ fetch: app.fetch, port: env.PORT, hostname: '127.0.0.1' })`.
  - `drizzle.config.ts` trỏ `src/db/schema`, out `src/db/migrations`.
  - Scripts:
    - `dev`: `tsx watch src/index.ts`
    - `typecheck`
    - `db:generate`: `drizzle-kit generate`
    - `db:migrate`: `drizzle-kit migrate`
- [ ] **Step 5:** Chạy test. Expected: PASS.
- [ ] **Step 6:** Chạy `pnpm --filter server dev`, rồi `curl http://127.0.0.1:3000/api/health`. Expected: có `"db":"ok"`. Sau đó `docker compose stop db`, chạy lại curl. Expected: `"db":"error"`, server vẫn sống. Cuối cùng `docker compose start db`.
- [ ] **Step 7:** Commit `feat(server): hono app, env, db client, health`.

### Task 4: Worker pg-boss

**Files:**
- Create: `apps/server/src/jobs/boss.ts`, `apps/server/src/worker.ts`

**Interfaces:**
- Produces: `createBoss(url: string): PgBoss`, chưa gọi `start`. Kế hoạch B thêm việc tạo queue và đăng ký handler ở `worker.ts`.

- [ ] **Step 1:** Cài `pg-boss`. Viết `boss.ts`.
  - `worker.ts` gọi `await boss.start()`, rồi log `pg-boss started`.
  - Bắt `SIGINT`/`SIGTERM`: `await boss.stop({ graceful: true })`, rồi `process.exit(0)`.
  - Thêm script `worker`: `tsx watch src/worker.ts`.
- [ ] **Step 2:** Chạy `pnpm --filter server worker`. Expected: log `pg-boss started`. Nhấn Ctrl+C. Expected: tiến trình thoát trong vài giây.
- [ ] **Step 3:** Commit `feat(server): worker pg-boss khởi động và tắt gọn`.

### Task 5: Web SPA với AppShell và trang Tổng quan

**Files:**
- Create:
  - `apps/web/package.json`, `apps/web/tsconfig.json`, `apps/web/vite.config.ts`, `apps/web/index.html`
  - `src/main.tsx`, `src/app/providers.tsx`, `src/app/theme.ts`, `src/app/router.tsx`
  - `src/routes/__root.tsx`, `src/routes/index.tsx`
  - `src/shared/config/env.ts`, `src/shared/lib/http.ts`
  - `src/shared/ui/atoms/StatusDot.tsx`, `src/shared/ui/molecules/StatusBadge.tsx`, `src/shared/ui/organisms/AppShell.tsx`
  - `src/features/health/health.api.ts`, `src/features/health/use-health.ts`, `src/features/health/ui/HealthStatusCard.tsx`
- Test: `src/shared/lib/http.test.ts`, `src/features/health/ui/HealthStatusCard.test.tsx`

**Interfaces:**
- Consumes: `healthResponseSchema`, `HealthResponse`.
- Produces:
  - `http<T>(path: string, init?: RequestInit & { schema?: ZodType<T> }): Promise<T>`. Lỗi mạng hoặc status ≥ 400 ném `ApiError { status: number; code: string; message: string }`.
  - `AppShell({ children })`, menu lấy từ mảng `menuItems` (lúc đầu chỉ có Tổng quan). Kế hoạch B thêm mục vào đây.
  - `StatusBadge({ status: 'ok'|'error'|'loading', label })`.

- [ ] **Step 1: Write the failing tests** (môi trường `jsdom`, `@testing-library/react`).
  - `http` với `fetch` giả trả 500 `{error:{code:'x',message:'m'}}` ⇒ ném `ApiError` có `status 500` và `code 'x'`.
  - `fetch` giả reject ⇒ `ApiError` có `status 0`, `code 'network'`.
  - `HealthStatusCard`:
    - `{api:'ok', db:'error'}` ⇒ hiện "API: OK" và "Cơ sở dữ liệu: Lỗi".
    - Khi query lỗi ⇒ hiện "Không kết nối được API".
- [ ] **Step 2:** Chạy `pnpm vitest run apps/web`. Expected: FAIL.
- [ ] **Step 3:** Cài deps:
  - `react`, `react-dom`, `antd`, `@ant-design/icons`, `dayjs`, `@tanstack/react-query`, `@tanstack/react-router`, `zod`, `@tap/shared`;
  - dev: `vite`, `@vitejs/plugin-react`, `@tanstack/router-plugin`, `jsdom`, `@testing-library/react`, types.
- [ ] **Step 4:** Viết code.
  - `vite.config.ts`: plugin router (file-based), proxy `/api` → `http://127.0.0.1:3000`, `test.environment: 'jsdom'`.
  - `providers.tsx`: `QueryClientProvider` + `ConfigProvider` (`locale vi_VN`, theme).
  - `HealthStatusCard` nhận `query` qua props (để test không cần QueryClient) hoặc được bọc provider trong test, người làm chọn.
- [ ] **Step 5:** Chạy test. Expected: PASS. Chạy `pnpm --filter web dev`, mở `http://127.0.0.1:5173`. Expected: AppShell có menu Tổng quan và thẻ health báo OK/OK.
- [ ] **Step 6:** Commit `feat(web): app shell, trang tổng quan, health`.

### Task 6: `pnpm dev` chạy song song và kiểm chứng khung

**Files:**
- Modify: `package.json` gốc (script `dev`)

- [ ] **Step 1:** Script gốc `dev` chạy song song `web dev`, `server dev`, `server worker` (`pnpm -r --parallel` với filter, hoặc gói `concurrently`, người làm chọn).
- [ ] **Step 2:** Chạy `pnpm typecheck && pnpm lint && pnpm test`. Expected: tất cả qua, không lỗi Biome ở `routeTree.gen.ts` hay `migrations/`.
- [ ] **Step 3:** Chạy `pnpm dev`. Mở web, thấy API và DB báo OK. Log worker có `pg-boss started`.
- [ ] **Step 4:** Commit `chore: pnpm dev chạy web, api, worker`.
