<script setup lang="ts">
const route = useRoute()
const canonicalUrl = computed(() => new URL(route.path, 'https://pyco.ai').href)

useHead(() => ({
  link: [{ rel: 'canonical', href: canonicalUrl.value }],
  meta: [{ property: 'og:url', content: canonicalUrl.value }],
}))
// Signed-in visitors see Dashboard where everyone else sees Sign in. The sign-in cookie is readable by the page, so this
// is set before the header paints, and again when the browser restores the page from its back and forward cache.
useHead({
  script: [{
    innerHTML: "(function(){var f=function(){document.documentElement.classList.toggle('signed-in',/(^|; )nf_(jwt|refresh)=/.test(document.cookie))};f();addEventListener('pageshow',f)})()",
    tagPosition: 'head',
  }],
})

const nav = [
  { label: 'About', href: '/about' },
  { label: 'Contact', href: '/contact' },
  { label: 'Privacy', href: '/privacy' },
]
</script>

<template>
  <div class="page">
    <header class="site-header column" data-clear>
      <NuxtLink to="/" class="shrink-0">
        <img src="/pyco-symbol-blue.svg" alt="pyco home" width="38" height="44" class="site-symbol">
      </NuxtLink>
      <nav class="site-nav" aria-label="Primary">
        <NuxtLink v-for="l in nav" :key="l.href" :to="l.href">{{ l.label }}</NuxtLink>
      </nav>
      <a href="/sign-in" class="site-signin site-out">Sign in</a>
      <a href="/dashboard/" class="site-signin site-in">Dashboard</a>
    </header>

    <slot />
  </div>
</template>
