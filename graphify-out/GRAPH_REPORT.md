# Graph Report - Tool_auto_post  (2026-12-19)

## Corpus Check
- 432 files · ~286,101 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 2, .example 1)

## Summary
- 3052 nodes · 8410 edges · 119 communities (107 shown, 12 thin omitted)
- Extraction: 94% EXTRACTED · 6% INFERRED · 0% AMBIGUOUS · INFERRED: 508 edges (avg confidence: 0.92)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `e6e04e84`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- publish-target.ts
- fanpage.tsx
- ref_zod
- caption-ai.service.ts
- pools.routes.test.ts
- ComposerForm.tsx
- createPoolsService
- publishers/index.ts
- PoolAssign.tsx
- TargetsRepository
- fanpage.tsx
- QueueTable.tsx
- media.service.ts
- RulePanel.tsx
- design.tsx
- react
- server/package.json
- drizzle-orm
- deliver-comments.ts
- HttpError
- pillStyle
- web/package.json
- alerts.repository.ts
- fb-schedule-sync.ts
- worker.ts
- link-format.ts
- pool.schema.ts
- settings.service.ts
- http
- host-guard.ts
- container.ts
- AiCaptionModal.tsx
- checks/index.ts
- renderSpintax
- usePalette
- createPoolsRepository
- insights.sync.ts
- compilerOptions
- GraphError
- pools.service.ts
- soan-bai.tsx
- queue.api.ts
- server/src/index.ts
- PublishError
- PoolsRepository
- rescheduleOverdueOfPage
- ScheduleRule
- package.json
- post.schema.ts
- groups.api.ts
- routeTree.gen.ts
- createPublishTargetHandler
- video-list.repository.db.test.ts
- comment-resolver.ts
- publish.repository.db.test.ts
- target-comments.repository.ts
- ingestFile
- Hướng dẫn cài đặt và kết nối ứng dụng
- video-imports.repository.ts
- db
- Thiết kế: khung codebase monorepo (web app đăng bài Facebook)
- completeImport
- createRulesRepository
- biome.json
- pool-parsers.ts
- Thiết kế Đợt 1: Kho Nội dung nâng cao, Kho Link & Spintax mở rộng
- Kho nội dung hợp nhất · Implementation Plan
- describeError
- notifier.ts
- mp4-info.ts
- createInboxService
- createTargetsService
- overview.schema.ts
- theme.ts
- InboxOverview.tsx
- bio.service.ts
- ComposerForm.tsx
- createVideoImportsRepository
- 6. Thiết kế
- video-transfer.test.ts
- startWithBackoff
- VideoLibrary.tsx
- Thiết kế Đợt 2: Comment Nhiều Tầng, Ảnh Kèm Comment & Rải Bù Comment (`backfill-comment`)
- GroupManager.tsx
- PoolList.test.tsx
- HealthStatusCard.tsx
- PoolNote.tsx
- shared/package.json
- createShutdown
- createGroupsRepository
- Review Focus
- createPostsService
- use-pages.ts
- PoolAssign.test.tsx
- Báo cáo: số liệu Facebook ở Tổng quan và bảng Nội dung
- LinkFormatPanel.tsx
- src/config/env.ts
- GroupsRepository
- PagesRepository
- RulesRepository
- app.ts
- sweep
- pages.routes.ts
- Phân tích LoHa Page 6.3.2 (tham khảo để dựng app riêng)
- seed-test-data.mjs
- start.ps1
- parseFolderName
- Tạo caption từ video và lên lịch
- vite-env.d.ts
- pnpm-workspace.yaml
- ComposerForm.test.tsx
- ref_node_fs
- serve-web.ts
- classify-file.ts
- distribute
- Sparkline
- Metric

## God Nodes (most connected - your core abstractions)
1. `usePalette()` - 132 edges
2. `vitest` - 112 edges
3. `HttpError` - 101 edges
4. `http()` - 91 edges
5. `createPoolsService()` - 60 edges
6. `react` - 55 edges
7. `createInboxService()` - 52 edges
8. `antd` - 52 edges
9. `drizzle-orm` - 48 edges
10. `GraphError` - 48 edges

## Surprising Connections (you probably didn't know these)
- `4.1. Facebook Graph API (`apps/server/src/modules/facebook/publishers/post-comment.ts`)` --references--> `createGraphClient()`  [INFERRED]
  docs/superpowers/specs/2026-12-16-comment-nhieu-tang-anh-backfill-design.md → apps/server/src/modules/facebook/graph-client.ts
- `Task 8: Module media (upload stream, kiểm tra, đọc header MP4)` --references--> `readMp4Info()`  [INFERRED]
  docs/superpowers/plans/2026-12-08-B-dang-bai-facebook.md → apps/server/src/modules/media/mp4-info.ts
