# 交接文档

> 每次开发告一段落，更新此文档，方便下次（或他人）快速接手。

## 当前状态
- 需求已合并为 v1.2：常驻桌面工作台、发布自动化、生成增强、数据运营均在最终范围。
- 003 一期已开发主链路；v1.2 界面骨架已开始补齐，发布与运营能力仍未接入。
- LeeDesk 已进入「选题工作台」阶段。
- 支持独立灵感池、选题素材库、链接素材、多内容产出。
- `npm run dev` 可启动。
- 数据保存在 `data/leedesk.json`；本地素材采用「引用原位置」。
- 新增：**视频播客自动化工作台（003）**一期已建成。
  - 引擎：独立 Agent Skill `~/.agents/skills/media-workbench/`（转写/正片/切片/草稿脚本，uv 环境）
  - 界面（新增常驻 UI）：LeeDesk 侧边栏「视频工作台」页，main 进程 spawn 引擎脚本，任务实时推送
  - 工作区在本仓库 `workbench/` 目录（inbox/output/config/tasks.json，见 003 需求文档）

## 已完成
### 003 视频播客自动化工作台一期（2026-12-13）
- Skill：`media-workbench`（SKILL.md + scripts，uv 管理独立 Python 3.12 环境）
- 本地 ASR 转写：mlx-whisper（medium q4，M1 加速，走 hf-mirror），词级时间戳，产出 transcript.json/txt
- 播客正片：去长静音 + 填充词 + afftdn 降噪 + -16 LUFS（numpy 采样级处理）
- 9:16 切片：动态字幕(ASS) + 标题卡 + 波形卡片；横屏视频模糊背景、竖屏铺满、纯音频大波形三种版式
- 剪映草稿：复用 jianying-editor skill，每条字幕独立轨道，overwrite 自修复
- 四平台文案与高光选段由 Agent 在对话中生成，确认闸门强制人工确认
- 全链路冒烟测试通过（转写/正片/双分支切片/草稿）

### 003b 工作台常驻界面（2026-12-13）
- 侧边栏新增「视频工作台」页（src/renderer/src/pages/Workbench.tsx）
- main 新增 src/main/workbench/index.ts：任务 CRUD（workbench/tasks.json）、spawn 引擎、步骤状态机
- 流程：添加素材 → 自动转写（播客自动出正片）→ 界面编辑高光切片/四平台文案 → 渲染切片或剪映草稿 → 确认写入 manifest.json
- preload 暴露 wb* API + wbSubscribe 任务变更推送
- 引擎脚本保持独立可升级，界面只做驱动与确认闸门

### 001 选题素材闭环
- 选题新建、标题 / 说明编辑、状态筛选、标题搜索、删除
- 本地文件 / 文件夹导入
- 素材类型识别、备注、图片预览、Finder 打开、删除素材记录
- 主进程 JSON 持久化
- 自定义 `asset://` 协议用于图片预览

### 002 灵感池、链接素材与内容产出
- 新增全局灵感池
- 一条灵感可关联多个选题
- 选题详情显示关联灵感并可移出
- 新增链接素材，主进程 fetch HTML 并抓取标题 / 简介
- 本地素材与链接素材支持类型筛选
- 新增短视频 / 播客内容产出
- 一个选题支持创建多个内容产出
- 短视频：脚本、分镜 / 拍摄提醒、封面思路
- 播客：大纲、讨论要点、Shownotes
- `npm run typecheck` 与 `npm run build` 验证通过

## 进行中
- 003 v1.2 首轮开发：
  - 已合并新旧需求为 `docs/requirements/视频播客自动化工作台_需求文档.md`
  - 工作台新增左侧导航：任务 / 素材 / 产物 / 发布 / 设置；数据运营入口按二期禁用
  - 主进程新增 inbox 列表、产物目录列表、工作区统计 IPC
  - 确认详情改为右侧侧滑面板，支持关闭
  - 托盘显示运行中 / 待确认计数，并联动任务变更
  - 界面适配系统明暗的基础变量
  - `npm run typecheck` 与 `npm run build` 通过

## 待办
- 拖拽文件 / 文件夹导入
- 截图剪贴板粘贴导入
- 链接抓取失败的提示与手动补全标题 / 简介
- 内容产出与素材关联
- 素材缺失提示与修复入口
- 标签系统
- 数据量更大后迁移 SQLite

## 决策记录
- 第一阶段素材采用「引用原位置」，数据库只记录路径。
- 第一阶段使用主进程 JSON 文件持久化，避免 Electron + 原生 SQLite 初期复杂度；后续可迁移 SQLite。
- 灵感是独立对象，不直接放在选题素材里；通过 `topicIds` 可关联多个选题。
- 链接素材第一版只抓取标题和简介，不抓网页正文。
- 内容产出暂不设置独立状态，只管理选题状态。
- 图片预览使用自定义 `asset://` 协议。
- 前端通过 IPC 与后端通信，不直接访问数据文件。

## 踩坑记录
- 国内下载 Electron 二进制会卡死在 postinstall：用 `.npmrc` 里的 `electron_mirror` 走 npmmirror。
- Electron 33 内部 Node 是 20.x，不能直接依赖系统 Node 22 的 `node:sqlite`。
- 部分网站会反爬、超时或依赖 JS 渲染，链接抓取失败时仍保存链接本身。
- ffmpeg `showwaves`/`showfreqs` 动态滤镜与本机 ffmpeg 的 overlay 合成存在时序 bug（rate=30 时波形完全不出现、showfreqs 随时间衰减），改用 `showwavespic` 静态波形图 + `-loop 1` 叠加，稳定。
- ffmpeg 滤镜尺寸参数必须用 `x` 分隔（`s=920x600`），用冒号会被当成参数分隔符报错。
- 剪映 Mac 新版 App 名为 `VideoFusion-macOS.app`（bundle id `com.lemon.lvpro`），草稿库在 `~/Movies/JianyingPro/User Data/Projects/com.lveditor.draft/`。
- Whisper 段落有微重叠，剪映同一文本轨会报 SegmentOverlap，需每条字幕独立 track。
