# 全动画解读智能体

一个面向创作者的本地优先视频工作室。用户只需要输入想法、粘贴素材链接或上传文件，后台会组织多个智能体完成素材发现、研究核验、观点提炼、脚本、分镜、配音、字幕、渲染和最终质检。

## 用户能做什么

- 输入一个选题，在 YouTube、TikTok、Instagram、X、B站、抖音、GitHub、Product Hunt、Hacker News 和 Web 中寻找素材。
- 粘贴单条链接，优先解析并保留可追溯来源。
- 上传视频、音频、图片、字幕或文档，作为项目原始素材。
- 试听真实可用的系统声音，并设置字幕长度、字号和颜色。
- 在一个页面中查看素材、观点、脚本、分镜、动画预览和最终成片。

## 核心流程

```mermaid
flowchart LR
  Input[想法 / 链接 / 文件] --> Director[Director]
  Director --> Research[并行研究与事实核验]
  Research --> Strategy[观点与反方审查]
  Strategy --> Script[脚本与脚本复审]
  Script --> Visual[分镜与镜头规划]
  Script --> Voice[配音与字幕对齐]
  Visual --> Render[Remotion + FFmpeg]
  Voice --> Render
  Render --> QA[最终 QA 与定向返工]
```

系统包含 14 个版本化智能体、持久化 DAG 工作流、Skill 注册表、工具/MCP 适配层、模型预算与调用追踪、Python 媒体 Worker、受控 Remotion 场景库和多平台素材搜索 Agent。

## 本地启动

要求：Node.js 20+、Python 3、FFmpeg。macOS 可直接使用系统 `say` 配音；也支持可选的 `edge-tts`。

```bash
npm install
npm run dev
```

打开 [http://localhost:3000](http://localhost:3000)。

## 可选配置

复制 `.env.example` 中需要的配置到本机 `.env.local`。没有 LLM 密钥时，系统仍可使用确定性本地流程；配置 OpenAI-compatible 或百炼接口后，可逐步替换为真实模型执行。

- `BAILIAN_*` / `OPENAI_*`：LLM API。
- `YOUTUBE_API_KEY`：YouTube 官方搜索增强。
- `GITHUB_TOKEN`：提高 GitHub API 限额。
- `PRODUCT_HUNT_TOKEN`：Product Hunt 搜索。
- `BRAVE_SEARCH_API_KEY`：通用 Web 搜索。
- `YT_DLP_BIN` / `GALLERY_DL_BIN`：本地多平台链接和字幕工具。
- `COOKIES_FILE`：仅用于用户有权访问的登录态素材。

## 验证

```bash
npm test
npm run typecheck
npm run build
```

素材只作为研究和溯源依据，默认不直接搬运原视频画面或原作者表达。