- `2.1. Enums & Schemas trong `packages/shared/src/pools/pool.schema.ts`` --references--> `normalizeAssignment()`  [INFERRED]
  docs/superpowers/specs/2026-12-16-comment-nhieu-tang-anh-backfill-design.md → apps/server/src/modules/pools/pools.service.ts
- `5.4. Giao diện Web (`apps/web`)` --references--> `usePalette()`  [INFERRED]
  docs/superpowers/specs/2026-12-15-kho-noi-dung-link-spintax-design.md → apps/web/src/shared/ui/atoms/design.tsx
- `Task 14: Web cho Soạn bài` --references--> `renderSpintax()`  [INFERRED]
  docs/superpowers/plans/2026-12-08-B-dang-bai-facebook.md → packages/shared/src/spintax/render-spintax.ts

## Import Cycles
- 2-file cycle: `apps/server/src/modules/scheduling/next-rule-slot.ts -> apps/server/src/modules/scheduling/plan-schedule.ts -> apps/server/src/modules/scheduling/next-rule-slot.ts`

## Communities (119 total, 12 thin omitted)

### Community 0 - "publish-target.ts"
Cohesion: 0.06
Nodes (38): createBackfillCommentHandler(), AT, dir, FB_PUBLISH_UNCONFIRMED, PostState, AT, AT, dir (+30 more)

### Community 1 - "fanpage.tsx"
Cohesion: 0.14
Nodes (27): active(), applyBulkBio(), applySinglePageBio(), checkPage(), fetchPages(), PageCandidate, pageCandidateSchema, postBio() (+19 more)

### Community 2 - "ref_zod"
Cohesion: 0.10
Nodes (32): createApp(), key(), errorHandler(), build(), parse(), readJson(), groupsRoutes(), nameBody (+24 more)

### Community 3 - "caption-ai.service.ts"
Cohesion: 0.06
Nodes (41): BioService, CaptionAiService, captions, createCaptionAiService(), call(), config(), load(), decode() (+33 more)

### Community 4 - "pools.routes.test.ts"
Cohesion: 0.07
Nodes (30): app, headers, pagesService, rulesRepoStub, settings, cleanName(), createGroupsService(), ensureNameFree() (+22 more)

### Community 5 - "ComposerForm.tsx"
Cohesion: 0.10
Nodes (27): BackfillCommentsResult, fetchVariant(), BackfillCommentModal(), handleSubmit(), BackfillMode, isEligibleForBackfill(), SKIP_REASON_LABEL, publishedTarget (+19 more)

### Community 6 - "createPoolsService"
Cohesion: 0.07
Nodes (23): makeHarness(), pickRotating(), cleanName(), cleanTexts(), createPoolsService(), cleanRemovedMedia(), createInMemoryPicker(), normalizeAssignment() (+15 more)

### Community 7 - "publishers/index.ts"
Cohesion: 0.14
Nodes (32): GraphClient, firstMedia(), lookupPermalink(), MIME, readBlob(), videoPermalink(), publish(), inPhase() (+24 more)

### Community 8 - "PoolAssign.tsx"
Cohesion: 0.12
Nodes (33): POOL_KIND_LABEL, PoolAssignment, ConfigEditor(), save(), describe(), text(), poolName(), LinkChoice (+25 more)

### Community 9 - "TargetsRepository"
Cohesion: 0.06
Nodes (22): BioRepository, claim(), createBioRepository(), dto(), eligible(), finalize(), PageRow, createTargetsRepository() (+14 more)

### Community 10 - "fanpage.tsx"
Cohesion: 0.11
Nodes (29): applyRule(), EffectiveRule, effectiveRuleKey(), effectiveSchema, fetchEffectiveRule(), fetchGlobalRule(), fetchOwnRule(), removeOwnRule() (+21 more)

### Community 11 - "QueueTable.tsx"
Cohesion: 0.08
Nodes (26): allowedActions(), CONFLICT_MESSAGE, FB_UNSUPPORTED_NOTE, STATUS_LABEL, TargetAction, ACTION_LABEL, dayLabel(), Dialog (+18 more)

### Community 12 - "media.service.ts"
Cohesion: 0.07
Nodes (30): MEDIA_CLEANUP_CRON, MediaCleanup, MediaRepository, MediaRow, mediaRoutes(), NodeEnv, allFiles(), makeApp() (+22 more)

### Community 13 - "RulePanel.tsx"
Cohesion: 0.09
Nodes (27): RuleSource, chipStyle(), GroupManager(), chip(), close(), submit(), PagesTable(), MODES (+19 more)

### Community 14 - "design.tsx"
Cohesion: 0.08
Nodes (39): dismissAlert(), fetchAlerts(), FIX_ROUTES, fixRoute(), runAlerts(), useAlertActions(), useAlertHistory(), useOpenAlerts() (+31 more)

