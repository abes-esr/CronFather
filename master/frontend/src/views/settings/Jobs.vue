<script setup lang="ts">
import {computed, onMounted, onUnmounted, ref, watch} from 'vue'
import {useMutation, useQuery, useQueryClient} from '@tanstack/vue-query'
import {getAgentJobs, getAgents, type AgentListItem} from '../../api/agents'
import {getApplications} from '../../api/applications'
import {toast} from 'vue-sonner'
import {deleteJob, updateJob, type Job, type JobListItem} from '../../api/jobs'
import {ApiError} from '../../api/request'

const queryClient = useQueryClient()
const {data: agents, error: agentsError, isPending: agentsLoading} = useQuery({
  queryKey: ['agents'],
  queryFn: getAgents,
})
const {data: applications} = useQuery({
  queryKey: ['applications'],
  queryFn: getApplications,
})

const selectedAgentId = ref<number | null>(null)
const selectedId = ref<number | null>(null)
const displayName = ref('')
const description = ref('')
const applicationId = ref('')
const confirmOpen = ref(false)

const agentEnabled = computed(() => selectedAgentId.value != null)
const {
  data: jobs,
  error: jobsError,
  isPending: jobsLoading,
} = useQuery({
  queryKey: ['agents', selectedAgentId, 'jobs'],
  queryFn: () => getAgentJobs(selectedAgentId.value as number),
  enabled: agentEnabled,
})

const selectedAgent = computed(() => {
  if (selectedAgentId.value === null) {
    return null
  }
  return agents.value?.find(agent => agent.id === selectedAgentId.value) ?? null
})

const selectedJob = computed(() => {
  if (selectedId.value === null) {
    return null
  }
  return jobs.value?.find(job => job.id === selectedId.value) ?? null
})

function fillForm(job: Job | null) {
  displayName.value = job?.display_name ?? ''
  description.value = job?.description ?? ''
  applicationId.value = job?.application_id != null ? String(job.application_id) : ''
}

function selectAgent(agent: AgentListItem) {
  closeConfirm()
  selectedAgentId.value = agent.id
  selectedId.value = null
  fillForm(null)
}

function backToAgents() {
  closeConfirm()
  selectedAgentId.value = null
  selectedId.value = null
  fillForm(null)
}

function selectJob(job: Job) {
  closeConfirm()
  selectedId.value = job.id
  fillForm(job)
}

function openConfirm() {
  deleteMutation.reset()
  confirmOpen.value = true
}

function closeConfirm() {
  if (deleteMutation.isPending.value) {
    return
  }
  confirmOpen.value = false
  deleteMutation.reset()
}

function onWindowKey(event: KeyboardEvent) {
  if (event.key !== 'Escape') {
    return
  }
  if (confirmOpen.value) {
    closeConfirm()
    return
  }
  if (selectedId.value !== null) {
    selectedId.value = null
    fillForm(null)
    return
  }
  if (selectedAgentId.value !== null) {
    backToAgents()
  }
}

onMounted(() => window.addEventListener('keydown', onWindowKey))
onUnmounted(() => window.removeEventListener('keydown', onWindowKey))

watch(agents, list => {
    if (selectedAgentId.value === null || !list) {
      return
    }
    if (!list.find(agent => agent.id === selectedAgentId.value)) {
      backToAgents()
    }
  },
)

watch(jobs, list => {
    if (selectedId.value === null || !list) {
      return
    }
    if (!list.find(job => job.id === selectedId.value)) {
      selectedId.value = null
      fillForm(null)
    }
  },
)

const saveMutation = useMutation({
  mutationFn: async () => {
    if (selectedId.value === null) {
      throw new Error('Aucun job sélectionné')
    }
    const nextApplicationId = applicationId.value === '' ? null : Number(applicationId.value)
    return updateJob(
      selectedId.value,
      displayName.value.trim(),
      description.value.trim() ? description.value.trim() : null,
      nextApplicationId,
    )
  },
  onSuccess: async job => {
    toast.success('Job enregistré')
    await queryClient.invalidateQueries({queryKey: ['jobs']})
    await queryClient.invalidateQueries({queryKey: ['agents', selectedAgentId.value, 'jobs']})
    selectedId.value = job.id
    fillForm(job)
  },
  onError: error => {
    toast.error(errorMessage(error))
  },
})

