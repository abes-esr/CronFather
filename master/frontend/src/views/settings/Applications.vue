<script setup lang="ts">
import {computed, ref, watch} from 'vue'
import {useMutation, useQuery, useQueryClient} from '@tanstack/vue-query'
import {toast} from 'vue-sonner'
import {
  createApplication,
  getApplications,
  updateApplication,
  type Application,
} from '../../api/applications'
import {ApiError} from '../../api/request'
import ApplicationBadge from '../../components/ApplicationBadge.vue'

const queryClient = useQueryClient()
const {data: applications, error: loadError, isPending: isLoading} = useQuery({
  queryKey: ['applications'],
  queryFn: getApplications,
})

const selectedId = ref<number | 'new' | null>(null)
const name = ref('')
const color = ref('')

const selectedApp = computed(() => {
  if (typeof selectedId.value !== 'number') {
    return null
  }
  return applications.value?.find(app => app.id === selectedId.value) ?? null
})

function fillForm(app: Application | null) {
  name.value = app?.name ?? ''
  color.value = app?.color ?? ''
}

function startCreate() {
  selectedId.value = 'new'
  fillForm(null)
}

function selectApp(app: Application) {
  selectedId.value = app.id
  fillForm(app)
}

function onColorPick(event: Event) {
  color.value = (event.target as HTMLInputElement).value
}

watch(applications, apps => {
    if (typeof selectedId.value !== 'number' || !apps) {
      return
    }
    if (!apps.find(app => app.id === selectedId.value)) {
      selectedId.value = null
    }
  },
)

const saveMutation = useMutation({
  mutationFn: async () => {
    const trimmedName = name.value.trim()
    const nextColor = color.value.trim() ? color.value.trim() : null
    if (typeof selectedId.value === 'number') {
      return updateApplication(selectedId.value, trimmedName, nextColor)
    }
    return createApplication(trimmedName, nextColor)
  },
  onSuccess: async app => {
    toast.success(selectedId.value === 'new' ? 'Application créée' : 'Application enregistrée')
    await queryClient.invalidateQueries({queryKey: ['applications']})
    selectedId.value = app.id
    fillForm(app)
  },
  onError: error => {
    toast.error(errorMessage(error))
  },
})

const canSave = computed(() => name.value.trim().length > 0 && !saveMutation.isPending.value)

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
      <button type="button" class="create" @click="startCreate">Nouvelle application</button>
      <p v-if="isLoading">Chargement…</p>
      <p v-else-if="loadError" class="error">
        {{ errorMessage(loadError) }}
      </p>
      <button
        v-for="app in applications"
        :key="app.id"
        type="button"
        class="item"
        :class="{active: selectedId === app.id}"
        @click="selectApp(app)"
      >
        <ApplicationBadge :name="app.name" :color="app.color"/>
      </button>
    </aside>

    <form v-if="selectedId !== null" class="form" @submit.prevent="saveMutation.mutate()">
      <h2>{{ selectedApp ? 'Modifier l’application' : 'Nouvelle application' }}</h2>
      <label>
        Nom
        <input v-model="name" type="text" name="name" required/>
      </label>
      <label>
        Couleur
        <span class="color-row">
          <input type="color" :value="color || '#000000'" @input="onColorPick"/>
          <input v-model="color" type="text" name="color" placeholder="#rrggbb"/>
          <button type="button" class="clear" @click="color = ''">Aucune</button>
        </span>
      </label>
      <p v-if="saveMutation.error.value" class="error">
        {{ errorMessage(saveMutation.error.value) }}
      </p>
      <button type="submit" :disabled="!canSave">
        {{ selectedApp ? 'Enregistrer' : 'Créer' }}
      </button>
    </form>
    <p v-else class="hint">Sélectionnez une application ou créez-en une nouvelle.</p>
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
  align-items: center;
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

.color-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.color-row input[type='color'] {
  width: 48px;
  height: 40px;
  padding: 2px;
}

.clear {
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg);
  color: var(--text);
  cursor: pointer;
  font: inherit;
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
