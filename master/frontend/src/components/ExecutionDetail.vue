<script setup lang="ts">
import {computed, onMounted, onUnmounted} from 'vue'
import type {Execution} from '../api/executions'
import {
  formatActiveDuration,
  formatSupervisionDate,
  parseSupervision,
} from '../utils/supervision'

const props = defineProps<{
  execution: Execution
}>()

const emit = defineEmits<{
  close: []
}>()

const parsed = computed(() => parseSupervision(props.execution.supervision))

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
    <div class="window" role="dialog" aria-modal="true" aria-labelledby="execution-detail-title">
      <header class="top">
        <h2 id="execution-detail-title" class="title">Détail de l'exécution</h2>
        <button type="button" class="action" @click="emit('close')">Fermer</button>
      </header>
      <div class="body">
        <p>Début : {{ formatSupervisionDate(parsed.startAt) }}</p>
        <p>Actif pendant : {{ formatActiveDuration(parsed.activeDurationMs) }}</p>
        <p :class="{issue: !parsed.stopAt}">
          Fin Programme : {{ formatSupervisionDate(parsed.stopAt) }}, Message : {{ parsed.stopMessage || '—' }}
        </p>
        <p :class="{issue: !parsed.endAt || (parsed.endCode != null && parsed.endCode !== '0')}">
          Fin Script : {{ formatSupervisionDate(parsed.endAt) }}, Code : {{ parsed.endCode || '—' }}
        </p>
        <ul v-if="parsed.errors.length" class="errors" aria-live="polite">
          <li v-for="error in parsed.errors" :key="error">{{ error }}</li>
        </ul>
      </div>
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
  width: min(560px, 100%);
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  box-shadow: var(--shadow);
}

.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--border);
  background: var(--code-bg);
}

.title {
  margin: 0;
  font-size: 16px;
  line-height: 1.3;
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

.body {
  flex-direction: column;
  gap: 10px;
  padding: 16px 18px 18px;
  color: var(--text-h);
}

.body p {
  margin: 0;
}

.issue {
  color: #c0392b;
}

.errors {
  margin: 8px 0 0;
  padding: 10px 12px 10px 28px;
  border: 1px solid #c0392b;
  border-radius: 8px;
  background: rgba(192, 57, 43, 0.08);
  color: #c0392b;
}

.errors li + li {
  margin-top: 4px;
}
</style>