### Community 15 - "react"
Cohesion: 0.08
Nodes (46): chatsSchema, detectTelegramChats(), fetchSettings(), saveSettings(), saveSettingsPatch(), sendTelegramTest(), SettingsPatch, TelegramChat (+38 more)

### Community 16 - "server/package.json"
Cohesion: 0.07
Nodes (37): dependencies, busboy@^1.6.0, chokidar@^6.0.0, drizzle-orm@^0.45.4, hono@^4.13.23, @hono/node-server@^2.1.11, pg@^8.23.1, pg-boss@^12.41.0 (+29 more)

### Community 17 - "drizzle-orm"
Cohesion: 0.08
Nodes (44): createDb(), bioBatchItems, bioBatches, contentPools, inboxRecent, pageGroups, fbPostStats, pageStatsDaily (+36 more)

### Community 18 - "deliver-comments.ts"
Cohesion: 0.07
Nodes (17): ABORT_ERROR_KINDS, DEFAULT_COMMENT_GAP_MS, DEFAULT_TARGET_STATUSES, DeliverCommentsDeps, DeliverCommentsInput, DeliverCommentsResult, deliverTargetComments(), resolveCommentMedia() (+9 more)

### Community 19 - "HttpError"
Cohesion: 0.13
Nodes (16): HttpError, createBioService(), enqueue(), getBatch(), createPagesService(), fetchAccounts(), requireCredentials(), requirePage() (+8 more)

### Community 20 - "pillStyle"
Cohesion: 0.09
Nodes (31): CONTENT_POOL_KINDS, ContentSection(), SECTIONS, useGroups(), usePages(), uploadCommentImage(), usePoolAssignments(), usePoolItems() (+23 more)

### Community 21 - "web/package.json"
Cohesion: 0.06
Nodes (38): dependencies, antd@^6.7.3, dayjs@^1.11.23, react@^19.3.1, react-dom@^19.3.1, @tanstack/react-query@^5.108.6, @tanstack/react-router@^1.171.0, @tap/shared@workspace:* (+30 more)

### Community 22 - "alerts.repository.ts"
Cohesion: 0.11
Nodes (13): alerts, AlertFinding, AlertsRepository, AlertState, createAlertsService(), finding, runChecks(), Db (+5 more)

### Community 23 - "fb-schedule-sync.ts"
Cohesion: 0.19
Nodes (11): deleteScheduled(), conflict(), createFbScheduleSync(), inWindow(), requireUpcoming(), write(), FbJobs, fbMessage() (+3 more)

### Community 24 - "worker.ts"
Cohesion: 0.10
Nodes (29): ALERTS_CHECK_CRON, alertsCheck(), MAX_CONFIRM_RECHECKS, DAILY_SUMMARY_CRON, PUSH_FB_SCHEDULE_CRON, ALERTS_CHECK, BACKFILL_COMMENT, BackfillCommentJob (+21 more)

### Community 25 - "link-format.ts"
Cohesion: 0.11
Nodes (28): createLinkFormatService(), getRules(), saveRules(), test(), LINK_FORMAT_RULES_KEY, LinkFormatService, normalizeDomain(), normalizeRules() (+20 more)

### Community 26 - "pool.schema.ts"
Cohesion: 0.09
Nodes (33): createBody, fallbackLinkFormat, itemsBody, linkFormatBody, linkFormatTestBody, patchBody, spintaxPreviewBody, addImagePoolItemsBody (+25 more)

### Community 27 - "settings.service.ts"
Cohesion: 0.12
Nodes (15): createCipher(), acct(), Call, exchange, setup(), withPage(), createSettingsService(), toScheduling() (+7 more)

### Community 28 - "http"
Cohesion: 0.14
Nodes (32): RulesSection(), addImagePoolItems(), addPoolItems(), assignBulk(), assignPool(), BulkPoolAssignment, clearPoolItems(), createPool() (+24 more)

### Community 29 - "host-guard.ts"
Cohesion: 0.38
Nodes (4): hostGuard(), originHost(), app, WRITE_METHODS

### Community 30 - "container.ts"
Cohesion: 0.07
Nodes (13): createContainer(), deleteUnreferencedMedia(), createAlertsRepository(), createCheckQueries(), buildChecks(), createRaiseAlert(), createCleanupRepo(), resolveContainedPath() (+5 more)

### Community 31 - "AiCaptionModal.tsx"
Cohesion: 0.14
Nodes (16): fetchPoolItems(), generateCaptions(), ImportPoolItemsInput, AiCaptionModal(), generate(), invalid(), save(), tooLong() (+8 more)

