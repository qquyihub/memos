# 官方上游同步记录

本文件记录本仓库对 usememos/memos 的功能、页面、API 和依赖同步情况。

## 当前基线

| 项目 | 值 |
|---|---|
| 稳定目标版本 | 26.11.3 |
| 稳定版本发布日期 | 2026-11-28 |
| Preview 参考 | 26.12.0-rc.2 |
| Preview 发布日期 | 2026-12-22 |
| 本仓库 main 检查时 HEAD | `1500f8ea0abd366fb26a8f1affc11a13748264e7`（PR #29 与后续基线文档更新后） |
| 本仓库检查日期 | 2027-01-02 |

当前基线仅说明计划依据，不代表本项目已经完成对应版本的功能对齐。

## 同步记录

| 日期 | 上游版本 / SHA | 本地分支 / PR | 同步范围 | 测试结果 | 结论 |
|---|---|---|---|---|---|
| 2027-01-01 | 26.11.3 / Release tag | docs/upstream-parity-plan-2027-01 → PR #3 | 建立基线、功能矩阵和工程规范 | 文档审查 | 已合并 |
| 2027-01-01 | 26.11.3 / `09a874553a767d0b627c430b896809cf4cf8c3e6` | `fix/p0-space-access-parity-2027-01` / PR #4 | 统一 Memo audience、Space membership、评论/反应参与、附件读写与集合过滤；增加 former-member、admin point-read、independent comment regression tests | Actions run #13：backend typecheck + 32/32 Worker tests、frontend tests、frontend build 全部通过 | 已合并；Space timeline UI 与全量权限验收仍待完成 |
| 2027-01-01 | 26.11.3 / project extension | `fix/p0-space-access-parity-2027-01` / PR #5 | 保留个人与 Explore RSS 匿名 URL；修复个人 Feed 置顶优先导致的时间排序偏差；增加公开范围、XML 转义、缓存和匿名访问回归测试 | PR 已合并；RSS 回归覆盖随 PR 提交 | 已合并；不涉及 D1 schema 或生产部署 |
| 2027-01-01 | 26.11.3 / project extension | `feat/space-rss-member-subscriptions-2027-01` / PR #6 | 新增 Space 公开 RSS 与成员专属 token Feed；加入令牌哈希存储、原子数量上限、成员离开撤销、Space 页面订阅管理、权限与缓存隔离测试 | Actions run #23：`npx tsc --noEmit`、Worker tests 39/39、frontend tests、frontend production build 全部通过 | 已合并；需在部署时应用 migration 0005，尚未进行生产验证 |
| 2027-01-01 | 26.11.3 / Space timeline UI | `feat/space-shared-timeline-parity-20270101` / PR #9 | Space timeline displays memo creators, retains the shared `space == spaces/{uid}` filter, and uses chronological order without personal pin priority | GitHub Actions CI passed; PR merged | Partial increment; place navigation and Space management separation remain open |
| 2027-01-01 | 26.11.3 / Places navigation | `feat/space-place-switcher-20270101` / PR #10 | Adds a Home / Explore / Spaces place switcher, moves those destinations out of the primary navigation list, supports creating a Space from the switcher, and tests route-to-place selection | GitHub Actions CI run #35 succeeded | Merged; cross-page Space scope persistence and account/sidebar layout parity remain open |
| 2027-01-01 | Cloudflare routing / project extension | `fix/space-rss-worker-first-routing-2027-01` / PR #7 | 在 `wrangler.toml` 增加精确 `/spaces/*/rss.xml` Worker-first 匹配，并增加防止 SPA 页面路由回归的测试 | GitHub CI：Worker tests 40/40、前端测试与构建通过；当时 Cloudflare preview 显示 Failed / Not deployed | 已合并；后续用户确认当前环境 RSS 各模式可用；更换部署环境或修改 RSS 时重新回归 |

