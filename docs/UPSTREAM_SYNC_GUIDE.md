# 官方 Memos 上游同步流程

## 1. 目标

建立可重复的官方更新流程，避免从 usememos/memos/main 直接复制文件造成 API、依赖、数据模型和 Cloudflare 适配失效。

## 2. 上游来源与分支策略

- 官方仓库：https://github.com/usememos/memos
- 稳定基线：明确 Release Tag，例如 26.11.3。
- Preview 来源：明确 RC Tag，例如 26.12.0-rc.2。
- 官方 main：仅用于观察未来变化，不能作为当前稳定基线。
- 本仓库 main：Cloudflare 发行版开发主线。

每次同步必须记录：

- 官方 tag；
- 官方 commit SHA；
- Release 日期；
- 本地同步前 commit；
- 变更文件清单；
- 采用、改写、暂缓或拒绝的文件；
- 关联 PR 和测试结果。

## 3. 同步前准备

1. 从官方 Releases 获取目标版本的 Release Notes。
2. 从官方 tag 读取 web/package.json、web/src、proto/api、server/api 和 migrations。
3. 比较当前稳定基线与目标版本的文件差异。
4. 把差异归类到 UI、API、Schema、AI、Storage、Security、Build。
5. 更新 docs/FEATURE_PARITY_MATRIX.md。
6. 确认本地 D1 schema、测试数据和生产备份策略。
7. 创建独立 feature branch。

禁止直接把官方 main 下载覆盖本仓库。

## 4. 文件同步决策

| 官方文件类型 | 处理方式 |
|---|---|
| web/src 页面与组件 | 可以移植，但必须检查 REST API、路由、Context 和 Cloudflare 兼容 |
| @usememos/ui / editor / canvas | 先检查 Node、React、Vite、TypeScript 和 CSS 依赖，再决定引入 |
| proto/api/*.proto | 作为 API 契约参考，更新字段映射和测试 |
| server/api/*.go | 只作为业务行为参考，使用 TypeScript / Hono 重新实现 |
| store/migration/* | 只用于理解 schema 差异，不能直接执行于 D1 |
| server/fileserver | 参考安全和媒体行为，复用本项目 ObjectStorage 抽象实现 |
| deploy / Docker / CLI | 不直接移植；保留 Wrangler 部署模型 |
| translations | 按 key 同步并检查已有中文翻译和术语 |
| tests | 迁移业务场景和断言，不依赖官方 Go 运行时 |

## 5. 推荐同步顺序

### Step A — API 契约

- 先核对 proto/api 的新增和修改。
- 更新 REST 请求、响应、枚举、字段掩码和分页。
- 更新 web/src/connect.ts 的 mapping / normalize。
- 更新 Worker Hono routes 和数据库查询。
- 新增 contract tests。
- 保证旧字段和旧客户端在过渡期仍可使用，必要时增加版本适配。

### Step B — 数据库和存储

- 设计 D1 表、列和索引。
- 编写新的连续编号 migration。
- 编写回填、唯一约束和引用修复。
- 验证 R2 / S3 / WebDAV 对象键不变或提供迁移脚本。
- 先在数据副本演练，再在 staging 验证。

### Step C — 前端依赖

- 读取目标官方 tag 的 web/package.json。
- 核对 React、React DOM、Vite、TypeScript、Tailwind、Map 和 i18n 版本。
- 每次升级一个依赖组。
- 更新 npm lockfile。
- 运行类型检查、单元测试和生产构建。
- 不要从官方项目复制 pnpm lockfile 来替换当前 npm lockfile。

### Step D — 页面和交互

- 先迁移基础布局和 UI 组件。
- 再迁移 Sidebar、Timeline、MemoView。
- 然后迁移 MemoEditor、Attachment、Space、Inbox 和 Settings。
- 每个页面都连接已完成的 API adapter。
- 使用官方截图和交互步骤验收桌面与移动端。
- 保留本项目 RSS、Storage 和部署功能入口。

### Step E — 安全、性能和回归

- 迁移官方相关安全修复时，识别其上下文，不做机械 cherry-pick。
- 添加 D1 专项安全测试。
- 检查 SSRF、XSS、上传、权限、缓存和日志。
- 检查分页和索引。
- 运行全量测试和 staging Smoke Test。

## 6. 依赖升级规则

当前项目与官方在 React、Node、Vite 和 TypeScript 主版本存在差异。

依赖升级必须遵循：

1. 记录升级前后版本；
2. 说明直接依赖和传递依赖变化；
3. 检查 Cloudflare Workers 构建；
4. 检查 web/dist 的资产路径和缓存策略；
5. 更新 lockfile；
6. 运行后端和前端测试；
7. 不使用 latest 或浮动 Git 依赖代替稳定锁定版本；
8. 出现大规模依赖冲突时先拆分 PR。

## 7. Preview / RC 处理规则

官方候选版功能可以先进入 Preview 分支，但需要：

- 在功能矩阵中标记 Preview；
- 对数据库变更和外部服务依赖做风险评估；
- 不修改稳定版对齐状态；
- 必须有关闭功能和回退策略；
- 等官方 stable 发布后再更新目标基线。

## 8. PR 模板要求

每次上游同步 PR 至少包含：

~~~markdown
## 上游来源
- Repository:
- Tag:
- Commit SHA:
- Release date:

## 同步内容
- [ ] UI
- [ ] API
- [ ] Database
- [ ] AI
- [ ] Storage
- [ ] Security
- [ ] Build

## 本项目适配
- [ ] REST adapter
- [ ] Hono routes
- [ ] D1 migration
- [ ] ObjectStorage
- [ ] Workers bindings
- [ ] Chinese translations

## 验证
- [ ] Backend type check
- [ ] Backend tests
- [ ] Frontend type check
- [ ] Frontend tests
- [ ] Production build
- [ ] D1 migration test
- [ ] Security regression
- [ ] Desktop / mobile visual review

## 风险与回滚
- Data migration:
- Compatibility:
- Rollback:
~~~

## 9. 完成同步后的动作

- 更新 docs/FEATURE_PARITY_MATRIX.md。
- 在 docs/UPSTREAM_SYNC_LOG.md 记录 tag、SHA、PR 和测试结果。
- 更新 README 的兼容版本和已知差异。
- 对无法适配的官方功能记录原因和替代方案。
- 不要只更新 package.json version 就结束同步。
