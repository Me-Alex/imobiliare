import { authenticateRequestToken, handleGoTrueAuthRequest } from './auth'
import { handlePostgrestRequest, handleStorageRequest } from './rest'
import { resolveSbStore, type SbStore } from './store'

export async function handleD1SupabaseRequest(
  request: Request,
  explicitStore?: SbStore,
): Promise<Response> {
  if (request.method.toUpperCase() === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': request.headers.get('Origin') || '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type, apikey, Prefer, Accept, Range, X-Client-Info',
      },
    })
  }

  const store = explicitStore ?? (await resolveSbStore())
  const url = new URL(request.url)
  const pathname = url.pathname.replace(/^\/api\/sb(?=\/|$)/, '') || '/'

  if (pathname.startsWith('/auth/v1')) {
    const subpath = pathname.slice('/auth/v1'.length) || '/'
    return handleGoTrueAuthRequest(store, request, subpath, url)
  }

  const actor = await authenticateRequestToken(store, request)

  if (pathname.startsWith('/rest/v1')) {
    const subpath = pathname.slice('/rest/v1'.length) || '/'
    return handlePostgrestRequest(store, request, subpath, url, actor)
  }

  if (pathname.startsWith('/storage/v1')) {
    const subpath = pathname.slice('/storage/v1'.length) || '/'
    return handleStorageRequest(store, request, subpath, url, actor)
  }

  return new Response(
    JSON.stringify({ error: 'Not found', path: pathname }),
    { status: 404, headers: { 'Content-Type': 'application/json' } },
  )
}
