# 官方功能对齐矩阵

- 盘点日期：2027-01-02（main HEAD `1500f8ea0abd366fb26a8f1affc11a13748264e7`；PR #31 为 SSO 对齐候选，PR #32 为 Markdown AST 标签高亮候选）
- 稳定目标：usememos/memos 26.11.3
- Preview 参考：26.12.0-rc.2
- 本文件记录当前分支检查结果；“已有基础”不等于已通过官方行为验收。

## 状态定义

| 状态 | 含义 |
|---|---|
| 已验收 | 行为、页面、权限、数据和测试均已验证 |
| 已有基础 | 当前分支能找到对应实现，但尚未证明与官方一致 |
| 部分对齐 | 已有功能，但字段、交互、语义或 UI 存在差距 |
| 待开发 | 当前分支代码树未发现对应功能实现 |
| 待评估 | 需要先确认官方行为或 Cloudflare 适配路径 |
| Preview | 来自官方 RC / main，尚不纳入稳定基线 |

## A. 26.11.3 稳定版范围

| 模块 | 官方目标行为 | 本仓库当前证据 | 状态 | 优先级 | 验收重点 |
|---|---|---|---|---|---|
| 主导航 | 统一侧栏、位置切换、账户入口 | web/src/components/Navigation.tsx、NavigationDrawer.tsx、PlaceSwitcher.tsx | 部分对齐 | P1 | 已加入 Home / Explore / Space 位置菜单；Inbox 已移入账户菜单，Space 时间线与管理页共享布局；完整响应式验收仍待完成 |
| Home 时间线 | 按用户范围加载 Memo、置顶与过滤 | web/src/pages/Home.tsx、PagedMemoList | 已有基础 | P1 | 排序、分页、筛选、空状态 |
| Explore | 公开内容时间线 | web/src/pages/Explore.tsx、公开 Memo API | 已有基础 | P1 | 公开范围、作者、稳定排序 |
| 笔记编辑器 | 草稿、自动保存、快捷键、Slash、Audience、附件 | web/src/components/MemoEditor | 部分对齐 | P1 | 编辑状态、草稿恢复、键盘、附件顺序 |
| 笔记渲染 | Markdown、代码、任务、Mermaid、数学公式、链接 | web/src/components/MemoContent | 已有基础 | P1 | XSS、渲染一致性、移动端换行 |
| 笔记卡片 | 作者、时间、可见性、标签、附件、评论预览 | web/src/components/MemoView | 已有基础 | P1 | 版式、操作、元数据、响应式 |
| 右键操作菜单 | 右键打开 More 菜单，保护链接/图片/选中文本原生菜单 | web/src/components/MemoActionMenu、web/src/components/MemoView/contextMenu.ts | 部分对齐 | P1 | PR #14 增加卡片右键入口与原生菜单保护；仍需验收指针边界、滚动容器和键盘/触屏行为 |
| 评论 | 创建、列表、权限、父子关系 | worker/src/routes/memos.ts、MemoCommentSection | 已有基础 | P1 | 评论 Audience、分页、父 Memo 权限 |
| 反应 | 添加、删除、列表与 Emoji 选择 | worker/src/routes/memos.ts、MemoReactionListView | 已有基础 | P1 | 同一用户去重、状态刷新、键盘操作 |
| 关联笔记 | Related Memo、Reference、Comment 关系 | worker/src/routes/memos.ts、worker/src/db/relation.ts | 已有基础 | P2 | 删除和权限、Snippet、循环引用 |
| 可见性 | PRIVATE / PROTECTED / PUBLIC / SPACE | worker/src/routes/memos.ts、worker/src/db/memo.ts | 部分对齐 | P0 | 所有列表、详情、附件和分享均执行同一策略 |
| Spaces | 单个 Space 一条共享时间线、成员角色和邀请 | worker/src/routes/spaces.ts、worker/src/db/space.ts、web/src/pages/SpaceTimeline.tsx、web/src/pages/SpaceDetail.tsx | 部分对齐 | P0 | PR #25 已补齐单条邀请读取、归档邀请管理员列出/撤销、成员归档状态校验、严格角色验证和邀请生命周期回归；PR #26 增加 Space 删除的授权与 DB/R2 对象清理回归；仍需多成员浏览器验收及 S3/WebDAV 清理验证 |
| Space 排序 | 26.11.3 基线的统一 Space 选择 | 当前 Space 列表与切换逻辑 | 待评估 | P2 | 位置切换、长列表、键盘操作 |
| 标签 | 提取、筛选、统计和导航 | web/src/components/TagTree.tsx、MemoFilters | 已有基础 | P1 | 计数范围、标签规则、大小写 |
| AI 标签建议 | 草稿生成建议并偏好常用标签 | shared/tag-grammar.ts、shared/tag-unicode-data.ts、worker/src/routes/ai.ts、worker/src/routes/memos.ts、web/src/utils/remark-plugins/remark-tag.ts、AIInlineTagSuggestions.tsx | 部分对齐 | P1 | PR #22 完成 SuggestTags API、Provider 模型配置和限流；PR #27 完成逐项接受 chip、草稿已有 tag 过滤、请求取消、错误/限流/空结果重试；PR #29 同步官方 Unicode/Emoji 17 token grammar；PR #32 候选使用共享 scanner 并让阅读视图仅高亮官方允许的 Markdown AST 文本容器，排除 link/code/raw HTML；Worker Memo payload 与 SuggestTags 的已有标签提取仍使用 source masking，完整服务端 Markdown AST 语义和浏览器验收仍待完成 |
| AI Provider | 多 Provider 类型、模型目录、连通性检查、Playground | worker/src/routes/ai.ts、instance.ts、web/src/connect.ts、web/src/hooks/useAIQueries.ts、web/src/components/Settings/AISection.tsx | 部分对齐 | P1 | PR #17 完成 API Key 只写不读及旧缓存隔离；PR #18 完成 8 种 Provider 类型目录 API；PR #19 完成管理员模型列表 API与前端 hooks；PR #20 完成服务端 Provider 校验、密钥复用规则、连接检查和管理员访问控制；PR #21 完成多 Provider 设置 UI、文本生成/转写模型选择及 OpenAI / Gemini 外部转写；PR #22 完成文本生成 Provider 配置、SuggestTags API、编辑器入口、Profile 功能标记与用户限流；PR #23 已增加标签建议与语音转写 Playground；PR #27 已将编辑器结果改为逐项接受的标签 chip；PR #29 已采用官方 Unicode/Emoji 17 tag scanner 并统一 Memo 持久化和 AI SuggestTags 校验；仍需浏览器验收和完整 Markdown AST 节点解析 |
| 音频转写 | 录音上传并返回转写文字 | worker/src/routes/ai.ts | 已有基础 | P2 | 文件限制、模型失败、语言、重试 |
| 日历 | 月视图、日期跳转、同日多条 Memo，并遵循当前作者或 Space Place | web/src/pages/Calendar.tsx、calendar-utils.ts、PlaceContext、buildMemoCreatorFilter | 部分对齐 | P1 | PR #13 增加 Space 过滤；PR #15 补 Home 作者过滤；PR #16 补完整月份分页与本地化 +N more；仍需浏览器验收时间基准、月选择器与完整布局 |
| 地图 | 带位置 Memo 的地图展示，并遵循当前作者或 Space Place | web/src/pages/Map.tsx、UserMemoMap、PlaceContext | 部分对齐 | P2 | PR #13 增加 Space 过滤；PR #15 补 Home 作者过滤；仍需验收聚合、定位范围和加载状态 |
| Memo Views | 保存过滤条件并再次使用 | worker/src/routes/users.ts、web/src/pages/MemoViews.tsx | 已有基础 | P2 | CEL 兼容、图标、排序、权限 |
| 附件库 | 媒体、音频、文档及未关联文件，并遵循当前作者或 Space Place | worker/src/routes/attachments.ts、useAttachmentLibrary、PlaceContext | 部分对齐 | P1 | PR #13 增加 Space 过滤；PR #15 补 Memo creator 过滤并保留本人未关联附件；仍需分页和权限验收 |
| 附件存储 | R2 / S3 / WebDAV、大小限制和图片预处理 | worker/src/storage/index.ts、attachments.ts | 已有基础 | P0 | 对象键、Range、重复文件名、MIME |
| 文件安全 | 私有附件授权、MIME 白名单和下载头 | worker/src/routes/files.ts | 已有基础 | P0 | 越权、过期会话、响应头 |
| Inbox | 评论、提及和 Space 邀请 | worker/src/routes/users.ts、web/src/pages/Inboxes.tsx、UserMenu | 已有基础 | P1 | PR #12 将入口移至账户菜单并保留未读数；视觉验收仍待完成 |
| 账户与成员 | 用户资料、角色、状态和管理 | worker/src/routes/users.ts | 已有基础 | P1 | 最后管理员、角色变更、归档 |
| PAT | 创建、查看、撤销及过期 | worker/src/routes/users.ts、worker/src/auth/pat.ts | 部分对齐 | P1 | 哈希存储、过期、撤销、查询成本 |
| SSO | Identity Provider、登录回调、身份关联 | worker/src/routes/idp.ts、worker/src/auth/oauth.ts、web/src/pages/AuthCallback.tsx | 已有基础 | P1 | PR #31 补齐登录与身份绑定共用的实例来源 /auth/callback 校验，并阻止关闭注册后的新 SSO 账号自动创建；已有绑定仍可登录。完整 SSO 浏览器流程、身份冲突并发和多 IdP 场景仍待验收 |
| Webhook | Memo 事件订阅及投递 | worker/src/webhook.ts、worker/src/db/webhook.ts | 已有基础 | P2 | 重试、签名、超时、204 响应 |
| 主题与语言 | 明暗主题和多语言 | web/src/themes、web/src/locales | 已有基础 | P1 | 颜色 Token、语言覆盖、持久化 |
| RSS | 个人、Explore、Space 公开与成员专属订阅 | worker/src/routes/rss.ts、worker/src/routes/space-rss.ts、web/src/pages/SpaceDetail.tsx、wrangler.toml | 已验收 | P1 | 用户已确认 RSS 可正常使用；保留个人、Explore、Space 公开及成员专属 Feed，不在本阶段重复改动 |
| SSE | 实时刷新 | worker/src/routes/sse.ts、useLiveMemoRefresh | 已有基础 | P2 | 事件去重、重连、刷新合并 |

