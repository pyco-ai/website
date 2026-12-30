<script setup lang="ts">
useSeoMeta({ title: 'Waitlist', robots: 'noindex' })

type Entry = { email: string, name: string, joined: string, hasAccess: boolean }
const state = ref<'loading' | 'out' | 'denied' | 'error' | 'ok'>('loading')
const entries = ref<Entry[]>([])

const day = (s: string) => new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

onMounted(async () => {
  try {
    const r = await fetch('/api/waitlist', { cache: 'no-store' })
    if (r.status === 401) state.value = 'out'
    else if (r.status === 403) state.value = 'denied'
    else if (!r.ok) state.value = 'error'
    else {
      entries.value = (await r.json()).entries
      state.value = 'ok'
    }
  }
  catch { state.value = 'error' }
})

function csv() {
  const q = (v: string) => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
  const rows = [['email', 'name', 'joined', 'has_access'], ...entries.value.map(e => [e.email, e.name, e.joined, e.hasAccess ? 'yes' : 'no'])]
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' }))
  a.download = 'pyco-waitlist.csv'
  a.click()
}
</script>

<template>
  <main class="waitlist">
    <div class="column prose-column">
      <h1 class="title">Waitlist</h1>
      <p v-if="state === 'loading'" class="muted">Loading…</p>
      <p v-else-if="state === 'out'" class="muted">
        <a href="/sign-in">Sign in</a> to see the waitlist.
      </p>
      <p v-else-if="state === 'denied'" class="muted">Only the Pyco team can see this page.</p>
      <p v-else-if="state === 'error'" class="muted">The waitlist could not be loaded. Please try again later.</p>
      <template v-else>
        <p class="muted">
          {{ entries.length === 1 ? '1 person' : `${entries.length} people` }} on the list, oldest first.
          Everyone here keeps their account, so letting them in later is a change to who has access, not a new sign-up.
        </p>
        <table v-if="entries.length" class="wl">
          <thead><tr><th>Email</th><th>Name</th><th>Joined</th><th>Access</th></tr></thead>
          <tbody>
            <tr v-for="e in entries" :key="e.email">
              <td>{{ e.email }}</td><td>{{ e.name }}</td><td>{{ day(e.joined) }}</td><td>{{ e.hasAccess ? 'Yes' : 'Waiting' }}</td>
            </tr>
          </tbody>
        </table>
        <button v-if="entries.length" type="button" class="dl" @click="csv">Download CSV</button>
      </template>
    </div>
  </main>
</template>

<style scoped>
.waitlist { padding-bottom: 96px; }
.wl { width: 100%; margin-top: 32px; border-collapse: collapse; font-size: 15px; }
.wl th { text-align: left; font-weight: 500; color: var(--muted, #6b7080); padding: 8px 12px 8px 0; border-bottom: 1px solid #dfe2e8; }
.wl td { padding: 10px 12px 10px 0; border-bottom: 1px solid #eef0f3; overflow-wrap: anywhere; }
@media (max-width: 600px) {
  .wl { font-size: 14px; }
  .wl th:nth-child(2), .wl td:nth-child(2) { display: none; }
}
.wl td:not(:first-child) { white-space: nowrap; }
.dl { margin-top: 24px; font: inherit; color: #4d6bf0; background: none; border: 0; padding: 0; cursor: pointer; }
.dl:hover { text-decoration: underline; text-underline-offset: 5px; }
</style>
