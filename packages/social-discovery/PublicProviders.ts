import type {
  ProviderCandidate,
  ProviderExecutionContext,
  ProviderSearchInput,
  SocialDiscoveryProvider
} from "./types";

type Fetcher = typeof fetch;
const execFileAsync = promisify(execFile);

abstract class FetchProvider implements SocialDiscoveryProvider {
  abstract readonly id: string;
  abstract readonly label: string;
  abstract readonly platform: SocialDiscoveryProvider["platform"];
  constructor(protected readonly fetcher: Fetcher = fetch) {}
  abstract isConfigured(): boolean;
  abstract search(input: ProviderSearchInput, context: ProviderExecutionContext): Promise<ProviderCandidate[]>;

  protected async json<T>(url: string, init: RequestInit, context: ProviderExecutionContext): Promise<T> {
    const response = await this.fetcher(url, { ...init, signal: context.signal });
    if (!response.ok) throw new Error(`${this.id} request failed with ${response.status}`);
    return response.json() as Promise<T>;
  }
}

export class GitHubPublicSearchProvider extends FetchProvider {
  readonly id = "github-public-search";
  readonly label = "GitHub 公共搜索";
  readonly platform = "github" as const;
  constructor(fetcher?: Fetcher, private readonly token = process.env.GITHUB_TOKEN) { super(fetcher); }
  isConfigured() { return true; }

  async search(input: ProviderSearchInput, context: ProviderExecutionContext) {
    const params = new URLSearchParams({ q: input.query, sort: "stars", order: "desc", per_page: String(Math.min(input.maxCandidates, 20)) });
    const data = await this.json<{ items?: Array<{ id: number; full_name: string; html_url: string; description?: string; owner?: { login?: string }; created_at?: string; pushed_at?: string; stargazers_count?: number; forks_count?: number; open_issues_count?: number; topics?: string[] }> }>(
      `https://api.github.com/search/repositories?${params}`,
      { headers: { Accept: "application/vnd.github+json", ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}) } },
      context
    );
    return (data.items ?? []).map((item): ProviderCandidate => ({
      id: `github-${item.id}`,
      title: item.full_name,
      url: item.html_url,
      platform: "github",
      author: item.owner?.login,
      publishedAt: item.pushed_at ?? item.created_at,
      description: item.description,
      tags: item.topics,
      metrics: { likes: item.stargazers_count, shares: item.forks_count, comments: item.open_issues_count },
      signals: { credibility: 0.88, animationPotential: 0.74, copyrightRisk: 0.14 },
      rationale: "开源项目的星标、活跃度和说明可作为技术趋势的可追溯证据。"
    }));
  }
}

export class HackerNewsPublicSearchProvider extends FetchProvider {
  readonly id = "hacker-news-public-search";
  readonly label = "Hacker News 公共搜索";
  readonly platform = "hacker-news" as const;
  isConfigured() { return true; }

  async search(input: ProviderSearchInput, context: ProviderExecutionContext) {
    const params = new URLSearchParams({ query: input.query, tags: "story", hitsPerPage: String(Math.min(input.maxCandidates, 30)) });
    const data = await this.json<{ hits?: Array<{ objectID: string; title?: string; story_title?: string; url?: string; story_url?: string; author?: string; created_at?: string; points?: number; num_comments?: number }> }>(
      `https://hn.algolia.com/api/v1/search?${params}`,
      {},
      context
    );
    return (data.hits ?? []).map((item): ProviderCandidate => ({
      id: `hn-${item.objectID}`,
      title: item.title ?? item.story_title ?? "Hacker News 讨论",
      url: item.url ?? item.story_url ?? `https://news.ycombinator.com/item?id=${item.objectID}`,
      platform: "hacker-news",
      author: item.author,
      publishedAt: item.created_at,
      metrics: { likes: item.points, comments: item.num_comments },
      signals: { credibility: 0.78, domesticPotential: 0.72, animationPotential: 0.64, copyrightRisk: 0.18 },
      rationale: "技术社区的投票和讨论可帮助判断话题是否只有热度、还是确有争议和价值。"
    }));
  }
}

export class BilibiliPublicSearchProvider extends FetchProvider {
  readonly id = "bilibili-public-search";
  readonly label = "B站公共搜索";
  readonly platform = "bilibili" as const;
  isConfigured() { return true; }

  async search(input: ProviderSearchInput, context: ProviderExecutionContext) {
    const params = new URLSearchParams({ search_type: "video", keyword: input.query, page: "1" });
    const data = await this.json<{ data?: { result?: Array<{ bvid?: string; aid?: number; title?: string; author?: string; pubdate?: number; description?: string; play?: number | string; favorites?: number; video_review?: number }> } }>(
      `https://api.bilibili.com/x/web-interface/search/type?${params}`,
      { headers: { Referer: "https://search.bilibili.com/" } },
      context
    );
    return (data.data?.result ?? []).slice(0, input.maxCandidates).map((item, index): ProviderCandidate => {
      const id = item.bvid ?? String(item.aid ?? index);
      return {
        id: `bilibili-${id}`,
        title: stripHtml(item.title ?? "B站视频"),
        url: item.bvid ? `https://www.bilibili.com/video/${item.bvid}` : `https://www.bilibili.com/video/av${item.aid}`,
        platform: "bilibili",
        author: item.author,
        publishedAt: item.pubdate ? new Date(item.pubdate * 1000).toISOString() : undefined,
        description: stripHtml(item.description ?? ""),
        metrics: { views: numeric(item.play), likes: item.favorites, comments: item.video_review },
        signals: { credibility: 0.7, domesticPotential: 0.94, animationPotential: 0.68, copyrightRisk: 0.42 },
        rationale: "用于对照国内已有内容和观众关注点，避免重复选题。"
      };
    });
  }
}

