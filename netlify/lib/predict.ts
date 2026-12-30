// Predicted times for an uploaded model file. The file is kept for the account (so it can be predicted again for
// other GPUs or a newer Courte), then its graph is sent to the Courte service with the shared key. Only this API
// knows the service's address and key (Netlify environment variables COURTE_SERVICE_URL and COURTE_SERVICE_KEY).

export const MAX_FILE = 4_500_000          // Netlify functions take about 4.5 MB of binary per request

type Who = { id?: string, email?: string, role?: string, roles?: string[] } | null | undefined
export type FileStore = { set: (key: string, value: ArrayBuffer, o?: { metadata?: Record<string, unknown> }) => Promise<unknown> }
type Env = { url?: string, key?: string }

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } })

async function sha256(buf: ArrayBuffer) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', buf))
  return [...h].map(b => b.toString(16).padStart(2, '0')).join('')
}

// POST /api/predict?gpu=RTX%205060&dims=seq=512 with the .onnx file as the body
export async function handle(req: Request, user: Who, allowed: (u: Who) => boolean, files: FileStore, env: Env,
  fetcher: typeof fetch = fetch, timeoutMs = 25_000): Promise<Response> {
  if (!user?.id) return json({ error: 'Sign in first.' }, 401)
  if (!allowed(user)) return json({ error: 'Not allowed.' }, 403)
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)
  if (!env.url || !env.key) return json({ error: 'Predictions are not set up yet.' }, 503)
  const q = new URL(req.url).searchParams
  const gpu = q.get('gpu') || ''
  if (!gpu) return json({ error: 'Choose a GPU.' }, 400)
  const body = await req.arrayBuffer()
  if (!body.byteLength) return json({ error: 'Send the .onnx file.' }, 400)
  if (body.byteLength > MAX_FILE)
    return json({ error: 'This file is too large. Save the model without its weights and upload only the .onnx file.' }, 413)

  const hash = await sha256(body)
  await files.set(`${user.id}/${hash}.onnx`, body, { metadata: { name: q.get('name') || '', bytes: body.byteLength, at: new Date().toISOString() } })

  const target = new URL('/predict', env.url)
  target.searchParams.set('gpu', gpu)
  if (q.get('dims')) target.searchParams.set('dims', q.get('dims')!)
  let r: Response
  try {
    r = await fetcher(target, { method: 'POST', body, headers: { 'x-pyco-key': env.key, 'content-type': 'application/octet-stream' },
      signal: AbortSignal.timeout(timeoutMs) })
  }
  catch {
    // The free service sleeps when idle and takes about a minute to wake
    return json({ error: 'Predictions are starting up. Try again in a minute.', file: hash }, 503)
  }
  const out = await r.json().catch(() => ({})) as Record<string, unknown>
  if (r.status === 401) return json({ error: 'Predictions are not set up correctly.' }, 502)
  if (!r.ok) return json({ error: String(out.detail || 'This file could not be predicted.'), file: hash }, r.status === 413 ? 413 : 422)
  return json({ ...out, file: hash })
}
