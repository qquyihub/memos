# 官方对齐验收清单

本清单用于每个功能 PR 和每个稳定版对齐里程碑。未完成的项目应明确标注，不得用“已支持”笼统代替。

## 1. 页面与视觉

- [ ] 主导航结构与官方一致，Home / Explore / Spaces 位置清晰。
- [x] 账户菜单包含 Inbox、Archived、Settings、主题、语言和退出；Inbox 已从主导航移入账户菜单（PR #12），仍需完成桌面/移动端视觉验收。
- [ ] Sidebar 在桌面支持预期的展开、收缩和宽度变化。
- [ ] 移动端使用可操作的导航抽屉，弹层不溢出视口。
- [ ] Home / Explore 时间线的容器宽度、卡片间距和排序已核对。
- [ ] MemoView 标题、作者、时间、标签、Audience、附件、评论布局已核对。
- [ ] Memo 卡片空白区域右键打开 More 操作菜单，并在视口边缘正确定位。
- [ ] 链接、图片、视频、表单控件和已选中文本右键保留浏览器原生菜单。
- [ ] 右键菜单的编辑、置顶、复制、归档/恢复、删除权限与点击 More 菜单一致。
- [ ] 编辑器工具栏、输入区、Slash 菜单、快捷键和 Focus Mode 已核对。
- [ ] Settings 分类、分组、表单控件和说明文本已核对。
- [ ] Calendar、Map、Attachment Library、Inbox 和 Memo Views 页面已核对。
- [ ] Light / Dark 两种主题已检查。
- [ ] 简体中文和英文界面无缺失 key、截断或混合语言。
- [ ] 空状态、加载态、错误态、重试态和 toast 行为已检查。
- [ ] 关键页面有桌面截图（建议 1440 × 900）。
- [ ] 关键页面有移动截图（建议 390 × 844）。

## 2. 核心笔记流程

- [ ] 首次安装可注册第一个管理员。
- [ ] 登录、刷新、退出和过期会话行为正确。
- [ ] 创建、读取、编辑、删除 Memo。
- [ ] Memo 草稿自动保存与恢复。
- [ ] 时间字段 createTime / updateTime 正确。
- [ ] PRIVATE / PROTECTED / PUBLIC / SPACE 行为正确。
- [ ] Pinned、标签、过滤、排序、分页正确。
- [ ] 评论创建、读取、删除和权限正确。
- [ ] Reaction 新增、删除和去重正确。
- [ ] Memo Relation 创建和删除正确。
- [ ] Share 创建、过期和撤销正确。
- [ ] 批量操作逐条反馈成功或失败。
- [ ] API 更新字段掩码不会覆盖未修改字段。

## 3. Spaces 和权限

- [ ] Space 创建、修改和删除。
- [ ] 只有当前 Space 的 ADMIN 可以删除 Space；全局实例 ADMIN 不能绕过成员资格。
- [ ] 删除 Space 时清理其 Memo、附件记录、分享链接、反应、Memo 关联、邀请通知及附件存储对象；Space 外的 Memo/附件不受影响。
- [ ] 对 R2、S3、WebDAV 的对象删除分别进行部署环境验证；存储删除失败应记录日志且不阻断数据库清理。
- [ ] 邀请创建、接受、拒绝和撤销。
- [ ] 成员角色和状态正确。
- [ ] Space 页面显示符合官方语义的共享时间线。
- [ ] 成员能读到其有权查看的空间 Memo。
- [ ] `SPACE` Audience 仅允许当前 Space 成员读取；作者离开 Space 后也不例外。
- [ ] 已分配 Space 的 `PUBLIC`/`PROTECTED` Memo 仍可由非成员直接读取，但不暴露 Space 标识，也不允许非成员参与评论、反应或管理。
- [ ] 管理员可按名称读取 Memo，但其全局集合列表仍遵从普通 Audience 与成员过滤。
- [ ] 评论是独立 Memo，使用自己的 Audience 和 Space placement，不自动继承父 Memo。
- [ ] 作者离开 Space 后不能继续编辑已分配 Memo，只能按规则删除、撤回或移动。
- [ ] 普通用户无法越权修改其他成员的 Memo。
- [ ] Space 切换和列表排序稳定。
- [ ] 成员详情接口只返回 ACTIVE 且用户状态 NORMAL 的成员；ARCHIVED 用户不可通过详情、角色修改或移除接口操作。
- [ ] Space 只保留 ACTIVE 且 NORMAL 的 ADMIN；最后一名管理员不能降级或离开。
- [ ] 管理员可读取单条待处理邀请；邀请对象本人也可读取自己的邀请，非成员不能探测其他用户的邀请。
- [ ] 只有被邀请用户本人能接受或拒绝邀请；只有 Space 管理员能撤销邀请。
- [ ] 邀请角色只能是 ADMIN / USER；无效或缺失角色不会静默降级为 USER。
- [ ] 邀请待处理期间不授予 Space 读取和成员列表访问；接受后按邀请时指定角色加入。
- [ ] 归档用户不能接受旧邀请；管理员仍可列出、读取和撤销归档用户的待处理邀请。
- [ ] 撤销或拒绝后的邀请不可再接受，相关 Inbox 通知按状态归档或删除。

