import app from './fx.js'
// Netlify Functions v1 handler wrapping the Hono app (redirects send /api/* and / here)
export const handler = async (event: any) => {
  const host = event.headers?.host ?? 'localhost'
  const qs = event.rawQuery ? '?' + event.rawQuery : ''
  let path = event.path as string
  path = path.replace(/^\/\.netlify\/functions\/fx/, '') || '/'
  const body = event.body ? (event.isBase64Encoded ? Buffer.from(event.body, 'base64') : event.body) : undefined
  const req = new Request(`https://${host}${path}${qs}`, { method: event.httpMethod, headers: event.headers, body: ['GET', 'HEAD'].includes(event.httpMethod) ? undefined : body })
  const res = await app.fetch(req)
  const headers: Record<string, string> = {}
  res.headers.forEach((v, k) => { headers[k] = v })
  return { statusCode: res.status, headers, body: await res.text() }
}
