/* Keeps the dashboard saved to the account, and keeps shared projects in step between the people they are shared with.
   The dashboard itself still reads and writes localStorage under courte-v2-<email>; this script runs first, puts the
   account's saved copy there (with every shared project filled in), and sends later writes to the server about a second
   after the last change:
   - the account's own document (/api/state) keeps its own projects, plus a short placeholder for each shared project
     holding only what is personal (pinned, archived, group, when last opened);
   - each shared project is saved on its own (/api/projects/<id>) by anyone with edit access. Saves name the version
     they replace. If someone else saved first, the two sets of changes are merged: whatever only one person changed is
     kept, and where both changed the same thing, the later save wins.
   Shared projects are checked for other people's changes every 15 seconds while the page is open, and on return to it. */
(() => {
  window.__pycoHash = location.hash                    // the page rewrites the address as it starts; the project link needs it first
  const S = window.__PYCO_SAVED__
  if (!S || !S.email) return
  const ME = S.email.toLowerCase(), KEY = 'courte-v2-' + ME, ls = window.localStorage, set = Storage.prototype.setItem
  const MINE = ['ar', 'pin', 'gp', 'ed', 'z']          // kept per person, never shared
  let etag = S.etag || null, last = S.doc, pending = null, timer = 0, busy = false, held = false, fails = 0
  const SH = new Map()                                  // id -> { role, owner, people, by, etag, base, mine, busy, n }

  // ---- helpers
  const stable = o => Array.isArray(o) ? '[' + o.map(stable).join(',') + ']'
    : o && typeof o === 'object' ? '{' + Object.keys(o).filter(k => o[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stable(o[k])).join(',') + '}'
    : JSON.stringify(o ?? null)
  const parse = t => { try { return JSON.parse(t) } catch { return null } }
  const who = x => x?.name || (x?.email || '').split('@')[0] || 'Someone'
  // Which project a name or measured time belongs to: its key starts with the project's id (the longest match wins)
  function owner(P, k) { let best = null; for (const p of P) if (k.startsWith(p.u) && (!best || p.u.length > best.u.length)) best = p; return best }
  function content(p, d) {
    const proj = { ...p }
    for (const k of MINE) delete proj[k]
    delete proj.shr
    const pick = m => Object.fromEntries(Object.entries(d[m] || {}).filter(([k]) => owner(d.P, k) === p))
    return { proj, nm: pick('nm'), ms: pick('ms') }
  }
  const text = c => stable({ proj: c.proj, nm: c.nm || {}, ms: c.ms || {} })
  const fromServer = e => { const c = parse(e.doc) || {}; return { proj: c.proj, nm: c.nm || {}, ms: c.ms || {}, by: c.by } }
  const shInfo = e => ({ role: e.role, owner: e.owner, people: e.people, by: e.by })

  // ---- put shared projects into the page's document, and take them out again before saving the account's own
  function fill(d, only) {
    d.nm ||= {}; d.ms ||= {}
    for (const [id, e] of SH) {
      if (only && !only.has(id)) continue
      const c = e.cur
      if (!c?.proj) continue
      const at = d.P.findIndex(p => p.u === id)
      const old = at >= 0 ? d.P[at] : null
      if (old) for (const m of ['nm', 'ms']) for (const k of Object.keys(d[m])) if (owner(d.P, k) === old) delete d[m][k]
      const mine = Object.fromEntries(MINE.map(k => [k, old ? old[k] : k === 'ed' ? (c.by?.at || Date.now()) : undefined]))
      const p = { ...c.proj, ...mine, shr: shInfo(e) }
      if (at >= 0) d.P[at] = p
      else d.P.unshift(p)
      Object.assign(d.nm, c.nm); Object.assign(d.ms, c.ms)
    }
    // placeholders for projects no longer shared with this account
    d.P = d.P.filter(p => !p.shr || SH.has(p.u))
    return d
  }
  function split(full) {
    const d = parse(full)
    if (!d || !Array.isArray(d.P)) return { own: full, changed: [] }
    const changed = []
    const P = d.P.map(p => {
      if (!p.shr) return p
      const e = SH.get(p.u)
      if (!e) { const q = { ...p }; delete q.shr; return q }   // e.g. a copy of a shared project: it is the copier's own
      const c = content(p, d), t = text(c)
      if (t !== e.base && e.role !== 'view') changed.push([p.u, c, t])
      return { u: p.u, shr: 1, n: p.n, m: [], x: [], ...Object.fromEntries(MINE.filter(k => p[k] !== undefined).map(k => [k, p[k]])) }
    })
    for (const m of ['nm', 'ms']) if (d[m]) for (const k of Object.keys(d[m])) { const o = owner(d.P, k); if (o?.shr && SH.has(o.u)) delete d[m][k] }
    return { own: JSON.stringify({ ...d, P }), changed }
  }

  // ---- a status line at the bottom of the page
  let bar, barT = 0
  function tell(msg, buttons = [], ms = 0) {
    if (!bar) {
      bar = document.createElement('div')
      bar.setAttribute('role', 'status')
      bar.style.cssText = 'position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:99;display:flex;flex-wrap:wrap;column-gap:14px;row-gap:6px;align-items:center;max-width:calc(100vw - 32px);box-sizing:border-box;' +
        'padding:10px 14px;border-radius:8px;background:#171a21;color:#fff;font:500 13px/18px Geist,system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.18)'
      document.body.append(bar)
    }
    bar.replaceChildren(msg)
    for (const [label, fn] of buttons) {
      const b = document.createElement('button')
      b.textContent = label
      b.style.cssText = 'font:inherit;color:#c9d3fb;background:none;border:0;cursor:pointer;padding:0;white-space:nowrap'
      b.onclick = fn
      bar.append(b)
    }
    clearTimeout(barT)
    if (ms) barT = setTimeout(quiet, ms)
  }
  const quiet = () => { if (bar) { bar.remove(); bar = null } }

  // ---- show other people's changes in the open page
  function show(only) {
    const d = parse(ls.getItem(KEY))
    if (!d) return
    const t = JSON.stringify(fill(d, only))
    set.call(ls, KEY, t)
    window.__pycoReload?.()
  }

  // ---- the account's own document
  function later() { clearTimeout(timer); timer = setTimeout(push, 800) }
  async function push() {
    if (busy || held || pending == null) return
    busy = true
    const doc = pending
    pending = null
    try {
      const r = await fetch('/api/state', {
        method: 'PUT', headers: { 'content-type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ doc, etag }), keepalive: doc.length < 60000,
      })
      const j = await r.json().catch(() => ({}))
      if (r.ok) { etag = j.etag; last = doc; fails = 0; if (!barT) quiet() }
      else if (r.status === 409 && j.doc === doc) { etag = j.etag; last = doc; fails = 0 }   // the same text, saved by this page's earlier load
      else if (r.status === 409) {
        held = true
        tell('Your projects were changed in another window.', [
          ['Load that version', () => { set.call(ls, KEY, JSON.stringify(fill(parse(j.doc)))); location.reload() }],
          ['Keep this one', () => { etag = j.etag; last = j.doc; held = false; pending ??= doc; quiet(); later() }],
        ])
      }
      else if (r.status === 413) {
        pending ??= doc
        held = true
        tell('Not saved: your projects are too large to save. Remove some project images and try again.', [['Try again', () => { held = false; quiet(); later() }]])
      }
      else if (r.status === 401 || r.status === 403) {
        pending ??= doc
        held = true
        tell('Not saved: you have been signed out.', [['Sign in', () => { location.href = '/sign-in#in' }]])
      }
      else throw new Error(String(r.status))
    }
    catch {
      pending ??= doc
      if (++fails >= 2) tell('Not saved yet: cannot reach Pyco. Trying again.')
      setTimeout(push, Math.min(30000, 2000 * fails))
    }
    finally {
      busy = false
      if (pending != null && !held) later()
    }
  }

  // ---- shared projects
  // Three-way merge of one project: base (last copy both sides had), mine and theirs
  function merge(base, mine, theirs) {
    let clash = false
    const same = (a, b) => stable(a) === stable(b)
    const keys = (...o) => [...new Set(o.flatMap(x => Object.keys(x || {})))]
    const one = (b, m, t) => { if (same(m, b)) return t; if (same(t, b) || same(m, t)) return m; clash = true; return m }
    const map = (b = {}, m = {}, t = {}) => Object.fromEntries(keys(b, m, t).map(k => [k, one(b[k], m[k], t[k])]).filter(([, v]) => v !== undefined))
    const list = (b = [], m = [], t = []) => {
      const gone = new Set(b.filter(x => !m.includes(x)))
      return [...t.filter(x => !gone.has(x)), ...m.filter(x => !b.includes(x) && !t.includes(x))]
    }
    const bp = base.proj || {}, mp = mine.proj || {}, tp = theirs.proj || {}
    const proj = {}
    for (const k of keys(bp, mp, tp)) {
      const v = k === 'm' || k === 'x' ? list(bp[k], mp[k], tp[k]) : k === 'up' ? map(bp[k], mp[k], tp[k]) : one(bp[k], mp[k], tp[k])
      if (v !== undefined) proj[k] = v
    }
    return { c: { proj, nm: map(base.nm, mine.nm, theirs.nm), ms: map(base.ms, mine.ms, theirs.ms) }, clash }
  }

  async function save(id) {
    const e = SH.get(id)
    if (!e || e.busy || !e.mine) return
    e.busy = true
    const [c, t] = e.mine
    e.mine = null
    try {
      const r = await fetch('/api/projects/' + encodeURIComponent(id), {
        method: 'PUT', headers: { 'content-type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ doc: c, etag: e.etag }), keepalive: t.length < 60000,
      })
      const j = await r.json().catch(() => ({}))
      if (r.ok) { e.etag = j.etag; e.base = t; e.cur = c; e.fails = 0 }
      else if (r.status === 409 && j.doc) {
        const th = fromServer(j), base = e.cur || th
        const { c: mc, clash } = merge(base, c, th)
        e.etag = j.etag; e.cur = th; e.base = text(th); e.by = th.by
        Object.assign(e, { role: j.role, people: j.people, owner: j.owner })
        const mt = text(mc)
        if (mt !== e.base) e.mine ??= [mc, mt]
        e.cur = mc
        show(new Set([id]))
        e.cur = th
        tell(`${who(th.by)} saved changes to ${e.n || 'this project'} at the same time.` + (clash ? ' Where you both changed the same thing, yours was kept.' : ' Both sets of changes were kept.'), [], 6000)
      }
      else if (r.status === 403) { await poll(); tell(`Not saved: you can only view ${e.n || 'this project'} now.`, [], 6000) }
      else if (r.status === 404) { await poll() }
      else if (r.status === 413) tell(`Not saved: ${e.n || 'this project'} is too large to save. Remove some images and try again.`, [], 8000)
      else throw new Error(String(r.status))
    }
    catch {
      e.mine ??= [c, t]
      if (++e.fails >= 2) tell('Not saved yet: cannot reach Pyco. Trying again.')
      setTimeout(() => save(id), Math.min(30000, 2000 * e.fails))
      e.busy = false
      return
    }
    e.busy = false
    if (e.mine) setTimeout(() => save(id), 300)
  }

  function adopt(list, note) {
    const changed = new Set(), seen = new Set()
    const gone = []
    for (const x of list) {
      seen.add(x.id)
      const th = fromServer(x)
      let e = SH.get(x.id)
      if (!e) {
        e = { fails: 0 }
        SH.set(x.id, e)
        if (note && x.role !== 'owner') tell(`${who(x.owner)} shared ${th.proj?.n || 'a project'} with you.`, [], 6000)
      }
      const moved = e.role !== x.role || stable(e.people) !== stable(x.people)
      Object.assign(e, { role: x.role, owner: x.owner, people: x.people, by: th.by, n: th.proj?.n })
      if (e.etag !== x.etag) {
        if (e.mine || e.busy) { moved && changed.add(x.id); continue }    // our save will meet theirs and merge
        e.etag = x.etag; e.cur = th; e.base = text(th)
        changed.add(x.id)
      }
      else if (moved) changed.add(x.id)
    }
    for (const [id, e] of SH) if (!seen.has(id)) { gone.push(e); SH.delete(id); changed.add(id) }
    if (note) for (const e of gone) if (!e.left) tell(`${e.n || 'A project'} is no longer shared with you.`, [], 6000)
    return changed
  }

  let polling = false
  async function poll() {
    if (polling) return
    polling = true
    try {
      const r = await fetch('/api/projects', { credentials: 'same-origin', cache: 'no-store' })
      if (!r.ok) return
      const j = await r.json()
      const ch = adopt(j.projects || [], true)
      if (ch.size) show()
    }
    catch { /* try again on the next tick */ }
    finally { polling = false }
  }
  setInterval(() => { if (document.visibilityState === 'visible') poll() }, 15000)
  addEventListener('focus', poll)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') poll() })

  // ---- every write the page makes
  function wrote(v) {
    const { own, changed } = split(v)
    pending = own === last ? null : own
    if (pending != null) later()
    for (const [id, c, t] of changed) {
      const e = SH.get(id)
      e.mine = [c, t]
      clearTimeout(e.t)
      e.t = setTimeout(() => save(id), 800)
    }
  }
  Storage.prototype.setItem = function (k, v) {
    set.call(this, k, v)
    if (this === ls && k === KEY) wrote(String(v))
  }

  // ---- what the page calls to share, change access, leave or delete
  const api = async (path, method, body) => {
    const r = await fetch('/api/projects' + path, { method, credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(j.error === 'taken' ? 'This project cannot be shared. Duplicate it and share the copy.' : j.error || 'Cannot reach Pyco. Try again.')
    return j
  }
  const P_ = id => '/' + encodeURIComponent(id)
  function people(id, list) { const e = SH.get(id); if (e) { e.people = list; show(new Set([id])) } return list }
  window.PYCO = {
    me: ME,
    info: id => SH.get(id) ? shInfo(SH.get(id)) : null,
    async share(id, email, role) {
      if (!SH.has(id)) {
        const d = parse(ls.getItem(KEY)), p = d?.P.find(q => q.u === id)
        if (!p) throw new Error('Project not found.')
        const x = await api('', 'POST', { doc: content(p, d) })
        adopt([x, ...[...SH].filter(([k]) => k !== x.id).map(([k, e]) => ({ id: k, role: e.role, owner: e.owner, people: e.people, etag: e.etag, doc: JSON.stringify({ ...e.cur, by: e.by }) }))], false)
        show(new Set([id]))
        wrote(ls.getItem(KEY))
      }
      return people(id, (await api(P_(id) + '/people', 'POST', { email, role })).people)
    },
    async role(id, email, role) { return people(id, (await api(P_(id) + '/people', 'POST', { email, role })).people) },
    async remove(id, email) { return people(id, (await api(P_(id) + '/people/' + encodeURIComponent(email), 'DELETE')).people) },
    async leave(id) { const e = SH.get(id); if (e) e.left = true; await api(P_(id), 'DELETE'); SH.delete(id); show(); wrote(ls.getItem(KEY)) },
    link: id => location.origin + '/dashboard/#' + encodeURIComponent(id),
    refresh: poll,
  }

  // ---- start: the account's copy, with every shared project filled in
  adopt(S.shared || [], false)
  let start = S.doc
  if (start == null && ls.getItem(KEY)) { start = ls.getItem(KEY); pending = null }  // first visit since saving moved to the account
  if (start != null) {
    const d = parse(start)
    if (d && Array.isArray(d.P)) set.call(ls, KEY, JSON.stringify(fill(d)))
    if (S.doc == null) { pending = split(ls.getItem(KEY)).own }
  }
  else if (SH.size) set.call(ls, KEY, JSON.stringify(fill({ sm: 1, P: [] })))

  addEventListener('pagehide', () => {
    if (pending != null && !held) { clearTimeout(timer); push() }
    for (const [id, e] of SH) if (e.mine && !e.busy) { clearTimeout(e.t); save(id) }
  })
  addEventListener('beforeunload', e => { if (pending != null || busy || [...SH.values()].some(x => x.mine || x.busy)) e.preventDefault() })
  if (pending != null) later()
})()