## B. 26.12.0-rc.2 Preview 范围

以下内容在官方候选版本中出现，不得计入 26.11.3 稳定版验收，但应进入后续路线。

| 模块 | 官方候选版行为 | 本仓库当前证据 | 状态 | 优先级 | Cloudflare / 数据风险 |
|---|---|---|---|---|---|
| 离线阅读 | 缓存已访问页面和阅读内容 | 当前 web/src/lib 未发现 offline 子系统 | Preview / 待开发 | P1 | IndexedDB 配额、隐私清理 |
| 离线编辑 | Memo / Comment / 附件 Outbox、重试和冲突处理 | 未发现离线 Outbox | Preview / 待开发 | P1 | 幂等、重复提交、合并冲突 |
| 图片标注 | Highlighter、Note、Drawing Scene | 当前未发现 DrawingSheet / Canvas 模块 | Preview / 待开发 | P2 | 场景格式、导出兼容、附件大小 |
| AI 语义搜索 | Embedding Provider 与语义检索 | 当前 AI 路由为转写为主，未发现语义索引模块 | Preview / 待开发 | P2 | 私有数据外发、向量服务和删除 |
| 批量操作 | 多选、批量归档/恢复/删除 | 当前未发现 MemoSelection 批量管理模块 | Preview / 待开发 | P1 | 批次限制、部分失败 |
| Space 自定义顺序 | 用户定义 Space 排序 | 当前 migrations/0004_spaces.sql 未包含 sort_order | Preview / 待开发 | P2 | 新增 D1 列和用户级排序 |
| 年历与月份选择 | 年度热图和月份跳转 | 当前 ActivityCalendar 有基础实现 | Preview / 部分 | P2 | 大数据查询和统计缓存 |
| 导入/导出 | Memo Archive、附件、评论兼容与重复导入 | 当前 worker/src/routes/users.ts 未见完整导入导出服务 | Preview / 待开发 | P2 | 归档格式、附件丢失、重复导入 |
| 编辑冲突恢复 | 响应丢失后的幂等重试、旧编辑保护新字段 | 当前 Memo 更新接口支持基础 updateMask | Preview / 部分 | P1 | 防止覆盖他人新修改 |

