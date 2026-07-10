import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ProjectRequest } from "@hot-explainer/shared";
import { BilibiliPublicSearchProvider, GitHubPublicSearchProvider, HackerNewsPublicSearchProvider } from "./index";

const request: ProjectRequest = {
  topic: "agent workflow", target_platform: "B站", duration: "3分钟", language: "中文", style: "技术解释", persona: "懂技术的朋友",
  time_range: "最近30天", source_platforms: ["GitHub", "Hacker News", "B站"], output_format: "landscape_16_9", full_animation: true
};

const fetcher = (async (input: RequestInfo | URL) => {
  const url = String(input);
  if (url.includes("api.github.com")) return Response.json({ items: [{ id: 1, full_name: "acme/agent", html_url: "https://github.com/acme/agent", owner: { login: "acme" }, stargazers_count: 100, open_issues_count: 3 }] });
  if (url.includes("hn.algolia.com")) return Response.json({ hits: [{ objectID: "2", title: "Agent workflows", url: "https://example.org/article", points: 80, num_comments: 12 }] });
  return Response.json({ data: { result: [{ bvid: "BV1TEST", title: "<em class=\"keyword\">智能体</em>工作流", author: "作者", pubdate: 1_700_000_000, play: 5000 }] } });
}) as typeof fetch;

const context = { signal: new AbortController().signal, asOf: new Date("2026-07-10T00:00:00Z"), timeoutMs: 1000 };

describe("public discovery providers", () => {
  it("maps public GitHub, Hacker News and Bilibili results into evidence candidates", async () => {
    const input = { request, query: request.topic, maxCandidates: 5 };
    const github = await new GitHubPublicSearchProvider(fetcher).search(input, context);
    const hackerNews = await new HackerNewsPublicSearchProvider(fetcher).search(input, context);
    const bilibili = await new BilibiliPublicSearchProvider(fetcher).search(input, context);
    assert.equal(github[0].url, "https://github.com/acme/agent");
    assert.equal(hackerNews[0].metrics?.comments, 12);
    assert.equal(bilibili[0].title, "智能体工作流");
  });
});
