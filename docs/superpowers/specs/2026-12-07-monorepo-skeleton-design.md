# Thiết kế: khung codebase monorepo (web app đăng bài Facebook)

Ngày: 2026-12-07

## 1. Mục đích
Dựng **khung codebase** cho một web app cá nhân có chức năng giống LoHa Page: quản lý Fanpage, kho nội dung, lịch đăng tự động qua Graph API, thông báo Telegram.
Bước này **chỉ dựng khung**: cấu trúc thư mục, công cụ, các kết nối nền, và một lát cắt "health check" xuyên suốt để chứng minh các phần đã nối thông với nhau. Tính năng nghiệp vụ làm ở các bước sau.
Tham khảo tính năng: `docs/phan-tich-loha-page.md`.

## 2. Mục tiêu / không làm / thất bại
- **Mục tiêu**
  - App chạy **nhanh**: giao diện là SPA, chuyển trang tức thì. Khi dev thì khởi động nhanh và sửa code thấy ngay.
  - Code chia thành **đơn vị nguyên tử**: mỗi file một trách nhiệm.
  - UI dùng Ant Design với **bố cục tự do**.
- **Không làm ở bước này**
  - Tính năng nghiệp vụ: Page, token, bài đăng, lịch.
  - Đăng nhập.
  - Docker và deploy.
  - Instagram, AI.
- **Coi là thất bại nếu**
  - Codebase dồn nhiều trách nhiệm vào một file.
  - Có abstraction viết sẵn "để sau dùng" mà chưa có chỗ dùng thật.
  - Dev chậm (cần build trước mới chạy được).

## 3. Ràng buộc
- **Máy:** Windows 11, Node 24.22.3, PostgreSQL 17 cài trực tiếp, Docker 29, git. Chưa có pnpm.
- **Người dùng:** một người, dùng cá nhân, chạy trên máy của mình.
- **Không** sao chép code hay asset từ `_reference/` (bản giải nén LoHa).

## 4. Các phương án đã cân nhắc
| Phương án | Đánh đổi | Kết quả |
| --- | --- | --- |
| Next.js full-stack | Một project duy nhất, nhưng lúc dev chậm và trang dựng trên server không cần thiết cho app cá nhân | Loại, vì người dùng ưu tiên tốc độ |
| **Vite SPA + Hono + Postgres/pg-boss** | Nhanh và nhẹ, nhưng phải quản lý 2 app trong một monorepo | **Chọn** |
| Tailwind + shadcn/ui | Linh hoạt nhưng tự làm nhiều | Loại, vì người dùng thích Ant Design |
| Ant Design Pro Components | Ra màn hình nhanh nhưng bị khoá vào bố cục Pro | Loại, vì người dùng muốn bố cục tự do |
| Cách chia "nguyên tử": A (Atomic Design), B (theo tính năng), C (mỗi hàm một file) | A dễ tái sử dụng UI, B gọn theo tính năng, C quá vụn | **Kết hợp A + B** (người dùng chọn) |

## 5. Những gì người dùng đã quyết
- Kiến trúc web app (không dùng Electron).
- Stack: Vite + React + TypeScript, Ant Design thuần, TanStack Query, Hono, PostgreSQL + Drizzle, pg-boss, monorepo có `packages/shared`.
- Cách chia code: **Atomic Design cho UI dùng chung** kết hợp **module theo tính năng**.
- Ưu tiên tốc độ.

## 6. Thiết kế

### 6.1 Cấu trúc monorepo
```
/
├─ apps/
│  ├─ web/                 # Vite + React SPA
│  └─ server/              # Hono API + worker (2 điểm vào, cùng codebase)
├─ packages/
│  └─ shared/              # schema Zod, type, hằng số dùng chung (dùng thẳng từ source, không build)
├─ docs/
├─ .env.example
├─ pnpm-workspace.yaml
├─ biome.json
└─ tsconfig.base.json
```

### 6.2 `apps/server`
```
src/
├─ index.ts                # điểm vào API: khởi động HTTP server
├─ worker.ts               # điểm vào worker: khởi động pg-boss (handler thêm khi có job thật)
├─ app.ts                  # tạo Hono app, gắn các route module (không listen)
├─ config/env.ts           # đọc + validate biến môi trường bằng Zod (nguồn duy nhất)
├─ db/
│  ├─ client.ts            # kết nối Drizzle + pg
│  ├─ schema/index.ts      # gom export các bảng (mỗi bảng 1 file khi có)
│  └─ migrations/          # do drizzle-kit sinh
├─ jobs/
│  └─ boss.ts              # tạo instance pg-boss
├─ lib/
│  └─ http-error.ts        # lỗi HTTP chuẩn + error handler
└─ modules/
   └─ health/
      ├─ health.routes.ts      # route: GET /api/health
      ├─ health.service.ts     # logic: kiểm tra DB
      └─ health.service.test.ts
```
Quy ước mỗi module: `*.routes.ts` (nhận request và validate) → `*.service.ts` (nghiệp vụ) → `*.repository.ts` (truy vấn DB, chỉ thêm khi module có bảng). Không gọi tắt qua tầng.