### Community 32 - "checks/index.ts"
Cohesion: 0.12
Nodes (18): CheckQueries, DISK_LOW, DISK_LOW_BYTES, diskLow(), INBOX_MISSING, inboxMissing(), ALL, NO_RULE_WITH_PENDING (+10 more)

### Community 33 - "renderSpintax"
Cohesion: 0.11
Nodes (27): runPreview(), Global Constraints, Kho Nội dung nâng cao, Kho Link & Spintax mở rộng (Đợt 1) — Implementation Plan, Review Focus, Task 1: Spintax mở rộng trong `packages/shared`, Task 4: Drizzle Schema & Migration (`content_pools`, `pool_items`, `pool_assignments`), Task 5: `PoolsRepository` & `PoolsService` mở rộng, Task 6: HTTP Routes mới (`pools.routes.ts`, `link-format.service.ts`, `pages.routes.ts`) (+19 more)

### Community 34 - "usePalette"
Cohesion: 0.07
Nodes (61): useContent(), useOverview(), useSyncOverview(), DailyChart(), DayChart(), dayLabel(), fmt(), fmtDuration() (+53 more)

### Community 35 - "createPoolsRepository"
Cohesion: 0.09
Nodes (9): createPoolsRepository(), applyAssignment(), effectiveAssignment(), effectivePoolId(), findAssignment(), getPoolItems(), load(), parseAssignArgs() (+1 more)

### Community 36 - "insights.sync.ts"
Cohesion: 0.05
Nodes (47): distributionOf(), estimateViewsAtLeast(), median(), MIN_PEERS, retentionAt(), addDays(), createInsightsRepository(), inRange() (+39 more)

### Community 37 - "compilerOptions"
Cohesion: 0.06
Nodes (27): compilerOptions, noEmit, types, extends, include, compilerOptions, jsx, lib (+19 more)

### Community 38 - "GraphError"
Cohesion: 0.10
Nodes (24): createBioBatchHandler(), setup(), createGraphClient(), request(), HOSTS, classifyGraphError(), GraphError, GraphErrorKind (+16 more)

### Community 39 - "pools.service.ts"
Cohesion: 0.06
Nodes (44): InboxRecent, InboxOverview, fakeImports(), makePool(), NOW, RULE, setup(), drop() (+36 more)

### Community 40 - "soan-bai.tsx"
Cohesion: 0.16
Nodes (23): createPost(), generateVideoCaption(), MediaPurpose, MediaUpload, mediaUploadSchema, previewPost(), uploadCommentImage(), uploadMedia() (+15 more)

### Community 41 - "queue.api.ts"
Cohesion: 0.13
Nodes (24): backfillComments(), backfillCommentsResultSchema, cancelTarget(), cleanupPublishedMedia(), downloadTargetsCsv(), fetchTargets(), filterQuery(), guard() (+16 more)

### Community 42 - "server/src/index.ts"
Cohesion: 0.14
Nodes (18): allowedHosts, app, boss, {
  db,
  pool,
  ping,
  bioRepo,
  poolsRepo,
  captionAi,
  settings,
  linkFormat,
  pages,
  groups,
  rules,
  pools,
  alerts,
  insights,
  makeTelegramClient,
  rulesRepo,
  postsRepo,
  targetComments,
  targetsRepo,
  fbSync,
  mediaRepo,
  cleanupRepo,
  mediaDir,
}, enqueue(), env, envFile, mediaService (+10 more)

### Community 43 - "PublishError"
Cohesion: 0.06
Nodes (25): pubErr(), Call, fakeGraph(), postComment(), dir, PublishError, base, base (+17 more)

### Community 44 - "PoolsRepository"
Cohesion: 0.05
Nodes (12): CleanupRepo, createMediaCleanup(), run(), PoolsRepository, Plan Đợt 2: Comment Nhiều Tầng, Ảnh Kèm Comment & Rải Bù Comment (`backfill-comment`), Review Focus, Task 2: Drizzle Schema & Migration `0006` (`posts`, `pool_items`, `pool_assignments`, `post_target_comments`), Task 4: `Media Cleanup` An Toàn, Callback Dọn Ảnh & `PoolsRoutes` (+4 more)

### Community 45 - "rescheduleOverdueOfPage"
Cohesion: 0.36
Nodes (3): RescheduleMissedDeps, rescheduleOverdueOfPage(), missed()

### Community 46 - "ScheduleRule"
Cohesion: 0.07
Nodes (36): @date-fns/tz@^1.5.0, MAX_SHIFTS, Slot, toMediaUrl(), PeekedPoolItem, FbScheduleSync, PostLookup, syncTargetComments() (+28 more)

### Community 47 - "package.json"
Cohesion: 0.09
Nodes (24): devDependencies, @biomejs/biome@^2.6.10, concurrently@^10.1.0, typescript@^7.0.2, vitest@^5.1.2, name, packageManager, pnpm (+16 more)