export class ProductHuntSearchProvider extends FetchProvider {
  readonly id = "product-hunt-api";
  readonly label = "Product Hunt";
  readonly platform = "product-hunt" as const;
  constructor(fetcher?: Fetcher, private readonly token = process.env.PRODUCT_HUNT_TOKEN) { super(fetcher); }
  isConfigured() { return Boolean(this.token); }

  async search(input: ProviderSearchInput, context: ProviderExecutionContext) {
    if (!this.token) return [];
    const data = await this.json<{ data?: { posts?: { edges?: Array<{ node: { id: string; name: string; tagline?: string; url: string; website?: string; createdAt?: string; votesCount?: number; commentsCount?: number; makers?: Array<{ name?: string }> } }> } } }>(
      "https://api.producthunt.com/v2/api/graphql",
      {
        method: "POST",
        headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ query: "query Search($query: String!, $first: Int!) { posts(search: $query, first: $first) { edges { node { id name tagline url website createdAt votesCount commentsCount makers { name } } } } }", variables: { query: input.query, first: Math.min(input.maxCandidates, 20) } })
      },
      context
    );
    return (data.data?.posts?.edges ?? []).map(({ node }): ProviderCandidate => ({
      id: `product-hunt-${node.id}`,
      title: node.name,
      url: node.url,
      platform: "product-hunt",
      author: node.makers?.map((maker) => maker.name).filter(Boolean).join(", "),
      publishedAt: node.createdAt,
      description: node.tagline,
      metrics: { likes: node.votesCount, comments: node.commentsCount },
      signals: { credibility: 0.8, domesticPotential: 0.74, animationPotential: 0.8, copyrightRisk: 0.18 },
      rationale: "新品发布页可提供产品定位、热度与用户反馈线索。"
    }));
  }
}

export class BraveWebSearchProvider extends FetchProvider {
  readonly id = "brave-web-search";
  readonly label = "全网搜索";
  readonly platform = "web" as const;
  constructor(fetcher?: Fetcher, private readonly apiKey = process.env.BRAVE_SEARCH_API_KEY) { super(fetcher); }
  isConfigured() { return Boolean(this.apiKey); }

  async search(input: ProviderSearchInput, context: ProviderExecutionContext) {
    if (!this.apiKey) return [];
    const params = new URLSearchParams({ q: input.query, count: String(Math.min(input.maxCandidates, 20)), safesearch: "moderate" });
    const data = await this.json<{ web?: { results?: Array<{ title: string; url: string; description?: string; age?: string; profile?: { long_name?: string } }> } }>(
      `https://api.search.brave.com/res/v1/web/search?${params}`,
      { headers: { Accept: "application/json", "X-Subscription-Token": this.apiKey } },
      context
    );
    return (data.web?.results ?? []).map((item, index): ProviderCandidate => ({
      id: `web-${index}-${stableId(item.url)}`,
      title: item.title,
      url: item.url,
      platform: "web",
      author: item.profile?.long_name,
      description: item.description,
      signals: { credibility: 0.58, domesticPotential: 0.62, animationPotential: 0.6, copyrightRisk: 0.24 },
      rationale: "全网搜索补充官方页面、媒体报道和背景资料。"
    }));
  }
}

export function createPublicSocialProviders(fetcher?: Fetcher): SocialDiscoveryProvider[] {
  const transport = fetcher ?? createCurlFetcher();
  return [
    new GitHubPublicSearchProvider(transport),
    new HackerNewsPublicSearchProvider(transport),
    new BilibiliPublicSearchProvider(transport),
    new ProductHuntSearchProvider(transport),
    new BraveWebSearchProvider(transport)
  ];
}

/** Local-first transport that respects system proxy settings used by curl. */
export function createCurlFetcher(): Fetcher {
  return (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const args = ["--silent", "--show-error", "--location", "--max-time", "12", "--request", init.method ?? "GET"];
    const headers = new Headers(init.headers);
    headers.forEach((value, key) => args.push("--header", `${key}: ${value}`));
    if (typeof init.body === "string") args.push("--data-binary", init.body);
    args.push("--write-out", "\n%{http_code}", String(input));
    const { stdout } = await execFileAsync("curl", args, {
      signal: init.signal ?? undefined,
      maxBuffer: 10 * 1024 * 1024
    });
    const boundary = stdout.lastIndexOf("\n");
    const body = boundary >= 0 ? stdout.slice(0, boundary) : stdout;
    const status = Number(boundary >= 0 ? stdout.slice(boundary + 1) : 200);
    return new Response(body, { status: Number.isInteger(status) && status >= 100 ? status : 200, headers: { "Content-Type": "application/json" } });
  }) as Fetcher;
}

function stripHtml(value: string) {
  return value.replace(/<[^>]+>/gu, "").replace(/&amp;/gu, "&").replace(/&quot;/gu, '"').trim();
}

function numeric(value: number | string | undefined) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function stableId(value: string) {
  let hash = 2166136261;
  for (const character of value) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(36);
}
import { execFile } from "node:child_process";
import { promisify } from "node:util";
