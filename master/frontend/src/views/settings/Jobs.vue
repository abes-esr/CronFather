<script setup lang="ts">
import {computed, ref, watch} from 'vue'
import {useMutation, useQuery, useQueryClient} from '@tanstack/vue-query'
import {getApplications} from '../../api/applications'
import {getJobs, updateJob, type Job} from '../../api/jobs'
import {ApiError} from '../../api/request'

const queryClient = useQueryClient()
const {data: jobs, error: loadError, isPending: isLoading} = useQuery({
  queryKey: ['jobs'],
  queryFn: getJobs,
})
const {data: applications} = useQuery({
  queryKey: ['applications'],
  queryFn: getApplications,
})

const selectedId = ref<number | null>(null)
const displayName = ref('')
const description = ref('')
const applicationId = ref('')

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

function selectJob(job: Job) {
  selectedId.value = job.id
  fillForm(job)
}

watch(jobs, list => {
    if (selectedId.value === null || !list) {
      return
    }
    if (!list.find(job => job.id === selectedId.value)) {
      selectedId.value = null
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
    await queryClient.invalidateQueries({queryKey: ['jobs']})
    selectedId.value = job.id
    fillForm(job)
  },
})

const canSave = computed(() => (
  selectedId.value !== null
  && displayName.value.trim().length > 0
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
      <p v-if="isLoading">Chargement…</p>
      <p v-else-if="loadError" class="error">
        {{ errorMessage(loadError) }}
      </p>
      <button
        v-for="job in jobs"
        :key="job.id"
        type="button"
        class="item"
        :class="{active: selectedId === job.id}"
        @click="selectJob(job)"
      >
        <span class="item-name">{{ job.display_name }}</span>
        <span class="item-meta">{{ job.tag_name }}</span>
      </button>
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
      <button type="submit" :disabled="!canSave">Enregistrer</button>
    </form>
    <p v-else class="hint">Sélectionnez un job.</p>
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

.form button[type='submit'] {
  background: var(--accent-bg);
  border-color: var(--accent-border);
}

.item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.item-meta,
.tag {
  color: var(--text);
  font-size: 12px;
}

.tag {
  margin: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.item.active,
.item:hover,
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
</style>
