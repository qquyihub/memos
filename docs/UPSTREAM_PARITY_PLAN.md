# Memos Cloudflare Edition — 官方功能与页面对齐计划书

- 项目：qquyihub/memos
- 计划日期：2027-01-01
- 稳定对齐基线：usememos/memos 26.11.3
- 预览功能参考：usememos/memos 26.12.0-rc.2
- 计划性质：持续演进的工程计划，不代表所有功能已实现

## 1. 项目定位

本项目定位为 **Memos 的 Cloudflare Workers 适配发行版**。

目标是让用户在主要使用场景中获得与官方 Memos 一致的：

1. 页面布局和视觉语言；
2. 笔记创建、编辑、阅读和管理体验；
3. 标签、评论、反应、附件、筛选和空间协作语义；
4. 账户、身份验证、成员、设置和通知行为；
5. API 资源模型、分页、错误和权限语义；
6. 移动端、键盘、无障碍和主题体验。

同时继续保留本项目已有的 Cloudflare 特性：

- Workers + Hono 后端；
- D1 数据库；
- R2、S3 兼容存储、WebDAV；
- Workers AI 转写；
- 可选 KV；
- RSS / Explore RSS（固定兼容地址：`/u/:username/rss.xml`、`/explore/rss.xml`）；Space RSS（`/spaces/:spaceUid/rss.xml`，区分公开订阅与按当前成员权限筛选的专属 token 订阅；令牌哈希存储、可撤销、离开空间失效、成员 Feed no-store）；
- SSE 实时刷新；
- Wrangler 自动创建资源、迁移和部署脚本。

**本计划不追求复刻官方 Go 服务端，也不要求底层技术完全相同。** 以用户可观察到的功能行为和数据兼容性为主要判断标准。

## 2. 基准版本与现状快照

### 2.1 官方版本

截至 2027-01-01，官方 GitHub Releases 的 latest stable 为：

- 版本：26.11.3
- 发布日期：2026-11-28
- 官方发布说明：https://github.com/usememos/memos/releases/tag/26.11.3

26.11.3 的重点包括：

- AI 标签建议；
- 一个 Space 一条共享时间线；
- Home / Explore / Spaces 的统一位置切换；
- 账户入口、Inbox、Archived、Settings 的侧边栏整合；
- 笔记右键 More 菜单；
- 日历同一天展示多条笔记并折叠溢出项；
- AI Provider 类型和模型选择、连通性检查与 Playground；
- SSO、附件、Snippet、Webhook 等方面的修复和改进。

官方 26.12.0-rc.2 于 2026-12-22 发布，仍是候选版。它额外包含：

- 离线阅读、离线笔记和评论编辑；
- Highlighter / Note 图片标注；
- AI 语义搜索；
- 批量归档、恢复和删除；
- Spaces 自定义排序；
- 全年日历热图和月份选择；
- 导入/导出与保存冲突处理的改进。

候选版本发布说明：https://github.com/usememos/memos/releases/tag/26.12.0-rc.2

### 2.2 本仓库代码快照

本计划建立时检查到：

- 默认分支：main
- 本仓库 main HEAD：3486a4f2f8fd65cdc18870598a8c465221d1e69f
- 本仓库最近一次提交时间：2026-11-05
- 根 package.json 版本声明：26.11.0
- README 目前写明的历史功能基线：26.11.0
- 代码树约 597 个路径
- 已有 React 18 + Vite 前端、Hono Worker、D1 migrations、存储适配、RSS 和 CI。

当前已存在的关键模块：

- worker/src/routes：auth、memos、users、attachments、files、instance、spaces、ai、idp、rss、sse、shortcuts；
- worker/src/storage/index.ts：R2 / S3 / WebDAV；
- web/src/pages：Home、Explore、Calendar、Map、Spaces、Attachments、Inboxes、Setting、MemoViews；
- web/src/components/MemoEditor、MemoView、MemoActionMenu、AttachmentLibrary、Settings；
- web/src/connect.ts 与 web/src/api/client.ts：前端 REST 适配；
- migrations/0001 至 0004：基础数据模型与 Spaces。

