<script setup lang="ts">
import {computed, onUnmounted, ref} from 'vue'
import {useRoute} from 'vue-router'
import {useQuery} from '@tanstack/vue-query'
import {
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  columnFilteringFeature,
  filterFn_equals,
  FlexRender,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  tableFeatures,
  useTable,
  type Header,
} from '@tanstack/vue-table'
import {getJob, getJobExecutions, getJobFile, type JobFileKind} from '../api/jobs'
import type {Execution} from '../api/executions'
import {ApiError} from '../api/request'
import {formatDateTime} from '../utils/agentStatus'
import {formatNextExecutionHover} from '../utils/formatNextExecution'
import ApplicationBadge from '../components/ApplicationBadge.vue'
import ExecutionDetail from '../components/ExecutionDetail.vue'
import FilePreview from '../components/FilePreview.vue'
import JobTypeIcon from '../components/JobTypeIcon.vue'
import logo from '../assets/icon.png'

const JOB_STATUSES = [
  {value: 'success', label: 'Succès'},
  {value: 'error', label: 'Erreur'},
  {value: 'pending', label: 'En cours'},
  {value: 'blocked', label: 'Bloqué'},
  {value: 'cancelled', label: 'Annulé'},
  {value: 'planned', label: 'Planifié'},
] as const

const STATUS_LABELS: Record<string, string> = Object.fromEntries(
  JOB_STATUSES.map(status => [status.value, status.label]),
)

const features = tableFeatures({
  columnFilteringFeature,
  rowSortingFeature,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
})

const columnHelper = createColumnHelper<typeof features, Execution>()

const columns = columnHelper.columns([
  columnHelper.accessor('start_timestamp', {
    header: 'Début',
    enableColumnFilter: false,
    sortFn: sortFn_datetime,
  }),
  columnHelper.accessor('pid', {
    header: 'PID',
    enableColumnFilter: false,
    sortFn: sortFn_basic,
  }),
  columnHelper.accessor('last_time_alive', {
    header: 'Dernière activité',
    enableColumnFilter: false,
    sortFn: sortFn_datetime,
  }),
  columnHelper.accessor('status', {
    header: 'Statut',
    filterFn: filterFn_equals,
    sortFn: sortFn_alphanumeric,
  }),
])

const route = useRoute()
const jobId = computed(() => {
  const id = Number(route.params.id)
  return Number.isInteger(id) && id >= 1 ? id : null
})
const jobEnabled = computed(() => jobId.value != null)

const {data: job, error: jobError, isPending: jobLoading} = useQuery({
  queryKey: ['jobs', jobId],
  queryFn: () => getJob(jobId.value as number),
  enabled: jobEnabled,
})
const {data: executions, error: executionsError, isPending: executionsLoading} = useQuery({
  queryKey: ['jobs', jobId, 'executions'],
  queryFn: () => getJobExecutions(jobId.value as number),
  enabled: computed(() => job.value != null),
})

const emptyExecutions: Execution[] = []
const data = computed(() => executions.value ?? emptyExecutions)

const table = useTable({
  features,
  columns,
  data,
  getRowId: (row: Execution) => String(row.id),
  initialState: {
    sorting: [{id: 'start_timestamp', desc: true}],
  },
})

const fileViewer = ref<{
  path: string
  loading: boolean
  error: string | null
  content: string | null
} | null>(null)
const selectedExecution = ref<Execution | null>(null)
let fileRequest = 0

async function openJobFile(path: string, query: {kind: JobFileKind} | {path: string}) {
  if (!jobId.value) {
    return
  }
  const request = ++fileRequest
  fileViewer.value = {path, loading: true, error: null, content: null}
  try {
    const result = await getJobFile(jobId.value, query)
    if (request !== fileRequest) {
      return
    }
    if (!result.ok) {
      fileViewer.value = {path: result.path || path, loading: false, error: result.error, content: null}
      return
    }
    fileViewer.value = {path: result.path, loading: false, error: null, content: result.content}
  } catch (error) {
    if (request !== fileRequest) {
      return
    }
    fileViewer.value = {path, loading: false, error: errorMessage(error), content: null}
  }
}

async function copyFileContent() {
  const content = fileViewer.value?.content
  if (!content) {
    return
  }
  try {
    await navigator.clipboard.writeText(content)
  } catch {
    // ignore clipboard failures
  }
}

function closeFileViewer() {
  fileRequest += 1
  fileViewer.value = null
}

function openExecution(execution: Execution) {
  selectedExecution.value = execution
}

function closeExecution() {
  selectedExecution.value = null
}

onUnmounted(() => {
  fileRequest += 1
})

function statusLabel(status: string) {
  return STATUS_LABELS[status] ?? status
}

function sortMark(header: Header<typeof features, Execution, unknown>) {
  const sorted = header.column.getIsSorted()
  if (sorted === 'asc') {
    return '▲'
  }
  if (sorted === 'desc') {
    return '▼'
  }
  return '↕'
}

