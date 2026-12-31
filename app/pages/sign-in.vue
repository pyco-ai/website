<script setup lang="ts">
import {
  AuthError, MissingIdentityError, acceptInvite, getUser, login, logout,
  requestPasswordRecovery, signup, updateUser,
} from '@netlify/identity'

definePageMeta({ layout: false })
useSeoMeta({
  title: 'Sign in',
  description: 'Sign in to the Pyco dashboard.',
  robots: 'noindex',
})
// Keep the address hash from the moment the page starts loading: the router can drop it for a moment while it settles
// Someone already signed in goes straight to the dashboard, before this page paints. The dashboard sends people whose
// sign-in has lapsed here with #in, which always shows the form, so the two pages can't send each other back and forth.
useHead({ script: [{ innerHTML: "window.__hash=location.hash;if(!location.hash&&/(^|; )nf_(jwt|refresh)=/.test(document.cookie))location.replace('/dashboard/')", tagPosition: 'head' }] })

type Mode = 'in' | 'up' | 'forgot' | 'sent' | 'check' | 'reset' | 'invite' | 'out' | 'expired' | 'wait' | 'joined'

const DASH = '/dashboard/'
const mode = ref<Mode>('in')
const name = ref('')
const email = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)
const ready = ref(false)
let inviteToken = ''

const heading = computed(() => ({
  in: 'Sign in to Pyco',
  up: 'Create your account',
  forgot: 'Reset your password',
  sent: 'Check your inbox',
  check: 'Check your inbox',
  reset: 'Choose a new password',
  invite: 'Choose a password',
  out: 'You are signed out',
  expired: 'That link has expired',
  wait: 'The dashboard is not open yet',
  joined: 'You are on the waitlist',
}[mode.value]))

function go(m: Mode) {
  error.value = ''
  password.value = ''
  mode.value = m
}

// The waitlist is kept on our side, one entry per email; the account also notes the date
async function joinWaitlist() {
  const r = await fetch('/api/waitlist', { method: 'POST' })
  if (!r.ok) throw new Error('waitlist')
  await updateUser({ data: { waitlist: new Date().toISOString() } }).catch(() => {})
}

async function signOut() {
  try { await logout() }
  catch { /* cookies are cleared even when the call fails */ }
  document.documentElement.classList.remove('signed-in')
  go('out')
}

function next() {
  window.location.replace(DASH)
}

function say(e: unknown) {
  if (e instanceof MissingIdentityError) return 'Sign in is not available yet. Please try again later.'
  if (e instanceof AuthError) {
    if (e.status === 429) return 'Too many emails were sent to this address. Wait 15 minutes, then check your inbox.'
    const m = e.message.toLowerCase()
    if (m.includes('not confirmed') || m.includes('confirm')) return 'Confirm your email first. The link is in the email we sent you.'
    if (m.includes('invalid') && (m.includes('password') || m.includes('grant') || m.includes('credentials')))
      return 'That email and password do not match.'
    if (m.includes('already') || m.includes('registered')) return 'An account with this email already exists. Sign in instead.'
    if (m.includes('signup') && m.includes('disabled')) return 'New accounts are by invitation only right now.'
    if (m.includes('password')) return e.message
  }
  return 'Something went wrong. Please try again.'
}

async function submit() {
  error.value = ''
  const e = email.value.trim()
  if (['in', 'up', 'forgot'].includes(mode.value) && !/^\S+@\S+\.\S+$/.test(e)) {
    error.value = 'Enter your email address.'
    return
  }
  if (['in', 'up', 'reset', 'invite'].includes(mode.value) && password.value.length < (mode.value === 'in' ? 1 : 8)) {
    error.value = mode.value === 'in' ? 'Enter your password.' : 'Use at least 8 characters.'
    return
  }
  busy.value = true
  try {
    if (mode.value === 'in') {
      await login(e, password.value)
      next()
    }
    else if (mode.value === 'up') {
      const u = await signup(e, password.value, name.value.trim() ? { full_name: name.value.trim() } : undefined)
      if (u?.confirmedAt) {
        // Accounts that need no email confirmation can sign straight in
        await login(e, password.value)
        next()
      }
      else go('check')
    }
    else if (mode.value === 'forgot') {
      await requestPasswordRecovery(e)
      go('sent')
    }
    else if (mode.value === 'reset') {
      await updateUser({ password: password.value })
      next()
    }
    else if (mode.value === 'invite') {
      await acceptInvite(inviteToken, password.value)
      next()
    }
    else if (mode.value === 'wait') {
      await joinWaitlist()
      go('joined')
    }
  }
  catch (err) {
    error.value = say(err)
  }
  finally {
    busy.value = false
  }
}