const deleteMutation = useMutation({
  mutationFn: async () => {
    if (selectedId.value === null) {
      throw new Error('Aucun job sélectionné')
    }
    return deleteJob(selectedId.value)
  },
  onSuccess: async () => {
    toast.success('Job supprimé')
    confirmOpen.value = false
    selectedId.value = null
    fillForm(null)
    await Promise.all([
      queryClient.invalidateQueries({queryKey: ['jobs']}),
      queryClient.invalidateQueries({queryKey: ['agents']}),
      queryClient.invalidateQueries({queryKey: ['executions']}),
      queryClient.invalidateQueries({queryKey: ['applications']}),
    ])
  },
  onError: error => {
    toast.error(errorMessage(error))
  },
})

const busy = computed(() => saveMutation.isPending.value || deleteMutation.isPending.value)

const canSave = computed(() => (
  selectedId.value !== null
  && displayName.value.trim().length > 0
  && !busy.value
))

function jobCountLabel(count: number) {
  return count > 1 ? `${count} jobs` : `${count} job`
}

function jobAppRgb(job: JobListItem) {
  const hex = job.application_color?.replace('#', '')
  if (!hex || hex.length !== 6) {
    return undefined
  }
  const r = Number.parseInt(hex.slice(0, 2), 16)
  const g = Number.parseInt(hex.slice(2, 4), 16)
  const b = Number.parseInt(hex.slice(4, 6), 16)
  if ([r, g, b].some(value => Number.isNaN(value))) {
    return undefined
  }
  return `${r}, ${g}, ${b}`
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
      <template v-if="selectedAgentId === null">
        <p v-if="agentsLoading">Chargement…</p>
        <p v-else-if="agentsError" class="error">
          {{ errorMessage(agentsError) }}
        </p>
        <p v-else-if="!agents?.length" class="empty">Aucun agent.</p>
        <button
          v-for="agent in agents"
          :key="agent.id"
          type="button"
          class="item"
          @click="selectAgent(agent)"
        >
          <span class="item-name">{{ agent.name }}</span>
          <span class="item-meta">{{ agent.host }} · {{ jobCountLabel(agent.job_count) }}</span>
        </button>
      </template>
      <template v-else>
        <button type="button" class="back" @click="backToAgents">
          ← Agents
        </button>
        <p class="list-heading">{{ selectedAgent?.name ?? 'Jobs' }}</p>
        <p v-if="jobsLoading">Chargement…</p>
        <p v-else-if="jobsError" class="error">
          {{ errorMessage(jobsError) }}
        </p>
        <p v-else-if="!jobs?.length" class="empty">Aucun job sur cet agent.</p>
        <button
          v-for="job in jobs"
          :key="job.id"
          type="button"
          class="item"
          :class="{active: selectedId === job.id, colored: !!jobAppRgb(job)}"
          :style="{'--job-app-color': jobAppRgb(job)}"
          @click="selectJob(job)"
        >
          <span class="item-name">{{ job.display_name }}</span>
          <span class="item-meta">{{ job.container_name ? `${job.container_name} · ${job.tag_name}` : job.tag_name }}</span>
        </button>
      </template>
    </aside>

    <form v-if="selectedJob" class="form" @submit.prevent="saveMutation.mutate()">
      <h2>Modifier le job</h2>
      <p class="tag">{{ selectedJob.tag_name }}</p>
      <label>
        Nom affiché
        <input v-model="displayName" type="text" name="display_name" required/>
      </label>
      <label>
        Description
        <textarea v-model="description" name="description" rows="4"/>
      </label>
      <label>
        Application
        <select v-model="applicationId" name="application_id">
          <option value="">Aucune</option>
          <option
            v-for="app in applications"
            :key="app.id"
            :value="String(app.id)"
          >
            {{ app.name }}
          </option>
        </select>
      </label>
      <p v-if="saveMutation.error.value" class="error">
        {{ errorMessage(saveMutation.error.value) }}
      </p>
      <div class="actions">
        <button type="submit" :disabled="!canSave">Enregistrer</button>
        <button type="button" class="danger" :disabled="busy" @click="openConfirm">
          Supprimer
        </button>
      </div>
    </form>
    <p v-else class="hint">
      {{ selectedAgentId === null ? 'Sélectionnez un agent.' : 'Sélectionnez un job.' }}
    </p>
  </div>

  <Teleport to="body">
    <div
      v-if="confirmOpen && selectedJob"
      class="overlay"
      @click.self="closeConfirm"
    >
      <div
        class="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-job-title"
      >
        <h2 id="delete-job-title">Supprimer le job</h2>
        <p>
          Voulez-vous vraiment supprimer
          « {{ selectedJob.display_name }} »
          ({{ selectedJob.tag_name }}) ?
        </p>
        <p v-if="deleteMutation.error.value" class="error">
          {{ errorMessage(deleteMutation.error.value) }}
        </p>
        <div class="dialog-actions">
          <button type="button" :disabled="deleteMutation.isPending.value" @click="closeConfirm">
            Annuler
          </button>
          <button
            type="button"
            class="danger"
            :disabled="deleteMutation.isPending.value"
            @click="deleteMutation.mutate()"
          >
            {{ deleteMutation.isPending.value ? 'Suppression…' : 'Supprimer' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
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

.back,
.item,
.form .actions button,
.dialog-actions button {
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg);
  color: var(--text-h);
  cursor: pointer;
  font: inherit;
  text-align: left;
}

.form .actions button[type='submit'] {
  background: var(--accent-bg);
  border-color: var(--accent-border);
}

.actions,
.dialog-actions {
  display: flex;
  gap: 8px;
}

.form .actions button.danger,
.dialog-actions button.danger {
  color: #c0392b;
  border-color: #c0392b;
}

.item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.item-meta,
.tag,
.empty,
.list-heading {
  color: var(--text);
  font-size: 12px;
}

.list-heading {
  margin: 4px 0 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-h);
}

.empty {
  margin: 0;
}

.tag {
  margin: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.item.colored {
  background:
    linear-gradient(
      115deg,
      rgba(var(--job-app-color), 0.28) 0%,
      rgba(var(--job-app-color), 0.1) 55%,
      transparent 90%
    ),
    var(--bg);
  border: none;
}

.item.active,
.item:hover,
.back:hover,
.form .actions button[type='submit']:hover {
  border-color: var(--accent-border);
  background: var(--accent-bg);
}

.item.colored.active,
.item.colored:hover {
  background:
    linear-gradient(
      115deg,
      rgba(var(--job-app-color), 0.36) 0%,
      rgba(var(--job-app-color), 0.14) 42%,
      transparent 74%
    ),
    var(--accent-bg);
}

.form .actions button.danger:hover:not(:disabled),
.dialog-actions button.danger:hover:not(:disabled) {
  background: rgba(192, 57, 43, 0.12);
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

input,
select,
textarea {
  font: inherit;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg);
  color: var(--text-h);
}

textarea {
  resize: vertical;
}

.error {
  color: #c0392b;
  margin: 0;
}

button:disabled {
  opacity: 0.6;
  cursor: default;
}

.overlay {
  position: fixed;
  inset: 0;
  z-index: 20;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.4);
}

.dialog {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: min(420px, calc(100vw - 48px));
  padding: 24px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--bg);
  box-shadow: var(--shadow);
  color: var(--text);
}

.dialog h2 {
  margin: 0;
}

.dialog-actions {
  justify-content: flex-end;
}
</style>
