import { getStore } from '@netlify/blobs'
import { getUser } from '@netlify/identity'
import { allowed } from '../lib/access.ts'
import { list } from '../lib/share.ts'
import { inject, load, storeName, type Store } from '../lib/workspace.ts'

// The dashboard only loads for a signed-in account that has access (see netlify/lib/access.ts). Everyone else is sent
// to sign in, and signed-in accounts without access are sent to the waitlist. The page arrives with the account's saved
// projects already in it, so it opens with them and keeps them saved through /api/state.
export default async (req: Request, context: { next: () => Promise<Response>, deploy?: { context?: string } }) => {
  const user = await getUser()
  if (!user) {
    return Response.redirect(new URL('/sign-in#in', req.url), 302)
  }
  if (!allowed(user)) {
    return Response.redirect(new URL('/sign-in#wait', req.url), 302)
  }
  const res = await context.next()
  if (!(res.headers.get('content-type') || '').includes('text/html')) return res
  const me = JSON.stringify({ e: user.email || '', n: user.name || '' }).replace(/</g, '\\u003c')
  let html = (await res.text()).replace('"__ME__"', me)
  if (user.id) {
    const store = getStore({ name: storeName(context.deploy?.context), consistency: 'strong' }) as unknown as Store
    // If saved projects can't be read, the page still opens, working from this browser as before
    try { html = inject(html, await load(store, user), user.email || '', await list(store, user).catch(() => [])) }
    catch { /* nothing injected */ }
  }
  const headers = new Headers(res.headers)
  headers.delete('content-length')
  headers.set('cache-control', 'private, no-store')
  headers.set('x-robots-tag', 'noindex')
  return new Response(html, { status: res.status, headers })
}

export const config = { path: ['/dashboard', '/dashboard/*'] }
