# 036 · 服务号表现数据官方采集

- 日期：2026-12-14
- 状态：进行中
- 来源：需求 FR-13「四平台表现数据」；交接文档记录服务号实时表现采集未接入。
- 目标：通过微信数据统计官方接口读取服务号文章表现指标并合并回表现记录，不伪造采集成功。
- 范围：服务号表现指标读取、本地合并、自动测试；不改三平台浏览器采集，不做评论发送。

## 方案
1. 复用服务号凭据与 access token 缓存。
2. 调用 `/datacube/getarticletotal`，日期按文章发布时间转换到东八区日期，`begin_date=end_date`。
3. 使用表现记录的 `externalContentId` 匹配微信 `msgid` / `msg_data_id`。
4. 成功读取后映射：
   - 阅读 / 播放 → `views`
   - 点赞 → `likes`
   - 评论 → `comments`
   - 分享 → `shares`
   - 收藏 → `saves`
   - 原文页阅读 → `clicks`
5. 找不到文章或接口 errcode 失败时不更新业务数据。
6. 成功合并后记录来源为 `platform_api`，更新采集时间。

## 验收
- [ ] 未配置凭据不调用 API
- [ ] 缺少 `externalContentId` 不调用 API
- [ ] 成功解析指标并合并
- [ ] 找不到文章数据不更新
- [ ] API errcode 失败不更新
- [ ] 自动回归、typecheck、build 通过
- [ ] 更新交接文档
