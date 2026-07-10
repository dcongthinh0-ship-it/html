/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: [
    "@hot-explainer/domain",
    "@hot-explainer/assets",
    "@hot-explainer/agent-runtime",
    "@hot-explainer/skill-runtime",
    "@hot-explainer/mcp-tools",
    "@hot-explainer/workflow-engine",
    "@hot-explainer/agent-catalog",
    "@hot-explainer/workflow-definitions",
    "@hot-explainer/media-worker-client",
    "@hot-explainer/voice-runtime",
    "@hot-explainer/visual-pipeline",
    "@hot-explainer/render-runtime",
    "@hot-explainer/evaluation",
    "@hot-explainer/asset-intake",
    "@hot-explainer/social-discovery",
    "@hot-explainer/production-orchestrator",
    "@hot-explainer/shared",
    "@hot-explainer/storage",
    "@hot-explainer/workflow",
    "@hot-explainer/llm",
    "@hot-explainer/agents",
    "@hot-explainer/sources",
    "@hot-explainer/video",
    "@hot-explainer/remotion"
  ]
};

export default nextConfig;
