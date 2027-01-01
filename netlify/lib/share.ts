// Shared projects. A project the owner shares moves out of their own saved document into a document of its own, which
// every account it is shared with reads and (with edit access) saves. Who has access is checked here, on every request.
//
// Keys in the workspaces store (account documents are keyed by Identity id, so these prefixes cannot collide):
//   share/m/<id>     who has access: { id, owner: { email, name }, members: { <email>: { role, at } }, at }
//   share/d/<id>     the project: { proj, nm, ms, by: { email, name, at } }, saved with its version (etag)
//   share/i/<email>  the projects shared with, or owned by, that email: [id, ...]
// Members are kept by email, so sharing with someone who has no account yet simply waits until they sign in with it.

import type { Store } from './workspace.ts'

export const MAX_PROJECT = 4_500_000
export const MAX_MEMBERS = 50
export type Role = 'edit' | 'view'
type Who = { id?: string, email?: string, role?: string, roles?: string[], user_metadata?: { full_name?: string }, name?: string } | null | undefined
type Meta = { id: string, owner: { email: string, name: string }, members: Record<string, { role: Role, at: number }>, at: number }

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } })
const mail = (u: Who) => (u?.email || '').trim().toLowerCase()
const nameOf = (u: Who) => (u?.user_metadata?.full_name || u?.name || '').trim().slice(0, 80)
const EMAIL = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,190}\.[a-z]{2,}$/i
const ID = /^[A-Za-z0-9_-]{1,64}$/
const K = { m: (id: string) => `share/m/${id}`, d: (id: string) => `share/d/${id}`, i: (e: string) => `share/i/${e}` }

async function read<T>(store: Store, key: string): Promise<{ v: T | null, etag: string | null }> {
  const e = await store.getWithMetadata(key, { type: 'text' })
  if (!e?.data) return { v: null, etag: null }
  try { return { v: JSON.parse(e.data) as T, etag: e.etag ?? null } }
  catch { return { v: null, etag: null } }
}

// Read, change, save only if nobody saved in between; try again if they did
async function update<T>(store: Store, key: string, fn: (v: T | null) => T | null | undefined): Promise<T | null> {
  for (let i = 0; i < 6; i++) {
    const { v, etag } = await read<T>(store, key)
    const next = fn(v)
    if (next === undefined) return v
    if (next === null) { await store.delete(key); return null }
    const r = await store.set(key, JSON.stringify(next), etag ? { onlyIfMatch: etag } : { onlyIfNew: true })
    if (r.modified) return next
  }
  throw new Error('busy')
}

const addTo = (store: Store, email: string, id: string) =>
  update<string[]>(store, K.i(email), v => (v || []).includes(id) ? undefined : [...(v || []), id])
const dropFrom = (store: Store, email: string, id: string) =>
  update<string[]>(store, K.i(email), v => !v?.includes(id) ? undefined : (v.length > 1 ? v.filter(x => x !== id) : null))

export function roleOf(meta: Meta | null, email: string): 'owner' | Role | null {
  if (!meta || !email) return null
  if (meta.owner.email === email) return 'owner'
  return meta.members[email]?.role ?? null
}

const people = (m: Meta) => [{ email: m.owner.email, name: m.owner.name, role: 'owner' }, ...Object.entries(m.members).sort((a, b) => a[1].at - b[1].at).map(([email, x]) => ({ email, role: x.role }))]

// What a project document must look like: the dashboard's own project object, plus its names and measured times
function validDoc(doc: unknown, id: string): doc is { proj: Record<string, unknown>, nm: Record<string, string>, ms: Record<string, string> } {
  const d = doc as { proj?: { u?: unknown, m?: unknown, x?: unknown }, nm?: unknown, ms?: unknown }
  const obj = (o: unknown) => !!o && typeof o === 'object' && !Array.isArray(o)
  return obj(d) && obj(d.proj) && d.proj!.u === id && Array.isArray(d.proj!.m) && Array.isArray(d.proj!.x) && obj(d.nm) && obj(d.ms)
}

async function entry(store: Store, id: string, email: string) {
  const { v: meta } = await read<Meta>(store, K.m(id))
  const role = roleOf(meta, email)
  if (!meta || !role) return null
  const e = await store.getWithMetadata(K.d(id), { type: 'text' })
  if (!e?.data) return null
  return { id, role, owner: meta.owner, people: people(meta), doc: e.data, etag: e.etag ?? null }
}

// Every shared project this account can open. Stale index entries (access removed, project deleted) are dropped.
export async function list(store: Store, user: Who) {
  const email = mail(user)
  const { v: ids } = await read<string[]>(store, K.i(email))
  const out = []
  for (const id of ids || []) {
    const e = await entry(store, id, email)
    if (e) out.push(e)
    else await dropFrom(store, email, id)
  }
  return out
}

