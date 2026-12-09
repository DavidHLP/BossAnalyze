# 示例求职者

// 前端工程师

城市: 测试城市 · 示例区

电话: 00000000000

邮箱: [resume-fixture@example.invalid](mailto:resume-fixture@example.invalid)

微信: resume-fixture-id

GitHub: [example-resume-fixture](https://github.com/example-resume-fixture)

博客: [example.invalid/resume](https://example.invalid/resume)

## 前端项目经历

### RhineLabUI-Astro 静态档案站点 [GitHub](https://github.com/example-resume-fixture/RhineLabUI-Astro)

// 个人项目

技术栈: Astro、TypeScript、Three.js、CSS3、Node.js

项目背景：将上游 3D 档案界面迁移为静态档案站点，保留多语档案结构与浏览器端展示能力。

- **3D 档案静态迁移**：将上游 Three.js 3D 档案界面迁移至 Astro + TypeScript 静态站点，保留 40 组三语档案（约 120 篇）与多语切换展示。
- **查看器按需加载**：将 360° 查看器改为点击后动态导入（模块 37 KB，gzip 9.6 KB），处理打开中取消、关闭后重进与载入失败重试，首屏不再加载该模块。
- **窄屏与横屏适配**：编写 `src/responsive.css` 适配窄屏手机端与横屏多视口布局，保障不同屏幕尺寸与横竖屏切换下的正常交互。
- **构建期离线预缓存**：开发 `scripts/build-pwa.mjs` 脚本，在构建期生成离线预缓存清单，支持静态站点核心资源离线访问。

项目成果：完成 40 组三语档案（约 120 篇）静态迁移，配套响应式样式与构建期 PWA 离线预缓存。

### 个人站点 example.invalid/resume [GitHub](https://github.com/example-resume-fixture/personal-site) [在线站点](https://example.invalid/resume)

// 个人项目

技术栈: Astro、TypeScript、HTML5、CSS3、GitHub Actions

项目背景：承载个人技术博客与知识库的静态站点，支持多语文章迁移、源快照留存与部署前校验。

- **多语文章迁移**：使用 Astro 与 TypeScript 迁移 66 组三语文章，搭建技术博客与知识库目录及文章详情页。
- **源快照留存**：在迁移流程中保留源文件快照，确保三语文章与原始归档文本一致且可追溯。
- **部署前自动化校验**：配置 `.github/workflows/deploy.yml`，在 GitHub Pages 发布前自动校验内容与视口，拦截异常构建产物。

项目成果：完成 66 组三语文章迁移与源快照保留，配套 GitHub Pages 发布前自动化校验工作流。

### UltiCode 前端应用 [GitHub](https://github.com/example-resume-fixture/UltiCode)

// 2025.10 - 至今

技术栈: Vue 3、TypeScript、Vite、Unovis

项目背景：在线编程评测系统的多端前端集合，覆盖练习、竞赛、代码提交、判题状态展示与后台管理页面。

- **共享前端包与多应用开发**：基于 Vue 3 + TypeScript + Vite 建设并维护 16 个共享前端包（`design-system`、`auth-ui`、`http-client` 等），被 `console` 与 `management` 复用。
- **评测趋势可视化**：基于 Unovis 封装趋势图组件（`AreaChart.vue`），展示编程评测提交与统计变化趋势。
- **登录刷新与状态轮询**：对接登录刷新接口处理会话续期，通过轮询判题状态接口实时更新代码提交的评测结果。

项目成果：完成 `console`、`landing`、`management` 3 个前端应用开发，覆盖练习、竞赛、提交、判题与后台管理前端链路。

### BossAnalyze 前端可视化系统 [GitHub](https://github.com/example-resume-fixture/BossAnalyze)

// 个人项目

技术栈: Vue 3、TypeScript、Vite、Tailwind

项目背景：招聘推荐与数据分析系统的前端平台，展示访问趋势、条件筛选结果与结构化简历信息。

- **访问趋势图开发**：用 Vue 3 + TypeScript + Vite 实现最近 24 小时访问趋势图（`VisitChart.vue`），呈现平台访问时序变化。
- **仪表盘筛选交互**：以 Tailwind 搭建数据仪表盘页面，实现多条件筛选与不同维度下的招聘数据视图切换。
- **简历预览组件**：封装结构化简历预览组件，用于招聘推荐与分析场景下的简历内容展示。

项目成果：实现前端仪表盘筛选交互、`VisitChart.vue` 趋势图与简历预览组件（项目共约 700 个文件）。

### b-end-design-system-skill

// 开源与工程工具

技术栈: Python、React/TSX 页面模板

项目背景：面向 B 端界面规范检查与原型校验的静态审计脚本及页面模板集合。

- **静态审计缺陷修复**：维护 Python 静态审计脚本，修复扫描不完整导致的误报通过问题，为 6 条规则补 12 个正负样例夹具（含 `min-w-20` 误报），9 项回归测试通过。
- **安装与依赖文档补齐**：补齐 Antigravity 安装步骤与模板依赖说明，提交 PR #11、#12 并合并。

项目成果：审计脚本修复与回归用例已合并（PR #11、#12），仓库含 4 个 React/TSX 参考模板。

## 实习经历

### 云谷科技｜后端开发实习生（某云厂商专有云 · 主机安全项目）

// 2026.01 - 2026.06

- **集群接口聚合与 SQL 优化**：对接平台侧、ECS、BMS、BMCP 等团队完成集群 GPU 信息接入与聚合；分析 SQL 执行计划并调整索引与覆盖字段，支撑资源统计、条件筛选和关联查询。
- **AI 资产识别与环境排障**：参与 AI 资产识别开发，独立搭建 OpenClaw、Ollama 测试容器环境实现状态判定、GPU 关联与风险展示；通过 Arthas（`watch` / `trace` / `stack`）与 containerd / Harbor TLS 排查保障联调稳定。

## 教育背景与竞赛

### 江南理工学院｜数据科学与大数据技术｜本科（GPA 3.6/4.0）｜排名前 5%

// 2021.09 - 2026.07

- 竞赛获奖：2025 蓝桥杯 Java 软件设计 B 组国家级三等奖；2024 泰迪杯数据分析技能赛国家级三等奖；2023 全国高校计算机能力挑战赛国家级三等奖。
- 主修课程：数据结构、操作系统、计算机网络、数据库系统概论。
- 语言能力：英语可读写英文技术文档。

## 专业技能

| 方向 | 内容 |
| --- | --- |
| 语言基础 | 熟练掌握 TypeScript 与 JavaScript，具备静态类型建模能力，在多端应用和静态站点中编写可维护前端代码。 |
| Vue 生态 | 熟练使用 Vue 3 与 Vite 开发 `console`、`landing` 等多前端应用，抽离业务组件并复用共享设计系统。 |
| 静态站点 | 熟练运用 Astro 构建静态站点与多语内容迁移工程，规范目录结构并留存源快照以便追溯。 |
| 样式与适配 | 熟练使用 Tailwind、HTML5 与 CSS3 编写响应式样式，完成窄屏手机与横屏多视口布局适配。 |
| 3D 与趋势图表 | 熟悉 Three.js 与 Unovis，承担过 3D 档案界面迁移并封装 `AreaChart.vue`、`VisitChart.vue` 渲染统计趋势图。 |
| 构建与性能 | 熟悉 Node.js 构建脚本与首屏性能优化（查看器动态导入、PWA 离线预缓存清单）、GitHub Actions 内容与视口校验、lint / type-check / Vitest 门禁、Chromium 端到端验收及 Python 静态审计回归测试。 |
| 接口与状态交互 | 熟悉 REST 接口联调，独立对接登录刷新、轮询判题状态、仪表盘筛选与简历预览等前端交互。 |
| AI 工具 | 熟悉 MCP 工具链与 AI 辅助编码流程，结合代码库检索做跨仓库定位，并搭建 Ollama / OpenClaw 测试容器环境。 |
| 服务端协同 | 了解 Spring Boot、MySQL、Docker 与 containerd 基础，可在全栈及实习项目中配合后端完成接口联调与问题排查。 |
