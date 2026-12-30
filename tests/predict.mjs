// Checks /api/predict's logic (netlify/lib/predict.ts). Run: node --experimental-strip-types tests/predict.mjs [service-url service-key]
// With a running Courte service (courte_dev service/), it also sends a real model file through it.
import fs from 'node:fs'
import { handle, MAX_FILE } from '../netlify/lib/predict.ts'
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FAIL  ') + m); if (!c) process.exitCode = 1 }
const kept = new Map(), files = { async set(k, v, o) { kept.set(k, { v, o }) } }
const U = { id: 'u1', email: 'a@b.c' }, yes = () => true, env = { url: 'http://svc', key: 'k' }
const req = (body, q = 'gpu=H100', method = 'POST') => new Request('http://x/api/predict?' + q, { method, body })
const seen = []
const fake = async (url, o) => { seen.push({ url: String(url), key: o.headers['x-pyco-key'] }); return Response.json({ total_us: 12.5, partial: false }) }
const run = (r, u = U, e = env, f = fake, t) => handle(r, u, yes, files, e, f, t)
const small = new Uint8Array([8, 1, 2, 3])
ok((await run(req(small), null)).status === 401, 'signed out: 401')
ok((await handle(req(small), U, () => false, files, env, fake)).status === 403, 'no access: 403')
ok((await run(req(small), U, {})).status === 503, 'service not configured: 503')
ok((await run(req(small, ''))).status === 400, 'no GPU: 400')
ok((await run(req(new Uint8Array(MAX_FILE + 1)))).status === 413, 'too large: 413, before anything is sent')
const r = await run(req(small, 'gpu=RTX%205060&dims=seq%3D512&name=a.onnx'))
const j = await r.json()
ok(r.status === 200 && j.total_us === 12.5 && /^[0-9a-f]{64}$/.test(j.file), 'prediction passed through, with the file id')
ok(seen.at(-1).key === 'k' && seen.at(-1).url === 'http://svc/predict?gpu=RTX+5060&dims=seq%3D512', 'sent to the service with the key, GPU and sizes')
ok(kept.has(`u1/${j.file}.onnx`) && kept.get(`u1/${j.file}.onnx`).o.metadata.name === 'a.onnx', 'file kept under the account')
ok((await run(req(small), U, env, () => new Promise((_, no) => setTimeout(() => no(new Error('t')), 50)))).status === 503, 'service asleep: 503 "try again in a minute"')
ok((await run(req(small), U, env, async () => Response.json({ detail: 'the model has open dimensions [\'seq\']' }, { status: 422 })).then(r => r.json())).error.includes('seq'), 'service\'s explanation reaches the page')
ok((await run(req(small), U, env, async () => new Response('', { status: 401 }))).status === 502, 'wrong key: 502, without saying the key')
const [url, key] = process.argv.slice(2)
if (url) {
  const f = fs.readFileSync('/tmp/run/out/models/d768-L6-h3072-H12kv4.onnx')
  const live = await (await handle(req(f, 'gpu=RTX%205060'), U, yes, files, { url, key }, fetch, 60000)).json()
  ok(Math.abs(live.total_us - 3384.0159) < 0.01, `real service: ${live.gpu}, ${(live.total_us / 1000).toFixed(3)} ms (step 2 saved 3.384 ms for its covered part)`)
}
