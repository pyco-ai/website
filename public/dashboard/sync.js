/* Keeps the dashboard saved to the account. The dashboard itself still reads and writes localStorage under
   courte-v2-<email>; this script runs first, puts the account's saved copy there, and sends every later write to
   /api/state about a second after the last change. Saves name the version they replace, so if another window saved
   in between, nothing is overwritten and the person chooses which copy to keep. */
(() => {
  const S = window.__PYCO_SAVED__
  if (!S || !S.email) return
  const KEY = 'courte-v2-' + S.email.toLowerCase(), ls = window.localStorage, set = Storage.prototype.setItem
  let etag = S.etag || null, last = S.doc, pending = null, timer = 0, busy = false, held = false, fails = 0

  if (S.doc != null) set.call(ls, KEY, S.doc)        // the account's copy wins
  else if (ls.getItem(KEY)) pending = ls.getItem(KEY) // first visit since saving moved to the account: bring this browser's projects

  let bar
  function tell(text, buttons = []) {
    if (!bar) {
      bar = document.createElement('div')
      bar.setAttribute('role', 'status')
      bar.style.cssText = 'position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:99;display:flex;gap:12px;align-items:center;' +
        'padding:10px 14px;border-radius:8px;background:#171a21;color:#fff;font:500 13px/18px Geist,system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.18)'
      document.body.append(bar)
    }
    bar.replaceChildren(text)
    for (const [label, fn] of buttons) {
      const b = document.createElement('button')
      b.textContent = label
      b.style.cssText = 'font:inherit;color:#c9d3fb;background:none;border:0;cursor:pointer;padding:0'
      b.onclick = fn
      bar.append(b)
    }
  }
  const quiet = () => { if (bar) { bar.remove(); bar = null } }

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
      if (r.ok) { etag = j.etag; last = doc; fails = 0; quiet() }
      else if (r.status === 409) {
        held = true
        tell('Your projects were changed in another window.', [
          ['Load that version', () => { set.call(ls, KEY, j.doc); location.reload() }],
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

  Storage.prototype.setItem = function (k, v) {
    set.call(this, k, v)
    if (this === ls && k === KEY) { v = String(v); pending = v === last ? null : v; if (pending != null) later() }
  }
  addEventListener('pagehide', () => { if (pending != null && !held) { clearTimeout(timer); push() } })
  addEventListener('beforeunload', e => { if (pending != null || busy) e.preventDefault() })
  if (pending != null) later()
})()
