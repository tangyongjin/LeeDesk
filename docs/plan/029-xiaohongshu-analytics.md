# 029 · 小红书实时数据浏览器采集落地

- 日期：2026-12-14
- 状态：已完成
- 来源：真实环境页面检查；用户已完成小红书登录。
- 目标：让一条小红书表现记录可以通过「浏览器采集」读取真实观看、评论、点赞、收藏、分享。
- 范围：小红书笔记管理页专用采集适配器、自动回归、本地采集配置；不改服务号，不做全自动抓取策略。

## 真实页面分析
1. 小红书创作平台登录态有效，内容管理页为：
   - `https://creator.xiaohongshu.com/new/note-manager`
2. 页面作品卡片选择器为 `.note-card`，作品标题为 `.note-card__title`，指标行选择器为 `.note-card__row--stats`。
3. 卡片的 `data-impression` 属性包含 `noteTarget.value.noteId`，可作为 `externalContentId` 定位依据。
4. 每张卡片有 5 个 `.note-card__stat`，图标顺序为：
   - 眼睛 → 观看（views）
   - 气泡 → 评论（comments）
   - 心形 → 点赞（likes）
   - 星形 → 收藏（saves）
   - 箭头 → 分享（shares）
5. 该页是账号自己的作品列表，适合单条内容记录更新；不需要使用数据看板账号聚合数据。

## 实施方案
1. 浏览器采集配置新增 `xiaohongshu-manage` 专用模式。
2. 专用模式打开笔记管理页并等待指标行出现。
3. 解析卡片 `data-impression`，按 `externalContentId` 精确定位笔记卡片。
4. 按固定顺序解析 5 个指标；任一指标缺失或无法解析时直接失败。
5. 只有五项指标全部读取成功才合并回业务记录；找不到笔记时不更新原数据。
6. 本地 `workbench/config/analytics-rpa.json` 增加小红书配置，文件保持 Git 外。
7. 自动测试覆盖：
   - 按外部笔记 ID 成功读取指标并合并。
   - 找不到笔记时不更新业务数据。
   - 抖音专用模式与通用选择器模式不回归。

## 验收
- 一条含小红书 `externalContentId` 的表现记录能通过浏览器采集读取真实指标。
- `npm test`、`npm run typecheck`、`npm run build` 通过。
- 运行配置、登录态和采集结果不进入 Git。

## 真实验证
- 使用 `workbench/config/analytics-rpa.json` 和真实小红书登录态打开笔记管理页。
- 通过 `externalContentId=6aff0bc8000000002a02e9fa` 定位真实笔记卡片。
- 采集器成功返回观看、评论、点赞、收藏、分享五项指标；当前值为 5、0、0、0、0。
- 该验证只调用采集器，不写入业务数据。
