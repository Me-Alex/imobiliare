/** Bound authentication outages without imposing short deadlines on storage uploads. */
export async function supabaseFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)

  // On the server (SSR / Edge API routes), dispatch self-hosted /api/sb/* calls directly
  // in-process so Cloudflare Workers never perform a same-zone self-subrequest over HTTP.
  if (typeof window === 'undefined' && url.pathname.startsWith('/api/sb/')) {
    const { handleD1SupabaseRequest } = await import('./sb-d1/handler')
    const request = input instanceof Request ? new Request(input, init) : new Request(url.toString(), init)
    return handleD1SupabaseRequest(request)
  }

  const isAuthPath =
    url.pathname.startsWith('/auth/v1/') || url.pathname.startsWith('/api/sb/auth/v1/')
  if (!isAuthPath) return fetch(input, init)

  const controller = new AbortController()
  const sourceSignal = init?.signal ?? (input instanceof Request ? input.signal : undefined)
  const abort = () => controller.abort(sourceSignal?.reason)
  if (sourceSignal?.aborted) abort()
  else sourceSignal?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(() => controller.abort(new DOMException('Authentication timed out', 'TimeoutError')), 15_000)
  try {
    return await fetch(input, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
    sourceSignal?.removeEventListener('abort', abort)
  }
}