// The mode rides in the address hash (#up, #reset, #out, #expired, #invite=<token>), which survives the page loading
async function init() {
  const w = window as unknown as { __hash?: string }
  const h = (w.__hash ?? window.location.hash).slice(1)
  w.__hash = ''
  if (h === 'out') {
    try { await logout() }
    catch { /* cookies are cleared even when the call fails */ }
    mode.value = 'out'
  }
  else if (h === 'reset' || h === 'expired' || h === 'up') mode.value = h
  else if (h === 'wait') {
    // The dashboard sends signed-in accounts without access here
    try {
      const u = await getUser()
      if (u) {
        email.value = u.email || ''
        const me = await fetch('/api/waitlist?me', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null)
        // Let in since they joined: go straight to the dashboard
        if (me?.allowed) return next()
        const joined = !!(me?.joined || u.userMetadata?.waitlist)
        // Joined before the list was kept on our side: copy them over so nobody is lost
        if (joined && me && !me.joined) await joinWaitlist().catch(() => {})
        mode.value = joined ? 'joined' : 'wait'
      }
    }
    catch { /* fall through to the sign-in form */ }
  }
  else if (h.startsWith('invite=')) {
    inviteToken = decodeURIComponent(h.slice(7))
    mode.value = inviteToken ? 'invite' : 'expired'
  }
  else if (h !== 'in') {
    try {
      if (await getUser()) return next()
    }
    catch { /* not configured yet: show the form, which explains */ }
  }
  if (h) history.replaceState(null, '', '/sign-in')
  ready.value = true
}

onMounted(init)
</script>

<template>
  <div class="auth">
    <div class="auth-side">
      <NuxtLink to="/" class="auth-home" aria-label="Back to pyco.ai">
        <img src="/pyco-symbol-blue.svg" alt="" width="26" height="30">
        <span>pyco</span>
      </NuxtLink>

      <form class="auth-form" novalidate :aria-busy="busy" @submit.prevent="submit">
        <h1>{{ heading }}</h1>

        <template v-if="mode === 'in' || mode === 'up'">
          <template v-if="mode === 'up'">
            <label for="nm">Name <span class="soft">(optional)</span></label>
            <input id="nm" v-model="name" class="field" autocomplete="name">
          </template>
          <label for="em">Work email</label>
          <input id="em" v-model="email" class="field" type="email" autocomplete="email" placeholder="you@company.com">
          <div class="label-row">
            <label for="pw">Password</label>
            <button v-if="mode === 'in'" type="button" class="link" @click="go('forgot')">Forgot password?</button>
          </div>
          <input id="pw" v-model="password" class="field" type="password" :autocomplete="mode === 'in' ? 'current-password' : 'new-password'">
          <p v-if="mode === 'up'" class="soft hint">At least 8 characters.</p>
          <p class="error" role="alert">{{ error }}</p>
          <button class="primary" :disabled="busy || !ready">{{ mode === 'in' ? 'Sign in' : 'Create account' }}</button>
          <p class="soft switch">
            <template v-if="mode === 'in'">New to Pyco? <button type="button" class="link" @click="go('up')">Create an account</button></template>
            <template v-else>Already have an account? <button type="button" class="link" @click="go('in')">Sign in</button></template>
          </p>
          <p v-if="mode === 'up'" class="soft fine">
            By creating an account you agree to how we handle your information in our
            <NuxtLink to="/privacy" class="link">privacy policy</NuxtLink>.
          </p>
        </template>

        <template v-else-if="mode === 'forgot'">
          <p class="soft lead">Enter the email you signed up with and we will send you a link to choose a new password.</p>
          <label for="em">Work email</label>
          <input id="em" v-model="email" class="field" type="email" autocomplete="email" placeholder="you@company.com">
          <p class="error" role="alert">{{ error }}</p>
          <button class="primary" :disabled="busy">Send reset link</button>
          <p class="soft switch"><button type="button" class="link" @click="go('in')">Back to sign in</button></p>
        </template>

        <template v-else-if="mode === 'reset' || mode === 'invite'">
          <label for="pw">New password</label>
          <input id="pw" v-model="password" class="field" type="password" autocomplete="new-password">
          <p class="soft hint">At least 8 characters.</p>
          <p class="error" role="alert">{{ error }}</p>
          <button class="primary" :disabled="busy">Save and continue</button>
        </template>

        <template v-else-if="mode === 'wait' || mode === 'joined'">
          <p class="soft lead">
            <template v-if="mode === 'wait'">You are signed in as {{ email }}. We are opening the Pyco dashboard to a small group of teams first. Join the waitlist and we will email you when your access is ready.</template>
            <template v-else>We will email {{ email }} when your access to the Pyco dashboard is ready.</template>
          </p>
          <p class="error" role="alert">{{ error }}</p>
          <button v-if="mode === 'wait'" class="primary" :disabled="busy">Join the waitlist</button>
          <p class="soft switch"><button type="button" class="link" @click="signOut">Sign out</button></p>
        </template>

        <template v-else>
          <p class="soft lead">
            <template v-if="mode === 'check'">We sent a confirmation link to {{ email.trim() }}. Open it to finish creating your account. It can take a minute to arrive.</template>
            <template v-else-if="mode === 'sent'">If an account exists for {{ email.trim() }}, a link to choose a new password is on its way.</template>
            <template v-else-if="mode === 'expired'">Links in our emails work once and expire after a while. Sign in, or ask for a new link.</template>
            <template v-else>Thanks for using Pyco.</template>
          </p>
          <button type="button" class="primary" @click="go('in')">Back to sign in</button>
        </template>
      </form>
    </div>

    <div class="auth-art">
      <StrokeField scene="home" />
      <p data-clear>Models shaped for your hardware.</p>
    </div>
  </div>