## 4. 附件和存储

- [ ] R2 上传、读取、Range、删除。
- [ ] S3 兼容存储上传、读取、删除。
- [ ] WebDAV 上传、读取、删除。
- [ ] 文件重名不会意外覆盖。
- [ ] MIME 与 Content-Disposition 安全。
- [ ] 上传大小限制在前端和 Worker 双重校验。
- [ ] 图片处理失败时有合理回退。
- [ ] 删除 Memo / Attachment 时对象引用一致。
- [ ] 私有 Memo 附件不会被公开访问。
- [ ] 附件元数据、文件下载、附件库列表和 Memo 使用同一 Audience 规则。
- [ ] Space 附件需要有效成员资格；非成员可读取关联的 PUBLIC/PROTECTED 附件，但不能获得 Space 标识。
- [ ] 离开 Space 的 Memo 作者无法通过附件接口继续访问 SPACE Audience 附件。
- [ ] 未关联附件可管理。
- [ ] 绘图和图片批注格式可查看、编辑和导出（Preview 阶段）。

## 5. AI / 集成

- [ ] Workers AI 转写仍可用。
- [ ] AI Provider 密钥不返回前端，AI Setting 只允许管理员读取。
- [ ] 更新 AI Provider 时，未变化的连接可安全复用已存密钥；Provider 类型或 endpoint 变化时必须重新提交密钥。
- [ ] 新增或变更的 Provider 在保存前进行连接检查；未变化的 Provider 不因外部服务暂时不可用而阻止其他设置保存。
- [ ] Provider 类型、重复 ID、标题、endpoint、API Key 和能力模型关联均由 Worker 服务端校验。
- [ ] Cloudflare Workers AI 内置转写保留原有功能，不要求 BYOK API Key。
- [ ] 管理员可新增、编辑和删除 8 种 Provider；编辑未变更的连接时留空 API Key 不丢失已存密钥。
- [ ] Provider 类型或 endpoint 改变时必须重新输入密钥；UI 不显示或保存明文回显。
- [ ] 转写模型可从 Provider 模型列表选择，也允许手动输入模型 ID。
- [ ] OpenAI-compatible / Gemini / OpenRouter 转写请求使用服务端密钥，返回结果不泄漏密钥；Cloudflare Workers AI 内置转写继续可用。
- [ ] Provider 删除或类型改变时，清除引用该 Provider 的不兼容转写 / 文本生成配置。
- [ ] AI Setting 管理员可配置文本生成 Provider 和模型，保存后普通用户 Profile 只获得 tagSuggestions readiness 布尔值。
- [ ] 普通用户 Profile 不包含 Provider ID、endpoint、model 或 API Key。
- [ ] SuggestTags 支持 OpenAI-compatible、Gemini、Anthropic 及其他已配置文本 Provider；模型输出需经过标签语法、候选列表、已有标签和数量过滤。
- [ ] SuggestTags 每用户每小时最多 30 次；内容不超过 64 KiB，候选标签最多 64 项。
- [ ] 编辑器标签建议在新建顶层 Memo 时显示，返回的每个标签独立呈现为可接受 chip；点击一个只插入该标签，不自动插入其他建议。
- [ ] AI 建议会排除草稿已存在的标签；用户接受标签后该 chip 隐藏，其他建议保留。
- [ ] 请求过程中编辑草稿会取消旧请求，旧草稿响应不会插入新草稿；组件卸载时取消请求。
- [ ] AI 建议错误允许重试；每小时限额显示单独提示，不提供无效重试；空结果在草稿修改后允许重试。
- [ ] 候选标签按使用次数排序，过滤无效 tag，UTF-8 单项不超过 256 字节，最多 64 个。
- [ ] Memo 持久化、AI SuggestTags 服务端校验、前端已有标签提取和候选过滤使用同一份官方 Unicode/Emoji 17 grammar。
- [ ] Grammar 支持 XID 继续字符、组合标记、默认忽略字符、fully-qualified Emoji/ZWJ/旗帜序列、嵌套 `/`、`+`、`-`、`&` 和撇号 joiner。
- [ ] Markdown fenced code（反引号和波浪号）、4 空格/Tab 缩进代码及 inline code 中的 `#tag` 不被提取；正文中的有效标签在 Memo create/update 后写入 payload.tags。
- [x] Memo 阅读视图的标签高亮仅处理官方允许的 Markdown AST 文本容器：段落、标题、强调、删除线、引用、列表和表格；链接、inline/fenced code、原始 HTML 与注释不标记，Vitest 有对应回归测试。
- [ ] Worker Memo payload 标签持久化及 AI SuggestTags 的已有标签提取仍使用 shared source masking，尚未达到官方完整 Markdown AST 节点语义；需要评估适用于 Cloudflare Workers 的解析方案并覆盖链接 destination、HTML block/comment、实体引用、转义标点与嵌套内容。
- [ ] 完整标签值按 UTF-8 字节检查，长度范围 1–256；不完整 Emoji/标记序列或超限标签被拒绝。
- [ ] 编辑器仅在 Profile 表示已启用标签建议时显示入口；生成期间禁用重复请求；草稿被修改时不插入过期建议。
- [ ] 建议标签插入草稿后可正常编辑和保存，不自动提交 Memo。
- [ ] AI 标签建议 Playground 使用已保存的文本生成 Provider / 模型，未保存配置时明确提示仍使用已保存值。
- [ ] 标签建议 Playground 关闭时取消请求；展示成功标签、空结果和错误状态。
- [ ] 转写 Playground 支持麦克风录音与音频文件上传；关闭时取消请求并释放录音流。
- [ ] Playground 只测试已保存的 Provider 配置，不会误用未保存的表单内容。
- [ ] AI Provider 类型目录仅管理员可读取，并完整返回 26.11.3 的 8 种类型、默认 endpoint、API Key 规则、API Key 获取链接、本地服务标记和能力。
- [ ] 未知 Provider 类型不被 UI 或 API 静默当作 OpenAI。
- [ ] Provider 模型列表 API 仅管理员可访问，按 provider ID 读取已保存配置。
- [ ] 模型列表请求不跟随重定向、超时受限、响应体大小和模型数量受限，错误不回显 API Key。
- [ ] OpenAI-compatible、Gemini、Anthropic-compatible 和 Ollama 模型响应按协议解析；Gemini 仅展示支持 generateContent 的模型。
- [ ] localhost、私有 IP、无效 endpoint 和带 query / fragment 的 endpoint 被拒绝；带 API Key 的 endpoint 必须 HTTPS。
- [ ] Provider 连接失败有安全错误提示。
- [ ] AI 标签建议可用、限流且可关闭。
- [ ] AI 语义搜索默认关闭并明确数据发送范围。
- [ ] 删除 Memo 后相关 Embedding 被删除。
- [ ] 关闭语义搜索后可清理索引。
- [ ] Webhook 超时、失败和 2xx / 204 行为正确。
- [x] SSO 登录与身份绑定均拒绝跨来源、错误路径、query / fragment 和非绝对回调 URI；Worker 回归测试验证拒绝时不会向 IdP 交换 code。完整浏览器 OAuth 往返仍待验收。