### Community 48 - "post.schema.ts"
Cohesion: 0.06
Nodes (39): Dashboard, dashboardSchema, fetchDashboard(), useDashboard(), PAGE_STATUSES, pageDto, PUBLISH_MODES, slotDto (+31 more)

### Community 49 - "groups.api.ts"
Cohesion: 0.27
Nodes (10): createGroup(), deleteGroup(), fetchGroups(), movePages(), renameGroup(), setGroupPages(), useGroupMutations(), useInvalidateGroups() (+2 more)

### Community 50 - "routeTree.gen.ts"
Cohesion: 0.06
Nodes (32): @fontsource/be-vietnam-pro@^5.3.1, router, @tanstack/react-router, Register, InboxRecent, clip, mount(), root (+24 more)

### Community 51 - "createPublishTargetHandler"
Cohesion: 0.16
Nodes (12): createPublishTargetHandler(), buildInput(), fail(), handle(), onPublishError(), pushToFacebook(), isOneOf(), PublishTargetDeps (+4 more)

### Community 52 - "video-list.repository.db.test.ts"
Cohesion: 0.12
Nodes (19): media, postTargets, posts, videoImports, createVideoListRepository(), Db, ctx, Db (+11 more)

### Community 53 - "comment-resolver.ts"
Cohesion: 0.28
Nodes (4): CommentResolverPools, resolveLinksForItems(), resolvePageComments(), resolveSeqItem()

### Community 54 - "publish.repository.db.test.ts"
Cohesion: 0.11
Nodes (8): createPostsRepository(), createPublishRepository(), Db, envFile, inTx(), reachable(), Rollback, T()

### Community 55 - "target-comments.repository.ts"
Cohesion: 0.09
Nodes (17): postTargetComments, attachMediaPaths(), createTargetCommentsRepository(), DbClient, mapRow(), NewTargetComment, ReplaceTargetCommentInput, selectColumns (+9 more)

### Community 56 - "ingestFile"
Cohesion: 0.23
Nodes (9): InboxRecentStore, createPost(), historyOf(), ingestFile(), skipFile(), park(), plan(), record() (+1 more)

### Community 57 - "Hướng dẫn cài đặt và kết nối ứng dụng"
Cohesion: 0.09
Nodes (22): 1.1. Phần mềm cần có, 1.2. Chạy lần đầu, 1.3. Tool gồm 3 phần chạy cùng lúc, 1.4. Chạy hằng ngày, 1. Cài phần mềm và chạy ứng dụng, 2.1. Tạo app, 2.2. Thêm quyền, 2.3. Chế độ Development, không cần Meta duyệt (+14 more)

### Community 58 - "video-imports.repository.ts"
Cohesion: 0.12
Nodes (14): active, Db, ctx, Db, envFile, inTx(), Rollback, expires (+6 more)

### Community 59 - "db"
Cohesion: 0.12
Nodes (16): environment, healthcheck, image, ports, volumes, POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER (+8 more)

### Community 60 - "Thiết kế: khung codebase monorepo (web app đăng bài Facebook)"
Cohesion: 0.12
Nodes (15): 1. Mục đích, 2. Mục tiêu / không làm / thất bại, 3. Ràng buộc, 4. Các phương án đã cân nhắc, 5. Những gì người dùng đã quyết, 6.1 Cấu trúc monorepo, 6.2 `apps/server`, 6.3 `apps/web` (+7 more)

### Community 61 - "completeImport"
Cohesion: 0.17
Nodes (8): completeImport(), assertLease(), checkDestination(), update(), newRelPath(), receiveVideo(), DestinationChanged, VideoImportStore

### Community 62 - "createRulesRepository"
Cohesion: 0.09
Nodes (16): createRulesRepository(), effectiveWithSource(), globalRule(), ownerRule(), resolveEffective(), Global Constraints, Kế hoạch C: Tính năng giống LoHa — Implementation Plan, Review Focus (+8 more)

### Community 63 - "biome.json"
Cohesion: 0.13
Nodes (14): files, includes, formatter, indentStyle, indentWidth, quoteStyle, semicolons, javascript (+6 more)

### Community 64 - "pool-parsers.ts"
Cohesion: 0.23
Nodes (13): RFC-4180, Task 2: Pure Pool Parsers (tách block dòng trắng, `.txt`/`.csv` STT, trích STT tên tệp), collectSequentialItems(), CSV_HEADER_NAMES, CsvRow, extractSeqFromFilename(), parseCsvRows(), parsePoolBlocks() (+5 more)

