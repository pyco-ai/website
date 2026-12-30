import { getUser } from '@netlify/identity'

// The dashboard only loads for a signed-in account. Everyone else is sent to sign in.
export default async (req: Request, context: { next: () => Promise<Response> }) => {
  const user = await getUser()
  if (!user) {
    return Response.redirect(new URL('/sign-in#in', req.url), 302)
  }
  const res = await context.next()
  if (!(res.headers.get('content-type') || '').includes('text/html')) return res
  const me = JSON.stringify({ e: user.email || '', n: user.name || '' }).replace(/</g, '\\u003c')
  const html = (await res.text()).replace('"__ME__"', me)
  const headers = new Headers(res.headers)
  headers.delete('content-length')
  headers.set('cache-control', 'private, no-store')
  headers.set('x-robots-tag', 'noindex')
  return new Response(html, { status: res.status, headers })
}

export const config = { path: ['/dashboard', '/dashboard/*'] }
