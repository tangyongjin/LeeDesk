# 072 服务号表现接口迁移

## 背景
- 旧接口 `datacube/getarticletotal` 实测返回 `47009 this api is offline`
- 官方文档给出新接口 `datacube/getarticletotaldetail`
- 新接口可按发表日期返回单篇文章累计阅读、分享、点赞、评论、收藏与跳转原文数据

## 目标
1. 服务号表现数据采集从旧接口迁移到 `getarticletotaldetail`
2. 保持现有 `collectServiceAccountMetrics(recordId)` 调用方式不变
3. 将最新一条累计明细映射到现有指标结构
4. 自动回归覆盖新接口地址、请求体、成功解析和失败场景
5. 不改变评论采集接口，且不触发任何真实评论发送

## 验证
- `npm run typecheck`
- `npm test -- --run`
- `npm run build`
