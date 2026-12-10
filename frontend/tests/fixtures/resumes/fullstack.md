# 示例求职者

// 全栈工程师

城市: 测试城市 · 示例区

电话: 00000000000

邮箱: [resume-fixture@example.invalid](mailto:resume-fixture@example.invalid)

微信: resume-fixture-id

GitHub: [example-resume-fixture](https://github.com/example-resume-fixture)

博客: [example.invalid/resume](https://example.invalid/resume)

## 项目经历

### UltiCode 在线编程评测系统 [GitHub](https://github.com/example-resume-fixture/UltiCode)

// 2025.10 - 至今

技术栈: Vue 3、TypeScript、Vite、Unovis、Java 17、Spring Boot、Spring Security、MyBatis-Plus、MySQL、Redis Streams、Dubbo、Nacos、Flyway、Docker

项目背景：覆盖练习、竞赛、提交、判题与后台管理的在线编程评测系统，贯通多端前端应用与微服务后端。

- **多前端应用与可视化**：使用 Vue 3 + TypeScript + Vite 开发 `console`、`landing`、`management` 3 个前端应用并复用共享设计系统；引入 Unovis 封装评测趋势图（`AreaChart.vue`）。
- **异步提交与状态轮询**：提交接口在 MySQL 本地事务内写入提交记录与 Outbox 任务，由后台投递 Redis Streams 并退避重试（Lua 合并去重与入队）；前端轮询展示判题状态。
- **任务回收与并发控制**：用 `XPENDING` / `XCLAIM` 回收超时任务并转死信，以 `generation` + `attemptId` 租约及双条件 CAS 防过期覆盖。
- **安全沙箱与双后端**：配置 Docker 禁网、非 root、只读根、Seccomp 与资源限额，并适配 Docker / Judge0 双判题后端。
- **鉴权与令牌安全**：打通前后端登录刷新流程，后端仅存 Refresh Token 的 SHA-256 哈希，通过数据库条件更新保证旧令牌只消费一次。
- **CI/CD 与端到端验收**：配置 `_frontend.yml`（lint / type-check / Vitest 门禁）、`_acceptance.yml`（Chromium + 真实 Judge 验收）、`docker-publish.yml` 镜像发布、`cd-deploy.yml` 健康检查与 `cd-rollback.yml` 版本回滚。

项目成果：项目包含 3 个前端应用与 23 个 Maven 一级模块（全仓库约 4400 个文件），端到端覆盖练习、竞赛、提交、判题与后台管理。

### BossAnalyze 招聘推荐与可视化系统 [GitHub](https://github.com/example-resume-fixture/BossAnalyze)

// 个人项目

技术栈: Vue 3、TypeScript、Vite、Tailwind、Java 17、Spring Boot、MyBatis-Plus、MySQL、Redis、MongoDB、MinIO、Spark、Python、FastAPI

项目背景：招聘数据分析与推荐可视化系统，联动 Java 业务服务、Python 推荐接口及多源存储组件。

- **前端看板与趋势图**：用 Vue 3 + TypeScript + Vite + Tailwind 开发仪表盘筛选交互与简历预览组件，并封装最近 24 小时访问趋势图（`VisitChart.vue`）。
- **REST 接口与数据协同**：在 4 个 Java 模块中编写 12 个 REST Controller 与 74 处 HTTP 方法映射，协同 MySQL、Redis、MongoDB 与 Spark 支撑多维检索与聚合。
- **导出校验与文件管理**：实现导出暂存回读校验与过期任务取消机制，结合 MinIO 管理导出文件并同步前端交互状态。
- **推荐接口与离线评测**：联动 Spring Boot 与 Python FastAPI 提供推荐接口，通过 `ai-service/app/evaluate.py` 完成离线精确率与召回率评测。

项目成果：项目包含 4 个 Java 模块（commons、api、crawler、analytics）、12 个 REST Controller 与 74 处 HTTP 方法映射，全仓库约 700 个文件。

## 实习经历

### 云谷科技｜后端开发实习生（某云厂商专有云 · 主机安全项目）

// 2026.01 - 2026.06

- **集群 GPU 接入与聚合**：对接平台侧、ECS、BMS、BMCP 等团队，独立完成集群 GPU 信息接入与聚合，支撑前端及平台侧的资源统计、条件筛选与关联查询接口。
- **AI 资产识别研发**：参与主机安全产品 AI 资产识别开发，独立搭建 OpenClaw、Ollama 测试容器环境；结合容器状态、GPU 关系与漏洞数据，实现状态判定、GPU 关联与风险展示。
- **SQL 调优与环境排障**：分析慢查询 SQL 执行计划并调整索引与覆盖字段；用 Arthas（`watch` / `trace` / `stack`）定位代码缺陷，排查 containerd / Harbor TLS 证书链（CA、`certs.d`、`hosts.toml`、`imagePullSecrets`）保障联调稳定。

## 开源与底层组件

### ResiCache 缓存防护中间件 [GitHub](https://github.com/example-resume-fixture/ResiCache)

// 2025.01 - 至今

技术栈: Java 21、Spring Boot 4、Spring Cache、Spring AOP、Redis、Redisson、Micrometer、Testcontainers

项目背景：面向 Spring Cache 与 Redis 的缓存防护中间件，防范缓存击穿、穿透与并发写回覆盖。

- **请求合并与分层过滤**：以 `ConcurrentHashMap` + `CompletableFuture` 实现 JVM 内 single-flight，Leader 持锁二次查缓存并由 Redisson 看门狗续租；串联本地与 Redis 布隆过滤，异常时继续查询防误拒。
- **版本化过期与异步去重**：执行 Redis Lua 原子校验缓存版本后再缩短 TTL，防止旧刷新任务修改新值有效期；按 Key 维护 in-flight Future 并结合有界线程池与 `CallerRunsPolicy` 控积压。
- **反序列化防护与故障隔离**：用 Jackson 流式校验类型包前缀，覆盖恶意类型与版本化往返测试；隔离业务加载与写回异常，写回失败时仍正常返回业务值。

项目成果：项目包含核心防护能力与 Micrometer 指标集成，配套 128 个测试文件、6 个 JMH 基准类；10 线程并发冷启动 A/B 测试（回源不超过 2 次，关闭 single-flight 时为 7–10 次）。

## 教育背景与竞赛

### 江南理工学院｜数据科学与大数据技术｜本科（GPA 3.6/4.0）｜排名前 5%

// 2021.09 - 2026.07

- 竞赛获奖：2025 蓝桥杯 Java 软件设计 B 组国家级三等奖；2024 泰迪杯数据分析技能赛国家级三等奖；2023 全国高校计算机能力挑战赛国家级三等奖。
- 主修课程：数据结构、操作系统、计算机网络、数据库系统概论。
- 语言能力：英语可读写英文技术文档。

## 专业技能

| 方向 | 内容 |
| --- | --- |
| 前端核心 | 熟练掌握 Vue 3、TypeScript、Vite 与 Tailwind，沉淀 16 个共享前端包（`design-system`、`auth-ui`、`http-client` 等）供 `console` 与 `management` 复用，完成跨端仪表盘筛选与响应式布局。 |
| AI 应用 | 熟悉 LangGraph、MCP 与 OpenAI 兼容接口，开发过只读 Agent 编排、关键词检索 RAG 与引用完整性校验；日常用 MCP 工具链与 AI 辅助编程完成跨仓库检索和代码修改。 |
| 可视化与站点 | 熟悉 Unovis 与 Astro，封装 `AreaChart.vue`、`VisitChart.vue` 渲染统计趋势图，搭建静态博客与档案站点。 |
| Java 与框架 | 熟练使用 Java 17/21、Spring Boot、Spring Security、Spring Cache、Spring AOP 与 MyBatis-Plus 开发 REST 接口与切面中间件。 |
| 数据库与缓存 | 熟练运用 MySQL 与 Redis（Redisson、Redis Streams、Lua 脚本），落地事务 Outbox 投递、SQL 索引优化与缓存防护。 |
| Python 服务 | 熟悉 Python 与 FastAPI，编写推荐与离线评测接口（`evaluate.py`），并与 Java 服务联调。 |
| 微服务治理 | 熟悉 Dubbo、Nacos 与 Flyway，在 23 个 Maven 一级模块架构下完成服务集成、配置注册与数据库迁移。 |
| 容器与排障 | 熟悉 Docker 安全沙箱配置（非 root、只读根、Seccomp、资源限额），了解 containerd / Harbor TLS 信任链及 Arthas 排障。 |
| 测试与验证 | 熟悉 JUnit 5、Testcontainers 集成测试、Chromium 浏览器验收、JMH 基准测试与 Jackson 流式类型校验，验证并发写回、防穿透及反序列化安全。 |
| 多源数据协同 | 了解 MongoDB、MinIO、Spark 与 Kafka，在全栈项目中配合完成导出暂存回读校验与多源数据计算展示。 |
