<script setup lang="ts">
import {onMounted, onUnmounted} from 'vue'

defineProps<{
  path: string
  loading: boolean
  error: string | null
  content: string | null
}>()

const emit = defineEmits<{
  close: []
  copy: []
}>()

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    emit('close')
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div class="overlay" @click.self="emit('close')">
    <div class="window" role="dialog" aria-modal="true">
      <header class="top">
        <span class="path" :title="path">{{ path }}</span>
        <div class="actions">
          <button
            v-if="content"
            type="button"
            class="action"
            @click="emit('copy')"
          >
            Copier
          </button>
          <button type="button" class="action" @click="emit('close')">Fermer</button>
        </div>
      </header>
      <p v-if="loading" class="status">Chargement…</p>
      <p v-else-if="error" class="status error">{{ error }}</p>
      <pre v-else class="content">{{ content }}</pre>
    </div>
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 40;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(8, 6, 13, 0.45);
}

.window {
  flex-direction: column;
  width: min(960px, 100%);
  max-height: min(80vh, 720px);
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  box-shadow: var(--shadow);
}

.top {
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--border);
  background: var(--code-bg);
}

.path {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-h);
  font-size: 13px;
}

.actions {
  flex-shrink: 0;
  gap: 8px;
}

.action {
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg);
  color: var(--text-h);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.action:hover {
  border-color: var(--accent-border);
  background: var(--accent-bg);
}

.status {
  margin: 0;
  padding: 16px;
}

.error {
  color: #c0392b;
}

.content {
  flex: 1;
  min-height: 0;
  margin: 0;
  padding: 12px 14px;
  overflow: auto;
  background: var(--code-bg);
  color: var(--text-h);
  font-family: var(--mono);
  font-size: 12px;
  line-height: 1.45;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
