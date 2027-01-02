# Cloudflare 与官方 Memos 的架构适配约定

## 1. 目的

官方 Memos 使用 Go 服务端、Connect / Protobuf API 和多种自托管数据库；本项目使用 Cloudflare Workers + Hono + D1，并通过 REST JSON 提供服务。

本文件规定如何让官方前端和功能语义适配当前后端，避免在业务页面里散落特殊判断。

## 2. 目标架构

~~~text
React Web UI
    |
    v
Web API Adapter
web/src/connect.ts
web/src/api/client.ts
    |
    v
REST JSON Contract
/api/v1/*
    |
    v
Hono Worker
worker/src/index.ts
worker/src/routes/*
    |
    +---- D1 (users / memos / spaces / settings / notifications)
    |
    +---- ObjectStorage adapter
    |       +---- R2
    |       +---- S3 compatible
    |       +---- WebDAV
    |
    +---- Workers AI (optional)
    |
    +---- KV cache (optional)
    |
    +---- SSE
~~~

页面组件只依赖经过规范化的前端 service client，不应直接理解 Worker 数据库字段或重复处理 REST 兼容细节。

## 3. API 兼容原则

### 3.1 资源名称

统一采用官方资源名语义：

| 资源 | 格式 |
|---|---|
| Memo | memos/{uid} |
| User | users/{username} |
| Space | spaces/{uid} |
| Attachment | attachments/{uid} |
| User Setting | users/{username}/settings/{KEY} |
| Memo View | users/{username}/views/{viewId} |

REST 路由可以继续接受历史数字 ID，但新前端应该优先使用稳定 uid / resource name。

### 3.2 时间字段

- API 返回标准 ISO 8601 UTC 字符串。
- 数据库存储可以继续采用 Unix 秒。
- 客户端在适配层负责 timestamp 转换。
- 不得在页面组件中混用毫秒、秒和 ISO 字符串。
- createTime 与 updateTime 必须可分别更新，不得由一个字段意外覆盖另一个字段。

### 3.3 枚举字段

在服务端数据库和 REST 层使用明确的字符串枚举；在前端适配层转换官方 Protobuf enum。

重点枚举：

- Memo visibility：PRIVATE / PROTECTED / PUBLIC / SPACE。
- Memo state：NORMAL / ARCHIVED。
- User role：ADMIN / USER。
- Space member role 和 status。
- Reaction、Relation、Notification status。
- Attachment type / storage type。

未知枚举必须安全降级或明确报错，不能静默变成更宽松的权限。

### 3.4 分页和排序

当前列表接口部分使用 base64 编码的 offset。对齐时应评估稳定游标：

- 游标需要包含稳定排序字段和唯一 tie-breaker。
- 时间相同的记录必须有稳定顺序。
- 页间插入新记录时，不应无故重复或漏项。
- pageSize 必须设置上下限。
- 过滤、排序字段必须经过白名单验证。
- API 可以暂时兼容旧 pageToken，但客户端和服务端迁移必须有测试。

### 3.5 PATCH 与 Update Mask

- PATCH 只更新明确提供的字段。
- 提供 updateMask 时，只允许更新掩码内字段。
- 字段未提供与字段显式清空必须区分。
- 更新 Space、Audience、Attachment 或状态时必须先校验当前用户权限。
- 禁止用整对象替换方式无意清空其他用户设置。

### 3.6 错误契约

推荐统一错误结构：

~~~json
{
  "code": 7,
  "message": "Permission denied",
  "details": []
}
~~~

HTTP status 与 gRPC-style code 映射必须一致。客户端需要区分：

- 未登录；
- 无权限；
- 不存在；
- 参数无效；
- 资源冲突；
- 请求过大；
- 限流；
- 暂时不可用；
- 服务器内部错误。

错误消息不得泄露密钥、内部地址、堆栈、SQL、上游服务原始响应或敏感 Memo 内容。

## 4. 服务映射清单

| 官方 Service 概念 | 当前适配位置 | 需要持续核对 |
|---|---|---|
| AuthService | worker/src/routes/auth.ts | 注册、登录、刷新、退出、SSO |
| MemoService | worker/src/routes/memos.ts | CRUD、过滤、评论、关系、分享、反应 |
| UserService | worker/src/routes/users.ts | 用户、设置、PAT、Inbox、Views、Webhook |
| SpaceService | worker/src/routes/spaces.ts、worker/src/routes/space-rss.ts | 创建、成员、邀请、角色、共享时间线、公开与成员 RSS |
| AttachmentService | worker/src/routes/attachments.ts、files.ts | 上传、下载、更新、删除、媒体元数据 |
| InstanceService | worker/src/routes/instance.ts | Profile、Setting、Stats、上传策略 |
| AIService | worker/src/routes/ai.ts | Provider、转写、标签建议、语义搜索 |
| IDP / SSO | worker/src/routes/idp.ts | Provider、回调、身份关联 |
| SSE | worker/src/routes/sse.ts | 事件格式、重连和刷新合并 |

每新增一个官方 service 方法，都要明确是：

1. 已有等价 REST 路由；
2. 需要扩展现有 REST 路由；
3. 新增 Worker route；
4. 不适用 Cloudflare 并提供替代。

## 5. 前端适配层职责

主要文件：

- web/src/connect.ts：把页面使用的 service 方法映射为 REST 请求。
- web/src/api/client.ts：统一 Token、请求头、刷新、错误和 JSON 解析。
- web/src/types：页面和 service 使用的类型。
- web/src/shims：现有兼容代码，后续应按实际使用逐步收敛。

规则：

- 页面不得直接 fetch 任意 Worker 路由绕开 service client。
- 同一资源的 normalize / serialize 逻辑只能有一个主要实现。
- API 字段名、时间、枚举和列表结构转换必须在适配层集中完成。
- 新增官方页面时，先补 service client，再接 UI。
- 删除 shim 前搜索全仓引用并运行构建和测试。

## 6. D1 与数据迁移

D1 是 SQLite 兼容数据库，但不代表可以直接运行官方所有 SQLite / MySQL / PostgreSQL 迁移。

规则：

- 新迁移按 migrations/NNNN_name.sql 递增。
- 已发布迁移不可修改。
- 任何表重建必须先保存引用表数据并验证关联。
- 所有查询使用 bind 参数。
- 动态列、排序字段、过滤运算符必须使用固定白名单。
- 新查询需要考虑索引和实际 D1 查询成本。
- 多步骤写入需要研究 D1 batch / transaction 的实际保证，不要假设其行为与本地 SQLite 完全相同。
- 迁移必须在本地空库和已有数据副本上执行。
- 生产迁移前必须导出 D1 备份。

需要优先核对的数据对象：

- user / user_setting；
- memo / memo_relation；
- space / space_member；
- attachment；
- inbox / reaction / memo_share；
- idp / webhook；
- 新增 embedding、offline metadata 或空间排序字段。

## 7. 对象存储适配

统一通过 worker/src/storage/index.ts 的 ObjectStorage 接口访问对象：

- put；
- get（可选 Range）；
- delete。

不能让业务路由直接依赖 R2 Bucket API。新增媒体或绘图功能时，要验证 R2、S3 和 WebDAV 的一致行为：

- 文件键生成；
- 重名处理；
- Range；
- MIME；
- 删除；
- 文件大小；
- 临时读取 URL 或代理读取；
- 对象写入失败时的元数据回滚。

## 8. AI Provider 适配

AI 功能必须经由 Worker 服务端调用。

要求：

- Provider 密钥仅保存在服务端受保护配置中。
- 浏览器只能读取脱敏后的 provider 信息。
- 请求需要超时、限流、响应大小限制和标准错误映射。
- Provider 地址需要 SSRF 校验；不允许未经验证的内网、环回或元数据地址。
- 不能默认将 PRIVATE / SPACE Memo 内容发送至外部模型。
- AI 语义索引必须支持删除、重新索引和关闭功能。
- 没有配置 AI 时，基础 Memo CRUD 不得受影响。

Workers AI 转写可以继续作为本项目默认的可选 Provider，但不能假设它与官方所有 AI Provider 类型等价。

## 9. Cloudflare 专属能力与限制

新增功能应给出绑定和部署影响：

| Cloudflare 资源 | 当前用途 | 新功能使用原则 |
|---|---|---|
| Workers | API 与静态资产入口 | 业务计算需考虑 CPU / 时间限制 |
| D1 | 主结构化数据 | 查询、索引、迁移和分页需实测 |
| R2 | 可选附件存储 | 不强制所有用户启用 |
| KV | 可选缓存 | 只能用于可重建缓存，不作为唯一数据源 |
| Workers AI | 可选转写 | 提供关闭及失败回退 |
| Vectorize / 外部向量服务 | 目前未作为必需绑定 | 语义搜索需做可选方案评估，不可强制基础部署启用 |

任何新增绑定都要更新 wrangler.toml、scripts/cloudflare-deploy.mjs、README 和 CI / 部署文档，并考虑首次创建与重复部署幂等。

## 10. 安全基线

- 认证和授权必须在 Worker 服务端执行。
- SSO OAuth code exchange 和 linked identity binding 必须校验 redirect URI：origin 与当前 Worker 请求 origin 完全一致，path 固定为 /auth/callback，禁止 userinfo、query 和 fragment；登录与绑定共用校验。关闭用户注册时，只允许已绑定身份登录，不得自动 provision 新用户。
- 所有 Memo 查询必须按 visibility 和当前用户空间成员关系过滤。
- 附件访问必须重新确认 Memo / Space 权限。
- Markdown / HTML / Mermaid 输出必须经过安全渲染和清洗。
- 外链抓取和 Webhook 调用必须进行 SSRF 保护。
- 文件名、Content-Disposition、MIME 和 Range 必须安全处理。
- 日志不得包含正文、令牌、密码或完整敏感设置。
- RSS 固定保留个人 `GET /u/:username/rss.xml` 与 Explore `GET /explore/rss.xml`，并提供 Space `GET /spaces/:spaceUid/rss.xml`。个人/Explore Feed 与 Space 公开 Feed 仅输出最新 50 条 `PUBLIC` + `NORMAL` 非评论 Memo；Space 成员 Feed 通过成员专属 bearer token 输出 token 所属成员当前可读的 `PUBLIC` / `PROTECTED` / `SPACE` 和本人 `PRIVATE` Memo。Token 仅保存 SHA-256 摘要、每成员每 Space 最多 10 个、创建时明文只返回一次；成员删除/离开时全部撤销，且每次请求仍校验当前 ACTIVE 成员资格。成员 Feed 必须 `Cache-Control: private, no-store`，公开 Feed `public, max-age=600`。所有 Feed 按 `created_ts desc` 排序，保留 RSS 2.0、Atom self link、XML 转义和 `application/xml; charset=utf-8`。任何 UI、路由或官方功能同步都不得破坏既有个人/Explore 地址。
- 任何缓存 key 必须包含必要的用户或可见性范围，防止私有数据跨用户复用。

## 11. 兼容性测试

每个主要 API 至少覆盖：

- 未登录访问；
- 已登录且有权限；
- 已登录但无权限；
- 不存在的资源；
- 非法字段和未知枚举；
- 空列表和分页；
- 已归档记录；
- 可见性边界；
- D1 迁移前后；
- 缓存命中和失效。

关键 service 应使用固定 JSON fixture / contract test，避免 UI 更新时 API 形状悄然改变。
