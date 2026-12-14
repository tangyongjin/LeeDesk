# 035 · 服务号评论实时采集

- 日期：2026-12-14
- 状态：代码完成；真实微信 API 待验证
- 来源：交接文档；李小姐已要求补齐服务号，小红书登录受阻时先跳过。
- 目标：通过微信服务号官方 API 采集文章评论列表并合并进本地评论数据，不伪造采集成功。
- 范围：服务号评论读取、评论合并、IPC / preload / 数据页按钮、自动测试；不改三平台浏览器采集，不做批量刷屏。

## 方案
1. 复用 `workbench/config/service-account.json` 的 `appId` / `appSecret` / `apiBase` 与 access token 缓存。
2. 调用微信 `/cgi-bin/comment/list`，分页参数固定首取 `begin=0`、`count=50`、`type=0`。
3. 输入使用服务号表现记录的 `externalContentId`，对应微信文章的 `msg_data_id`。
4. 平台返回的用户评论转换为本地 `AnalyticsComment`：
   - id：`fuwuhao:<msg_data_id>:<user_comment_id>`
   - `externalCommentId`：`user_comment_id`
   - author：优先微信昵称，否则「微信用户」
   - text：评论正文
   - createdAt：微信秒级时间转 ISO
   - status：`pending`
5. 通过 `importAnalyticsSnapshot` 幂等合并；服务号评论不发送前不修改状态。
6. API 失败或无凭据时不写入评论；数据页服务号记录提供「采集评论」按钮。

## 验收
- [x] 未配置凭据不调用微信 API
- [x] 缺少 `externalContentId` 不调用微信 API
- [x] 成功返回评论解析并幂等合并
- [x] API errcode 失败不写入
- [x] IPC / preload / 数据页按钮接通
- [x] 自动回归、typecheck、build 通过
- [x] 更新交接文档
