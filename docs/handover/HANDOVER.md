# 交接文档

> 每次开发告一段落，更新此文档，方便下次（或他人）快速接手。

## 当前状态
- 工程结构已迁移：应用代码与依赖位于 `app/`，媒体工作区保持根目录 `workbench/`，选题运行数据保持 `data/`。
- `npm` 命令改为在 `app/` 内执行：`cd app && npm run dev`。
- 开发环境使用 Node v22.20.0，`app/.nvmrc` 已记录版本。
- 核心文件流程已接入 Vitest，`cd app && npm test` 可自动回归，不启动完整 Electron UI。
- 二期发布自动化、生成增强基础、数据运营基础与桌面通知设置、Inbox 自动监听、真实环境验收清单、RPA 登录助手、评论发送安全闸门、三平台评论浏览器适配器、实时平台表现数据浏览器采集、抖音内容管理页专用采集、小红书笔记管理页专用采集、视频号内容管理页专用采集、评论配置安全检查与抖音评论回复精确定位已完成开发；58 条自动测试、typecheck 与 build 全部通过。
## 已完成
### 032 抖音评论回复精确定位（2026-12-14）
- 抖音评论回复新增 `douyin-comment-manage` 专用模式
- 打开创作者中心评论管理页后点击「选择作品」
- 拦截 `/aweme/v1/creator/item/list/`，按 `item_id_plain` 精确匹配作品
- 等待目标作品卡片渲染完成后再点击，避免网络响应早于 React DOM
- 使用 React fiber props 中的评论 ID 精确定位目标评论
- 兼容抖音评论操作区的「回复」普通 `<div>` 控件
- 切换作品后偶发评论空态时，自动点击平台「点击刷新」后再定位
- 真实安全检查已定位目标作品、目标评论和回复框；本次未填写、未提交回复
- 真实发送仍要求评论状态为 `confirmed` 且由李小姐明确确认回复内容
- 自动回归结果：12 个测试文件 / 58 条用例、typecheck、build 全部通过

### 031 三平台评论发送配置安全检查（2026-12-14）
- 抖音、小红书、视频号新增评论 RPA 配置检查器
- 发布通道页可选择平台并输入真实外部评论 ID 发起检查
- 检查器复用平台登录态打开评论页，验证回复输入框、提交按钮和成功确认选择器语法
- 安全边界：不填写回复、不点击提交、不更新评论状态
- 检查完成后关闭检查页，登录态保留；错误信息包含平台与页面异常
- 自动测试覆盖检查通过、不填写不提交、回复框缺失失败并关闭页面
- 自动回归结果：12 个测试文件 / 54 条用例、typecheck、build 全部通过
- 待办：用户在 `workbench/config/comment-rpa.json` 配置真实选择器，并提供外部评论 ID 后做真实环境检查

### 030 视频号实时数据浏览器采集落地（2026-12-14）
- 视频号浏览器采集新增 `shipinhao-manage` 专用模式
- 打开视频号助手首页，必要时自动点击「内容管理」并等待 `postCard` iframe
- 在 iframe 中等待 `.post-feed-item`；针对微前端 iframe 的 locator 等待异常增加直接 DOM 读取兜底
- 使用 Vue `$props.post.objectId` 定位作品
- 按真实数据采集播放、点赞、评论、分享、收藏五项指标
- 找不到作品或任一指标解析失败时不更新业务数据
- 真实登录态和真实作品 ID 已验证采集链路可用（247 / 0 / 0 / 1 / 0）
- 自动测试覆盖点击内容管理、成功读取与找不到作品保持原数据
- 运行配置、登录态和采集结果保持在工作区 Git 外

### 029 小红书实时数据浏览器采集落地（2026-12-14）
- 小红书浏览器采集新增 `xiaohongshu-manage` 专用模式
- 打开 `https://creator.xiaohongshu.com/new/note-manager`，等待笔记指标行出现
- 使用卡片 `data-impression` 中的 `noteTarget.value.noteId` 定位笔记
- 按页面固定顺序采集观看、评论、点赞、收藏、分享五项指标
- 找不到笔记或任一指标解析失败时不更新业务数据
- 真实登录态和真实笔记 ID 已验证采集链路可用
- 自动测试覆盖专用模式成功读取与找不到笔记保持原数据
- 运行配置、登录态和采集结果保持在工作区 Git 外

