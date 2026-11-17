<script setup lang="ts">
const description = 'Pyco develops systems that discover and optimize neural network architectures for real hardware.'

useSeoMeta({
  title: 'Pyco',
  description,
  ogTitle: 'Pyco',
  ogDescription: description,
})

const work = [
  { name: 'courte', does: 'Architecture latency prediction', status: 'Pre-release' },
  { name: 'sen', does: 'Autonomous neural architecture discovery', status: 'Pre-release' },
] as const
</script>

<template>
  <div>
    <div class="mb-12">
      <p class="text-lg">MODELS SHAPED FOR YOUR HARDWARE.</p>
    </div>

    <p class="mb-12 max-w-prose leading-relaxed opacity-80">
      We develop systems that discover and optimize neural network architectures for
      real hardware, combining automated experimentation with hardware performance
      prediction.
    </p>

    <dl class="space-y-4 sm:grid sm:grid-cols-[minmax(0,auto)_auto_auto] sm:justify-start sm:gap-x-6 sm:gap-y-1 sm:space-y-0">
      <div v-for="item in work" :key="item.name" class="grid sm:contents">
        <dt class="italic">{{ item.name }}</dt>
        <dd>{{ item.does }}</dd>
        <dd class="opacity-60">{{ item.status }}</dd>
      </div>
    </dl>
  </div>
</template>