| 2027-01-01 | 26.11.3 / Space timeline and management separation | `feat/space-timeline-settings-split-20270101` / PR #11 merged | Adds a dedicated `/spaces/:spaceUid` shared timeline under MainLayout and moves Space metadata, members, invitations, and RSS controls to `/spaces/:spaceUid/settings`; constrains Space explorer context and preserves RSS controls | Backend, frontend tests and build passed; browser and multi-member permission checks remain open | Merged; partial implementation, not yet fully accepted |

### 2027-01-01 — Creator Place and Memo context actions (PR #15 merged)

- Home now scopes Calendar, Map, and Attachment Library to the current user's authored memos; Explore remains global readable scope; Space uses the selected shared Space scope.
- Attachment creator filtering is enforced by Worker queries and preserves the current user's own unattached files while retaining memo visibility authorization.
- Carries PR #14's Memo-card right-click More menu behavior, preserving native browser context menus for links, images, media, controls, editable content and selected text.
- Added Worker regressions for creator scope, public memo visibility, unattached files, malformed filters and context-menu target handling.
- Backend and frontend CI passed. Browser verification on desktop and mobile remains open. Merge commit: `c620a3ea092e5e0ed3a6a27fc9195b092aa52cf7`.

### 2027-01-01 — Calendar month pagination and overflow (PR #16 merged)

- Replaced the one-shot month query with automatic pagination so months are not silently truncated at 1,000 memos.
- Day cells show two rows on narrow screens and three on desktop, with localized `+N more` for remaining entries.
- Corrected selected-day end calculation to use the next local calendar date across daylight-saving transitions.
- Added day-preview unit tests. Backend and frontend CI passed; browser layout and calendar interaction verification remain open.
- Merge commit: `e742df7dc95191bc7b38dcc6de8ca1704bc70df4`.

### 2027-01-01 — AI Provider API key write-only security (PR #17 merged)

- AI instance settings now redact provider `apiKey` for administrators as well as ordinary users, while retaining `apiKeySet` and deriving a masked `apiKeyHint` from the stored key instead of trusting a persisted hint.
- Applied the same redaction to direct GET and PATCH responses; the existing batch handler also uses the same sanitizer, although its route is not exposed by the current API route contract.
- Versioned the AI setting cache key and invalidate both legacy and new keys so a previously cached administrator response cannot continue exposing a secret after rollout.
- Added Worker regressions for admin/user direct GET, PATCH response redaction, spoofed unmasked apiKeyHint prevention, and server-side secret persistence.
- PR #17 merged after backend tests, frontend tests and production build succeeded; no schema migration or change to the existing Workers AI transcription route.

### 2027-01-01 — AI Provider type catalog API (PR #18 merged)

- Added the administrator-only `GET /api/v1/ai/providerTypes` endpoint.
- Returns the eight 26.11.3 provider types in upstream picker order, including default endpoint, API-key requirement and URL, local-service marker, and supported capabilities with suggested models.
- Type numeric values follow the stable `InstanceSetting.AIProviderType` enum: OpenAI, Gemini, Anthropic, DeepSeek, OpenRouter, Ollama, OpenAI-compatible, and Anthropic-compatible.
- Added route tests for unauthenticated denial, ordinary-user denial, catalog size/order, and capability metadata.
- PR #18 merged after backend and frontend tests/build passed. No D1 migration or RSS changes.

### 2027-01-01 — AI Provider model listing API (PR #19 merged)

- Added administrator-only `GET /api/v1/ai/providers/{providerId}/models`.
- Resolves provider configuration from the AI setting without returning or logging the stored API key.
- Implements model-list response parsing for OpenAI-compatible, Gemini, Anthropic-compatible and Ollama endpoints, including Gemini generation-capability filtering and bounded cursor pagination.
- Uses a 15-second timeout, a 1 MiB response limit, a 2,000-model cap, manual redirect handling, HTTPS when an API key is present, and rejects localhost/private IP literal endpoints because Cloudflare Workers cannot reach the user's LAN.
- Added route regressions for access control, sorted/deduplicated model results, authorization headers, Gemini filtering, private endpoint rejection and redirect refusal.
- Backend typecheck and security tests plus frontend tests/build passed. Cloudflare preview build failed without actionable annotations and was not deployed; the same Cloudflare integration failure is recorded on PR #13, #15 and #17. Merge commit: `6f4a17f0d36dcde2c1a7af38fb878f892e118a6f`. No production deployment, D1 migration or RSS changes.

