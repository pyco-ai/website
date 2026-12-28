<script setup lang="ts">
const description = 'Pyco was founded to make searching for model architectures practical, so they can be found for the hardware they run on.'

useSeoMeta({
  title: 'About',
  description,
  ogTitle: 'About',
  ogDescription: description,
})
</script>

<template>
  <main>
    <StrokeField scene="narrowing" />
    <div class="lane" data-lane />

    <div class="column prose-column">
      <h1 class="title">About</h1>

      <p>
        Neural networks still contain many hand-designed choices, from the overall
        architecture down to individual operations. The best choices depend on the
        hardware the model will run on, and searching broadly across them is
        prohibitively expensive.
      </p>

      <p>
        Pyco was founded to make that search practical, so that architectures can be
        found for the hardware they run on instead of designed by hand.
      </p>

      <p>
        Pyco was started by <a href="https://srothbaum.github.io">Seth Rothbaum</a>
        (University of Pennsylvania) and Ethan Brown (University of Michigan).
      </p>

      <p>
        Reach out at <a href="mailto:seth@pyco.ai">seth@pyco.ai</a>
        or <a href="mailto:ethan@pyco.ai">ethan@pyco.ai</a>.
      </p>
    </div>
  </main>
</template>