## 6. 数据库和 API

- [ ] 所有新 D1 migration 从空库执行成功。
- [ ] 所有新 D1 migration 从上一版数据库升级成功。
- [ ] 历史 migration 未被改写。
- [ ] 查询使用参数绑定。
- [ ] 动态过滤和排序使用白名单。
- [ ] 分页排序在相同时间戳下保持稳定。
- [ ] 错误码、HTTP status 和错误结构一致。
- [ ] D1 索引与查询计划已检查。
- [ ] `GET /u/:username/rss.xml` 个人订阅地址保持兼容，匿名可访问。
- [ ] `GET /explore/rss.xml` Explore 订阅地址保持兼容，匿名可访问。
- [x] 用户确认个人、Explore、Space 公开及成员专属 RSS 当前可正常使用。
- [ ] 若更换部署环境或修改 RSS 路由/权限，再复测 D1 migration、XML、成员范围与缓存响应头。
- [ ] 成员可查看和撤销自己的 token；非成员不能创建、查看或撤销 token。
- [ ] 成员离开/被移出 Space 时所有 token 被删除；重新加入后旧 token 不会恢复。
- [ ] 带 token 的成员 Feed 使用 `Cache-Control: private, no-store`，公开 Feed 使用 600 秒公开缓存。
- [ ] 所有 Feed 按创建时间倒序、排除评论和归档 Memo，XML 转义正确；个人与 Explore 既有地址保持不变。
- [ ] RSS 路由拥有自动化回归测试，页面和导航重构不得破坏第三方订阅地址。
- [ ] SSE 重连、重复事件和刷新合并正确。

