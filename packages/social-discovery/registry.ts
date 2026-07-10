import { SOCIAL_PROVIDER_CAPABILITIES, capabilityFor } from "./capabilities";
import type { ProviderCapabilityDescriptor, SocialDiscoveryProvider, SocialPlatform } from "./types";

const PLATFORM_ALIASES = new Map<string, SocialPlatform>(
  SOCIAL_PROVIDER_CAPABILITIES.flatMap((descriptor) => [
    [descriptor.platform, descriptor.platform] as const,
    [descriptor.label.toLowerCase(), descriptor.platform] as const,
    ...descriptor.aliases.map((alias) => [alias.toLowerCase(), descriptor.platform] as const)
  ])
);

export class SocialProviderRegistry {
  private readonly providers = new Map<string, SocialDiscoveryProvider>();

  constructor(providers: SocialDiscoveryProvider[] = []) {
    for (const provider of providers) this.register(provider);
  }

  register(provider: SocialDiscoveryProvider): this {
    if (this.providers.has(provider.id)) throw new Error(`Duplicate social discovery provider: ${provider.id}`);
    this.providers.set(provider.id, provider);
    return this;
  }

  get(providerId: string): SocialDiscoveryProvider | undefined {
    return this.providers.get(providerId);
  }

  list(): SocialDiscoveryProvider[] {
    return [...this.providers.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  capabilityRegistry(): Array<ProviderCapabilityDescriptor & { configuredProviders: string[] }> {
    return SOCIAL_PROVIDER_CAPABILITIES.map((descriptor) => ({
      ...descriptor,
      configuredProviders: this.list()
        .filter((provider) => provider.platform === descriptor.platform && this.isConfigured(provider))
        .map((provider) => provider.id)
    }));
  }

  isConfigured(provider: SocialDiscoveryProvider): boolean {
    try {
      return provider.isConfigured();
    } catch {
      return false;
    }
  }

  requestedPlatforms(values: string[]): SocialPlatform[] {
    const requested = values
      .map((value) => PLATFORM_ALIASES.get(value.trim().toLowerCase()))
      .filter((value): value is SocialPlatform => Boolean(value));
    return [...new Set(requested.length ? requested : ["web"] as SocialPlatform[])];
  }

  providersForSearch(platforms: SocialPlatform[]): SocialDiscoveryProvider[] {
    return this.list().filter(
      (provider) => platforms.includes(provider.platform) && this.isConfigured(provider) && typeof provider.search === "function"
    );
  }

  providersForUrl(url: string): SocialDiscoveryProvider[] {
    const inferred = inferSocialPlatform(url);
    return this.list().filter((provider) => {
      if (!this.isConfigured(provider) || typeof provider.inspectDirectLink !== "function") return false;
      if (provider.canHandleUrl) {
        try {
          return provider.canHandleUrl(url);
        } catch {
          return false;
        }
      }
      return provider.platform === inferred || provider.platform === "web";
    });
  }

  descriptor(platform: SocialPlatform): ProviderCapabilityDescriptor {
    return capabilityFor(platform);
  }
}

export function inferSocialPlatform(url: string): SocialPlatform {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    const descriptor = SOCIAL_PROVIDER_CAPABILITIES.find((item) => item.hostnames.some((name) => host === name || host.endsWith(`.${name}`)));
    return descriptor?.platform ?? "web";
  } catch {
    return "web";
  }
}
