# 交接文档

> 每次开发告一段落，更新此文档，方便下次（或他人）快速接手。

## 当前状态
- 第一版「选题素材闭环」已完成。
- `npm run dev` 可启动。
- 支持新建选题、状态筛选、标题搜索、导入本地文件 / 文件夹、素材备注、图片预览、打开素材位置、删除素材记录、删除选题。
- 数据保存在 `data/leedesk.json`；素材采用「引用原位置」，不复制、不移动本地文件。

## 已完成
- 目录布局设计与骨架创建（见 README）
- Electron + TypeScript 工程：electron-vite + React，main/preload/renderer 三端打通
- `src/main/db/store.ts`：JSON 持久化层，维护选题与素材
- `src/main/ipc/index.ts`：主进程 IPC / 系统文件选择 / Finder 打开
- `src/main/index.ts`：自定义 `asset://` 本地协议，用于渲染层图片预览
- 左侧选题列表 + 右侧选题详情 + 素材网格的首版 UI
- 需求文档：`docs/requirements/001-topic-materials.md`
- `npm run typecheck` 与 `npm run build` 验证通过

## 进行中
- 无

## 待办
- 截图剪贴板粘贴导入
- 拖拽文件 / 文件夹导入
- 素材缺失提示与修复入口
- 选题 / 素材标签
- 多平台内容产出对象
- 后续如数据量更大，迁移 SQLite

## 决策记录
- 第一版素材采用「引用原位置」，避免占用磁盘空间；数据库只记录路径。
- 第一版使用主进程 JSON 文件持久化，避免 Electron + 原生 SQLite 的初期复杂度；后续可迁移 SQLite。
- 图片预览使用自定义 `asset://` 协议，而不是直接从 http 页面加载 `file://`。
- 数据库仅在需要时引入 SQLite
- 前端框架选定 React（Vite 构建），前端通过 IPC 与后端通信，不直接访问数据库
- 遵循"不过度防御"原则，代码保持简单直接
- npm 不用全局代理，改在项目 `.npmrc` 走 npmmirror 镜像

## 踩坑记录
- 国内下载 Electron 二进制会卡死在 postinstall（GitHub 源慢）：VPN 若是系统代理模式，命令行不会自动走它；用 `.npmrc` 里的 `electron_mirror` 镜像解决
- Electron 33 内部 Node 是 20.x，不能直接依赖系统 Node 22 的 `node:sqlite`。