## C. 本项目必须保留的 Cloudflare 能力

| 能力 | 现状 | 保留要求 |
|---|---|---|
| Workers + Hono | 已有 | 不改为 Go 运行时 |
| D1 | 已有 | 继续作为主结构化数据源 |
| R2 | 可选 | 继续支持 |
| S3 兼容存储 | 已有 | 继续支持 |
| WebDAV | 已有 | 继续支持 |
| Workers AI 转写 | 已有 | 继续支持 |
| KV | 可选 | 保持可选，不强制创建 |
| RSS / Explore / Space RSS | 用户已确认当前可用 | 保留现有 URL、权限和缓存契约；修改 RSS 或部署环境时重新回归 |
| 自动资源创建与部署 | 已有 | 保留 cf:doctor / cf:setup / cf:init / cf:deploy |
| 中文界面 | 已有 | 必须回归，不能只同步英文文案 |

## D. 首批开发顺序

1. P0：统一可见性与 Space 权限验收。
2. P1：导航 / Sidebar / Home / Explore 页面结构。
3. P1：笔记卡片、右键操作菜单、详情和编辑器。
4. P1：REST API 契约、更新时间、字段掩码和分页。
5. P1：Space 共享时间线、评论 Audience、附件权限。
6. P1：AI Provider 配置与 AI 标签建议。
7. P2：Calendar、Map、Inbox、Memo Views、附件库视觉对齐。
8. Preview：离线、批量操作、图片标注、语义搜索和导入导出。