## 7. 离线与同步（Preview）

- [ ] HTTPS 环境离线能力提示正确。
- [ ] 已访问页面可以离线打开。
- [ ] 离线 Memo / Comment / 附件进入 Outbox。
- [ ] 多标签页状态同步正确。
- [ ] 网络恢复后自动同步。
- [ ] 重复请求不会创建重复 Memo。
- [ ] 更新冲突不会静默覆盖其他字段。
- [ ] 用户退出或切换账户时，本地数据按策略隔离或清理。
- [ ] 用户可查看和清理本机缓存。

## 8. 安全

- [ ] 每个写操作都经过认证和授权。
- [ ] JWT 用户状态以 D1 当前数据为准。
- [ ] PAT 仅保存哈希，撤销立即生效。
- [ ] Markdown / HTML / Mermaid 没有脚本注入。
- [ ] 链接预览和 Webhook 有 SSRF 防护。
- [ ] URL 跳转拒绝外域和危险协议。
- [ ] 上传文件类型、大小和文件名经过校验。
- [ ] 错误和日志不泄露用户正文、令牌和密钥。
- [ ] 缓存区分用户和可见性范围。
- [ ] 公开 RSS 不泄露受保护内容。

## 9. 构建与部署

- [ ] 根目录 TypeScript 检查通过。
- [ ] Worker 测试通过。
- [ ] 前端 TypeScript 检查通过。
- [ ] 前端单元测试通过。
- [ ] 前端生产构建通过。
- [ ] npm lockfile 与 package.json 一致。
- [ ] wrangler.toml 和新增绑定已检查。
- [ ] 本地部署 / staging Smoke Test 通过。
- [ ] D1 备份存在且恢复过程可执行。
- [ ] README、AGENTS.md、功能矩阵和同步日志更新。
- [ ] 未在无批准情况下执行生产部署。

## 10. 里程碑声明

- [ ] 功能矩阵中目标范围的 P0 / P1 项全部为“已验收”。
- [ ] 没有未处理的 P0 权限或数据安全问题。
- [ ] Preview 功能没有冒充稳定版功能。
- [ ] 官方差异和 Cloudflare 替代方案已记录。
- [ ] 发布说明列出已完成、暂缓和已知限制。

## Space 共享时间线验收

