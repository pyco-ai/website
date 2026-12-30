// Checks the saved-projects API (netlify/lib/workspace.ts) with an in-memory store. Run: node --experimental-strip-types tests/workspace.mjs
import { handle, inject, storeName, MAX_DOC } from '../netlify/lib/workspace.ts'
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FAIL  ') + m); if (!c) process.exitCode = 1 }
const mem = new Map(); let n = 0
const store = { async getWithMetadata(k) { return mem.get(k) ?? null }, async set(k, v, o) { const e = mem.get(k); if ((o.onlyIfNew && e) || (o.onlyIfMatch && e?.etag !== o.onlyIfMatch)) return { modified: false }; const etag = 'e' + ++n; mem.set(k, { data: v, etag }); return { modified: true, etag } }, async delete(k) { mem.delete(k) } }
const U = { id: 'u', email: 'a@b.c' }, yes = () => true
const put = (body, u = U) => handle(new Request('http://x', { method: 'PUT', body: typeof body === 'string' ? body : JSON.stringify(body) }), u, yes, store)
ok((await handle(new Request('http://x'), null, yes, store)).status === 401, 'signed out: 401')
ok((await handle(new Request('http://x'), U, () => false, store)).status === 403, 'no access: 403')
ok((await put({ doc: 'nope', etag: null })).status === 400, 'not the dashboard\'s text: 400')
ok((await put('{bad')).status === 400, 'not JSON: 400')
const doc = JSON.stringify({ sm: 1, P: [] })
const r1 = await (await put({ doc, etag: null })).json()
ok(r1.etag === 'e1', 'first save')
ok((await put({ doc, etag: null })).status === 409, 'a second "first save" is refused')
ok((await put({ doc, etag: 'e0' })).status === 409, 'stale version: 409')
const r409 = await (await put({ doc, etag: 'e0' })).json()
ok(r409.doc === doc && r409.etag === 'e1', '409 carries the current copy')
ok((await put({ doc, etag: 'e1' })).status === 200, 'current version saves')
ok((await put({ doc: JSON.stringify({ P: [], x: 'a'.repeat(MAX_DOC) }), etag: 'e2' })).status === 413, 'too large: 413')
ok((await (await handle(new Request('http://x'), { id: 'other' }, yes, store)).json()).doc === null, 'another account sees nothing of this one')
ok((await handle(new Request('http://x', { method: 'DELETE' }), U, yes, store)).status === 200 && !mem.has('u'), 'delete removes it')
ok(storeName('production') === 'workspaces' && storeName('deploy-preview') === 'workspaces-preview' && storeName(undefined) === 'workspaces', 'previews use their own store')
const h = inject('<p>x</p><script>{main}</script>', { doc: '</script><script>alert(1)', etag: null }, 'a@b.c')
ok(!h.includes('</script><script>alert') && h.indexOf('sync.js') < h.indexOf('{main}'), 'injected before the page script, and escaped')
