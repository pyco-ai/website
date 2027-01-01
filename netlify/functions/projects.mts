import { getStore } from '@netlify/blobs'
import { getUser } from '@netlify/identity'
import { allowed } from '../lib/access.ts'
import { handle } from '../lib/share.ts'
import { storeName, type Store } from '../lib/workspace.ts'

// Shared projects: who can open and change them is checked on every request (see netlify/lib/share.ts)
export default async (req: Request, context: { deploy?: { context?: string } }) => {
  const store = getStore({ name: storeName(context.deploy?.context), consistency: 'strong' }) as unknown as Store
  return handle(req, await getUser(), allowed, store)
}

export const config = { path: ['/api/projects', '/api/projects/*'] }
