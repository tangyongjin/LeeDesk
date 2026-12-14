# 030 · 视频号实时数据浏览器采集落地

- 日期：2026-12-14
- 状态：已完成
- 来源：真实环境页面检查；用户已完成视频号登录。
- 目标：让一条视频号表现记录可以通过「浏览器采集」读取真实播放、点赞、评论、分享、收藏。
- 范围：视频号内容卡片专用采集适配器、自动回归、本地采集配置；不改服务号，不做全自动抓取策略。

## 真实页面分析
1. 视频号助手登录态有效，入口为：
   - `https://channels.weixin.qq.com/platform`
2. 点击左侧「内容管理」后，作品列表位于 `postCard` iframe 内。
3. iframe 内作品卡片选择器为 `.post-feed-item`，标题为 `.post-title`，指标为 `.data-item .count`。
4. 卡片对应 Vue 组件的 `$props.post` 有稳定数据：
   - `objectId` → 外部作品 ID
   - `readCount` → 播放 / 观看（views）
   - `likeCount` → 点赞（likes）
   - `commentCount` → 评论（comments）
   - `forwardCount` → 分享（shares）
   - `favCount` → 收藏（saves）
5. 该列表是账号自己的作品数据，适合写入单条内容记录。

## 实施方案
1. 浏览器采集配置新增 `shipinhao-manage` 专用模式。
2. 专用模式打开平台首页并等待 `postCard` iframe 出现。
3. 进入 iframe，等待作品卡片加载；若 Playwright locator 在微前端 iframe 中等待异常，使用直接 DOM 读取兜底确认卡片存在。
4. 按 `post.objectId` 精确定位目标视频。
5. 从 Vue props 读取五项指标；找不到作品或任一指标解析失败时直接失败。
6. 只有五项指标全部读取成功才合并回业务记录。
7. 本地 `workbench/config/analytics-rpa.json` 增加视频号配置，文件保持 Git 外。
8. 自动测试覆盖：
   - 按 `objectId` 成功读取指标并合并。
   - 找不到作品时不更新业务数据。
   - 抖音、小红书与通用选择器模式不回归。

## 验收
- 真实登录态下按视频号 `externalContentId` 调用采集器，成功读取指标：
  - views：247
  - likes：0
  - comments：0
  - shares：1
  - saves：0
- 真实验证只调用采集器，不更新业务数据。
- `npm run typecheck`、`npm test`、`npm run build` 通过。
- 运行配置、登录态和采集结果不进入 Git。
