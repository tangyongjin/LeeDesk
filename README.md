# LeeDesk · 自媒体工作台

## 目录布局

```
LeeDesk/
├── app/                       # 应用工程（源码、配置、依赖）
│   ├── src/
│   │   ├── main/              # Electron 主进程
│   │   ├── preload/           # 安全桥
│   │   ├── renderer/          # React 渲染进程
│   │   └── shared/            # 前后端共享类型
│   ├── electron.vite.config.ts
│   ├── package.json
│   ├── package-lock.json
│   └── tsconfig*.json
├── docs/
│   ├── requirements/          # 需求目录
│   └── handover/              # 交接文档
├── workbench/                 # 媒体工作区（素材、产物、任务）
│   ├── inbox/                 # 音视频素材入口
│   ├── output/                # 转写稿、正片、切片、草稿、manifest
│   └── config/config.json     # 引擎参数
├── data/                      # 选题 / 灵感池运行数据
└── scripts/                   # 构建 / 打包辅助脚本
```

## 关系说明

- `app/` 是程序本体，包含 Electron、React、TypeScript 源码和依赖。
- `workbench/` 是媒体处理工作区，由 `app/src/main/workbench` 读写。
- `data/` 是选题与灵感池运行数据，由主进程读写。
- `node_modules/` 位于 `app/node_modules/`，不进 Git。

## 常用命令

进入应用工程执行：

```bash
cd app
nvm use
npm ci
npm run dev
```

其他命令：

```bash
cd app
npm run typecheck
npm run build
```

## 开发约定

- 需求文档放 `docs/requirements/`，命名 `编号-短标题.md`。
- 交接文档统一维护在 `docs/handover/HANDOVER.md`。
- 前端通过 IPC 调用主进程，不直接访问数据文件。