### 2.3 重要技术差距

官方 26.11.3 的前端依赖已经采用：

- Node >= 24；
- React 19；
- Vite 8；
- TypeScript 7；
- @usememos/ui；
- @usememos/editor；
- @usememos/canvas；
- Connect / Protobuf 客户端。

本仓库当前仍为 Node >= 22.13、React 18、Vite 7、TypeScript 5，并通过自有 REST 客户端连接 Hono。

因此，不能直接覆盖官方 web 目录，也不能把官方生成的 Connect 客户端当成已经可用的 Worker API。依赖升级、服务适配和页面迁移必须分开验证。

## 3. 总体目标与非目标

### 3.1 总体目标

| 目标 | 交付结果 |
|---|---|
| 页面对齐 | 导航、时间线、编辑器、详情、设置及弹层保持官方主要视觉与布局行为 |
| 功能对齐 | 稳定版本主要功能可用，关键行为与官方一致 |
| API 对齐 | 资源字段、权限、枚举、分页、错误与过滤语义有兼容层和测试 |
| 数据对齐 | D1 数据可表达目标功能，不丢失现有 Memo、附件、Space 和用户数据 |
| Cloudflare 适配 | 保留 Worker / D1 / R2 / S3 / WebDAV，不引入必须自托管的服务 |
| 持续同步 | 每次上游升级可审计、可回归、可回滚 |

### 3.2 非目标

- 不复刻官方 Go 服务端、CLI 和全部自托管部署方式。
- 不将 SQLite 数据目录或官方数据库迁移直接用于 D1。
- 不为追求目录相似而复制大量没有必要的组件。
- 不将 Preview / RC 功能混入稳定版完成声明。
- 不牺牲本项目已有 RSS、存储后端和 Cloudflare 自动部署。

## 4. 实施原则

1. **以上游稳定 Tag 为准**：稳定基线使用 26.11.3，不以官方 main 的最新提交代替稳定需求。
2. **先契约后页面**：先确定 REST 数据格式、可见性和权限，再接入官方界面。
3. **适配层隔离差异**：上游 Connect / Protobuf 语义在前端客户端与 Worker 路由之间转换。
4. **增量迁移**：一个模块一个 PR，避免一次性重写。
5. **迁移不可破坏**：已有 D1 migrations 不得改写；新增 schema 只追加迁移。
6. **功能可验收**：每项功能要有页面、API、数据、安全和测试证据。
7. **Cloudflare 优先**：新功能先评估 Workers、D1、R2、KV、Workers AI；必要时提供可选绑定或兼容服务。
8. **保留项目特色**：RSS、WebDAV、S3、上传策略和部署脚本不得因上游同步而丢失。RSS 地址属于公开兼容接口，禁止改名或移除；必须持续验证个人与 Explore 两个 Feed 的范围、排序、XML 转义、Atom self link 和缓存行为。

## 5. 分阶段实施路线

### Phase 0 — 基线冻结与工程准备

目标：建立可靠的对齐基线，防止版本号和功能状态混淆。

任务：

- 固定上游参考 tag：26.11.3。
- 保存本次上游 tag / commit / 发布说明快照。
- 完成 docs/FEATURE_PARITY_MATRIX.md 中的逐项盘点。
- 区分 Stable 26.11.3 和 Preview 26.12.x。
- 将 APP_VERSION 展示值与“功能对齐版本”分开管理。
- 确认生产 D1 备份、测试数据库和回滚流程。
- 补充当前页面截图基线、主要 API 夹具和数据样本。
- 建立前后端类型检查、测试、构建的 CI 门禁。

交付：

- 基线文档和功能差距矩阵；
- AGENTS.md；
- 架构适配说明；
- 同步和验收流程；
- 明确的当前未完成事项。

完成条件：