// Routes, under /api/projects:
//   GET                          every shared project this account can open
//   POST                         {doc} share one of your projects: it becomes a shared project you own
//   PUT    /<id>                 {doc, etag} save (edit access); 409 with the current copy if someone saved first
//   DELETE /<id>                 owner: delete for everyone; anyone else: leave it
//   POST   /<id>/people          {email, role} owner: give someone access, or change their access
//   DELETE /<id>/people/<email>  owner: take someone's access away
export async function handle(req: Request, user: Who, allowed: (u: Who) => boolean, store: Store): Promise<Response> {
  if (!user?.id || !mail(user)) return json({ error: 'Sign in first.' }, 401)
  if (!allowed(user)) return json({ error: 'Not allowed.' }, 403)
  const me = mail(user)
  const parts = new URL(req.url).pathname.replace(/^\/api\/projects\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
  const [id, sub, who] = parts
  if (id && !ID.test(id)) return json({ error: 'No such project.' }, 404)
  const body = async () => {
    const t = await req.text()
    if (t.length > MAX_PROJECT + 2000) throw Object.assign(new Error('too large'), { status: 413 })
    try { return JSON.parse(t || '{}') }
    catch { throw Object.assign(new Error('Send JSON.'), { status: 400 }) }
  }

  try {
    if (!id && req.method === 'GET') return json({ projects: await list(store, user) })

    if (!id && req.method === 'POST') {
      const { doc } = await body()
      const pid = doc?.proj?.u
      if (typeof pid !== 'string' || !ID.test(pid) || !validDoc(doc, pid)) return json({ error: 'doc must be a dashboard project.' }, 400)
      const text = JSON.stringify({ ...doc, by: { email: me, name: nameOf(user), at: Date.now() } })
      if (text.length > MAX_PROJECT) return json({ error: 'too large' }, 413)
      const { v: have } = await read<Meta>(store, K.m(pid))
      if (have) return have.owner.email === me ? json(await entry(store, pid, me)) : json({ error: 'taken' }, 409)
      const meta: Meta = { id: pid, owner: { email: me, name: nameOf(user) }, members: {}, at: Date.now() }
      const r = await store.set(K.m(pid), JSON.stringify(meta), { onlyIfNew: true })
      if (!r.modified) return json({ error: 'taken' }, 409)
      await store.set(K.d(pid), text, {})
      await addTo(store, me, pid)
      return json(await entry(store, pid, me))
    }

    if (!id) return json({ error: 'Method not allowed.' }, 405)
    const { v: meta } = await read<Meta>(store, K.m(id))
    const role = roleOf(meta, me)
    if (!meta || !role) return json({ error: 'No such project.' }, 404)

    if (!sub && req.method === 'GET') return json(await entry(store, id, me))

    if (!sub && req.method === 'PUT') {
      if (role === 'view') return json({ error: 'You can only view this project.' }, 403)
      const { doc, etag } = await body()
      if (!validDoc(doc, id)) return json({ error: 'doc must be this project.' }, 400)
      if (typeof etag !== 'string' || !etag) return json({ error: 'Send the version you are replacing.' }, 400)
      const text = JSON.stringify({ ...doc, by: { email: me, name: nameOf(user), at: Date.now() } })
      if (text.length > MAX_PROJECT) return json({ error: 'too large' }, 413)
      const r = await store.set(K.d(id), text, { onlyIfMatch: etag })
      if (!r.modified) return json({ error: 'changed elsewhere', ...(await entry(store, id, me)) }, 409)
      return json({ etag: r.etag ?? (await store.getWithMetadata(K.d(id), { type: 'text' }))?.etag ?? null })
    }

    if (!sub && req.method === 'DELETE') {
      if (role === 'owner') {
        await store.delete(K.d(id))
        await store.delete(K.m(id))
        for (const e of [meta.owner.email, ...Object.keys(meta.members)]) await dropFrom(store, e, id)
        return json({ ok: true, deleted: true })
      }
      await update<Meta>(store, K.m(id), m => { if (!m?.members[me]) return undefined; const { [me]: _, ...rest } = m.members; return { ...m, members: rest } })
      await dropFrom(store, me, id)
      return json({ ok: true, left: true })
    }

    if (sub === 'people') {
      if (role !== 'owner') return json({ error: 'Only the owner can change who has access.' }, 403)
      if (req.method === 'POST' && !who) {
        const b = await body()
        const email = String(b.email || '').trim().toLowerCase()
        const r: Role = b.role === 'view' ? 'view' : b.role === 'edit' ? 'edit' : ('' as Role)
        if (!EMAIL.test(email)) return json({ error: 'Enter an email address.' }, 400)
        if (!r) return json({ error: 'role must be edit or view.' }, 400)
        if (email === meta.owner.email) return json({ error: 'You own this project.' }, 400)
        const m = await update<Meta>(store, K.m(id), m => {
          if (!m) return undefined
          if (!m.members[email] && Object.keys(m.members).length >= MAX_MEMBERS) throw Object.assign(new Error(`A project can be shared with up to ${MAX_MEMBERS} people.`), { status: 400 })
          return { ...m, members: { ...m.members, [email]: { role: r, at: m.members[email]?.at ?? Date.now() } } }
        })
        if (!m) return json({ error: 'No such project.' }, 404)
        await addTo(store, email, id)
        return json({ people: people(m) })
      }
      if (req.method === 'DELETE' && who) {
        const email = who.trim().toLowerCase()
        const m = await update<Meta>(store, K.m(id), m => { if (!m?.members[email]) return undefined; const { [email]: _, ...rest } = m.members; return { ...m, members: rest } })
        await dropFrom(store, email, id)
        return json({ people: m ? people(m) : [] })
      }
    }
    return json({ error: 'Method not allowed.' }, 405)
  }
  catch (e) {
    const s = (e as { status?: number }).status
    if (s) return json({ error: (e as Error).message }, s)
    if ((e as Error).message === 'busy') return json({ error: 'Busy, try again.' }, 503)
    throw e
  }
}
