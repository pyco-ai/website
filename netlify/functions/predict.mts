import { getStore } from '@netlify/blobs'
import { getUser } from '@netlify/identity'
import { allowed } from '../lib/access.ts'
import { handle, type FileStore } from '../lib/predict.ts'

// An uploaded model file in, Courte's predicted times out (see netlify/lib/predict.ts)
export default async (req: Request, context: { deploy?: { context?: string } }) => {
  const prod = !context.deploy?.context || context.deploy.context === 'production'
  const files = getStore({ name: prod ? 'model-files' : 'model-files-preview', consistency: 'strong' }) as unknown as FileStore
  return handle(req, await getUser(), allowed, files,
    { url: process.env.COURTE_SERVICE_URL, key: process.env.COURTE_SERVICE_KEY })
}

export const config = { path: '/api/predict' }