### 2027-01-01 — AI Provider setting validation and connection checks (PR #20 merged)

- Restricts AI instance setting reads to administrators, matching upstream 26.11.3; ordinary users receive no provider endpoints or configuration.
- Validates the eight supported provider types, unique IDs, titles, endpoint URLs, required API keys, capability/model references, transcription language and prompt limits.
- An empty API key reuses the stored key only when provider ID, type and endpoint still identify the same connection. Changing type or endpoint requires a new key; keys are never returned in responses.
- New or changed external providers are checked through the bounded model-list request before settings are persisted. Unchanged providers are not contacted.
- Preserves the project's existing Cloudflare Workers AI transcription provider as a built-in extension without pretending it is an upstream BYOK provider.
- Adds security regressions for admin-only reads, secret preservation, endpoint/key changes and built-in Workers AI compatibility.
- Backend and frontend tests/build passed; PR #20 merged as `4366cda73f01303f996b52e930c90eaaa7f9d3d7`. No D1 schema migration or production deployment.

### 2027-01-01 — Multi-provider AI settings UI and external transcription (PR #21 merged)

- Replaces the Cloudflare-only settings screen with provider CRUD for the eight catalogued provider types while retaining the existing Cloudflare Workers AI built-in provider.
- Adds masked-key state, same-connection key reuse, required re-entry when type / endpoint changes, default endpoint guidance, and public endpoint guidance for Ollama on Cloudflare Workers.
- Adds transcription provider selection, model discovery with manual model entry fallback, language and prompt configuration.
- Implements OpenAI-compatible multipart transcription and Gemini inline-audio transcription; OpenRouter / OpenAI-compatible endpoints use the OpenAI transcription protocol.
- Preserves text-generation configuration in settings and clears provider references when deleting or changing a provider that no longer supports the selected capability.
- Adds Worker request tests for OpenAI-compatible and Gemini transcription, including server-side authorization headers and response parsing.
- Backend typecheck/security regressions and frontend tests/build passed. Cloudflare Workers preview build failed and reported `Not deployed`; this is consistent with the recurring Cloudflare build-integration failure on earlier PRs and must be resolved separately before deployment. Merge commit: `6fad6c1f237eb5c7574f86ab4766c26d2a0f03a8`. Browser QA remains open. SuggestTags / text-generation execution and Playground remain incomplete. No D1 migration or production deployment.

### 2027-01-01 — AI text generation, SuggestTags and editor integration (PR #22 merged)

- Adds per-user / per-hour D1 rate limits for AI tag suggestions (30 requests per hour) with a new migration `0006_ai_suggest_tag_rate_limits.sql`.
- Adds provider-agnostic text generation for OpenAI-compatible, Gemini, Anthropic-compatible, and other catalogued providers.
- Implements `POST /api/v1/ai:suggestTags` with bounded draft / candidate inputs, prompt-injection-aware instructions, existing-tag exclusion, candidate preference, output validation and a maximum of three candidate suggestions (one new tag fallback).
- Instance Profile now exposes only signed-in users' `aiFeatures.transcription` and `aiFeatures.tagSuggestions` readiness booleans; no provider ID, endpoint, model or credential is exposed.
- Memo editor reads the profile readiness flags rather than attempting to read admin-only AI settings, adds a Suggest tags toolbar action, and inserts suggestions only if the draft has not changed while generation was in progress.
- AI settings UI now exposes text-generation provider and model selection.
- Adds OpenAI and Gemini SuggestTags request tests, per-user rate-limit test and Profile redaction / readiness test.
- Backend typecheck/security regressions and frontend tests/build passed. Cloudflare Workers preview build failed and reported `Not deployed`, consistent with the recurring integration failure on previous PRs. D1 migration `0006` is included and exercised in tests but has not been applied to production. Browser QA remains open; no production deployment.

