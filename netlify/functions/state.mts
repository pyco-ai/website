import { getStore } from '@netlify/blobs'
import { getUser } from '@netlify/identity'
import { allowed } from '../lib/access.ts'
import { handle, storeName, type Store } from '../lib/workspace.ts'

// The dashboard's saved projects and settings, per account (see netlify/lib/workspace.ts)
export default async (req: Request, context: { deploy?: { context?: string } }) => {
  const store = getStore({ name: storeName(context.deploy?.context), consistency: 'strong' }) as unknown as Store
  return handle(req, await getUser(), allowed, store)
}

export const config = { path: '/api/state' }
