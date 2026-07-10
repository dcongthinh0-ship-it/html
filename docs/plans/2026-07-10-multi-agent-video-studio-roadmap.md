# 可扩展多智能体视频工作室路线图（研究更新版）

## 1. 研究结论

这次计划不再只围绕当前页面上的五个步骤，而是围绕一个长期可扩展的视频生产平台设计。

### 市场与技术启示

1. **简单入口和复杂后台应分层。** Runway同时提供 Custom、Apps、Agent、Workflows：普通用户可以对话生成，专业能力则落在有类型的工作流节点中。Workflows支持文本、图像、音频、视频节点，支持分支、锁定结果、单节点重跑、并发执行，并可发布成 App 或 API。
2. **不应该让一个万能 Agent 控制一切。** OpenAI Agents SDK把多智能体分为“管理者调用专家”和“交接给专家”。我们的视频产品需要总导演始终拥有最终交付责任，因此以管理者模式为主；只在需要独立对话时使用 handoff。
3. **确定性骨架与智能决策要混合。** 搜索、下载、转写、渲染、文件校验由代码任务图控制；选题、观点、脚本和返工判断允许模型决策。
4. **长任务必须有检查点。** LangGraph把线程检查点和跨线程长期存储分开。我们也应区分“本次视频进行到哪里”和“用户长期偏好/历史经验”。
5. **扩展性来自稳定协议，不来自提前堆空功能。** 新 Agent、新模型、新上传类型、新页面都应通过注册表、Schema、AssetRef和工作流定义接入，而不是修改一个巨大的 `WorkflowRunner`。

## 2. 产品目标

用户仍然只看到简单的创作流程：输入想法或素材，查看来源、观点、故事、画面和成片。

后台则形成五层：

```mermaid
flowchart TB
  UX[体验层：极简创作者界面] --> CP[控制层：项目、任务图、权限、预算]
  CP --> AR[智能层：总导演、专家 Agent、审核与返工]
  AR --> ME[媒体执行层：搜索、ASR、TTS、Remotion、FFmpeg]
  CP --> DP[数据层：任务状态、资产、证据、记忆、评测]
  ME --> DP
```

- **体验层**：按业务功能拆分页面，不知道底层模型和任务细节。
- **控制层**：TypeScript负责项目、任务图、队列、状态、重试、预算和事件。
- **智能层**：总导演通过统一协议调用专业 Agent。
- **媒体执行层**：TypeScript工具、Python智能媒体进程、Remotion和FFmpeg。
- **数据层**：SQLite/PostgreSQL保存结构化状态，文件/对象存储保存媒体资产。

## 3. 长期可扩展目录目标

```text
apps/
  studio/                    # Next.js 产品壳
    features/
      intake/                # 想法、链接、文件上传
      projects/              # 项目列表和项目详情
      research/              # 素材与证据
      script/                # 观点、脚本、审核版本
      storyboard/            # 分镜与画面
      delivery/              # 配音、字幕、成片
    components/ui/           # 无业务含义的通用组件
    lib/api/                 # 统一前端数据客户端

packages/
  domain/                    # Project、Asset、Task、Evidence等核心模型
  agent-runtime/             # Agent协议、上下文、注册、执行、护栏
  agent-catalog/             # 总导演和各专业Agent
  tool-registry/             # 搜索、转写、上传、渲染等工具
  workflow-engine/           # DAG、检查点、重试、并发、取消
  workflow-definitions/      # 视频类型对应的可版本化流程定义
  model-providers/           # OpenAI、百炼及后续模型适配器
  assets/                    # 统一AssetRef、上传、校验、去重
  evidence/                  # 来源、引用、可信度、版权风险
  storage/                   # SQLite/Postgres和文件存储适配器
  evaluation/                # 固定数据集、评分器、回归测试
  remotion/                  # 可复用场景和Composition

workers/
  media-python/              # ASR、视觉、音频、本地模型、GPU任务
```

## 4. 必须先稳定的扩展协议

### AgentDefinition

每个 Agent 必须声明：

- `id`、`version`、职责和能力标签
- 输入与输出 Zod/JSON Schema
- 可用工具和可调用的子 Agent
- 模型策略、超时、预算和最大尝试次数
- 质量门槛、护栏和是否允许人工确认

### AssetRef

所有链接、上传文件、字幕、图片、音频、视频统一表示为 AssetRef：

- `assetId`、类型、MIME、大小、哈希
- 本地路径或对象存储地址
- 来源、所有权、版权和创建者
- 派生关系，例如“这段字幕来自哪个视频”

### TaskNode

