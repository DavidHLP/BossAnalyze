# 示例求职者

// Agent / AI 应用工程师

城市: 测试城市 · 示例区

电话: 00000000000

邮箱: [resume-fixture@example.invalid](mailto:resume-fixture@example.invalid)

微信: resume-fixture-id

GitHub: [example-resume-fixture](https://github.com/example-resume-fixture)

博客: [example.invalid/resume](https://example.invalid/resume)

## AI 与 Agent 项目

### UltiCode Agent 服务（`services/agent`） [GitHub](https://github.com/example-resume-fixture/UltiCode)

// 2025.10 - 至今

技术栈: Python、FastAPI、LangGraph、MCP、DeepSeek、OpenAI 兼容接口、SQLite

- **只读编排图**：用 LangGraph 构建 `build_readonly_graph`，以 `max_rounds=4` 限制模型与工具节点循环，工具调用状态统一由 checkpoint 读取流转。
- **状态持久化与超时**：接入 SQLite checkpointer 持久化图状态并约束为 JSON-only 结构，设置 `total_timeout=30s` 限制单次总执行时长。
- **单工具只读 MCP Server**：实现 `agent_mcp_server.py` 单工具只读 MCP Server，通过接口约束与只读权限边界隔离写操作。
- **关键词检索 RAG**：编写 `retrieval.py` 关键词检索模块，按词法匹配召回文档 chunk 注入模型上下文。
- **Prompt 体系**：在 `agent_prompts.py` 中以 system message 承载角色、线协议、注入边界、拒答策略与答案契约，user message 只承载单次任务。
- **工具协议与运行观测**：自定义 JSON `tool` / `args` 协议由模型接口层解析校验；`observation.py` 记录调用耗时、失败原因与 token 用量，`model_budget.py` 用共享账本控制累计 $2 费用与 200 次调用，单次调用限 24k prompt / 4k completion token。
- **引用完整性校验**：在 `citation_integrity.py` 核验引用指向真实 chunk，校验 provenance 字段与逐字原文匹配（不判结论支持度）。
- **边界与引用评测**：开发 `boundary_evaluation.py` 评测脚本，验证轮次上限、超时拦截与 provenance 引用校验。

项目成果：交付 FastAPI + LangGraph Agent 服务与 31 个测试文件，覆盖只读编排、MCP 权限边界、关键词检索与引用校验。

### agent-engineering-lab [GitHub](https://github.com/example-resume-fixture/agent-engineering-lab)

// 个人项目

技术栈: Python、HTTPX、DeepSeek、OpenAI 兼容接口、pytest

- **有界循环控制**：通过 HTTPX 调用 DeepSeek（OpenAI 兼容接口），实现带显式终止条件的 Agent 循环，限制最大 4 轮迭代与总执行时长。
- **只读工具与源码过滤**：封装 2 个只读工具并在工具层过滤提交源码，限制模型仅访问授权只读信息。
- **离线回归场景**：新增 4 个离线集成回归用例，用脚本化模型与真实只读工具适配器验证调用序列与参数、非法参数拦截、服务失败恢复及轮次终止，全量 46 项测试通过。

项目成果：交付 2 个只读工具与 5 个 `pytest` 测试文件（全量 46 项），验证 4 轮上限与总时长约束下的可控执行链路。

## 实习经历

### 云谷科技｜后端开发实习生（某云厂商专有云 · 主机安全项目）

// 2026.01 - 2026.06

- **AI 资产识别研发**：参与主机安全产品 AI 资产识别开发，独立搭建 OpenClaw、Ollama 测试容器环境；结合容器状态、GPU 关系与漏洞数据，实现资产状态判断、GPU 关联和风险展示。
- **集群 GPU 接入与聚合**：对接平台侧、ECS、BMS、BMCP 等团队，独立完成集群 GPU 信息接入与聚合，支撑资源统计、条件筛选与关联查询。
- **SQL 调优与容器排障**：分析慢查询 SQL 执行计划并调整索引与覆盖字段；用 Arthas（`watch` / `trace` / `stack`）定位代码缺陷，排查 containerd / Harbor TLS 证书链（CA、`certs.d`、`hosts.toml`、`imagePullSecrets`）并沉淀清单。

## 工程底座与开源贡献

### UltiCode 在线编程评测系统（工程底座） [GitHub](https://github.com/example-resume-fixture/UltiCode)

// 2025.10 - 至今

技术栈: Java 17、Spring Boot、Spring Security、MyBatis-Plus、MySQL、Redis Streams、Dubbo、Nacos、Flyway、Docker

- **可靠投递与并发控制**：实现 MySQL 本地事务 Outbox 写入、Redis Streams 投递（Lua 去重入队）、`XPENDING` / `XCLAIM` 超时回收与死信治理，并以 `generation` + `attemptId` 租约和双条件 SQL CAS 防过期覆盖。
- **安全沙箱与认证**：构建 Docker 禁网、非 root、只读根、Capabilities 裁剪与 Seccomp 沙箱并适配 Docker / Judge0；Refresh Token 仅存 SHA-256 哈希，靠条件更新保证单次消费。

项目成果：覆盖 23 个 Maven 一级模块与 3 个前端应用（全仓库约 4400 个文件），支撑上层 Agent 与评测业务运行。

### codebase-memory-mcp 开源贡献 [GitHub](https://github.com/example-org/codebase-memory-mcp)

// 开源项目

- **PR #1229（已合并）**：接入 Oh My Pi 的 stdio MCP 客户端，实现客户端识别、MCP 配置注册及 Skill / Agent 安装卸载。
- **PR #2203（已合并）**：在 Linux 安装激活逻辑中支持可信系统路径别名识别与兼容处理。
- **PR #2436（已合并）**：实现按 SwiftPM 作用域与参数标签解析 Swift 重载及调用关系。

## 教育背景与竞赛

### 江南理工学院｜数据科学与大数据技术｜本科（GPA 3.6/4.0）｜排名前 5%

// 2021.09 - 2026.07

- 竞赛获奖：2025 蓝桥杯 Java 软件设计 B 组国家级三等奖；2024 泰迪杯数据分析技能赛国家级三等奖；2023 全国高校计算机能力挑战赛国家级三等奖。
- 主修课程：数据结构、操作系统、计算机网络、数据库系统概论。
- 语言能力：英语可读写英文技术文档。

## 专业技能

| 方向 | 内容 |
| --- | --- |
| Python 与接口 | 熟练使用 Python 与 FastAPI 开发 Agent 服务端接口、工具路由及异步请求处理模块。 |
| Agent 状态编排 | 熟练掌握 LangGraph 状态编排（`build_readonly_graph`），配置轮次上限与总超时边界，用 SQLite checkpointer 持久化 JSON-only 状态。 |
| 模型接入与循环 | 熟练基于 OpenAI 兼容接口（DeepSeek）与 HTTPX 编写有界 Agent 循环，实施 Prompt Engineering 分层约束与自定义 JSON Tool Calling 解析校验。 |
| MCP 与权限隔离 | 熟练开发 stdio 及单工具只读 MCP Server，通过接口约束与权限边界隔离写操作并过滤敏感源码。 |
| 关键词 RAG 校验 | 熟悉关键词检索 RAG（`retrieval.py`）与引用完整性校验，核验 provenance 字段及源文档逐字匹配。 |
| 边界评测与测试 | 熟悉 `pytest` 与 AgentOps 运行观测及预算控制（耗时、token 与费用/次数上限），围绕轮次、超时、只读过滤与引用一致性编写边界评测。 |
| 容器与模型环境 | 熟悉 OpenClaw、Ollama 测试容器环境搭建，结合容器状态、GPU 关系与漏洞数据实现 AI 资产识别展示。 |
| 后端工程底座 | 熟悉 Java 17、Spring Boot、MySQL 与 Redis Streams，构建过事务 Outbox、双条件 CAS 写回与安全沙箱。 |
| 线上与容器排障 | 熟悉 Docker 安全隔离配置、Arthas（`watch` / `trace` / `stack`）及 containerd / Harbor TLS 信任链排查。 |
