<script setup lang="ts">
const description = 'Contact Seth Rothbaum and Ethan Brown at Pyco.'

useSeoMeta({
  title: 'Contact',
  description,
  ogTitle: 'Contact',
  ogDescription: description,
})

const people = [
  { name: 'Seth Rothbaum', email: 'seth@pyco.ai' },
  { name: 'Ethan Brown', email: 'ethan@pyco.ai' },
]
</script>

<template>
  <main>
    <StrokeField scene="narrowing" />

    <div class="column prose-column no-lane">
      <h1 class="title">Contact</h1>
    </div>

    <template v-for="p in people" :key="p.email">
      <div class="lane" data-lane />
      <div class="column person">
        <h2>{{ p.name }}</h2>
        <a :href="`mailto:${p.email}`">{{ p.email }}</a>
      </div>
    </template>
  </main>
</template>