### Community 65 - "Thiết kế Đợt 1: Kho Nội dung nâng cao, Kho Link & Spintax mở rộng"
Cohesion: 0.15
Nodes (12): 1. Mục đích & Vì sao tách Đợt 1, 2. Mục tiêu / Không làm / Coi là thất bại, 3. Ràng buộc kỹ thuật, 5.1. Dữ liệu (`apps/server/src/db/schema/` & `packages/shared`), 5.2. Hàm thuần trong `packages/shared`, 5.4. Giao diện Web (`apps/web`), 5. Thiết kế chi tiết Đợt 1, 6. Phần để bước Lập Plan (`writing-plans`) quyết định chi tiết (+4 more)

### Community 66 - "Kho nội dung hợp nhất · Implementation Plan"
Cohesion: 0.12
Nodes (14): Ghi chú triển khai, Global Constraints, Kho nội dung hợp nhất · Implementation Plan, Review Focus, T2 · Nhận file, chuyển khỏi inbox, khôi phục, T4 · Danh sách video và trạng thái thật, Triển khai sau khi nghiệm thu, Dữ liệu và khôi phục (+6 more)

### Community 67 - "describeError"
Cohesion: 0.20
Nodes (12): INBOX_SCAN_INTERVAL_MS, INBOX_STABLE_MS, startInboxWatcher(), enqueue(), ensureWatching(), scan(), describeError(), captionPrompt() (+4 more)

### Community 68 - "notifier.ts"
Cohesion: 0.08
Nodes (22): makeTelegramClient(), RaiseAlert, createNotifier(), recordSendFailure(), send(), DailyStats, Notifier, TELEGRAM_SEND_FAILED (+14 more)

### Community 69 - "mp4-info.ts"
Cohesion: 0.26
Nodes (9): Box, children(), parseHeader(), parseMoov(), readMp4Info(), box(), ftyp, mvhd() (+1 more)

### Community 70 - "createInboxService"
Cohesion: 0.21
Nodes (8): createInboxService(), applyCaption(), findVideo(), inboxRoot(), scan(), collect(), listFiles(), hasLegacyCaption()

### Community 71 - "createTargetsService"
Cohesion: 0.18
Nodes (13): hasUnescapedLinkPlaceholder(), bad(), createTargetsService(), enqueueAt(), hasAlreadyComments(), load(), peekManualLinks(), validateCommentMedia() (+5 more)

### Community 72 - "overview.schema.ts"
Cohesion: 0.13
Nodes (14): contentDto, ContentDto, contentPost, metric, OVERVIEW_RANGES, overviewDay, OverviewDay, overviewDto (+6 more)

### Community 73 - "theme.ts"
Cohesion: 0.10
Nodes (32): Providers(), queryClient, AVATAR_COLORS, buildTheme(), applyToDocument(), currentMode(), initialMode(), listeners (+24 more)

### Community 74 - "InboxOverview.tsx"
Cohesion: 0.24
Nodes (7): baseName(), folderButton(), folderOf(), InboxOverview(), countFor(), recentTone(), resultDetail()

### Community 75 - "bio.service.ts"
Cohesion: 0.10
Nodes (21): bioRoutes(), parse(), Input, applyBulkBioBody, ApplyBulkBioBody, applyFields, applySinglePageBioBody, ApplySinglePageBioBody (+13 more)

### Community 76 - "ComposerForm.tsx"
Cohesion: 0.10
Nodes (24): ComposerForm(), changeKind(), edit(), pick(), Field(), KIND_PURPOSE, SCHEDULE_HINT, ScheduleMode (+16 more)

### Community 77 - "createVideoImportsRepository"
Cohesion: 0.24
Nodes (3): createVideoImportsRepository(), newLease(), owned()

### Community 78 - "6. Thiết kế"
Cohesion: 0.06
Nodes (30): 1. Mục đích, 2. Mục tiêu / không làm / thất bại, 3. Ràng buộc, 4. Các phương án đã cân nhắc, 5. Những gì người dùng đã quyết, 6.10 Giao diện, 6.11 Chạy hằng ngày (người dùng đã quyết: tự chạy khi bật máy), 6.12 Kiểm chứng (+22 more)

### Community 79 - "video-transfer.test.ts"
Cohesion: 0.24
Nodes (6): regular(), sha256Of(), copyFile(), hash, rename(), transferVideo()

### Community 80 - "startWithBackoff"
Cohesion: 0.14
Nodes (11): absoluteLink(), createConfirmFbPublishedHandler(), createDailyStats(), dailySummary(), startOfVnDay(), mediaCleanup(), pushFbSchedule(), createInboxRecentStore() (+3 more)

### Community 81 - "VideoLibrary.tsx"
Cohesion: 0.06
Nodes (51): alpha(), changeInboxDir(), fetchInbox(), InboxOverview, inboxOverviewSchema, okSchema, openInbox(), syncInbox() (+43 more)

