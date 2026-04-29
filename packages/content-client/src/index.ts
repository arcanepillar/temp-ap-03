export type AppContentResponse = {
  app: {
    name: string
    slug: string
    status: string
    docsUrl?: string
    supportUrl?: string
  } | null
  banners: unknown[]
  announcements: unknown[]
  faqs: unknown[]
  promotions: unknown[]
  supportLinks: unknown[]
  onboardingSteps: unknown[]
  featureFlags: Record<string, boolean>
  changelog: unknown[]
}

type GetAppContentOptions = {
  baseUrl: string
  token?: string
  fallback?: AppContentResponse
  timeoutMs?: number
}

export async function getAppContent(
  appSlug: string,
  options: GetAppContentOptions
): Promise<AppContentResponse | null> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 5000)

  try {
    const res = await fetch(`${options.baseUrl}/app-content/${appSlug}`, {
      headers: options.token
        ? {
            Authorization: `Bearer ${options.token}`,
          }
        : undefined,
      signal: controller.signal,
    })

    if (!res.ok) {
      return options.fallback ?? null
    }

    return await res.json()
  } catch {
    return options.fallback ?? null
  } finally {
    clearTimeout(timeout)
  }
}