### 028 抖音实时数据浏览器采集落地（2026-12-14）
- 抖音浏览器采集新增 `douyin-manage` 专用模式
- 打开 `https://creator.douyin.com/creator-micro/content/manage`，等待作品卡片出现
- 使用表现记录的 `externalContentId` 在 React fiber key 中定位对应作品卡片
- 采集播放、点赞、评论、分享、收藏五个指标并合并回原记录
- 找不到作品或指标解析失败时不更新业务数据
- 真实登录态和真实作品 ID 已验证采集链路可用
- 自动测试覆盖专用模式成功读取与找不到作品保持原数据
- 运行配置、登录态和采集结果保持在工作区 Git 外

### 026 实时平台表现数据浏览器采集（2026-12-14）
- 抖音、小红书、视频号接入可配置浏览器表现数据采集
- 本地配置路径：`workbench/config/analytics-rpa.json`
- 配置内容页 URL 模板、成功确认选择器和表现指标选择器
- URL 模板支持 `{externalContentId}`、`{contentUrl}`、`{id}`
- 复用平台专属登录态：`workbench/rpa-profiles/<platform>`
- 内容页在新标签页打开，采集后浏览器留给人工复核
- 未配置、缺少 `externalContentId`、控件缺失或成功确认缺失时不会更新数据
- 数字解析支持普通数字、逗号、中文「万」和「亿」
- 只有成功读取的指标会合并回原记录；记录来源更新为 `browser_rpa`
- 数据页新增表现记录列表和「浏览器采集」按钮
- 服务号实时表现数据采集未实现，界面明确禁用
- 自动测试覆盖未配置拦截、缺 ID 拦截、成功解析合并、成功确认失败
- `npm test` 12 个测试文件 / 46 条用例、`npm run typecheck` 与 `npm run build` 通过
### 025 三平台评论外发浏览器适配器（2026-12-14）
- 抖音、小红书、视频号评论回复接入可配置浏览器 RPA
- 本地配置路径：`workbench/config/comment-rpa.json`
- 配置评论页 URL 模板、回复输入框、提交按钮和成功确认选择器
- URL 模板支持 `{externalCommentId}`、`{contentId}`、`{commentId}`
- 复用平台专属登录态：`workbench/rpa-profiles/<platform>`
- 评论页在新标签页打开，不覆盖发布页；发送后浏览器留给人工复核
- 未配置、缺少 `externalCommentId`、控件缺失或成功确认缺失都会保持 `confirmed`
- 只有平台成功确认选择器出现后才更新为 `sent`
- 评论卡片显示平台评论 ID，便于核对配置
- 自动测试覆盖未配置拦截、缺 ID 拦截、成功路径、提交按钮失败
- `npm test` 11 个测试文件 / 42 条用例、`npm run typecheck` 与 `npm run build` 通过
### 024 评论发送安全闸门与服务号适配器（2026-12-14）
- 新增按平台注册的评论发送器，只有 `confirmed` 且有已确认文本的评论可发送
- 发送成功才更新为 `sent` 并记录 `sentAt`；发送失败保持 `confirmed`
- 未注册平台明确返回「适配器未接入」，不调用外部 API
- 快照评论支持 `externalCommentId`，用于定位平台原始评论
- 服务号复用凭据与 access token 缓存，调用微信 `comment/reply/add`
- 服务号未配置凭据、缺少外部评论 ID 或 API 返回错误时都不会更新状态
- 评论卡片新增「发送已确认回复」，仅对已人工确认评论显示
- 新增 `analytics:send-reply` IPC 与 preload API
- 自动测试覆盖未确认拦截、未注册平台失败、服务号成功、缺少外部 ID、API 失败保持状态
- `npm test` 10 个测试文件 / 38 条用例、`npm run typecheck` 与 `npm run build` 通过
### 023 RPA 平台登录助手（2026-12-14）
- 发布页抖音、小红书、视频号通道新增「打开登录」
- 登录助手只打开平台创作入口，不上传成片、不填写文案、不点击发布
- 使用平台专属持久化 profile：`workbench/rpa-profiles/<platform>`
- 同一平台重复打开复用已有登录浏览器；关闭浏览器后释放会话
- 应用退出前统一关闭所有登录浏览器
- IPC / preload 暴露登录助手；服务号明确不走浏览器登录
- 自动测试覆盖三平台入口、禁止发布动作、会话复用、关闭重开与服务号拒绝
- `npm test` 9 个测试文件 / 34 条用例、`npm run typecheck` 与 `npm run build` 通过
### 022 真实环境验收与配置清单（2026-12-14）
- 新增 `docs/checklists/phase2-real-environment-checklist.md`
- 覆盖本地回归、服务号 API、三平台 RPA、真实发布、生成增强、数据运营与桌面授权
- 明确服务号配置路径、三平台持久化 profile、测试内容与失败处理
- 明确「发起发布」属于真实外发，建议单平台逐步验证
- 当时的清单指出缺少独立 RPA 登录助手；该缺口由 023 补齐；服务号评论外发适配器由 024 接入，三平台评论浏览器外发适配器由 025 接入
- 提供验收记录模板，便于按提交号留存结果
- 只新增文档，不改代码；工作区运行数据不提交
### 021 Inbox 自动监听（2026-12-14）
- 素材文件进入 `workbench/inbox/` 后自动创建工作台任务
- 文件事件延迟扫描，避免读取复制中的半成品文件
- 扫描前对比文件大小，确认写入稳定后才导入
- 非媒体文件保持忽略，不会被移动
- 同一应用进程内只允许一个 watcher，连续事件合并为一次扫描
- 应用启动时开启监听，退出前关闭 watcher 并清理定时器
- 沿用任务更新推送，新增任务后工作台界面自动刷新
- 不改变手动扫描、素材导入入口、确认闸门和任务模型
- 自动测试覆盖自动创建、连续事件合并、非媒体忽略与停止监听
- `npm test` 9 个测试文件 / 31 条用例、`npm run typecheck` 与 `npm run build` 通过
### 020 桌面通知与设置控制（2026-12-14）
- 新增本地设置文件：`workbench/config/settings.json`
- 默认开启系统通知与开机自启；设置损坏时安全回落默认值
- 任务完成 / 待确认、任务失败、发布成功 / 部分成功 / 失败使用简要系统通知
- 通知关闭时不调用系统通知，不新增历史面板或发布日志
- 工作台设置页支持切换系统通知与开机自启，并显示设置文件路径
- 初始化和设置变更都会同步 Electron 登录项配置
- 新增 settings IPC / preload API 与通知构建模块
- 自动测试覆盖默认值、持久化、损坏回落、通知开关、不支持通知安全跳过、任务 / 发布通知文案
- `npm test`、`npm run typecheck` 与 `npm run build` 通过
### 019 二期集成收尾（2026-12-14）
- 汇总 FR-09、FR-12、FR-13 的二期开发链路
- 最终回归：`npm test` 7 个文件 / 25 条用例通过，`npm run typecheck` 与 `npm run build` 通过
- 确认发布配置、RPA profile、生成素材与 `analytics/` 业务数据均已加入忽略规则
- 确认生成增强保留来源 / 授权留痕，数字人与 AI B-roll 带 AI 标识
- 确认评论回复保持只读聚合、建议与人工确认，应用不自动外发
- 交接记录与代码状态对齐；二期代码链路自动验证完成
- 边界：服务号 API、三平台浏览器 RPA、真实 ffmpeg 产物均未做真实联网 / 真实环境人工验收；实时平台采集与评论外发未实现，后续需另开编号计划
### 018 平台数据运营基础（2026-12-14）
- 新增业务数据层：`workbench/analytics/metrics.json`、`comments.json`、`accounts.json`
- 支持四平台指标聚合、平台分项与内容条数统计
- 支持导入 `{ metrics, comments, accounts }` JSON 快照，相同 ID 幂等合并
- 支持评论只读聚合、回复建议、人工确认与跳过；应用不自动外发评论
- 支持账号登录态、发布额度、资质 30 天到期提醒
- 工作台启用「数据 / 运营」导航，展示指标、评论与账号状态
- FR-13 业务数据只落在 `workbench/analytics/`，不写入运行日志或任务视图
- 自动测试覆盖快照导入、聚合、幂等合并、人工确认闸门、账号提醒、损坏备份恢复
- `npm test`、`npm run typecheck` 与 `npm run build` 通过
- 注意：当前使用 JSON 快照导入，不是实时平台采集适配器；评论回复尚无平台发送适配器
### 017 生成增强能力基础（2026-12-14）
- 新增本地生成素材登记：`workbench/generation/registry.json`
- 支持数字人形象、本地 / AI B-roll、真人出镜素材三类登记
- 素材复制到 `workbench/generation/assets/`，原文件不移动
- 登记强制填写来源与授权 / 许可说明；真人素材必须确认肖像授权
- 数字人播报：授权形象 + 源音频，输出竖屏口播视频
- B-roll：按素材标签做本地语义关键词匹配，并把画面叠加到原画面
- 真人出镜：授权素材叠加到原画面
- 数字人与 B-roll 合成输出强制叠加「AI 生成」显著标识
- 产物输出到任务目录 `generation/`，成功 / 失败记录只保留必要摘要与授权来源
- 工作台任务面板新增「生成增强」标签页，支持登记、选择模式、选择源片 / 素材、发起合成、打开产物
- 新增 generation IPC 与 preload API
- 自动测试 mock ffmpeg，覆盖素材复制、来源 / 授权留痕、真人授权闸门、数字人 / B-roll 参数、AI 标识、失败记录、缺文件安全失败
- `npm test`、`npm run typecheck` 与 `npm run build` 通过
- 注意：当前是本地合成基础版，尚未接入外部数字人模型；真实 ffmpeg 输出尚未人工验证
### 016 抖音 / 小红书 / 视频号 RPA 基础（2026-12-14）
- 引入 Playwright，支持持久化浏览器 profile 发布
- 每平台独立登录态：`workbench/rpa-profiles/douyin|xiaohongshu|shipinhao`
- 抖音、小红书、视频号适配器已接入发布状态机
- 发布页四平台均标记已实现；RPA 配置状态按本地 profile 是否已有登录态判断
- 通用流程：打开平台入口 → 等待文件控件 → 上传成片 → 填标题 / 描述 / 话题 → 点击发布 / 发表
- 发布结果仍按已提交回报，用户需在浏览器 / 平台确认最终结果
- 自动测试 mock Playwright，覆盖独立 profile、非无头、导航、上传、文案填写、发布点击、失败关闭上下文、缺成片不启动浏览器
- 浏览器 profile 已加入 `.gitignore`
- `npm test`、`npm run typecheck` 与 `npm run build` 通过
- 注意：平台 DOM 变化可能导致 selector 失败；真实平台未联网验证
### 015 微信服务号官方 API 适配器（2026-12-14）
- 支持从 `workbench/config/service-account.json` 或环境变量读取服务号 `appId` / `appSecret`
- 支持 `WECHAT_API_BASE` 与配置文件自定义 API 地址，默认微信官方地址
- 实现 access token 获取与短期缓存
- 发布流程：检查成片 → 准备封面 → 上传永久封面 → 上传视频素材 → 创建草稿 → 提交发布
- 若任务目录没有封面，自动生成 1200×630 占位封面；优先读取 `cover.png / cover.jpg / cover.jpeg`
- 微信 API 错误转为简洁失败摘要，不沉淀完整日志
- 服务号适配器已注册；三平台 RPA 仍未注册
- UI 显示服务号凭据是否已配置
- 未配置凭据时不请求微信 API
- mock fetch 测试覆盖成功链路、API 错误转换、未配置安全失败
- `npm test`、`npm run typecheck` 与 `npm run build` 通过
- 注意：真实微信调用尚未联网验证，正式启用需配置认证服务号并确认 IP 白名单

