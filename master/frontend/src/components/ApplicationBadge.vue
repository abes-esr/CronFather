<script setup lang="ts">
import {computed} from 'vue'
import type {RouteLocationRaw} from 'vue-router'
import {getContrastTextColor} from '../utils/color'

const props = defineProps<{
  name?: string | null
  color?: string | null
  to?: RouteLocationRaw
}>()

const label = computed(() => props.name || 'Aucune')
const style = computed(() => {
  if (!props.color) {
    return undefined
  }
  return {
    backgroundColor: props.color,
    color: getContrastTextColor(props.color),
  }
})
</script>

<template>
  <RouterLink
    v-if="to"
    :to="to"
    class="app-badge"
    :class="{muted: !color}"
    :style="style"
  >
    {{ label }}
  </RouterLink>
  <span
    v-else
    class="app-badge"
    :class="{muted: !color}"
    :style="style"
  >
    {{ label }}
  </span>
</template>

<style scoped>
.app-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 14px;
  line-height: 1.35;
  white-space: nowrap;
  text-decoration: none;
}

a.app-badge {
  cursor: pointer;
}

a.app-badge:hover {
  filter: brightness(1.08);
}

.app-badge.muted {
  background: var(--code-bg);
  color: var(--text);
  border: 1px solid var(--border);
}
</style>