function onSelectFilter(header: Header<typeof features, Execution, unknown>, event: Event) {
  const raw = (event.target as HTMLSelectElement).value
  header.column.setFilterValue(raw === '' ? undefined : raw)
}

function isNotFound(error: unknown) {
  return error instanceof ApiError && error.status === 404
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
  <div class="job-page">
    <header class="top">
      <RouterLink to="/" class="brand-link">
        <img :src="logo" alt="" class="logo"/>
        <span class="brand-name">CronFather</span>
      </RouterLink>
      <h1 v-if="job" class="job-title" :title="job.display_name">{{ job.display_name }}</h1>
      <h1 v-else-if="jobLoading" class="job-title">Chargement…</h1>
      <h1 v-else class="job-title">{{ !jobId || isNotFound(jobError) ? 'Job introuvable' : errorMessage(jobError) }}</h1>
      <RouterLink to="/jobs" class="back">Retour</RouterLink>
    </header>
    <template v-if="job">
      <section class="info">
        <RouterLink
          v-if="job.agent_name"
          class="agent agent-link"
          :to="{name: 'agent', params: {id: String(job.agent_id)}}"
        >
          {{ job.agent_name }}
        </RouterLink>
        <p v-if="job.description" class="description">{{ job.description }}</p>
        <div class="fields">
          <div class="row row-main">
            <div class="group">
              <div class="field">
                <span class="label">Type</span>
                <JobTypeIcon :container-name="job.container_name"/>
              </div>
              <div class="field">
                <span class="label">Tag</span>
                <span>{{ job.tag_name }}</span>
              </div>
              <div v-if="job.container_name" class="field">
                <span class="label">Container</span>
                <span>{{ job.container_name }}</span>
              </div>
              <div class="field">
                <span class="label">Crontab</span>
                <span>{{ job.crontab }}</span>
              </div>
              <div class="field">
                <span class="label">Application</span>
                <ApplicationBadge
                  :name="job.application_name"
                  :color="job.application_color"
                  :to="job.application_id ? {name: 'application', params: {id: String(job.application_id)}} : undefined"
                />
              </div>
              <div class="field">
                <span class="label">Agent</span>
                <RouterLink
                  v-if="job.agent_name"
                  class="agent-link"
                  :to="{name: 'agent', params: {id: String(job.agent_id)}}"
                >
                  {{ job.agent_name }}
                </RouterLink>
                <span v-else>—</span>
              </div>
            </div>
            <div class="group">
              <div class="field">
                <span class="label">Dernière exécution</span>
                <span>{{ formatDateTime(job.last_execution) }}</span>
              </div>
              <div class="field">
                <span class="label">Prochaine exécution</span>
                <span
                  class="next-run"
                  :title="formatNextExecutionHover(job.next_execution) || undefined"
                >
                  {{ formatDateTime(job.next_execution) }}
                </span>
              </div>
            </div>
          </div>
          <div class="row">
            <div class="field">
              <span class="label">Logfile</span>
              <button
                v-if="job.logfile"
                type="button"
                class="copy"
                @click="openJobFile(job.logfile, {kind: 'logfile'})"
              >
                {{ job.logfile }}
              </button>
              <span v-else>—</span>
            </div>
            <div class="field">
              <span class="label">Errorfile</span>
              <button
                v-if="job.errorfile"
                type="button"
                class="copy"
                @click="openJobFile(job.errorfile, {kind: 'errorfile'})"
              >
                {{ job.errorfile }}
              </button>
              <span v-else>—</span>
            </div>
            <div class="field">
              <span class="label">Supervision</span>
              <button
                v-if="job.supervision_file"
                type="button"
                class="copy"
                @click="openJobFile(job.supervision_file, {kind: 'supervision_file'})"
              >
                {{ job.supervision_file }}
              </button>
              <span v-else>—</span>
            </div>
          </div>
        </div>
      </section>
      <section class="executions">
        <h2>Dernières exécutions</h2>
        <p v-if="executionsLoading">Chargement…</p>
        <p v-else-if="executionsError" class="error">{{ errorMessage(executionsError) }}</p>
        <div v-else class="table-wrap">
          <table>
            <thead>
              <tr v-for="group in table.getHeaderGroups()" :key="group.id">
                <th v-for="header in group.headers" :key="header.id">
                  <div class="th">
                    <button
                      type="button"
                      class="sort"
                      @click="header.column.getToggleSortingHandler()?.($event)"
                    >
                      <FlexRender :header="header"/>
                      <span class="dir">{{ sortMark(header) }}</span>
                    </button>
                    <select
                      v-if="header.column.id === 'status'"
                      :value="String(header.column.getFilterValue() ?? '')"
                      @change="onSelectFilter(header, $event)"
                      @click.stop
                    >
                      <option value="">Tous</option>
                      <option
                        v-for="status in JOB_STATUSES"
                        :key="status.value"
                        :value="status.value"
                      >
                        {{ status.label }}
                      </option>
                    </select>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="table.getRowModel().rows.length === 0">
                <td :colspan="columns.length">Aucune exécution.</td>
              </tr>
              <tr
                v-for="row in table.getRowModel().rows"
                :key="row.id"
                class="execution-row"
                tabindex="0"
                @click="openExecution(row.original)"
                @keydown.enter.prevent="openExecution(row.original)"
                @keydown.space.prevent="openExecution(row.original)"
              >
                <td v-for="cell in row.getAllCells()" :key="cell.id">
                  <span v-if="cell.column.id === 'start_timestamp'">
                    {{ formatDateTime(row.original.start_timestamp) }}
                  </span>
                  <span v-else-if="cell.column.id === 'pid'">
                    {{ row.original.pid ?? '—' }}
                  </span>
                  <span v-else-if="cell.column.id === 'last_time_alive'">
                    {{ row.original.last_time_alive ? formatDateTime(row.original.last_time_alive) : '—' }}
                  </span>
                  <span
                    v-else-if="cell.column.id === 'status'"
                    class="status"
                  >
                    <span class="badge" :class="row.original.status"/>
                    {{ statusLabel(row.original.status) }}
                  </span>
                  <FlexRender v-else :cell="cell"/>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
    <FilePreview
      v-if="fileViewer"
      :path="fileViewer.path"
      :loading="fileViewer.loading"
      :error="fileViewer.error"
      :content="fileViewer.content"
      @close="closeFileViewer"
      @copy="copyFileContent"
    />
    <ExecutionDetail
      v-if="selectedExecution"
      :execution="selectedExecution"
      @close="closeExecution"
    />
  </div>
</template>

<style scoped>
.job-page {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.top {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  position: relative;
  gap: 16px;
  padding: 0 24px 0;
  min-height: 72px;
}

.brand-link {
  display: flex;
  align-items: center;
  gap: 14px;
  text-decoration: none;
  color: inherit;
  z-index: 1;
}

.logo {
  width: 56px;
  height: 56px;
  object-fit: contain;
}

.brand-name {
  font-family: 'CorleoneDue', serif;
  font-weight: 700;
  font-size: 42px;
  line-height: 1;
  letter-spacing: 0.04em;
  color: var(--text-h);
}

.job-title {
  position: absolute;
  left: 50%;
  bottom: 0;
  transform: translateX(-50%);
  margin: 0;
  max-width: min(52%, calc(100% - 420px));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: center;
  line-height: 1.15;
}

.back {
  z-index: 1;
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  text-decoration: none;
  color: var(--text);
}

.back:hover {
  color: var(--text-h);
  border-color: var(--accent-border);
  background: var(--accent-bg);
}

.info,
.executions {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 0 24px 24px;
}

.agent,
.description {
  margin: 2px 0 0;
  text-align: center;
}

.agent:last-of-type,
.description:last-of-type {
  margin-bottom: 16px;
}

.agent {
  color: var(--text);
  font-size: 16px;
}

.agent-link {
  color: inherit;
  text-decoration: none;
  cursor: pointer;
}

.agent-link:hover {
  text-decoration: underline;
}

.fields {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.row {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 32px;
}

.row-main {
  justify-content: space-between;
  align-items: flex-start;
}

.group {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 32px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.label {
  color: var(--text);
  font-size: 14px;
}

.status {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.copy {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-h);
  font: inherit;
  cursor: pointer;
  text-align: left;
  text-decoration: underline dotted;
  text-underline-offset: 3px;
  overflow-wrap: anywhere;
}

.next-run {
  cursor: help;
  text-decoration: underline dotted;
  text-underline-offset: 3px;
}

.table-wrap {
  display: block;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: 8px;
}

table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

th,
td {
  padding: 10px 12px;
  border-bottom: 1px solid var(--border);
  vertical-align: middle;
}

th {
  background: var(--code-bg);
  color: var(--text-h);
  font-weight: 500;
  font-size: 14px;
}

tbody tr:last-child td {
  border-bottom: none;
}

tbody tr:hover td {
  background: var(--accent-bg);
}

.execution-row {
  cursor: pointer;
}

.th {
  flex-direction: column;
  gap: 6px;
  align-items: stretch;
}

.sort {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  text-align: left;
}

.dir {
  color: var(--text);
  font-size: 12px;
}

select {
  font: inherit;
  font-size: 14px;
  padding: 6px 8px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg);
  color: var(--text-h);
}

.badge {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}

.badge.success {
  background: #27ae60;
}

.badge.error {
  background: #c0392b;
}

.badge.pending {
  background: #2980b9;
}

.badge.blocked {
  background: #e67e22;
}

.badge.cancelled {
  background: #7f8c8d;
}

.badge.planned {
  background: #8e44ad;
}

.error {
  color: #c0392b;
}
</style>