### 2027-01-01 — AI Playgrounds (PR #23 merged)

- Adds a saved-configuration source label and unsaved-change warning.
- Adds a Tag Suggestions Playground that runs the same SuggestTags endpoint as the memo editor, with candidate tags from the administrator's own tag vocabulary.
- Adds a Transcription Playground with microphone recording and audio-file upload, reusing the same transcription service as the memo editor.
- Extends API requests with AbortSignal support; closing either playground cancels pending requests, and closing the transcription playground releases microphone resources.
- Backend and frontend tests/build passed. Cloudflare Workers Builds check failed again with no GitHub annotations; the dashboard build log is required to identify the cause. PR #23 merged as `bf3634fa06f244fcaca44018a92b9fa6bcae68f4`. This PR changes only frontend code and does not modify Worker APIs or D1 migrations. Browser QA remains open.

### 2027-01-02 — Space member and invitation governance parity (PR #25 merged)

- Adds the missing single-invitation GET route; an active invitee can read their own invitation and an active Space administrator can read pending invitations for their Space.
- Reuses one server-side authorization resolver for invitation read, revoke, accept and decline. Only the invitee can accept/decline; only an active Space administrator can revoke.
- Archived invitees cannot use an old access token to accept invitations. Pending archived-user invitations remain visible to administrators so they can be revoked.
- Space member detail, role mutation and removal require both ACTIVE membership and a NORMAL user account; collection listing already filters inactive users.
- Invalid or missing invitation roles are rejected instead of silently defaulting to USER. Last-active-admin demotion and self-removal protections remain enforced.
- Adds Worker route tests for create/list/get, pending-vs-active visibility, invitation accept/decline/revoke, archive lifecycle, member role governance and last-admin protection.
- Backend TypeScript + 59/59 Worker tests and frontend tests/build passed. Cloudflare Workers Builds check failed as on earlier PRs; it is not evidence of production deployment. PR #25 merged as `7b8a17c506339c12f9c26197fd408fdf941216f4`. No D1 schema migration, RSS endpoint change or production deployment.

### 2027-01-02 — Space hard-delete lifecycle regression (PR #26 merged)

- Adds API-level coverage for Space deletion authorization: active Space members with USER role are denied, and application-level ADMIN does not bypass Space membership; the Space ADMIN can delete.
- Verifies the delete path removes Space-scoped memos, attachment rows, share links, reactions, memo relations, invitation inbox records and stored R2 objects while preserving unrelated memos and attachments.
- This is regression coverage for the existing delete implementation; no production behavior change or schema migration is included.
- S3 / WebDAV object cleanup remains a deployment-environment acceptance item; backend storage adapter tests do not replace real endpoint validation.
- Pending CI. No production deployment.

### 2027-01-02 — Editor AI tag suggestion interaction parity (PR #27 merged)

- Replaces the previous append-all-tags editor action with individually accepted suggestion chips, following official 26.11.3 editor behavior.
- Restricts the action to new top-level Memo drafts; existing Memo edits and comments do not expose this composer-only workflow.
- Filters invalid and already-present draft tags, sorts candidates by use frequency, limits candidates to 64 and 256 UTF-8 bytes each.
- Cancels an in-flight request when the draft changes or the editor unmounts; a response for an older draft is never shown for the current draft.
- Adds explicit loading, error/retry, rate-limit and empty-result states. An empty result becomes retryable after the draft changes.
- Adds unit tests for Unicode/nested tags, inline/fenced code exclusion, candidate ordering and size/count limits.
- Backend TypeScript/security regressions and frontend tests/build passed. Cloudflare Workers Builds check failed without deployment confirmation, consistent with earlier PRs. PR #27 merged as `a66c5c9e9323b1d556d459a990d4f020adaa952e`. Browser QA remains open. The local Markdown tag scanner intentionally matches the Worker's current accepted tag grammar; exact upstream Unicode/Emoji 17 grammar parity remains a separate refinement item.