### 014 二期发布基础架构（2026-12-14）
- 确认任务 manifest 增加稳定 `taskId`
- 新增发布持久化文件 `workbench/publish/packages.json`
- 确认 manifest 可扫描转成 `PublishPackage`
- 发布包保留媒体路径、正片 / 源素材类型、切片、四平台文案
- 四平台独立状态机：pending / running / succeeded / failed
- 服务号走 `wechat_service_api`，其余三平台走 `browser_rpa`
- 新增发布通道适配器接口，可分别注册实际 API / RPA 实现
- 未注册适配器时安全标记失败，不执行外部发布
- 发布页展示待发布包、成片路径、平台选择和发布状态
- 新增发布扫描 / 列表 / 发起发布 IPC 与 preload API
- 自动测试覆盖 manifest 转换、重复扫描、状态持久化、成功 / 失败、缺适配器安全失败
- `npm test`、`npm run typecheck` 与 `npm run build` 通过


### 013 核心文件流程自动测试（2026-12-14）
- 引入 Vitest 2.x，提供 `npm test` 与 `npm run test:watch`
- 自动覆盖选题创建、文件/文件夹导入、素材标签规范化、备注、内容产出关联与去重
- 自动覆盖缺失素材检测、修复保留 ID/备注/关联、删除素材清理关联、JSON 重载、原子保存无临时残留
- 自动覆盖损坏 JSON 备份恢复、工作台 inbox 移动、外部文件复制、任务持久化、确认 manifest 生成、非媒体文件忽略
- 测试 mock Electron 与外部引擎，不污染真实数据，不执行真实 ASR / Python
- 修复 `updateAsset` 漏处理 `tags` 字段的问题
- `npm test`、`npm run typecheck` 与 `npm run build` 通过

