import { ProxyAgent, fetch as undiciFetch } from "undici";

export type HttpFetch = typeof globalThis.fetch;

/** Uses the host proxy for server-side model calls while keeping normal fetch elsewhere. */
export function createProxyAwareFetch(environment: NodeJS.ProcessEnv = process.env): HttpFetch {
  const proxyUrl = environment.HTTPS_PROXY || environment.HTTP_PROXY;
  if (!proxyUrl) return globalThis.fetch.bind(globalThis);

  const dispatcher = new ProxyAgent({
    uri: proxyUrl,
    ...(environment.NODE_TLS_REJECT_UNAUTHORIZED === "0"
      ? { requestTls: { rejectUnauthorized: false } }
      : {})
  });

  return ((input: Parameters<HttpFetch>[0], init?: Parameters<HttpFetch>[1]) =>
    undiciFetch(input as string | URL, {
      ...(init ?? {}),
      dispatcher
    } as Parameters<typeof undiciFetch>[1]) as unknown as ReturnType<HttpFetch>) as HttpFetch;
}