### 2027-01-02 — Documentation baseline update (PR #28 merged)

- Refreshes the repository baseline to PR #27 and records its Backend / Frontend CI success, recurring Cloudflare Workers Builds failure and outstanding browser acceptance.
- Documentation-only change. Merge commit: `3411375f160bf7a0a64455dc88c9a731e4e9968b`.

### 2027-01-02 — Shared Unicode and Emoji 17 tag grammar (PR #29 merged)

- Imports the official 26.11.3 generated Unicode / Emoji 17 data and tag scanner into `shared/`, using identical parsing behavior in the web editor and Cloudflare Worker.
- Replaces the previous approximate regex in AI SuggestTags and editor tag extraction with `findTagMatches` / `isCompleteTagValue`.
- Replaces the legacy Memo payload tag regex with the same Markdown-aware shared extractor so tags shown by the editor and persisted by Memo create/update use the same grammar.
- Masks fenced code blocks using both backticks and tildes, plus inline code spans, before extracting Markdown tags.
- Adds tests for ZWJ / flag / keycap Emoji sequences, extension characters, nested tags, the 256 UTF-8-byte limit, code exclusion and persisted Memo payload tags.
- Backend TypeScript and 62/62 Worker tests passed; frontend 25 test files / 163 tests and production build passed. Cloudflare Workers Builds failed without deployment confirmation. PR #29 merged as `6aa429ba353ff8285914bee5c22f44f97d75d13f`. No D1 migration, RSS change or production deployment.
- Remaining limitation: Markdown extraction uses shared code masking and the official token scanner, but is not yet a full Markdown AST traversal. Link destinations and HTML blocks/comments need dedicated official-parity regression cases.

## 记录规则

每次同步都要写入：

- 日期和上游 tag / commit SHA；
- 采用的 Release Notes；
- 涉及的 UI、API、D1、AI、Storage、Security 文件；
- 被改写或拒绝同步的官方文件及原因；
- PR 编号；
- 后端、前端、迁移、安全和视觉测试结果；
- 已知差异、部署影响和回滚方法。

不能只记录依赖版本升级；需要记录真正进入本项目的代码与行为变更。


### 2027-01-01 — Account menu and Inbox navigation (PR #12 merged)

- Moved Inbox from the primary navigation list into the account dropdown, matching the 26.11.3 sidebar/account information architecture.
- Kept unread notification count visible on the Inbox menu item and retained the existing Inbox route and notification source.
- Existing account actions (profile, archived, language, theme, settings, sign out) remain available.
- No API, D1, migration, or RSS changes.
- GitHub Actions backend type/security checks, frontend tests and frontend build passed. Cloudflare Workers build/deployment check was still in progress at the latest observation; deployment is not claimed complete.

### 2027-01-01 — Creator Place scope (PR #15 candidate)

- Corrected the Places interpretation against upstream 26.10.0: Home is the current user's creator scope, Explore remains the global readable scope, and Space is the shared Space scope.
- Calendar month/day queries now use the current user's creator filter in Home, the Space filter in a selected Space, and no creator/Space filter in Explore.
- Map applies the same Home creator / Space selection while preserving creator-specific profile use.
- Attachment Library passes creator and Space filters to the Worker. Creator filtering matches the memo author (not the attachment uploader), preserves the current user's own unattached files, and retains the existing read-visibility predicate.
- Added Worker tests for creator scoping, public memo visibility, own unattached files, and malformed creator filter rejection.
- Pending CI and browser verification.

### 2027-01-01 — Memo card context actions (PR #14 stacked merge; carried into PR #15)

