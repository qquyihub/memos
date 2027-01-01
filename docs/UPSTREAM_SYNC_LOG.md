# 官方上游同步记录

本文件记录本仓库对 usememos/memos 的功能、页面、API 和依赖同步情况。

## 当前基线

| 项目 | 值 |
|---|---|
| 稳定目标版本 | 26.11.3 |
| 稳定版本发布日期 | 2026-11-28 |
| Preview 参考 | 26.12.0-rc.2 |
| Preview 发布日期 | 2026-12-22 |
| 本仓库 main 检查时 HEAD | 3486a4f2f8fd65cdc18870598a8c465221d1e69f |
| 本仓库检查日期 | 2027-01-01 |

当前基线仅说明计划依据，不代表本项目已经完成对应版本的功能对齐。

## 同步记录

| 日期 | 上游版本 / SHA | 本地分支 / PR | 同步范围 | 测试结果 | 结论 |
|---|---|---|---|---|---|
| 2027-01-01 | 26.11.3 / Release tag | docs/upstream-parity-plan-2027-01 → PR #3 | 建立基线、功能矩阵和工程规范 | 文档审查 | 已合并 |
| 2027-01-01 | 26.11.3 / `09a874553a767d0b627c430b896809cf4cf8c3e6` | `fix/p0-space-access-parity-2027-01` / PR #4 | 统一 Memo audience、Space membership、评论/反应参与、附件读写与集合过滤；增加 former-member、admin point-read、independent comment regression tests | Actions run #13：backend typecheck + 32/32 Worker tests、frontend tests、frontend build 全部通过 | 代码验证通过；Space timeline UI 待做 |
| 2027-01-01 | 26.11.3 / project extension | `feat/space-rss-member-subscriptions-2027-01` / PR #6 | 新增 Space 公开 RSS 与成员专属 token Feed；加入令牌哈希存储、原子数量上限、成员离开撤销、Space 页面订阅管理、权限与缓存隔离测试 | Actions run #23：`npx tsc --noEmit`、Worker tests 39/39、frontend tests、frontend production build 全部通过 | 自动化验证通过；PR 待审查/合并；不执行远程 D1 migration 或生产部署 |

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
