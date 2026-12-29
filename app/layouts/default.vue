<script setup lang="ts">
const route = useRoute()
const canonicalUrl = computed(() => new URL(route.path, 'https://pyco.ai').href)

useHead(() => ({
  link: [{ rel: 'canonical', href: canonicalUrl.value }],
  meta: [{ property: 'og:url', content: canonicalUrl.value }],
}))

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
      <NuxtLink to="/sign-in" class="site-signin">Sign in</NuxtLink>
    </header>

    <slot />
  </div>
</template>