</template>

<style scoped>
@font-face {
  font-family: "Geist";
  src: url("/fonts/Geist-Variable.woff2") format("woff2");
  font-weight: 100 900;
  font-display: swap;
}

.auth {
  --ink: #171a21;
  --soft: #5f6673;
  --line: #e5e7ec;
  --blue: #4d6bf0;
  --red: #bf3420;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  min-height: 100svh;
  background: #fff;
  color: var(--ink);
  font: 400 14px/20px "Geist", system-ui, sans-serif;
}

.auth-side {
  display: flex;
  flex-direction: column;
  padding: 32px 40px;
}

.auth-home {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  align-self: flex-start;
  min-height: 44px;
  font: 400 19px/1 "Geist Mono", ui-monospace, monospace;
  font-style: italic;
  letter-spacing: -0.02em;
}

.auth-form {
  width: 100%;
  max-width: 340px;
  margin: auto;
  padding-block: 32px;
}

h1 {
  margin-bottom: 28px;
  font: 400 30px/36px "Geist Mono", ui-monospace, monospace;
  letter-spacing: -0.02em;
}

label {
  display: block;
  margin-bottom: 6px;
  font-weight: 500;
}

.label-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

.field {
  width: 100%;
  height: 40px;
  margin-bottom: 16px;
  padding: 0 12px;
  border: 0;
  border-bottom: 2px solid #c9d3fb;
  border-radius: 0;
  background: #f5f7ff;
  font: inherit;
  font-size: 15px;
}

.field:focus {
  border-bottom-color: var(--blue);
  outline: 0;
}

.hint {
  margin-top: -10px;
  margin-bottom: 8px;
  font-size: 13px;
}

.error {
  min-height: 20px;
  margin: -4px 0 8px;
  color: var(--red);
}

.primary {
  width: 100%;
  height: 42px;
  border-radius: 0;
  background: var(--blue);
  color: #fff;
  font-weight: 500;
  cursor: pointer;
}

.primary:hover {
  background: #3d59d6;
}

.primary:disabled {
  opacity: 0.6;
  cursor: default;
}

.soft {
  color: var(--soft);
}

.lead {
  margin: -8px 0 24px;
}

.switch {
  margin-top: 18px;
}

.fine {
  margin-top: 10px;
  font-size: 13px;
}

.link {
  color: var(--blue);
  font-weight: 500;
  cursor: pointer;
}

.link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.auth-art {
  position: relative;
  overflow: hidden;
  border-left: 1px solid var(--line);
}

.auth-art p {
  position: absolute;
  top: 50%;
  left: 40px;
  max-width: 14ch;
  margin-top: 24px;
  font: 400 clamp(28px, 2.8vw, 44px)/1.14 "Geist Mono", ui-monospace, monospace;
  letter-spacing: -0.035em;
  color: #000;
}

@media (max-width: 760px) {
  .auth {
    grid-template-columns: minmax(0, 1fr);
  }

  .auth-art {
    display: none;
  }

  .auth-side {
    padding: 20px;
  }

  .auth-form {
    margin: 12vh auto auto;
  }
}
</style>