- [ ] Space 时间线同时显示所有成员可读的 Memo，不按当前用户作者过滤。
- [ ] 每张 Memo 卡片显示作者信息，便于区分不同成员的内容。
- [ ] 按创建时间倒序排列；混合作者的 Space 时间线不采用个人置顶排序。
- [ ] 在 Space 中新建 Memo 时默认放置到当前 Space，Audience 默认值遵循官方权限规则。
- [ ] 打开 Memo 后返回，保留 Space 上下文与筛选条件。


## 位置切换器（26.11.3）

- [ ] 登录用户可从侧栏位置菜单切换 Home、Explore 和自己加入的 Spaces。
- [ ] 当前 Space 在菜单中有明确选中状态；Space 名称与图标正确显示。
- [ ] Space 列表加载中、空列表和长列表状态正确。
- [ ] 可从菜单创建 Space，并在创建成功后进入新 Space。
- [ ] 桌面折叠侧栏和移动端展开导航均可通过鼠标、触摸和键盘使用。
- [ ] 全局页面（Calendar、Map、Attachments、Inbox、Settings）与当前 Space scope 的保留行为完成后续验收。


## AI Provider 密钥安全（PR #17 merged）

- [ ] 管理员读取 AI Setting 时响应不包含原始 apiKey，也不信任客户端写入的未脱敏 apiKeyHint。
- [ ] 普通用户读取 AI Setting 时响应不包含原始 apiKey。
- [ ] PATCH 更新 AI Setting 后响应不回显新密钥，D1 中仍正确保存密钥。
- [ ] AI Setting 缓存升级后不再读取旧版管理员缓存中的原始密钥；更新设置时清理旧、新缓存键。

## 全局 Place 上下文（PR #13 candidate）

- [ ] 从 Place Switcher 选择 Home、Explore 或 Space 后，选择状态在 Calendar、Map、Attachments 之间保持。
- [ ] 刷新 Calendar、Map、Attachments 页面后仍恢复所选 Place。
- [ ] Home 选中时，Calendar、Map、Attachments 仅显示当前用户创建的 Memo / 附件；Explore 保持全局可读范围；Space 选中时只显示当前 Space 内容。
- [ ] Calendar 月视图和单日列表均按当前 Space 过滤，不混入其他 Space 或全局 Memo。
- [ ] Map 仅显示当前 Space 中可见且带位置的 Memo；非 Space Place 保持原有全局行为。
- [ ] Attachment Library 的 Space 和 creator 过滤均由 Worker 服务端执行，不能仅依赖前端过滤。
- [ ] Home creator 附件过滤同时保留当前用户自己的未关联附件；Explore 仍可查看当前用户可访问 Memo 的附件。
- [ ] 附件过滤继续执行原有 Memo Audience 与 Space membership 授权；非成员只能看到其本来有权读取的 PUBLIC/PROTECTED Memo 附件。
- [ ] 畸形 Space filter 被拒绝；Space UID 通过 SQL 参数绑定，不得拼接到 SQL。
- [ ] Home / Explore 选择会清除旧 Space scope；切换 Space 后各页面查询缓存按过滤条件隔离。
- [ ] RSS 个人、Explore、Space 公开与成员专属订阅在本次变更后继续可用。

## Space 时间线与管理页分离（PR #11）

- [ ] `/spaces/:spaceUid` 使用统一 MainLayout，并只展示当前 Space 的共享时间线。
- [ ] `/spaces/:spaceUid/settings` 独立承载 Space 信息、成员、邀请和 RSS Token 管理。
- [ ] 从时间线进入设置、从设置返回时间线时，位置切换器持续选中当前 Space。
- [ ] Space 时间线查询严格限定 `space == spaces/{uid}`，不按 creator 限制。
- [ ] Space 时间线不显示 Home 专属统计、快捷方式或全局标签。
- [ ] 新建 Memo 默认放置到当前 Space；Audience 默认值与服务端权限规则一致。
- [ ] 原有 Space RSS 公开地址、成员专属 token、复制与撤销功能均保留。
- [ ] 普通成员与管理员分别验证管理操作权限；非成员访问 Space 页面不得泄露信息。
- [ ] 桌面与移动端检查 MainLayout、时间线、管理页和导航抽屉。
