<script setup lang="ts">
import { ref, watch } from 'vue'

const props = defineProps<{
  value: number
  testid?: string
  ariaLabel?: string
  step?: number
}>()
const emit = defineEmits<{ update: [value: number] }>()

const inputEl = ref<HTMLInputElement>()
const text = ref(String(props.value))

watch(() => props.value, next => {
  if (document.activeElement !== inputEl.value) text.value = String(next)
})

function onInput(event: Event) {
  const raw = (event.target as HTMLInputElement).value
  text.value = raw
  if (raw.trim() === '') return
  const number = Number(raw)
  if (Number.isFinite(number)) emit('update', number)
}

function onBlur() {
  text.value = String(props.value)
}
</script>

<template>
  <input
    ref="inputEl"
    :data-testid="testid"
    :aria-label="ariaLabel"
    :value="text"
    type="number"
    inputmode="decimal"
    :step="step ?? 1"
    @input="onInput"
    @blur="onBlur"
  />
</template>
