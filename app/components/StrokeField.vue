<script setup lang="ts">
import { mountStrokeField, type StrokeScene } from '~/utils/strokeField'

const props = defineProps<{ scene: StrokeScene }>()

const canvas = ref<HTMLCanvasElement | null>(null)
let dispose: (() => void) | undefined

onMounted(() => {
  if (canvas.value) dispose = mountStrokeField(canvas.value, props.scene)
})
onBeforeUnmount(() => dispose?.())
</script>

<template>
  <canvas ref="canvas" class="stroke-field" aria-hidden="true" />
</template>
