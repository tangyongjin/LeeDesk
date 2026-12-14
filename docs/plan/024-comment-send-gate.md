# 024 · 评论发送安全闸门与服务号适配器

- 日期：2026-12-14
- 状态：已完成
- 来源：需求 FR-13「回复须人工确认后发送」；022 清单与交接文档标记评论外发未实现。
- 目标：建立已确认评论的外发链路，服务号使用官方 API 发送；没有适配器的平台明确失败，不伪装成功。
- 范围：评论发送状态机、服务号评论回复 API、IPC / UI、自动测试；不自动生成回复，不绕过人工确认。

## 实施方案
1. 评论数据补充平台外部 ID：
   - `AnalyticsComment.externalCommentId?: string`
   - 快照导入时保留该字段。
   - 服务号发送必须有 `externalCommentId`。
2. 新增评论发送器注册器：
   - 按平台注册 `send({ comment, reply })`。
   - 只有 `status === confirmed` 且 `confirmedReply` 非空的评论允许发送。
   - 发送成功才改为 `sent` 并记录 `sentAt`。
   - 发送失败保持 `confirmed`，返回可定位错误摘要。
   - 未注册平台返回明确「适配器未接入」，不调用外部 API。
3. 服务号发送适配器：
   - 复用服务号凭据和 access token 缓存。
   - 调用微信 `comment/reply/add` 接口。
   - 未配置凭据、缺少平台评论 ID、API 错误都不更新状态。
4. IPC / UI：
   - 新增 `analytics:send-reply` 与 preload API。
   - 评论卡片对 `confirmed` 状态显示「发送已确认回复」。
   - 点击后只发送当前已确认文本。
5. 自动测试：
   - 未确认不能发送。
   - 未注册平台明确失败。
   - 服务号缺少外部 ID 明确失败。
   - 服务号成功后状态为 `sent`。
   - 服务号 API 失败保持 `confirmed`。
6. 文档同步：
   - 更新 022 清单评论交互步骤。
   - 更新交接文档与计划完成状态。

## 验收
- 没有人工确认的评论不可能进入发送。
- 状态只在平台成功响应后变为已发送。
- 服务号未配置或缺少外部 ID 时不会误发。
- `npm test`、`npm run typecheck`、`npm run build` 通过。