- 所有目标功能至少有状态、上游依据、本地代码位置和验收方式；
- 版本号不再被当作功能完成标志；
- CI 能执行现有类型检查、测试和构建。

### Phase 1 — 前端运行时与设计系统对齐

目标：为官方页面和组件迁移准备稳定的前端基础。

任务：

1. 独立评估 Node 24、React 19、Vite 8、TypeScript 7 的兼容性。
2. 逐个升级依赖，避免一次性大版本替换。
3. 验证 Workers 静态资源构建、HMR、代码分割、CSS 和字体资源。
4. 引入或适配官方设计 Token、颜色、字号、圆角、间距、表面和主题。
5. 建立统一 UI 基础组件，统一 Button、Dialog、Popover、Dropdown、Tooltip、Switch、Input。
6. 对齐 RootLayout、MainLayout、响应式断点和页面容器。
7. 对齐加载、空状态、错误状态、通知 Toast 和确认对话框。
8. 保持简体中文、繁体中文、英语和当前已有语言可用。

页面优先级：

- P1：主导航和侧边栏；
- P1：Home / Explore 时间线；
- P1：笔记卡片、详情和右键菜单；
- P1：移动端导航；
- P2：设置页面；
- P2：Spaces、Inbox、附件页面；
- P2：Calendar、Map、Memo Views。

完成条件：

- 桌面与移动端页面结构及主要交互达到官方基准；
- 亮色、暗色主题均无明显错位；
- 所有基础 UI 状态可用；
- 前端类型检查、单元测试和生产构建通过。

### Phase 2 — API 契约与数据模型对齐

目标：使官方 UI 所依赖的业务语义能够在 Hono + D1 中稳定表达。

任务：

- 为 Memo、User、Space、Attachment、Reaction、Relation、Share、Inbox、Setting、AI Provider 建立字段和枚举映射。
- 统一资源名称格式、时间格式、错误结构和分页。
- 完善 Update Mask / PATCH 语义，避免局部更新覆盖未修改字段。
- 为 Space 建立成员可见性、角色权限、共享时间线和排序规则。
- 为附件增加与官方一致的更新、替换、删除、元数据和引用管理语义。
- 评估 PAT 从 JSON 设置扫描迁移为独立 token 表的方案；若实施，必须提供无损回填与双读/回滚策略。
- 为 CEL Filter 建立字段白名单和兼容测试。
- 为 SSE 事件定义统一事件名、去重、重试和刷新合并规则。
- 建立 API contract tests，避免 UI 与 Worker 返回值逐步漂移。

完成条件：

- 核心 CRUD 和权限测试覆盖正常、私有、公开、受保护、SPACE、归档和无权场景；
- 更新掩码、分页、排序和错误语义有测试；
- 现有客户端和旧数据仍可使用。

### Phase 3 — 26.11.3 核心功能与交互对齐

目标：完成稳定版范围内主要用户流程。

工作包：

A. 导航和信息架构
- Home、Explore、Spaces 的统一位置切换。
- 账户区域整合 Inbox、Archived、Settings、主题、语言和退出。
- 可调整侧边栏宽度、折叠及移动端抽屉。
- Quick Find 和快捷导航。

B. 笔记时间线与详情
- 时间线排序、置顶、筛选、作者和可见性展示。
- 卡片右键菜单与 More 操作。
- 评论预览、评论排序和详情侧栏。
- 关联笔记、父级笔记、Snippet 和分享图片。
- 选择文本、链接和图片时保留浏览器原生菜单。

C. 编辑器
- 编辑器状态、草稿、自动保存和恢复。
- Slash Commands、快捷键、标签建议、可见性和 Space Audience。
- 附件拖拽、粘贴、排序及删除。
- 图片、音频、视频、文档和位置元数据。
- 专注模式、时间戳选择和录音转写。

D. Spaces
- 一个 Space 一条共享时间线。
- 成员可见笔记与评论按 Space 权限规则展示。
- Space 默认 Audience、成员角色和邀请行为。
- 空间切换、成员管理和空间图标。