### Community 82 - "Thiết kế Đợt 2: Comment Nhiều Tầng, Ảnh Kèm Comment & Rải Bù Comment (`backfill-comment`)"
Cohesion: 0.17
Nodes (11): 1. Mục tiêu & Nguyên tắc thiết kế, 2.1. Enums & Schemas trong `packages/shared/src/pools/pool.schema.ts`, 2.2. Schemas bài đăng, target & backfill trong `packages/shared/src/posts/post.schema.ts`, 2.3. Pure Helpers trong `@tap/shared`, 2. Kiến trúc dữ liệu & Shared Contracts (`@tap/shared`), 3.1. Cập nhật bảng hiện có, 3.2. Bảng mới `post_target_comments` (`apps/server/src/db/schema/post-target-comments.ts`), 3.3. Migration `0006_*.sql` & Backfill v1 (+3 more)

### Community 83 - "GroupManager.tsx"
Cohesion: 0.24
Nodes (8): @ant-design/icons@^6.3.4, Dialog, DropZone(), PAGE_DRAG_TYPE, readDraggedPages(), rangeIds(), STATUS, @ant-design/icons

### Community 85 - "HealthStatusCard.tsx"
Cohesion: 0.11
Nodes (17): ping(), HealthStatusCard(), Props, DotStatus, StatusDot(), StatusBadge(), Global Constraints, Kế hoạch A: Khung monorepo — Implementation Plan (+9 more)

### Community 86 - "PoolNote.tsx"
Cohesion: 0.22
Nodes (10): CommentConfigNote, describeCommentConfig(), FOLDER_MODE_LABEL, FolderModeNote, isFolderOnlyMode(), PoolCoverage, poolCoverage(), PoolSummaries (+2 more)

### Community 87 - "shared/package.json"
Cohesion: 0.22
Nodes (9): dependencies, zod@^4.6.7, exports, zod, name, private, scripts, typecheck (+1 more)

### Community 88 - "createShutdown"
Cohesion: 0.36
Nodes (3): Closers, createShutdown(), setup()

### Community 90 - "Review Focus"
Cohesion: 0.22
Nodes (8): Review Focus, Task 0: Spike kiểm tra bài đăng có hiện công khai không (cần người dùng), Task 14: Web cho Soạn bài, Task 17: Kiểm chứng thật trên Fanpage test (cần người dùng), Task 3: Schema DB và migration, Task 7: Tính lịch (hàm thuần), Task 8: Module media (upload stream, kiểm tra, đọc header MP4), Task 9: Module posts và targets (xem trước, tạo, hàng đợi, thao tác)

### Community 91 - "createPostsService"
Cohesion: 0.21
Nodes (12): moveFile(), PostsRepository, bad(), createPostsService(), checkLength(), checkMedia(), requireActivePages(), requireFilled() (+4 more)

### Community 92 - "use-pages.ts"
Cohesion: 0.33
Nodes (5): fetchCandidates(), importPages(), ImportPagesModal(), useCandidates(), useImportPages()

### Community 93 - "PoolAssign.test.tsx"
Cohesion: 0.20
Nodes (4): allPools, groups, pages, PoolAssignmentDto

### Community 94 - "Báo cáo: số liệu Facebook ở Tổng quan và bảng Nội dung"
Cohesion: 0.20
Nodes (9): 1. Dữ liệu được lấy thế nào, 2. Số liệu trang (Tổng quan), 3.1. Số Facebook trả về, 3.2. Số tool tự tính, 3.3. Không lấy được và không tính được, 3. Các cột trong bảng Nội dung, 4. Dải tổng trong popup, 5. Khi số liệu trông sai (+1 more)

### Community 95 - "LinkFormatPanel.tsx"
Cohesion: 0.33
Nodes (4): cleanRules(), LinkFormatPanel(), runTest(), save()

### Community 96 - "src/config/env.ts"
Cohesion: 0.20
Nodes (8): Env, envSchema, parseEnv(), K, createBoss(), Bổ sung từ review Kế hoạch A (bắt buộc), Global Constraints, Kế hoạch B: Đăng bài tự động lên Fanpage Facebook — Implementation Plan

### Community 100 - "app.ts"
Cohesion: 0.11
Nodes (14): alertsRoutes(), AlertsService, healthRoutes(), HealthService, insightsRoutes(), InsightsService, PostsService, settingsRoutes() (+6 more)

### Community 101 - "sweep"
Cohesion: 0.36
Nodes (3): resendFbConfirm(), sweep(), SweepDeps

### Community 102 - "pages.routes.ts"
Cohesion: 0.28
Nodes (8): importBody, pagesRoutes(), parse(), patchBody, readJson(), slotsBody, tokenBody, PagesService

