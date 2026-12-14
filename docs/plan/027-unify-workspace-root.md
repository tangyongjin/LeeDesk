# 027 · 统一本地工作区根目录

- 日期：2026-12-14
- 状态：已完成
- 来源：真实环境验收时发现 RPA 登录态被写入 `app/workbench/rpa-profiles/`，与文档约定的项目根目录 `workbench/` 不一致。
- 目标：让应用在开发、打包和测试场景下统一解析同一个业务工作区，避免登录态、配置和业务数据分裂。
- 范围：应用启动入口的默认工作区解析和真实登录态迁移；不改平台适配器协议，不访问平台页面，不提交运行数据。

## 问题
1. `workbench`、发布和设置模块已按项目根目录解析。
2. RPA、评论浏览器适配器、表现数据浏览器适配器、生成增强等模块在没有 `WB_ROOT` 时会回退到 `process.cwd()`。
3. 通过 `cd app && npm run dev` 启动时，`process.cwd()` 是 `app/`，导致运行数据落在 `app/workbench/`。
4. 真实环境确认最新登录态保存在项目根目录误建的 `rpa-profiles/`；`workbench/rpa-profiles/` 也有早期登录态。

## 已验证结果
- 抖音最新登录态可打开 `https://creator.douyin.com/creator-micro/data-center/operation` 并看到数据中心数据。
- 三平台最新 profile 已用 `ditto` 同步到 `workbench/rpa-profiles/<platform>`。

## 实施方案
1. 在 Electron 主进程入口初始化默认 `WB_ROOT`：
   - 开发模式解析到项目根目录 `workbench/`。
   - 打包模式解析到 `app.getPath('userData')/workbench/`。
   - 已显式设置 `WB_ROOT` 时不覆盖，继续保留测试与高级配置能力。
2. 迁移本次真实登录态：
   - `app/workbench/rpa-profiles/douyin` → `workbench/rpa-profiles/douyin`
   - `app/workbench/rpa-profiles/xiaohongshu` → `workbench/rpa-profiles/xiaohongshu`
   - `app/workbench/rpa-profiles/shipinhao` → `workbench/rpa-profiles/shipinhao`
3. 重启应用后确认三平台「打开登录」继续复用迁移后的登录态。
4. 后续 `analytics-rpa.json` 与 `service-account.json` 统一放在项目根目录：
   - `workbench/config/analytics-rpa.json`
   - `workbench/config/service-account.json`
5. 自动回归通过后提交；运行数据继续保留在 Git 忽略规则内。

## 验收
- `cd app && npm run dev` 启动后，RPA 登录态路径使用项目根目录。
- 三平台已迁移登录态可复用，不要求重新扫码。
- `npm test`、`npm run typecheck`、`npm run build` 通过。
- `workbench/config/` 与 `workbench/rpa-profiles/` 不进入 Git。