### 6.3 `apps/web`
```
src/
├─ main.tsx                # mount app
├─ app/
│  ├─ providers.tsx        # QueryClient + ConfigProvider (theme, locale vi_VN)
│  ├─ theme.ts             # theme token Ant Design
│  └─ router.tsx           # tạo router
├─ routes/                 # route theo file (TanStack Router)
│  ├─ __root.tsx           # gắn AppShell
│  └─ index.tsx            # trang Tổng quan (hiển thị trạng thái health)
├─ features/
│  └─ health/
│     ├─ health.api.ts             # gọi GET /api/health
│     ├─ use-health.ts             # hook TanStack Query
│     └─ ui/HealthStatusCard.tsx   # hiển thị trạng thái
└─ shared/
   ├─ config/env.ts        # biến môi trường phía client
   ├─ lib/http.ts          # wrapper fetch (base URL, parse lỗi)
   └─ ui/
      ├─ atoms/            # bọc 1 component antd + quy ước riêng (vd StatusDot)
      ├─ molecules/        # ghép vài atom (vd StatusBadge = dot + label)
      └─ organisms/        # khối giao diện lớn (vd AppShell = Layout + Sider + Menu)
```
- Chỉ tạo atom hay molecule khi có chỗ dùng thật. Khung ban đầu chỉ có đúng những gì trang Tổng quan và AppShell cần.
- Phân tầng: `features` được dùng `shared/ui`, còn `shared` không import ngược `features`. `routes` ghép các `features` lại.

### 6.4 `packages/shared`
```
src/
├─ index.ts
└─ health/health.schema.ts   # Zod schema của response health, dùng ở cả server và web
```

### 6.5 Luồng dev
- `pnpm dev` chạy song song: `web` (Vite, proxy `/api` sang server), `server` (API, tự reload bằng `tsx watch`), và `worker`.
- Postgres: dùng **PostgreSQL 17 sẵn có trên máy**, khai báo qua `DATABASE_URL` trong `.env`. pg-boss tự tạo schema riêng của nó.
- Khi chạy thật (sau này): Hono phục vụ luôn bản build của web. Phần này chưa làm ở bước này.

### 6.6 Kiểm chứng của bước này
- `pnpm typecheck`, `pnpm lint`, `pnpm test` đều qua.
- `pnpm dev` chạy lên. Mở web thấy trang Tổng quan báo API và DB "OK". Log worker báo pg-boss đã khởi động.

## 7. Phần để người làm tự quyết
- Phiên bản cụ thể của các thư viện: lấy bản ổn định mới nhất lúc cài, và kiểm tra Ant Design tương thích với phiên bản React đã chọn.
- Cấu hình chi tiết của Biome, tsconfig, Vitest.
- Tên database dev, cổng (mặc định: web 5173, server 3000).

## 8. Các lựa chọn do Claude quyết (người dùng có thể sửa)
- **pnpm workspaces** (bật qua corepack), không dùng Turborepo: monorepo chỉ có 3 package, không cần thêm công cụ điều phối.
- **Biome** thay cho ESLint + Prettier: một công cụ, chạy rất nhanh.
- **Vitest** để test.
- **TanStack Router theo file**: có type an toàn và tự chia nhỏ code theo trang.
- Dev dùng Postgres có sẵn trên máy, **chưa** dùng Docker Compose.
- Chạy `git init` kèm `.gitignore` (loại trừ `_reference/`, file `.exe`, `.env`). **Không commit** khi chưa được yêu cầu.
- **Service nhận phụ thuộc qua tham số** (ví dụ `createHealthService({ pingDb })`), không import thẳng `db/client.ts`. Nhờ vậy test đơn vị chạy được mà không cần Postgres, và đây là khuôn mẫu cho mọi service sau này. Hàm tạo cụ thể được nối ở `app.ts`. Test tích hợp với DB thật chưa làm ở bước này.
- **Contract `/api/health`:** luôn trả HTTP 200 với `{ api: "ok", db: "ok" | "error", checkedAt }`. Trang Tổng quan hiển thị trạng thái của từng phần. Lỗi mạng hoặc 5xx vẫn đi theo nhánh lỗi chung của `http.ts`.
- **Menu AppShell** lúc đầu chỉ có mục "Tổng quan". Các mục khác thêm khi làm tính năng tương ứng.
- **Worker** chưa có handler nào. Bước này chỉ kiểm tra pg-boss khởi động được (có log) và tắt gọn khi nhận SIGINT/SIGTERM.