### 012 工作台确认面板成片路径（2026-12-14）
- 确认侧滑面板显示「成片 / 源素材」本地路径
- 播客任务优先显示 `masterPath`
- 视频任务显示 `sourcePath`
- 支持从面板直接用系统默认程序打开对应文件
- 长路径自动换行，不破坏侧滑面板布局
- 不修改确认闸门和 `manifest.json` 结构
- `npm run typecheck` 与 `npm run build` 通过
### 011 工作台任务进度条（2026-12-14）
- 任务卡片新增整体处理进度条和「已完成 / 总步骤」文本
- 视频任务按转写、切片、草稿计算
- 播客任务按转写、正片、切片、草稿计算
- 待确认、已确认、失败状态使用不同进度条颜色
- 不解析引擎细粒度日志，保持简要回报边界
- `npm run typecheck` 与 `npm run build` 通过
### 010 JSON 持久化稳定性优化（2026-12-14）
- JSON 保存改为临时文件 + fsync + 原子替换
- 保存失败时清理临时文件并抛出错误
- 损坏 JSON 启动时自动备份为 `leedesk.json.corrupt-*`
- 损坏后用空状态启动，避免应用反复崩溃
- 不引入 SQLite 原生依赖，为后续迁移留出过渡保护
- `npm run typecheck` 与 `npm run build` 通过
### 009 素材标签系统一期（2026-12-14）
- 本地素材和链接素材支持添加 / 移除标签
- 标签自动去重，上限 12 个，单标签上限 24 字
- 素材库支持标签汇总筛选，并可与类型筛选叠加
- 点击素材标签胶囊可快速启用 / 取消筛选
- 旧 JSON 数据自动补空标签数组；标签随素材持久化
- `npm run typecheck` 与 `npm run build` 通过
### 008 素材缺失提示与修复入口（2026-12-14）
- 本地素材加载和手动刷新检查时识别原文件缺失
- 缺失素材显示红色提示，缺失图片改用占位预览
- 支持「选择文件修复」，保留素材 ID、备注和内容产出关联
- 修复时按替换文件更新路径、名称、大小和类型
- 链接素材不做本地文件缺失检查
- `npm run typecheck` 与 `npm run build` 通过
### 007 内容产出关联素材（2026-12-14）
- 内容产出新增 `assetIds`，可关联同选题下的多个素材
- 素材关联 / 移除通过 IPC 校验并持久化
- 内容产出卡片显示已关联素材，可用下拉框追加，用 × 移除
- 旧 JSON 数据自动补空关联数组；删除素材时自动清理关联
- `npm run typecheck` 与 `npm run build` 通过
### 006 链接信息手动补全（2026-12-14）
- 链接抓取失败 / 信息不完整时，卡片显示醒目补全提示
- 链接标题和简介改为可编辑；失焦后保存
- 主进程持久化链接 `metadataStatus`：fetched / incomplete / manual
- 旧链接简介为空时也兼容提示补全
- 本地素材备注编辑不受影响
- `npm run typecheck` 与 `npm run build` 通过
### 005 选题截图剪贴板导入（2026-12-14）
- 选题详情页支持粘贴剪贴板截图，或点击「粘贴截图」导入
- 主进程读取 Electron clipboard 图像，保存为 PNG 后建立素材记录
- 开发环境保存到 `data/screenshots/<选题ID>/`，打包环境保存到 `userData`
- 普通文本粘贴不受影响；截图运行数据已加入 `.gitignore`
- `npm run typecheck` 与 `npm run build` 通过
### 004 选题素材拖拽导入（2026-12-14）
- 选题详情页支持直接拖入本地文件 / 文件夹，文件夹递归导入
- 使用 Electron `webUtils` 在 preload 解析拖拽文件路径
- 主进程复用 `importPaths`，仍记录原路径、不移动原文件
- 拖拽高亮、导入中提示与失败提示
- `npm run typecheck` 与 `npm run build` 通过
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
- 无；二期代码开发与自动回归已收尾。

## 待办
- 服务号真实 API、三平台真实浏览器登录 / 发布、真实 ffmpeg 产物需在用户授权后另行验证。
- 数据量更大后迁移 SQLite。
- 抖音、小红书、视频号实时采集已完成；服务号实时采集仍未接入。三平台评论发送适配器已开发；抖音评论回复精确定位已通过真实安全检查，真实发送仍等待人工确认。小红书、视频号评论发送仍需真实配置检查。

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