每个任务节点必须包含：

- 输入、输出、依赖节点和状态
- 幂等键、尝试次数、超时和重试规则
- 检查点、费用、耗时和运行轨迹
- 取消、暂停、恢复和返工目标

### WorkflowDefinition

流程不再硬编码在一个类里，而是版本化的任务图定义。增加“课程视频”“资讯视频”“产品宣传片”时，只需新增流程定义和必要节点，不改动引擎。

## 5. 更新后的实施计划表

| 阶段 | 优先级 | 目标 | 主要任务 | 扩展收益 | 验收标准 | 预计时间 |
|---|---:|---|---|---|---|---:|
| 0. 基线冻结与评测 | P0 | 知道当前能力真实水平 | 固定5–10个测试选题；保存现有产物；记录质量、耗时、失败和费用 | 后续改造可量化比较 | 每次更新都能重跑同一组项目 | 3–4天 |
| 1. 领域模型与模块边界 | P0 | 拆掉巨型耦合点 | 新建domain；定义Project/Asset/Task/Evidence；前端按features拆分；建立依赖规则 | 页面、上传、Agent可以独立修改 | 不改变现有页面行为；核心类型不再散落各包 | 1周 |
| 2. 统一资产与文件上传 | P0 | 链接和文件使用同一套资产系统 | AssetRef；上传API；文件类型、大小、安全校验；哈希去重；项目资产库 | 后续可加PDF、音频、视频、图片和网盘 | 用户上传文件后可进入现有研究流程 | 1周 |
| 3. Agent Runtime与工具注册表 | P0 | 真正建立可插拔Agent底座 | AgentDefinition；AgentContext；ToolDefinition；注册表；结构化输出；护栏；模型适配器 | 新增Agent/工具不修改总控 | 现有函数先包装成Legacy Agent并跑通 | 1–2周 |
| 4. 可恢复任务图引擎 | P0 | 替换线性WorkflowRunner | DAG依赖；并行；检查点；暂停/恢复/取消；重试；节点锁定；事件流 | 可新增分支、并行、人工确认和单节点重做 | 中断后从检查点继续；重复执行不污染产物 | 1–2周 |
| 5. 总导演与研究团队 | P0 | 形成第一个真正智能闭环 | Director；素材侦察；转写；去重；可信度；事实核查；证据卡 | 后续可插入新平台、新搜索工具和ASR | 核心结论都有原文定位；假来源不能进入脚本 | 2周 |
| 6. 观点与脚本评审会 | P0 | 多Agent协作而非模板填充 | 策划、反方、受众、作者、审稿Agent；多候选；评分；最多3轮返工 | 可新增不同内容风格和评审规则 | 脚本通过事实、原创性、节奏和口语化门禁 | 2周 |
| 7. 逐句视觉与场景系统 | P1 | 从章节模板升级为镜头级生产 | 逐句切分；Visual Director；场景注册表；素材需求；风格包；布局约束 | 加新场景只注册组件，不改主模板 | 每段口播绑定镜头、字幕和视觉目的 | 2–3周 |
| 8. 专业声音与字幕 | P1 | 解决音色雷同和音画不同步 | TTS Provider接口；真实音色样本；情绪/停顿；ASR强制对齐；字幕断句 | 可替换ElevenLabs、Edge、本地模型等 | 音色明显可辨；试听与成片一致；字幕同步 | 1–2周 |
| 9. 自动渲染与总审片 | P1 | 输出真正可交付成片 | 后台执行Remotion/FFmpeg；渲染队列；黑帧、静音、溢出、同步、来源检查；定向返工 | 可增加竖版、课程、广告等输出规格 | 一键产生MP4；失败准确退回对应节点 | 1–2周 |
| 10. 工作流模板与扩展SDK | P1 | 让新功能成为“新增模块” | WorkflowDefinition；Feature Manifest；场景/工具/Agent注册API；示例模板 | 新视频类型和新功能无需重写核心 | 用一个独立包增加“文件转解说视频”流程 | 1–2周 |
| 11. 评测、监控与成本 | P1 | 保证系统越改越好 | Trace；Agent评分；提示词/模型版本；费用预算；回归评测；内部监控页 | 可以比较模型、Agent和流程版本 | 任一质量下降或费用异常可被发现 | 持续 |
| 12. 云端产品化 | P2 | 用户验证后再规模化 | PostgreSQL、任务队列、对象存储、账号权限、配额、审计、部署 | 支持多人和多任务 | 真实用户验证留存后再启动 | 后续 |

## 6. 当前版本的迁移顺序

