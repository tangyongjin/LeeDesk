#  自媒体工作台项目

## 目录布局

```
LeeDesk/
├── README.md
├── AGENTS.md
├── package.json
├── tsconfig.json
├── docs/
│   ├── requirements/          # 需求目录
│   │   ├── README.md          # 需求索引
│   │   └── 001-xxx.md         # 每个需求一个文档，编号递增
│   └── handover/
│       └── HANDOVER.md        # 交接文档（随时更新，记录进度/决策/坑）
├── src/
│   ├── main/                  # 后端：Electron 主进程（Node 侧，可访问 sqlite/文件系统）
│   │   ├── index.ts           # 入口，创建窗口
│   │   ├── ipc/               # IPC handlers，前端调后端的接口层
│   │   └── db/                # SQLite 初始化与数据访问
│   ├── preload/               # 主进程与渲染进程之间的安全桥
│   │   └── index.ts
│   └── renderer/              # 前端：渲染进程（UI）
│       ├── index.html
│       └── src/
│           ├── main.tsx       # 前端入口
│           ├── App.tsx
│           ├── components/
│           ├── pages/
│           └── styles/
├── resources/                 # 图标等静态资源
├── scripts/                   # 构建/打包辅助脚本
└── data/                      # 运行时数据（sqlite 文件），加入 .gitignore
```

说明：
- 需求文档放 `docs/requirements/`，命名 `编号-短标题.md`，写清背景、目标、验收标准
- 交接文档只有一份 `docs/handover/HANDOVER.md`，每次开发告一段落及时更新
- 前端只通过 IPC 调用后端，不直接碰数据库

## 技术栈
- Electron
- 构建：electron-vite（main / preload / renderer 三端统一构建）
- 前端框架：React
- 数据库:如果需要，使用sqilite
-  前端/后端: TypeScript
-  不要过度防御

## 常用命令
- `npm run dev` 开发（热更新）
- `npm run build` 构建
- `npm run typecheck` 类型检查

## 开发流程
-  合适时候及时自动提交
-  及时update 交接文档