E. 设置与管理
- 账户、偏好、成员、系统、Memo、Storage、Tags、Notification、SSO、AI、Webhook、Stats。
- AI Provider 配置、模型列表、连接检查和 Playground。
- AI 标签建议。
- 用户资料、SSO 和身份关联。

F. 日历、地图、附件和 Inbox
- 日历单日多条 Memo 和溢出展示。
- 地图定位、筛选和权限。
- 附件库分类、详情、未关联附件。
- Inbox 未读、已读、归档和邀请通知。

完成条件：

- 26.11.3 稳定范围的 P0 / P1 项全部通过验收清单；
- 重点流程有端到端测试；
- 页面截图与交互验收通过；
- 不存在阻断级权限、数据丢失或安全回归。

### Phase 4 — 26.12.x Preview 功能评估与实现

本阶段单独开发，不能影响 Phase 3 的稳定验收。

候选工作包：

1. **离线模式**：已访问页面阅读缓存、离线草稿、离线创建 Memo / Comment、文件暂存、Outbox、重试、冲突处理和本机数据清理。
2. **图片标注**：Highlighter、Note、绘制场景文件、PNG 导出、编辑与查看。
3. **AI 语义搜索**：Embedding Provider、索引任务、向量检索、权限过滤、删除和重新索引。
4. **批量操作**：批量归档、恢复、删除及失败回滚提示。
5. **Spaces 排序**：用户自定义空间顺序。
6. **日历增强**：全年热图、月份快速切换。
7. **导入导出**：归档格式兼容、重复导入检测、附件与评论引用还原。

Cloudflare 适配要求：

- 离线 Outbox 需要明确多标签页同步、重复提交和冲突规则；不能只把浏览器 localStorage 当成完整离线系统。
- AI 语义搜索需评估 Vectorize 或其他向量服务；必须提供权限隔离、数据删除、重新索引和关闭功能时的处理方案。不得默认把私有 Memo 发送给外部 AI。
- 绘图数据格式必须有版本号、导出兼容性和恢复策略。
- 批量操作必须限制批次大小并处理部分失败。
- Preview 功能必须标记为实验性，直到官方稳定发布且本项目验收通过。

### Phase 5 — 性能、安全与发布质量

目标：使功能对齐后仍可在 Cloudflare 免费/低成本环境中稳定运行。

任务：

- 分析 Memo、User、Space、Attachment、Inbox 查询计划并补足索引。
- 处理大数据量分页，评估从 OFFSET 迁移到稳定游标。
- 为 RSS、统计、用户资料、附件元数据使用合适缓存。
- 加入速率限制、Webhook 超时、AI Provider 超时和响应大小限制。
- 验证附件 Range、MIME、文件名和可见性规则。
- 验证 Markdown、HTML、SVG、Mermaid 和链接元数据安全。
- 增加 D1 迁移回归、备份和恢复演练。
- 增加依赖漏洞扫描、锁文件检查、构建产物检查。
- 完善生产日志，避免记录内容正文、令牌和凭证。

完成条件：

- CI 全绿；
- 本地 D1 升级测试通过；
- Cloudflare staging 部署和 Smoke Test 通过；
- 备份和回滚步骤经过演练；
- README、配置文档和功能矩阵同步更新。

### Phase 6 — 持续同步

每次官方稳定版发布：

1. 获取 Release Notes 和 tag。
2. 与当前兼容基线比较。
3. 分类为 UI、API、数据库、AI、存储、安全、部署。
4. 更新差距矩阵，评估 Cloudflare 适配性。
5. 按依赖关系拆分 PR。
6. 完成测试与回归。
7. 更新兼容基线和同步日志。
8. 发布前执行完整验收。

## 6. 优先级定义

