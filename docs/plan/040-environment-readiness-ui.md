# 040 · 真实环境就绪检查界面化

- 日期：2026-12-14
- 状态：已完成
- 来源：039 已提供 CLI；服务号 IP 白名单阻塞期间，继续把检查结果暴露到工作台设置页。
- 目标：让李小姐在界面中看到 Node、工作区、Playwright、ffmpeg、profile 和服务号凭据状态。
- 范围：环境类型、IPC、preload、设置页 UI、文档；不联网、不输出凭据、不改发布闸门。

## 设计
1. `app:get-environment-readiness` IPC 返回检查列表。
2. preload 暴露 `wbEnvironmentReadiness()`。
3. 设置页显示每项状态、说明和修复建议。
4. 检查复用 039 模块；继续复用本地只读检查，不访问平台接口。

## 结果
- [x] 服务号真实 API 检查仍等待凭据与 IP 白名单
- [x] IPC 与 preload 接入
- [x] 设置页展示与手动刷新
- [x] 自动回归：typecheck、16 个测试文件 / 79 条用例、build 通过
