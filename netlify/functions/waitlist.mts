import { getStore } from '@netlify/blobs'
import { getUser } from '@netlify/identity'
import { allowed, isAdmin } from '../lib/access.ts'

// POST: a signed-in account joins the waitlist. GET: the founders list everyone on it.
// Entries are kept in Netlify Blobs, one per email, and are never removed when someone is let in.
export default async (req: Request) => {
  const user = await getUser()
  if (!user?.email) return Response.json({ error: 'Sign in first.' }, { status: 401 })
  const store = getStore({ name: 'waitlist', consistency: 'strong' })
  const email = user.email.trim().toLowerCase()

  if (req.method === 'POST') {
    const had = await store.get(email, { type: 'json' }) as { joined?: string } | null
    const entry = { email, name: user.name || '', joined: had?.joined || new Date().toISOString(), signedUp: user.createdAt || '' }
    await store.setJSON(email, entry)
    return Response.json({ ok: true, joined: entry.joined })
  }

  if (req.method === 'GET') {
    if (new URL(req.url).searchParams.has('me')) {
      const had = await store.get(email, { type: 'json' }) as { joined?: string } | null
      return Response.json({ joined: had?.joined || null, allowed: allowed(user) })
    }
    if (!isAdmin(user)) return Response.json({ error: 'Not allowed.' }, { status: 403 })
    const { blobs } = await store.list()
    const list = (await Promise.all(blobs.map(b => store.get(b.key, { type: 'json' })))).filter(Boolean) as Array<{ email: string, name: string, joined: string }>
    list.sort((a, b) => a.joined.localeCompare(b.joined))
    return Response.json({ entries: list.map(x => ({ ...x, hasAccess: allowed({ email: x.email }) })) }, { headers: { 'cache-control': 'private, no-store' } })
  }

  return new Response('Method not allowed', { status: 405 })
}

export const config = { path: '/api/waitlist' }
