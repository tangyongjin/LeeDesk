# 交接文档

> 每次开发告一段落，更新此文档，方便下次（或他人）快速接手。

## 当前状态
- 工程初始化完成，`npm run dev` 可启动，窗口标题「LeeDesk 自媒体工作台」。

## 已完成
- 目录布局设计与骨架创建（见 README）
- Electron + TypeScript 工程：electron-vite + React，main/preload/renderer 三端打通
- `npm run build` 与 `npm run typecheck` 验证通过
- `.npmrc` 配置 npmmirror 镜像（仅本项目生效，解决 Electron 二进制下载慢）

## 进行中
- 无

## 待办
- 设计工作台主界面布局（侧边栏 + 内容区）
- 需要持久化时引入 SQLite（`src/main/db/`）

## 决策记录
- 数据库仅在需要时引入 SQLite
- 前端框架选定 React（Vite 构建），前端通过 IPC 与后端通信，不直接访问数据库
- 遵循"不过度防御"原则，代码保持简单直接
- npm 不用全局代理，改在项目 `.npmrc` 走 npmmirror 镜像

## 踩坑记录
- 国内下载 Electron 二进制会卡死在 postinstall（GitHub 源慢）：VPN 若是系统代理模式，命令行不会自动走它；用 `.npmrc` 里的 `electron_mirror` 镜像解决
