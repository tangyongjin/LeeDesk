# 051 · 本地验证 Node 版本守卫

- 日期：2026-12-15
- 状态：已完成
- 背景：本地 shell 偶尔会停留在 Node 14，`verify` 先进入 typecheck，随后 Vitest 因新语法直接崩溃，报错不直观。
- 目标：本地开发与验证命令在低版本 Node 下快速给出明确提示，避免出现依赖包内部语法错误。

## 方案
1. 新增轻量 Node 版本检查脚本，校验主版本不低于 `app/.nvmrc` 记录的 22。
2. `typecheck`、`test`、`dev`、`build`、`preview`、`check:environment` 与 `verify` 前置该检查。
3. 低版本时提示当前版本、期望版本和切换方式，并以非零状态退出。
4. 保持检查脚本 CommonJS 兼容，确保即使 Node 14 也能读取并输出友好错误。

## 验收
- [x] Node 22.20.0 下 `typecheck`、测试与 build 正常。
- [x] 低版本 Node 会被脚本明确拦截，而不是 Vitest 崩溃。
- [x] 项目工作区保持无未预期改动。
