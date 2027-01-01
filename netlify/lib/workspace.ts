// Saved dashboard state: one document per account, the same text the dashboard keeps in localStorage under
// courte-v2-<email>. It lives in Netlify Blobs under the account's Identity id. Saves are conditional on the
// version (etag) the page last saw, so two open windows cannot silently overwrite each other.

export const MAX_DOC = 5_000_000            // Netlify functions take at most 6 MB per request

type Who = { id?: string, email?: string, role?: string, roles?: string[] } | null | undefined
type Entry = { data: string | null, etag?: string } | null
export type Store = {
  getWithMetadata: (key: string, o: { type: 'text' }) => Promise<Entry>
  set: (key: string, value: string, o: { onlyIfMatch?: string, onlyIfNew?: boolean }) => Promise<{ modified: boolean, etag?: string }>
  delete: (key: string) => Promise<void>
}

// Deploy previews share site-wide stores with production, so they get a store of their own
export const storeName = (deployContext?: string) => (!deployContext || deployContext === 'production' ? 'workspaces' : 'workspaces-preview')

export async function load(store: Store, user: NonNullable<Who>) {
  const e = await store.getWithMetadata(user.id!, { type: 'text' })
  return { doc: e?.data ?? null, etag: e?.etag ?? null }
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } })

function valid(doc: unknown): doc is string {
  if (typeof doc !== 'string') return false
  try {
    const d = JSON.parse(doc)
    return !!d && Array.isArray(d.P)
  }
  catch { return false }
}

// GET: the saved document and its version. PUT {doc, etag}: save if etag is still current (null for the first save).
// DELETE: remove the saved document.
export async function handle(req: Request, user: Who, allowed: (u: Who) => boolean, store: Store): Promise<Response> {
  if (!user?.id) return json({ error: 'Sign in first.' }, 401)
  if (!allowed(user)) return json({ error: 'Not allowed.' }, 403)

  if (req.method === 'GET') return json(await load(store, user))

  if (req.method === 'PUT') {
    const text = await req.text()
    if (text.length > MAX_DOC + 1000) return json({ error: 'too large' }, 413)
    let body: { doc?: unknown, etag?: unknown }
    try { body = JSON.parse(text) }
    catch { return json({ error: 'Send JSON: {doc, etag}.' }, 400) }
    if (!valid(body.doc)) return json({ error: 'doc must be the dashboard\'s saved text.' }, 400)
    if (body.doc.length > MAX_DOC) return json({ error: 'too large' }, 413)
    const etag = typeof body.etag === 'string' && body.etag ? body.etag : null
    const r = await store.set(user.id, body.doc, etag ? { onlyIfMatch: etag } : { onlyIfNew: true })
    if (!r.modified) return json({ error: 'changed elsewhere', ...(await load(store, user)) }, 409)
    return json({ etag: r.etag ?? (await load(store, user)).etag })
  }

  if (req.method === 'DELETE') {
    await store.delete(user.id)
    return json({ ok: true })
  }

  return json({ error: 'Method not allowed.' }, 405)
}

// What the dashboard page needs before its own script runs: the saved document, the projects shared with this
// account, and sync.js, which keeps it saved
export function inject(html: string, saved: { doc: string | null, etag: string | null }, email: string, shared: unknown[] = []) {
  const data = JSON.stringify({ ...saved, email, shared }).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
  const tag = `<script>window.__PYCO_SAVED__=${data}</script><script src="/dashboard/sync.js"></script>`
  const at = html.indexOf('<script>')
  return at < 0 ? html : html.slice(0, at) + tag + html.slice(at)
}
