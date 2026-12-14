<script setup lang="ts">
import {computed, ref, watch} from 'vue'
import {useMutation, useQuery, useQueryClient} from '@tanstack/vue-query'
import {createAgent, getAgents, updateAgent, type Agent} from '../../api/agents'
import {ApiError} from '../../api/request'

const queryClient = useQueryClient()
const {data: agents, error: loadError, isPending: isLoading} = useQuery({
  queryKey: ['agents'],
  queryFn: getAgents,
})

const selectedId = ref<number | 'new' | null>(null)
const name = ref('')
const host = ref('')
const scope = ref('')
const hashToken = ref('')
const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined

const selectedAgent = computed(() => {
  if (typeof selectedId.value !== 'number') {
    return null
  }
  return agents.value?.find(agent => agent.id === selectedId.value) ?? null
})

function fillForm(agent: Agent | null) {
  name.value = agent?.name ?? ''
  host.value = agent?.host ?? ''
  scope.value = agent?.scope ?? ''
  hashToken.value = agent?.hash_token ?? ''
  copied.value = false
}

function startCreate() {
  selectedId.value = 'new'
  fillForm(null)
}

function selectAgent(agent: Agent) {
  selectedId.value = agent.id
  fillForm(agent)
}

watch(agents, list => {
    if (typeof selectedId.value !== 'number' || !list) {
      return
    }
    if (!list.find(agent => agent.id === selectedId.value)) {
      selectedId.value = null
    }
  },
)

const saveMutation = useMutation({
  mutationFn: async () => {
    const trimmedName = name.value.trim()
    const trimmedHost = host.value.trim()
    const trimmedScope = scope.value.trim()
    if (typeof selectedId.value === 'number') {
      return updateAgent(selectedId.value, trimmedName, trimmedHost, trimmedScope)
    }
    return createAgent(trimmedName, trimmedHost, trimmedScope)
  },
  onSuccess: async agent => {
    await queryClient.invalidateQueries({queryKey: ['agents']})
    selectedId.value = agent.id
    fillForm(agent)
  },
})

const canSave = computed(() => (
  name.value.trim().length > 0
  && host.value.trim().length > 0
  && scope.value.trim().length > 0
  && !saveMutation.isPending.value
))

async function copyHash() {
  if (!hashToken.value) {
    return
  }
  try {
    await navigator.clipboard.writeText(hashToken.value)
    copied.value = true
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => {
      copied.value = false
    }, 1500)
  } catch {
    copied.value = false
  }
}

function errorMessage(error: unknown) {
  if (error instanceof ApiError) {
    return error.message
  }
  if (error instanceof Error) {
    return error.message
  }
  return 'Une erreur est survenue'
}
</script>

<template>
  <div class="panel">
    <aside class="list">
      <button type="button" class="create" @click="startCreate">Nouvel agent</button>
      <p v-if="isLoading">Chargement…</p>
      <p v-else-if="loadError" class="error">
        {{ errorMessage(loadError) }}
      </p>
      <button
        v-for="agent in agents"
        :key="agent.id"
        type="button"
        class="item"
        :class="{active: selectedId === agent.id}"
        @click="selectAgent(agent)"
      >
        <span class="item-name">{{ agent.name }}</span>
        <span class="item-meta">{{ agent.host }} · {{ agent.scope }}</span>
      </button>
    </aside>

    <form v-if="selectedId !== null" class="form" @submit.prevent="saveMutation.mutate()">
      <h2>{{ selectedAgent ? 'Modifier l’agent' : 'Nouvel agent' }}</h2>
      <label>
        Nom
        <input v-model="name" type="text" name="name" required/>
      </label>
      <label>
        Host
        <input v-model="host" type="text" name="host" required/>
      </label>
      <label>
        Scope
        <input v-model="scope" type="text" name="scope" required/>
      </label>
      <div v-if="hashToken" class="hash-block">
        <span>Hash</span>
        <button type="button" class="hash" title="Cliquer pour copier" @click="copyHash">
          {{ hashToken }}
        </button>
        <p v-if="copied" class="copied">Copié</p>
      </div>
      <p v-if="saveMutation.error.value" class="error">
        {{ errorMessage(saveMutation.error.value) }}
      </p>
      <button type="submit" :disabled="!canSave">
        {{ selectedAgent ? 'Enregistrer' : 'Créer' }}
      </button>
    </form>
    <p v-else class="hint">Sélectionnez un agent ou créez-en un nouveau.</p>
  </div>
</template>

<style scoped>
.panel {
  display: flex;
  flex: 1;
  min-height: 0;
  width: 100%;
}

.list {
  display: flex;
  width: 260px;
  flex-shrink: 0;
  flex-direction: column;
  gap: 8px;
  padding: 24px 16px;
  border-right: 1px solid var(--border);
  overflow: auto;
}

.create,
.item,
.form button[type='submit'] {
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg);
  color: var(--text-h);
  cursor: pointer;
  font: inherit;
  text-align: left;
}

.create,
.form button[type='submit'] {
  background: var(--accent-bg);
  border-color: var(--accent-border);
}

.item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.item-meta {
  color: var(--text);
  font-size: 12px;
}

.item.active,
.item:hover,
.create:hover,
.form button[type='submit']:hover {
  border-color: var(--accent-border);
  background: var(--accent-bg);
}

.form {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 16px;
  padding: 24px;
  max-width: 480px;
}

.hint {
  padding: 24px;
}

label,
.hash-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

input {
  font: inherit;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg);
  color: var(--text-h);
}

.hash {
  font: inherit;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  word-break: break-all;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg);
  color: var(--text-h);
  cursor: pointer;
  text-align: left;
}

.hash:hover {
  border-color: var(--accent-border);
  background: var(--accent-bg);
}

.copied {
  margin: 0;
  font-size: 12px;
  color: var(--text);
}

.error {
  color: #c0392b;
  margin: 0;
}

button:disabled {
  opacity: 0.6;
  cursor: default;
}
</style>