- Added right-click handling to Memo cards and reused the existing More action menu and handlers.
- Native browser context menus are preserved for links, images, video/audio, interactive controls, editable content and selected text.
- The context menu is anchored at the pointer through the existing Radix dropdown implementation, retaining the existing action visibility and permission checks.
- Added helper tests for native-target preservation and ordinary card content.
- PR #14 was merged into the PR #13 feature branch, not directly into main. Its code is carried forward in PR #15, which targets main. GitHub Actions CI passed; desktop/mobile browser verification remains open. No API, D1, RSS or storage changes.

### 2027-01-01 — Global Place context (PR #13 merged to main)

- Added a persisted Home / Explore / Space selection context at the application root. Direct Space routes synchronize the selected Space; Home and Explore routes reset their respective selection.
- Calendar month and day queries now append the selected Space filter.
- Map memo queries now append the selected Space filter while preserving optional creator filtering.
- Attachment Library passes a Space filter to the Worker. The Worker accepts only a canonical `space == "spaces/{uid}"` filter, binds the UID as a SQL parameter, and retains the existing memo visibility and membership authorization predicate.
- Added a Worker regression test covering Space placement, PUBLIC versus SPACE visibility, and malformed filter rejection; added frontend Place context state tests.
- Backend type/security checks passed, including Worker tests 41/41; frontend tests and production build passed. The Cloudflare Workers Build check failed without GitHub annotations or an actionable reason. This check has also failed on earlier merged PRs (#11 and #12), so it is tracked as a separate Cloudflare integration/deployment issue rather than treated as a code-test failure.
- PR #13 merged to main as `c42e14bd59895063c9d7bb637748db1a7bfed7ca`. It is a partial code increment, not fully accepted until browser tests verify switching, reload persistence, calendar, map and attachment behavior. No production D1 migration or manual deployment is performed.


### 2027-01-02 — SSO callback and account-provisioning parity (PR #31 candidate)

- Upstream baseline: usememos/memos@26.11.3, specifically server/api/auth_service_sso.go and server/api/test/auth_service_sso_redirect_test.go.
- The upstream validates the SSO callback against the configured instance origin and fixed /auth/callback path before exchanging an authorization code. The Cloudflare edition derives the current public origin from the incoming Worker request (the same origin used by the browser REST client), then applies the same fixed callback-path restriction to both sign-in and linked-identity creation.
- When disallowUserRegistration is enabled, an already linked SSO identity remains able to sign in, while an unknown external identity cannot provision a new account.
- Added Worker regressions for foreign origins, wrong callback paths, query / fragment, user-info authority, relative URLs, no token exchange on invalid callbacks, linked-identity callback validation, and disabled-registration behavior.
- This change does not alter D1 schema, existing user identities, RSS endpoints, storage bindings, or Cloudflare deployment configuration.
- GitHub Actions CI run #123 passed: backend TypeScript + Worker security regressions, frontend tests, and frontend production build. Full browser OAuth round-trip and production deployment remain unverified.


### 2027-01-02 — Markdown AST tag highlighting parity (PR #32 candidate; stacked on PR #31)

- Upstream baseline: usememos/memos@26.11.3, specifically markdown/extensions/tag.go and markdown/parser/tag.go.
- Replaces the web reader's legacy per-text-node tag regex with the shared Unicode / Emoji 17 scanner. Scanning is limited to the upstream eligible MDAST ancestor set: root, paragraph, heading, emphasis, strong, strikethrough, blockquote, list, list item, and GFM table containers.
- Links and their labels, inline / fenced code, raw HTML blocks / spans, and HTML comments are excluded. Adjacent eligible text nodes under the same parent are combined before scanning, matching the upstream AST-transformer model.
- Adds Vitest coverage for supported containers, links and link destinations, code, raw HTML / comments, and Unicode / Emoji tags.
- This increment changes only browser-side tag decoration. Worker Memo payload tag extraction and AI SuggestTags existing-tag extraction still use the shared source masker, not a full Markdown AST parser; this remains an explicit follow-up gap.
- No D1 migration, RSS change, storage binding change or production deployment. GitHub Actions CI run #125 passed backend TypeScript/security checks, all frontend tests, and frontend production build; browser visual QA remains pending.