不做推倒重写，按下面的顺序迁移：

1. 冻结当前API返回结构，避免页面被后台改造拖垮。
2. 把现有 `ProjectRequest`、`CandidateSource`、`WorkflowState` 移入domain。
3. 把现有Agent函数包装成统一 `AgentDefinition`，暂时保持原逻辑。
4. 用任务图引擎执行这些Legacy Agent，替换 `WorkflowRunner` 的大段 `if`。
5. 逐个把研究、脚本、分镜、声音Agent替换成真正的模型+工具+审核实现。
6. 前端按feature拆分，但保持同一视觉和用户路径。
7. 最后才增加云端队列和多人能力。

## 7. 未来扩展示例

| 未来需求 | 新架构中的改动位置 | 不应修改的部分 |
|---|---|---|
| 增加文件上传 | `features/intake` + assets包 + UploadInput节点 | Director、任务引擎、其他页面 |
| 增加小红书平台 | 新增Source Tool和平台注册项 | 研究Agent协议、项目存储 |
| 增加新的TTS供应商 | 新增VoiceProvider适配器 | Voice Director、前端项目结构 |
| 增加竖屏视频 | 新增WorkflowDefinition、Composition和风格包 | 研究、证据和脚本Agent |
| 增加新的动画场景 | 注册Remotion Scene组件和Schema | 工作流引擎、StudioShell |
| 把一个页面拆成多个页面 | 在对应feature中增加route/view | 后台Agent与任务协议 |
| 增加人工审核 | 在任务图中插入Approval节点 | Agent内部实现 |
| 更换大模型 | 新增或切换ModelProvider策略 | Agent业务协议和页面 |

## 8. 关键架构决策

### 采用模块化单体，而不是立即微服务

- 当前阶段开发和调试速度优先。
- 模块通过接口和Schema隔离，未来确有并发需求时再把worker拆成服务。
- Python媒体工作进程保留独立边界，因为它有不同依赖和GPU需求。

### 采用“代码任务图 + 总导演决策”混合编排

- 文件上传、转写、渲染等由代码决定，保证成本和可预测性。
- 选题、观点、策略和返工建议由总导演及专业Agent决定。
- 总导演调用专家作为工具，始终拥有最终交付责任。

### 不做无限动态插件

当前只做编译期注册表和明确Schema，不执行用户上传的任意代码。这样已经能方便增加功能，同时避免安全、版本和调试复杂度。

## 9. 失败模式与防护

| 风险 | 防护 |
|---|---|
| Agent无限讨论或返工 | 每个节点设置预算、超时和最大轮次 |
| 模型输出格式变化 | Zod Schema、自动修复一次、失败进入检查点 |
| 搜索来源不可信 | 证据卡、来源评分、交叉验证、无来源禁止发布 |
| 上传恶意或超大文件 | MIME/扩展名双校验、大小限制、隔离目录、哈希去重 |
| 长任务中断 | 节点级检查点、幂等键、恢复执行 |
| 新功能破坏旧流程 | 版本化WorkflowDefinition和固定回归项目 |
| 成本失控 | 项目预算、节点预算、便宜模型前置筛选 |
| Python环境故障 | 工作进程健康检查、超时、降级Provider |

## 10. 里程碑

- **M1 可扩展底座（3–4周）**：领域模型、AssetRef、文件上传、Agent Runtime、可恢复任务图。
- **M2 智能内容闭环（再4周）**：总导演、真实研究、事实核查、脚本评审和自动返工。
- **M3 媒体生产闭环（再4–6周）**：逐句分镜、专业声音、真实渲染、总审片。
- **M4 扩展验证**：不改核心引擎，独立增加一个新输入类型和一个新视频工作流，证明架构确实可扩展。

## 11. 官方研究来源

1. [Runway：Introduction to Workflows](https://help.runwayml.com/hc/en-us/articles/45763528999699-Introduction-to-Workflows)
2. [Runway：Getting Started with Generative Video](https://help.runwayml.com/hc/en-us/articles/37425232841875-Getting-Started-with-Generative-Video)
3. [OpenAI Agents SDK for TypeScript](https://openai.github.io/openai-agents-js/)
4. [OpenAI：Agent Orchestration](https://openai.github.io/openai-agents-js/guides/multi-agent/)
5. [OpenAI：Tracing](https://openai.github.io/openai-agents-js/guides/tracing/)
6. [OpenAI：Guardrails](https://openai.github.io/openai-agents-js/guides/guardrails/)
7. [LangGraph：Persistence](https://langchain-ai.github.io/langgraph/concepts/persistence/)