## E. 状态更新规则

每个 PR 完成后：

- 将矩阵状态由“待开发 / 部分对齐”改为“已有基础”或“已验收”；
- 只有提供测试和视觉证据才可标记“已验收”；
- 在对应条目补充 PR、测试文件和差异说明；
- 不得因文件存在、路由存在或构建成功就宣称功能对齐。


### 2027-01-01 implementation increments — P0 authorization and RSS

- **PR #4 — merged:** aligned Memo Audience with Space placement and participation permissions. `SPACE` requires active membership, including for the author; assigned `PUBLIC` / `PROTECTED` memos remain directly readable where allowed without granting Space participation; comments retain their own Audience and placement; attachment metadata, downloads and collection results use the same authorization policy. Worker tests: 32/32, plus backend type check, frontend tests and production build. This closes the first authorization implementation increment, but does not by itself complete all Space UI parity.
- **PR #5 — merged:** preserved the legacy anonymous personal and Explore RSS URLs, fixed personal-feed ordering so pinned memos cannot outrank newer entries, and added RSS scope/XML/cache regression coverage.
- **PR #6 — merged:** added Space public RSS and member-specific token feeds, including hashed tokens, one-time token display, per-member limits, revocation on membership removal, and cache isolation. Actions run #23 passed backend type check, Worker tests 39/39, frontend tests and production build. D1 migration `0005_space_rss_tokens.sql` is still required in deployed environments.
- **PR #7 — merged:** added the exact `/spaces/*/rss.xml` Worker-first static routing rule and a regression test, without routing all Space pages away from the SPA. The Cloudflare preview deployment reported **Failed / Not deployed**; merge status is not evidence of production deployment.

**RSS status update (2027-01-01):** the user has since confirmed that personal, Explore, Space public, and member-specific feeds are working in the active environment. Keep all existing endpoints and token/cache guarantees; repeat the feed smoke tests only when RSS code or the deployment environment changes. Space shared-timeline visual/interaction parity remains open.


### 2027-01-01 — Space timeline / management separation (PR #11 candidate)

- `/spaces/:spaceUid` is now the dedicated shared timeline route inside `MainLayout`.
- `/spaces/:spaceUid/settings` is the management route; member roles, invitations, Space metadata, and existing public/member RSS controls remain there.
- Space timeline uses the shared `space == spaces/{uid}` filter, chronological order, creator display, and the existing inline editor default placement.
- Space explorer context suppresses Home-only statistics, shortcuts, and tags; any stats query is constrained to the current Space.
- Route and place-switcher regression tests cover nested settings paths. This increment is not yet accepted until CI and browser checks pass.