### Community 103 - "Phân tích LoHa Page 6.3.2 (tham khảo để dựng app riêng)"
Cohesion: 0.33
Nodes (5): 1. Kiến trúc quan sát được, 2. Bản đồ tính năng (suy ra từ tên module và 256 route API mà UI gọi), 3. Giới hạn của phân tích, 4. Gợi ý cho app riêng, Phân tích LoHa Page 6.3.2 (tham khảo để dựng app riêng)

### Community 104 - "seed-test-data.mjs"
Cohesion: 0.33
Nodes (4): group, pageIds, pages, POOLS

### Community 105 - "start.ps1"
Cohesion: 0.70
Nodes (3): Fail(), Invoke-Logged(), Write-Log()

### Community 106 - "parseFolderName"
Cohesion: 0.50
Nodes (5): groupFolderName(), pageFolderName(), parseFolderName(), sanitizeName(), Task 9: Thư mục nhập

### Community 107 - "Tạo caption từ video và lên lịch"
Cohesion: 0.40
Nodes (4): Chạy tự động, Nhập tự động qua Kho nội dung, Soạn video thủ công, Tạo caption từ video và lên lịch

### Community 112 - "ComposerForm.test.tsx"
Cohesion: 0.25
Nodes (4): pages, setup(), targets, PlannedTarget

### Community 113 - "ref_node_fs"
Cohesion: 0.11
Nodes (16): envFile, poolItems, CleanupCandidate, cleanupMedia(), Db, envFile, inTx(), reachable() (+8 more)

### Community 114 - "serve-web.ts"
Cohesion: 0.43
Nodes (5): isFile(), MIME, serveWeb(), setup(), Task 16: Chạy thật và tự khởi động khi đăng nhập Windows

### Community 115 - "classify-file.ts"
Cohesion: 0.38
Nodes (5): classifyFile(), InboxKind, MIME_BY_EXT, mimeFromPath(), Mp4Info

## Knowledge Gaps
- **1 isolated node(s):** `RFC-4180`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1018 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **12 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `GraphError` to `publish-target.ts`, `ref_zod`, `caption-ai.service.ts`, `pools.routes.test.ts`, `ComposerForm.tsx`, `createPoolsService`, `QueueTable.tsx`, `media.service.ts`, `RulePanel.tsx`, `design.tsx`, `react`, `drizzle-orm`, `deliver-comments.ts`, `web/package.json`, `alerts.repository.ts`, `worker.ts`, `pool.schema.ts`, `settings.service.ts`, `host-guard.ts`, `AiCaptionModal.tsx`, `renderSpintax`, `insights.sync.ts`, `pools.service.ts`, `soan-bai.tsx`, `queue.api.ts`, `PublishError`, `ScheduleRule`, `package.json`, `post.schema.ts`, `routeTree.gen.ts`, `video-list.repository.db.test.ts`, `publish.repository.db.test.ts`, `target-comments.repository.ts`, `video-imports.repository.ts`, `createRulesRepository`, `pool-parsers.ts`, `describeError`, `notifier.ts`, `mp4-info.ts`, `createTargetsService`, `theme.ts`, `bio.service.ts`, `ComposerForm.tsx`, `video-transfer.test.ts`, `GroupManager.tsx`, `PoolList.test.tsx`, `HealthStatusCard.tsx`, `createShutdown`, `PoolAssign.test.tsx`, `LinkFormatPanel.tsx`, `src/config/env.ts`, `app.ts`, `parseFolderName`, `ComposerForm.test.tsx`, `ref_node_fs`, `serve-web.ts`, `classify-file.ts`, `distribute`?**
  _High betweenness centrality (0.093) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `usePalette()` (e.g. with `Task 8: Web API Client & Giao diện Quản lý Kho nâng cao` and `5.4. Giao diện Web (`apps/web`)`) actually correct?**
  _`usePalette()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `RFC-4180` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `publish-target.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05501165501165501 - nodes in this community are weakly interconnected._
- **Why does `usePalette()` connect `usePalette` to `ComposerForm.tsx`, `PoolAssign.tsx`, `fanpage.tsx`, `QueueTable.tsx`, `RulePanel.tsx`, `design.tsx`, `react`, `pillStyle`, `http`, `soan-bai.tsx`, `queue.api.ts`, `Thiết kế Đợt 1: Kho Nội dung nâng cao, Kho Link & Spintax mở rộng`, `theme.ts`, `InboxOverview.tsx`, `ComposerForm.tsx`, `VideoLibrary.tsx`, `GroupManager.tsx`, `PoolNote.tsx`, `LinkFormatPanel.tsx`?**
  _High betweenness centrality (0.039) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `HttpError` (e.g. with `Task 5: Module settings` and `Task 6: Module pages (nhập token, chọn trang, kiểm tra, khung giờ)`) actually correct?**
  _`HttpError` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `fanpage.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.14482758620689656 - nodes in this community are weakly interconnected._