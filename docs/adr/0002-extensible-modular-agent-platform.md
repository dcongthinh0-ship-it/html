# ADR-0002：采用模块化单体、类型化注册表和版本化任务图

## 状态

提案，等待确认。

## 背景

当前项目把页面、Agent函数、工作流步骤和文件产物串成了一条固定流水线。继续在该结构中增加文件上传、新视频类型、新模型、人工审核或更多页面，会持续扩大 `StudioShell` 和 `WorkflowRunner`，造成高耦合。

## 决策

1. 保持单仓库和单产品部署，但按领域与能力拆成独立包。
2. 使用类型化注册表管理 Agent、Tool、Scene、ModelProvider 和 WorkflowDefinition。
3. 使用版本化DAG任务图替代硬编码步骤判断。
4. 使用AssetRef统一链接、上传文件和所有媒体产物。
5. 前端按业务feature拆分，每个feature拥有组件、数据客户端和ViewModel。
6. 当前不支持加载用户提供的任意插件代码；扩展通过受控代码包与Schema注册。

## 影响

### 正面

- 新增文件类型、Agent、场景、模型和页面时改动范围可预测。
- 可以逐步迁移现有实现，不需要推倒重写。
- 类型和Schema能在编译期与运行期保护模块边界。
- 任务图可以支持并行、检查点、人工审核和定向返工。

### 负面

- 前期需要投入约3–4周建设底座，短期可见功能增加较少。
- 注册表和版本化协议需要持续维护。
- 同时维护Legacy Agent与新Agent期间会有临时复杂度。

### 中性

- 仍是模块化单体，并未承诺未来一定拆微服务。
- Python只作为媒体与模型工作进程，不负责产品总控。

## 备选方案

### 继续扩展现有WorkflowRunner

短期最快，但每增加一个功能都会修改核心流程，长期风险最高。

### 立即微服务化

边界清晰，但当前项目规模不足以抵消部署、网络、监控和数据一致性成本。

### 完全依赖通用Agent框架

能快速演示，但视频制作包含大量确定性媒体任务和自定义产物，仍需要自己的领域协议与任务图。

## 参考

- [Runway Workflows](https://help.runwayml.com/hc/en-us/articles/45763528999699-Introduction-to-Workflows)
- [OpenAI Agent Orchestration](https://openai.github.io/openai-agents-js/guides/multi-agent/)
- [LangGraph Persistence](https://langchain-ai.github.io/langgraph/concepts/persistence/)