| 级别 | 定义 | 处理原则 |
|---|---|---|
| P0 | 数据安全、权限、核心 CRUD、登录、迁移阻断 | 必须先解决 |
| P1 | 主要页面、编辑器、时间线、Spaces、附件、评论 | 稳定对齐必需 |
| P2 | AI、导入导出、进阶筛选、统计、外观细节 | 核心稳定后完成 |
| P3 | 可选集成、低频功能和体验增强 | 有资源时跟进 |
| Preview | 仅存在于 RC / main 的功能 | 独立开发、独立验收 |

## 7. 关键技术决策

### 前端依赖迁移

官方 26.11.3 使用 React 19、Vite 8、TypeScript 7 和官方 UI / Editor / Canvas 包；本仓库仍处于 React 18 / Vite 7 体系。

迁移顺序应为：

1. 测试 Node 24 和现有 Workers 构建；
2. 先升级 React 与类型；
3. 再评估 Vite 8、TypeScript 7；
4. 引入官方 UI 组件；
5. 引入编辑器包；
6. 引入 Canvas 包；
7. 清理过渡 shims 和旧组件。

每一步都单独验证，不一次性替换锁文件和全部组件。

### 后端适配

- 保留 Hono 路由。
- 在 Worker 中实现官方需要的 REST 行为。
- 在前端客户端统一转换官方资源格式与现有 REST JSON。
- API 语义以官方 API / Protobuf 定义为参照，但实现采用适合 Workers 的 REST。
- 对无法兼容的接口提供明确的适配层或功能开关。

### 数据层

- D1 继续作为默认元数据数据库。
- R2 / S3 / WebDAV 继续通过统一 ObjectStorage 接口访问。
- 任何新索引和表结构都以增量迁移实现。
- 向量索引、离线数据等可选功能不得成为基础 Memo CRUD 的硬依赖。

## 8. 风险与应对

| 风险 | 影响 | 应对 |
|---|---|---|
| React 18 到 19 升级 | 组件与依赖兼容问题 | 单独迁移分支和锁文件 |
| Vite 7 到 8 | 构建与插件变化 | 先验证 Worker 静态资源 |
| Connect / REST 模型差异 | 页面功能异常 | 统一适配层和契约测试 |
| D1 与官方数据库语义差异 | 数据操作、索引、性能差异 | D1 专项 SQL 与迁移测试 |
| Space 权限复杂 | 数据泄露 | 服务端统一授权和权限矩阵 |
| 离线同步冲突 | 重复笔记或覆盖编辑 | Outbox 状态机、幂等键和冲突策略 |
| AI Provider 隐私 | 私有内容外泄 | 明示开关、服务端密钥和权限过滤 |
| 官方持续更新 | 同步成本增长 | 固定 tag、同步日志、模块化 PR |

## 9. 最终验收标准

本项目只有满足以下条件才能对外声明“与官方 26.11.3 主要功能和页面对齐”：

- 功能矩阵中 26.11.3 范围内所有 P0 / P1 项标记为“已验收”；
- 核心流程：注册/登录、创建、编辑、删除、分享、评论、反应、Space 协作、附件、筛选、设置均有测试；
- 关键页面通过桌面和移动端视觉检查；
- 亮色和暗色主题通过；
- 数据迁移和旧用户数据兼容通过；
- 权限、安全、附件和 SSRF 回归测试通过；
- CI、构建和 staging Smoke Test 通过；
- 未完成项和 Cloudflare 特有差异在矩阵中公开记录。

26.12.x Preview 只有在官方稳定发布后，才更新为新的稳定验收基线。

## 10. 参考链接

- 官方仓库：https://github.com/usememos/memos
- 官方稳定版 26.11.3：https://github.com/usememos/memos/releases/tag/26.11.3
- 官方候选版 26.12.0-rc.2：https://github.com/usememos/memos/releases/tag/26.12.0-rc.2
- 官方 Web 源码：https://github.com/usememos/memos/tree/26.11.3/web/src
- 官方 API 定义：https://github.com/usememos/memos/tree/26.11.3/proto/api
- 本仓库 README：https://github.com/qquyihub/memos/blob/main/README.md
