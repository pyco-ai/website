<script setup lang="ts">
const description = 'Pyco finds model architectures that run fast on the hardware you already have.'

useSeoMeta({
  title: 'Pyco',
  description,
  ogTitle: 'Pyco',
  ogDescription: description,
})
</script>

<template>
  <main class="home">
    <StrokeField scene="home" />

    <div class="home-copy column" data-clear>
      <h1 class="title">Models shaped for your hardware.</h1>

      <p>
        We find model architectures that run fast on the hardware you already have,
        by predicting how fast a design will run before anyone builds it.
      </p>

      <p>
        <em>courte</em>: architecture latency prediction,
        <span class="whitespace-nowrap">pre-release</span>
      </p>
    </div>
  </main>
</template>
