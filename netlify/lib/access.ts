// Who can open the Pyco dashboard. Change this file in a pull request to let people in: add an email to `emails`,
// add a company domain to `domains`, or set `everyone` to true to open the dashboard to every signed-in account.
// Accounts given the admin role in Netlify Identity always get in.
export const ACCESS = {
  everyone: false,
  emails: ['ethan@pyco.ai', 'seth@pyco.ai'],
  domains: [] as string[],
}

// The founders, who can also see the waitlist
export const ADMINS = ['ethan@pyco.ai', 'seth@pyco.ai']

type Who = { email?: string, role?: string, roles?: string[] } | null | undefined

const mail = (u: Who) => (u?.email || '').trim().toLowerCase()

export function isAdmin(u: Who): boolean {
  return !!u && (ADMINS.includes(mail(u)) || u.role === 'admin' || (u.roles || []).includes('admin'))
}

export function allowed(u: Who): boolean {
  if (!u) return false
  const e = mail(u)
  return isAdmin(u) || ACCESS.everyone || ACCESS.emails.includes(e) || ACCESS.domains.some(d => e.endsWith('@' + d.toLowerCase()))
}
