<script setup lang="ts">
import {computed, ref, watch} from 'vue'
import {useMutation, useQuery, useQueryClient} from '@tanstack/vue-query'
import {toast} from 'vue-sonner'
import {createAgent, getAgents, updateAgent, type Agent} from '../../api/agents'
import {ApiError} from '../../api/request'
import {agentFreshness, formatAgentLastUpdate} from '../../utils/agentStatus'

const queryClient = useQueryClient()
const {data: agents, error: loadError, isPending: isLoading} = useQuery({
  queryKey: ['agents'],
  queryFn: getAgents,
})

const selectedId = ref<number | 'new' | null>(null)
const name = ref('')
const host = ref('')

const selectedAgent = computed(() => {
  if (typeof selectedId.value !== 'number') {
    return null
  }
  return agents.value?.find(agent => agent.id === selectedId.value) ?? null
})

function fillForm(agent: Agent | null) {
  name.value = agent?.name ?? ''
  host.value = agent?.host ?? ''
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
    if (typeof selectedId.value === 'number') {
      return updateAgent(selectedId.value, trimmedName, trimmedHost)
    }
    return createAgent(trimmedName, trimmedHost)
  },
  onSuccess: async agent => {
    toast.success(selectedId.value === 'new' ? 'Agent créé' : 'Agent enregistré')
    await queryClient.invalidateQueries({queryKey: ['agents']})
    selectedId.value = agent.id
    fillForm(agent)
  },
  onError: error => {
    toast.error(errorMessage(error))
  },
})

const canSave = computed(() => (
  name.value.trim().length > 0
  && host.value.trim().length > 0
  && !saveMutation.isPending.value
))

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
        <span class="item-name">
          <span
            class="badge"
            :class="agentFreshness(agent.last_response)"
            :title="formatAgentLastUpdate(agent.last_response)"
          />
          {{ agent.name }}
        </span>
        <span class="item-meta">{{ agent.host }}</span>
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

.item-name {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.item-meta {
  color: var(--text);
  font-size: 12px;
}

.badge {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}

.badge.green {
  background: #27ae60;
}

.badge.orange {
  background: #e67e22;
}

.badge.red {
  background: #c0392b;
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

label {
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

.error {
  color: #c0392b;
  margin: 0;
}

button:disabled {
  opacity: 0.6;
  cursor: default;
}
</style>
