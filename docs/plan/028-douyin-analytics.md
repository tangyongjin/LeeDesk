# 028 · 抖音实时数据浏览器采集落地

- 日期：2026-12-14
- 状态：已完成
- 来源：真实环境验收；用户已完成三平台登录，并提供了抖音数据中心链接。
- 目标：在 LeeDesk 内让一条抖音表现记录可以通过「浏览器采集」读取真实播放、点赞、评论、分享、收藏。
- 范围：抖音采集适配器、本地采集配置、回归测试；不改服务号采集，不做全自动抓取策略。

## 真实页面分析
1. 项目根目录登录态可打开 `https://creator.douyin.com/creator-micro/data-center/operation`。
2. 数据中心总览页可见账号级指标：播放量、互动率、完播率、作品数、粉丝净增、总点赞、总分享、总评论。
3. 这些是账号聚合数据，不适合直接写入单条内容记录。
4. `https://creator.douyin.com/creator-micro/content/manage` 会展示作品卡片，并包含外部作品 ID 与单条作品指标。
5. 页面 DOM 未把作品 ID 暴露为普通 HTML 属性，但 React fiber 中能按作品 ID 定位到对应卡片数据。
6. 单条作品数据字段可映射为：
   - `statistics.play_count` → 播放
   - `statistics.digg_count` → 点赞
   - `statistics.comment_count` → 评论
   - `statistics.forward_count` → 分享
   - `statistics.collect_count` → 收藏

## 实施方案
1. `analytics-rpa.json` 增加抖音专用模式 `douyin-manage`。
2. 专用模式打开内容管理页，等待作品卡片出现。
3. 使用表现记录的 `externalContentId` 在 React fiber key 中定位作品卡片。
4. 只读取卡片数据中的播放、点赞、评论、分享、收藏；找不到作品 ID 时明确失败。
5. 不更新未读取到的指标；页面确认成功前不写业务数据。
6. 生成 `workbench/config/analytics-rpa.json`，文件留在 Git 外。
7. 自动测试覆盖：
   - 专用模式成功读取指标。
   - 找不到外部作品 ID 时不更新业务数据。
   - 既有通用选择器模式不回归。

## 真实验证
- 使用 `workbench/config/analytics-rpa.json` 和真实登录态打开内容管理页。
- 通过 `externalContentId=7719027428920826858` 定位作品卡片，采集器成功返回播放、点赞、评论、分享、收藏五个指标；该作品当前均为 0。
- 直接选择器检查显示内容管理页有 12 张作品卡片和对应指标容器，登录态有效。

## 验收
- 一条含抖音 `externalContentId` 的表现记录能通过浏览器采集读取真实指标。
- `npm test`、`npm run typecheck`、`npm run build` 通过。
- 运行配置与登录态不进入 Git。
