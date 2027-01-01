# 官方功能对齐矩阵

- 盘点日期：2027-01-01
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
| 主导航 | 统一侧栏、位置切换、账户入口 | web/src/components/Navigation.tsx、NavigationDrawer.tsx | 部分对齐 | P1 | 侧栏结构、移动端、活动状态、账户菜单 |
| Home 时间线 | 按用户范围加载 Memo、置顶与过滤 | web/src/pages/Home.tsx、PagedMemoList | 已有基础 | P1 | 排序、分页、筛选、空状态 |
| Explore | 公开内容时间线 | web/src/pages/Explore.tsx、公开 Memo API | 已有基础 | P1 | 公开范围、作者、稳定排序 |
| 笔记编辑器 | 草稿、自动保存、快捷键、Slash、Audience、附件 | web/src/components/MemoEditor | 部分对齐 | P1 | 编辑状态、草稿恢复、键盘、附件顺序 |
| 笔记渲染 | Markdown、代码、任务、Mermaid、数学公式、链接 | web/src/components/MemoContent | 已有基础 | P1 | XSS、渲染一致性、移动端换行 |
| 笔记卡片 | 作者、时间、可见性、标签、附件、评论预览 | web/src/components/MemoView | 已有基础 | P1 | 版式、操作、元数据、响应式 |
| 右键操作菜单 | 右键打开 More 菜单，保护链接/图片原生菜单 | web/src/components/MemoActionMenu | 部分对齐 | P1 | 指针位置、滚动容器、原生菜单保留 |
| 评论 | 创建、列表、权限、父子关系 | worker/src/routes/memos.ts、MemoCommentSection | 已有基础 | P1 | 评论 Audience、分页、父 Memo 权限 |
| 反应 | 添加、删除、列表与 Emoji 选择 | worker/src/routes/memos.ts、MemoReactionListView | 已有基础 | P1 | 同一用户去重、状态刷新、键盘操作 |
| 关联笔记 | Related Memo、Reference、Comment 关系 | worker/src/routes/memos.ts、worker/src/db/relation.ts | 已有基础 | P2 | 删除和权限、Snippet、循环引用 |
| 可见性 | PRIVATE / PROTECTED / PUBLIC / SPACE | worker/src/routes/memos.ts、worker/src/db/memo.ts | 部分对齐 | P0 | 所有列表、详情、附件和分享均执行同一策略 |
| Spaces | 单个 Space 一条共享时间线、成员角色和邀请 | worker/src/routes/spaces.ts、worker/src/db/space.ts、web/src/pages/Spaces.tsx | 部分对齐 | P0 | 跨成员读取、默认 Audience、成员角色 |
| Space 排序 | 26.11.3 基线的统一 Space 选择 | 当前 Space 列表与切换逻辑 | 待评估 | P2 | 位置切换、长列表、键盘操作 |
| 标签 | 提取、筛选、统计和导航 | web/src/components/TagTree.tsx、MemoFilters | 已有基础 | P1 | 计数范围、标签规则、大小写 |
| AI 标签建议 | 草稿生成建议并偏好常用标签 | 当前只有基础编辑器建议与 Workers AI 转写路由 | 待开发 | P2 | 提供商、限流、空结果和失败提示 |
| AI Provider | 多 Provider 类型、模型目录、连通性检查、Playground | worker/src/routes/ai.ts 主要实现转写；web/src/components/Settings/AISection.tsx | 部分对齐 | P1 | 服务端密钥、模型列表、连通性、超时 |
| 音频转写 | 录音上传并返回转写文字 | worker/src/routes/ai.ts | 已有基础 | P2 | 文件限制、模型失败、语言、重试 |
| 日历 | 月视图、日期跳转、同日多条 Memo | web/src/pages/Calendar.tsx、ActivityCalendar | 已有基础 | P1 | 同日条目、溢出显示、日期筛选 |
| 地图 | 带位置 Memo 的地图展示 | web/src/pages/Map.tsx、UserMemoMap | 已有基础 | P2 | 位置权限、聚合、加载状态 |
| Memo Views | 保存过滤条件并再次使用 | worker/src/routes/users.ts、web/src/pages/MemoViews.tsx | 已有基础 | P2 | CEL 兼容、图标、排序、权限 |
| 附件库 | 媒体、音频、文档及未关联文件 | worker/src/routes/attachments.ts、web/src/components/AttachmentLibrary | 已有基础 | P1 | 分类、分页、删除权限 |
| 附件存储 | R2 / S3 / WebDAV、大小限制和图片预处理 | worker/src/storage/index.ts、attachments.ts | 已有基础 | P0 | 对象键、Range、重复文件名、MIME |
| 文件安全 | 私有附件授权、MIME 白名单和下载头 | worker/src/routes/files.ts | 已有基础 | P0 | 越权、过期会话、响应头 |
| Inbox | 评论、提及和 Space 邀请 | worker/src/routes/users.ts、web/src/pages/Inboxes.tsx | 已有基础 | P1 | 未读、已读、归档、分页 |
| 账户与成员 | 用户资料、角色、状态和管理 | worker/src/routes/users.ts | 已有基础 | P1 | 最后管理员、角色变更、归档 |
| PAT | 创建、查看、撤销及过期 | worker/src/routes/users.ts、worker/src/auth/pat.ts | 部分对齐 | P1 | 哈希存储、过期、撤销、查询成本 |
| SSO | Identity Provider、登录回调、身份关联 | worker/src/routes/idp.ts、web/src/components/Settings/SSOSection.tsx | 已有基础 | P1 | 回调来源、redirect URI、身份冲突 |
| Webhook | Memo 事件订阅及投递 | worker/src/webhook.ts、worker/src/db/webhook.ts | 已有基础 | P2 | 重试、签名、超时、204 响应 |
| 主题与语言 | 明暗主题和多语言 | web/src/themes、web/src/locales | 已有基础 | P1 | 颜色 Token、语言覆盖、持久化 |
| RSS | 个人、Explore、Space 公开与成员专属订阅 | worker/src/routes/rss.ts、worker/src/routes/space-rss.ts、web/src/pages/SpaceDetail.tsx | 项目扩展 | P1 | 既有地址兼容；Space 公开仅 PUBLIC；成员 token 按当前成员可读权限过滤；哈希存储、单次显示、撤销、离开空间失效；成员 Feed no-store；排序、XML / Atom、回归测试 |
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
| RSS / Explore RSS | 已有 | 保留，并修复排序及测试 |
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


### 2027-01-01 implementation increment — P0 Space authorization

The first code increment is prepared on `fix/p0-space-access-parity-2027-01`. It implements the 26.11.3 distinction between memo audience and Space placement: `SPACE` requires active membership even for the author; assigned `PUBLIC`/`PROTECTED` memos remain readable to non-members but do not grant participation; comments carry their own audience and placement; attachment metadata, downloads and collection results follow the same policy. It also adds the narrow post-removal move/withdraw exception. CI has passed (backend TypeScript check, 32/32 Worker tests, frontend tests and production build). This is not full Space parity: the row remains **in progress** until review/merge and the Space shared-timeline UI acceptance checklist are complete.
