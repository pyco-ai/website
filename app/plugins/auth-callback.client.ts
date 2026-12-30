import { handleAuthCallback } from '@netlify/identity'

// Links in sign-in emails land on the site with a token in the address. Finish them here, on any page.
export default defineNuxtPlugin(async () => {
  if (!/(confirmation|recovery|invite|email_change)_token=|access_token=/.test(window.location.hash)) return
  try {
    const r = await handleAuthCallback()
    if (!r) return
    if (r.type === 'recovery') window.location.replace('/sign-in#reset')
    else if (r.type === 'invite' && r.token) window.location.replace(`/sign-in#invite=${encodeURIComponent(r.token)}`)
    else window.location.replace('/dashboard/')
  }
  catch {
    window.location.replace('/sign-in#expired')
  }
})
