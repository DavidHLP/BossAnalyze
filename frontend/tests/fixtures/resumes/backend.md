# 示例求职者

// 后端工程师

城市: 测试城市 · 示例区

电话: 00000000000

邮箱: [resume-fixture@example.invalid](mailto:resume-fixture@example.invalid)

微信: resume-fixture-id

GitHub: [example-resume-fixture](https://github.com/example-resume-fixture)

博客: [example.invalid/resume](https://example.invalid/resume)

## 实习经历

### 云谷科技｜后端开发实习生（某云厂商专有云 · 主机安全项目）

// 2026.01 - 2026.06

- **集群 GPU 接入与聚合**：对接平台侧、ECS、BMS、BMCP 等团队，独立完成集群 GPU 数据接入与聚合，支撑资源统计、条件筛选和关联查询。
- **AI 资产识别研发**：参与 AI 资产识别开发，独立搭建 OpenClaw、Ollama 测试容器环境；结合容器状态、GPU 关系和漏洞数据，实现资产状态判断、GPU 关联与风险展示。
- **SQL 查询优化**：排查资源查询接口慢请求，分析 SQL 执行计划并调整索引、查询条件和覆盖字段，缩短资源列表与统计接口耗时。
- **Arthas 线上排障**：用 Arthas `watch` / `trace` / `stack` 追踪线上调用链、方法耗时、异常堆栈和关键参数，完成缺陷定位、修复与回归验证。
- **Harbor 镜像 TLS 排障**：定位 containerd 拉取 Harbor 私有镜像的 TLS 信任链故障，排查 CA、`certs.d`、`hosts.toml`、`imagePullSecrets` 及节点缓存，沉淀诊断脚本与排查清单。

## 项目经历

### UltiCode 在线编程评测系统 [GitHub](https://github.com/example-resume-fixture/UltiCode)

// 2025.10 - 至今

技术栈: Java 17、Spring Boot、Spring Security、MyBatis-Plus、MySQL、Redis Streams、Dubbo、Nacos、Flyway、Docker

项目背景：面向编程练习与竞赛的在线评测系统，涵盖题目练习、竞赛、提交、判题与后台管理全链路。

- **事务 Outbox 投递**：在 MySQL 本地事务内写入提交记录与 Outbox 任务，后台投递至 Redis Streams 并退避重试；用 Lua 合并去重标记与入队，消除“已标记未入队”故障窗口。
- **任务回收与死信治理**：用 Redis Streams Consumer Group 配合 `XPENDING` / `XCLAIM` 回收超时未确认任务，按容量与重试次数控制重投，耗尽预算后转入死信队列。
- **重判并发控制**：通过 `generation` + `attemptId` 与租约心跳标识有效判题执行；写回结果时执行双条件 SQL CAS，拦截过期结果覆盖新判题记录。
- **安全沙箱与双后端**：构建 Docker 安全沙箱（禁网、非 root、只读根、Capabilities 裁剪与 Seccomp），限制 CPU、内存、PID 与文件句柄，并适配 Docker 和 Judge0。
- **令牌刷新与会话安全**：改造 Spring Security 鉴权流程，Refresh Token 仅存 SHA-256 哈希，用数据库条件更新保证旧令牌只消费一次。

项目成果：项目包含 23 个 Maven 一级模块与 3 个前端应用（console、landing、management），全仓库约 4400 个文件，打通练习、竞赛、提交、判题与后台管理链路。

### ResiCache 缓存防护中间件 [GitHub](https://github.com/example-resume-fixture/ResiCache)

// 2025.01 - 至今

技术栈: Java 21、Spring Boot 4、Spring Cache、Spring AOP、Redis、Redisson、Micrometer、Testcontainers

项目背景：面向 Spring Cache 与 Redis 的缓存防护中间件，应对缓存击穿、穿透、过期竞争与反序列化安全风险。

- **同 Key 请求合并**：结合 `ConcurrentHashMap` 与 `CompletableFuture` 实现 JVM 内 single-flight，Leader 持分布式锁二次查缓存并回源、Follower 共享结果，由 Redisson 看门狗续租防慢回源锁过期。
- **分层布隆过滤**：串联本地与 Redis 两级布隆过滤器，本地命中跳过远端、未命中查远端并回填；布隆异常时继续查询，防止误拒有效请求。
- **版本化提前过期**：执行 Redis Lua 脚本原子校验缓存版本后再缩短 TTL，防止旧异步刷新任务缩短新值的有效期。
- **异步任务去重与限流**：按 Key 维护 in-flight Future 去重异步刷新，配合有界线程池与 `CallerRunsPolicy` 控制任务积压。
- **反序列化防护**：使用 Jackson 流式扫描类型信息并校验允许包前缀，补充恶意类型标记与版本化结构往返测试。
- **故障语义隔离**：区分业务加载异常与缓存写回失败，加载成功但写回失败时仍返回业务值。

项目成果：集成 Micrometer 指标，配套 128 个测试文件与 6 个 JMH 基准类；10 线程并发冷启动 A/B 测试（回源不超过 2 次，关闭 single-flight 时为 7–10 次）。

### BossAnalyze 招聘推荐与可视化系统 [GitHub](https://github.com/example-resume-fixture/BossAnalyze)

// 个人项目

技术栈: Java 17、Spring Boot、MyBatis-Plus、MySQL、Redis、MongoDB、MinIO、Spark、Python、FastAPI

项目背景：集招聘数据采集、分析计算、推荐接口与后台导出于一体的多模块后端系统。

- **多模块接口建设**：围绕 `commons`、`api`、`crawler`、`analytics` 4 个 Java 模块搭建后端服务，编写 12 个 REST Controller 与 74 处 HTTP 方法映射支撑查询统计。
- **导出校验与任务治理**：实现导出文件暂存回读校验，支持取消过期导出任务并配合 MinIO 对象存储管理导出文件。
- **多源存储与计算协同**：协同 MySQL、Redis、MongoDB 与 Spark 处理多源数据，对接 Python FastAPI 提供推荐与离线评测服务。

项目成果：项目包含 4 个 Java 模块、12 个 REST Controller 与 74 处 HTTP 方法映射，全仓库约 700 个文件。

## 教育背景与竞赛

### 江南理工学院｜数据科学与大数据技术｜本科（GPA 3.6/4.0）｜排名前 5%

// 2021.09 - 2026.07

- 竞赛获奖：2025 蓝桥杯 Java 软件设计 B 组国家级三等奖；2024 泰迪杯数据分析技能赛国家级三等奖；2023 全国高校计算机能力挑战赛国家级三等奖。
- 主修课程：数据结构、操作系统、计算机网络、数据库系统概论。
- 语言能力：英语可读写英文技术文档。

## 专业技能

| 方向 | 内容 |
| --- | --- |
| AI 应用 | 熟悉 LangGraph、MCP 与 OpenAI 兼容接口，在 UltiCode `services/agent` 中开发只读编排图（轮次上限与总超时控制）、关键词检索 RAG 及引用完整性校验。 |
| Java 与并发 | 熟练掌握 Java 17/21、`ConcurrentHashMap`、`CompletableFuture` 及有界线程池，在中间件中落地 single-flight 与异步去重；了解 JVM 内存结构、垃圾回收与类加载机制。 |
| Spring 生态 | 熟练使用 Spring Boot、Spring MVC（REST 接口设计、参数校验与全局异常处理）、Spring Security、Spring Cache、Spring AOP 与 MyBatis-Plus 开发模块化后端服务及切面组件。 |
| MySQL 优化 | 熟练分析 MySQL 执行计划与索引设计以排查慢查询，并通过双条件 CAS 更新保障并发写回一致性。 |
| Redis 与队列 | 熟练运用 Redis、Redisson 与 Redis Streams，借助 Lua 脚本与 Consumer Group（`XPENDING` / `XCLAIM`）实现分布式锁及可靠投递。 |
| 微服务治理 | 熟悉 Dubbo、Nacos、Spring Cloud（Consul 服务发现、OpenFeign 装配）与 Flyway，在多模块架构中负责服务调用、注册发现及数据库版本迁移。 |
| 容器与排障 | 熟悉 Docker 安全加固（非 root、只读根文件系统、Capabilities 裁剪、Seccomp、资源限额）、Docker Compose、Linux 常用命令与 Git 分支及 PR 协作，具备 Arthas（`watch` / `trace` / `stack`）及 containerd / Harbor TLS 排障经验。 |
| 测试与安全 | 熟悉 JUnit 5、Testcontainers、JMH 基准测试与 Jackson 流式类型校验，并在 ResiCache 的 verify 工作流中以单元测试门禁验证并发语义与反序列化防护。 |
| 多源数据协同 | 了解 Kafka、Spark、MongoDB、MinIO 与 FastAPI 协同架构，完成过异构存储与计算服务的后端接口对接。 |

## 开源贡献与技术文章

- **开源贡献**（[codebase-memory-mcp](https://github.com/example-org/codebase-memory-mcp)）：合并 PR #1229（Oh My Pi stdio MCP 客户端接入与配置注册）、PR #2203（Linux 可信系统路径别名）与 PR #2436（按 SwiftPM 作用域解析 Swift 重载及调用关系）。
- **项目实践文章**：《UltiCode Outbox 与 Redis Streams：把判题投递做成可恢复状态》《缓存击穿时，为什么要同时有 Future、分布式锁和 double-check？》《UltiCode generation 与 attemptId：用条件更新拦截过期判题结果》。
- **原理与排障文章**：《Spring 事务边界与传播行为：AOP 代理、隔离级别与回滚规则》《Java 线上性能排障：从症状到证据的最小决策树》《MySQL 性能排查：现象→指标→定位层→安全缓解》。
