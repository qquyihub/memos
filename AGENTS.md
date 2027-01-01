# AGENTS.md — qquyihub/memos

本文件是本仓库开发者和 AI 编码代理的长期协作规则。开始实现任何功能前，先阅读本文件及以下项目文档：

1. [上游功能对齐计划](docs/UPSTREAM_PARITY_PLAN.md)
2. [功能差距矩阵](docs/FEATURE_PARITY_MATRIX.md)
3. [架构与 API 适配约定](docs/ARCHITECTURE_COMPATIBILITY.md)
4. [上游同步流程](docs/UPSTREAM_SYNC_GUIDE.md)
5. [验收清单](docs/ACCEPTANCE_CHECKLIST.md)
6. [上游同步记录](docs/UPSTREAM_SYNC_LOG.md)

## 1. 项目目标与不可破坏的边界

本项目是 Memos 的 Cloudflare 适配发行版。目标是在保留 Cloudflare 部署与存储优势的前提下，持续对齐官方 usememos/memos 的功能语义、页面结构、交互和体验。

**对齐的是产品行为和用户体验，不是把官方后端原样搬进来。**

必须保留以下架构边界：

- 运行时：Cloudflare Workers。
- 后端：Hono + TypeScript，业务入口位于 worker/src。
- 结构化数据：Cloudflare D1（SQLite）。
- 附件：保留 R2、S3 兼容存储和 WebDAV 适配。
- AI：保留 Workers AI 转写能力；新增 AI 提供商时采用服务端适配，不向浏览器暴露密钥。
- 前端：React + Vite；当前项目有自己的 REST 客户端和兼容层。
- 部署：保留 Wrangler、GitHub Actions 和现有 cf:setup / cf:init / cf:deploy 流程。
- 项目特色：保留个人 RSS、Explore RSS、Space 公开与成员专属 RSS、SSE，以及本项目已有的 Cloudflare 配置能力。
- RSS 兼容契约：固定保留 `GET /u/:username/rss.xml` 与 `GET /explore/rss.xml`，不改地址、不增加登录要求；另提供 `GET /spaces/:spaceUid/rss.xml`。Space RSS 无 token 时仅输出该 Space 最新 50 条 `PUBLIC` + `NORMAL` 非评论 Memo；带成员 token 时按 token 所属成员当前可读范围输出 `PUBLIC` / `PROTECTED` / `SPACE`，以及该成员自己创建的 `PRIVATE` Memo。成员 token 只存 SHA-256 摘要、创建时仅返回一次、每人每 Space 最多 10 个；成员离开/被移出时必须撤销其所有 token。成员 Feed 使用 `private, no-store`，绝不能进入共享缓存；公开 Feed 使用 600 秒公开缓存。
- Worker 路由与 SPA 静态资源 fallback 重叠时，必须在 `wrangler.toml` 的 `run_worker_first` 中显式配置精确路径；Space RSS 使用 `/spaces/*/rss.xml`，禁止扩大为 `/spaces/*`，避免正常 Space 页面绕过 SPA。

禁止未经明确设计和迁移方案就：

- 将官方 Go 服务端、Go 文件服务器或官方 SQLite 运行方式直接复制进本仓库。
- 将官方生成的 Go protobuf、Connect 服务端实现直接当作 Worker 实现。
- 用官方迁移脚本覆盖 D1 已执行的 migrations。
- 删除或替换现有 R2 / S3 / WebDAV 后端、RSS、Workers AI 转写。
- 在前端代码、日志、测试快照或公开配置中写入 JWT_SECRET、PAT、S3 密钥、WebDAV 密码或其他凭证。
- 以未经评估的方式一次性升级 React、Vite、TypeScript、Node 或所有 UI 依赖。
- 把官方 main 或 Release Candidate 的功能标记为稳定版已对齐。
- 在未备份、未验证迁移、未验证回滚的情况下对生产 D1 执行破坏性操作。

## 2. 上游版本与对齐口径

截至 2027-01-01：

- 官方最新稳定版基准为 26.11.3。
- 官方 26.12.0-rc.2 是候选版，不得视为稳定发布。
- 本仓库 main 的 package.json 版本声明为 26.11.0；该字段和运行时显示的 APP_VERSION 不代表已通过官方功能验收。
- 官方默认分支持续变化。同步时必须记录确切 tag、commit SHA 和日期。

执行要求：

1. 稳定功能对齐默认以官方 tag 26.11.3 为依据。
2. 26.12.0-rc、官方 main 上未进入稳定版的内容，先登记为 Preview / Next。
3. 每次同步都要更新 docs/UPSTREAM_SYNC_LOG.md 和 docs/FEATURE_PARITY_MATRIX.md。
4. 不以 README、版本字符串或依赖版本号代替逐项功能验证。
5. 不得将官方版本号自动解析结果当作代码已经同步到该版本的证明。

## 3. 每项功能都必须完成的工作

一项功能只有在以下层面全部有证据，才可以从“部分实现”改为“已验收”：

- 页面：路由、布局、组件、空状态、加载状态、错误状态、移动端布局。
- 交互：点击、键盘、快捷键、右键菜单、拖拽、确认对话框和焦点行为。
- 数据：字段、枚举、时间、分页、排序、可见性和关系语义。
- API：请求、响应、错误码、权限检查、字段掩码和兼容行为。
- 持久化：D1 schema、索引、迁移、数据回填及旧数据兼容。
- 安全：认证、授权、输入校验、文件上传、SSRF、XSS、CSRF 和敏感信息保护。
- 测试：关键单元测试、路由测试、安全回归测试及端到端验证。
- 文档：配置项、部署影响、已知限制和迁移说明。

