<template>
  <Modal :open="open" @close="emit('close')">
    <template #title>
      <h3 class="text-lg font-semibold">Save Preset</h3>
    </template>

    <form class="space-y-4" @submit.prevent="onSubmit">
      <label class="block space-y-1">
        <span class="block text-xs uppercase tracking-wide text-slate-400">Preset name</span>
        <input
          ref="nameInput"
          v-model="name"
          type="text"
          required
          class="w-full bg-slate-800 border border-white/10 rounded px-3 py-2"
        />
      </label>

      <div class="flex justify-end gap-2">
        <button type="button" class="px-3 py-2 rounded border border-white/10 hover:bg-white/5" @click="emit('close')">Cancel</button>
        <button
          type="submit"
          :disabled="!name.trim()"
          class="px-3 py-2 rounded border border-brand-500/40 hover:bg-brand-500/10 disabled:opacity-50"
        >
          Save preset
        </button>
      </div>
    </form>
  </Modal>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import Modal from '@/components/Modal.vue'

const props = defineProps<{
  open: boolean
  initialName: string
}>()

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'save', name: string): void
}>()

const name = ref('')
const nameInput = ref<HTMLInputElement | null>(null)

watch(() => props.open, (open) => {
  if (!open) return
  name.value = props.initialName
  nameInput.value?.focus()
  nameInput.value?.select()
}, { flush: 'post' })

function onSubmit() {
  const trimmedName = name.value.trim()
  if (trimmedName) emit('save', trimmedName)
}
</script>