只实现页面外观，不等于功能完成；只实现 API，也不等于页面对齐。

## 4. 前端开发规则

- 先阅读现有页面、组件、Context、Hooks、API 客户端和测试，再决定修改位置。
- 优先沿用官方同名组件的职责划分和交互语义；不要为了目录看起来相似而机械复制文件。
- UI 主题必须使用统一的设计 Token；避免在页面中散布硬编码颜色、阴影和间距。
- 兼顾桌面和移动端；至少检查窄屏、键盘操作、焦点可见性和弹层边界。
- 所有列表必须覆盖 loading、empty、error、retry 和分页状态。
- 笔记内容、附件、Markdown、Mermaid、外链和用户自定义内容均属于不可信输入。
- 不得通过直接执行用户输入的 HTML 或脚本实现渲染效果。
- 更改 API 数据结构时，优先在 web/src/connect.ts 或 web/src/api/client.ts 的适配边界完成规范化，不要让页面分别兼容多种后端格式。
- 更新依赖必须同时更新 web/package-lock.json；本仓库使用 npm，不要未经批准切换 pnpm 或混用锁文件。
- 引入官方 UI / Editor / Canvas 包之前，先验证 React、Node、Vite、TypeScript、CSS Token、构建产物和 Workers 静态资源兼容性。

## 5. Worker / API 开发规则

- 新路由必须明确选择 authRequired、authOptional 或公开访问，并解释原因。
- 以数据库中的当前用户状态和角色作为授权依据；不能只相信 JWT 中的角色声明。
- PAT 必须按哈希存储和验证；绝不返回已存储的明文 PAT。
- D1 查询必须使用参数绑定；动态排序字段、过滤字段必须使用白名单。
- 新增过滤功能必须经过安全编译，不允许把用户提供的 SQL 片段拼接进查询。
- API 的 HTTP 状态、错误码、错误体和字段命名应在适配层统一。
- 个人与 Explore 公开 RSS 必须过滤 `PROTECTED` / `PRIVATE` / `SPACE` / 归档内容；Space 公开 RSS 也只能输出 `PUBLIC` Memo。Space 成员 Feed 必须以 token 所属成员身份筛选，且每次请求都验证账号仍正常、成员关系仍为 ACTIVE。成员离开或被移出时删除其所有 Space RSS token；禁止让旧 token 在重新加入后复活。Token 只存 SHA-256 摘要，不得写日志或响应缓存；成员 Feed 必须 `private, no-store`。所有 RSS XML 必须转义并按 `created_ts desc` 排序，不能让置顶状态改变顺序；修改 RSS 路由时必须保留所有端点和回归测试。
- URL 抓取、链接预览、Webhook、AI Provider 请求必须考虑 SSRF、重定向、超时、响应体大小和私网地址。
- 附件必须校验归属、可见性、MIME、尺寸、文件名、Range 请求和删除权限。
- 不要假设 D1 等同于任意 SQLite / PostgreSQL：提交前验证 D1 SQL 语法、索引和运行约束。
- 大型列表必须考虑查询计划、索引、分页成本和稳定排序。
- 新增外部服务必须有超时、失败处理、限流或缓存策略；不得阻塞核心笔记 CRUD。

## 6. 数据库迁移规则

- 已发布的 migrations 文件视为不可变历史；不得修改已应用的迁移来“修复”生产数据库。
- 新 schema 变更使用下一个连续编号的迁移文件。
- 迁移必须考虑已有数据、重复执行保护、索引、约束、回填和失败恢复。
- 涉及重建表、删除列、修改可见性或修改附件引用时，先写迁移设计和备份/回滚步骤。
- 不得在未确认外键、关联数据和附件对象清理策略时删除 memo / attachment / space 记录。
- 本地测试必须覆盖从空库初始化和从上一版 schema 升级两条路径。
- 生产迁移必须先备份 D1；不能把本地 migration 通过等同于生产安全。

## 7. 运行与测试命令

在仓库根目录：

~~~bash
npm ci --no-audit --no-fund
npx tsc --noEmit
npm test
npm run build
~~~

前端：

~~~bash
cd web
npm ci --no-audit --no-fund
npx tsc --noEmit --skipLibCheck
npm test
npm run build
~~~

本地开发：

~~~bash
npm run dev
npm run dev:web
~~~

Cloudflare 资源检查和部署命令具有外部副作用：

~~~bash
npm run cf:doctor
npm run cf:setup
npm run cf:init
npm run cf:deploy
~~~

未经用户明确要求，不要执行远程数据库迁移或生产部署。需要部署验证时，先确认目标环境、备份、Secrets、资源 ID 和回滚方式。

## 8. 提交与 PR 要求

- 一个 PR 聚焦一个阶段或一组相关功能，不要把 UI、认证、schema 和部署脚本混成无法审查的大改动。
- PR 描述必须说明：官方版本基准、差距项、改动文件、API/schema 变化、测试命令、风险和回滚方式。
- 更新功能矩阵状态并附上测试证据。
- 对视觉调整附桌面与移动端截图；对交互调整附复现步骤。
- 对接口调整增加成功、未授权、无权限、无数据、非法参数和边界条件测试。
- 不得在测试未通过时宣称已完成对齐。
- 若因 Cloudflare 限制无法完全复刻官方实现，必须记录差异、用户影响和可接受的替代方案。

## 9. 完成定义

“与官方对齐”不是某一个版本号，而是一组可追溯的验收结果。

只有当 docs/FEATURE_PARITY_MATRIX.md 中目标版本范围内的 P0 / P1 功能均有实现、测试通过、视觉和交互验收完成，且没有未处理的数据安全或权限阻断项时，才可以宣布该阶段完成。
