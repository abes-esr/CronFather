<script setup lang="ts">
import {computed, ref} from 'vue'
import {useRoute} from 'vue-router'
import {useMutation, useQuery, useQueryClient} from '@tanstack/vue-query'
import {
  constructFilterFn,
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  columnFilteringFeature,
  FlexRender,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_datetime,
  tableFeatures,
  useTable,
  type Header,
} from '@tanstack/vue-table'
import {toast} from 'vue-sonner'
import {fetchAgentJobs, getAgent, getAgentJobs} from '../api/agents'
import {getApplications} from '../api/applications'
import type {JobListItem} from '../api/jobs'
import {ApiError} from '../api/request'
import {agentFreshness, formatAgentLastUpdate, formatDateTime} from '../utils/agentStatus'
import {formatNextExecutionHover} from '../utils/formatNextExecution'
import ApplicationBadge from '../components/ApplicationBadge.vue'
import JobTypeIcon from '../components/JobTypeIcon.vue'
import logo from '../assets/icon.png'

const features = tableFeatures({
  columnFilteringFeature,
  rowSortingFeature,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
})

const columnHelper = createColumnHelper<typeof features, JobListItem>()

const filterFnApplication = constructFilterFn({
  filter: (_dataValue, filterValue, row) => {
    if (filterValue === 'none') {
      return row.original.application_id == null
    }
    return row.original.application_id === Number(filterValue)
  },
  autoRemove: val => !val,
})

const filterFnType = constructFilterFn({
  filter: (_dataValue, filterValue, row) => {
    const isDocker = Boolean(row.original.container_name)
    if (filterValue === 'docker') {
      return isDocker
    }
    if (filterValue === 'script') {
      return !isDocker
    }
    return true
  },
  autoRemove: val => !val,
})

const filterFnContainer = constructFilterFn({
  filter: (dataValue, filterValue) => dataValue === filterValue,
  autoRemove: val => !val,
})

const columns = columnHelper.columns([
  columnHelper.accessor(row => (row.container_name ? 'docker' : 'script'), {
    id: 'type',
    header: 'Type',
    filterFn: filterFnType,
    sortFn: sortFn_alphanumeric,
  }),
  columnHelper.accessor('display_name', {
    header: 'Nom',
    enableColumnFilter: false,
    sortFn: sortFn_alphanumeric,
  }),
  columnHelper.accessor('tag_name', {
    header: 'Tag',
    enableColumnFilter: false,
    sortFn: sortFn_alphanumeric,
  }),
  columnHelper.accessor('container_name', {
    header: 'Container',
    filterFn: filterFnContainer,
    sortFn: sortFn_alphanumeric,
  }),
  columnHelper.accessor('crontab', {
    header: 'Crontab',
    enableColumnFilter: false,
    sortFn: sortFn_alphanumeric,
  }),
  columnHelper.accessor('application_name', {
    header: 'Application',
    filterFn: filterFnApplication,
    sortFn: sortFn_alphanumeric,
  }),
  columnHelper.accessor('last_execution', {
    header: 'Dernière exécution',
    enableColumnFilter: false,
    sortFn: sortFn_datetime,
  }),
  columnHelper.accessor('next_execution', {
    header: 'Prochaine exécution',
    enableColumnFilter: false,
    sortFn: sortFn_datetime,
  }),
])

const route = useRoute()
const queryClient = useQueryClient()
const agentId = computed(() => {
  const id = Number(route.params.id)
  return Number.isInteger(id) && id >= 1 ? id : null
})
const agentEnabled = computed(() => agentId.value != null)
const fetchError = ref('')

const {data: agent, error: agentError, isPending: agentLoading} = useQuery({
  queryKey: ['agents', agentId],
  queryFn: () => getAgent(agentId.value as number),
  enabled: agentEnabled,
})
const {data: jobs, error: jobsError, isPending: jobsLoading} = useQuery({
  queryKey: ['agents', agentId, 'jobs'],
  queryFn: () => getAgentJobs(agentId.value as number),
  enabled: computed(() => agent.value != null),
})
const {data: applications} = useQuery({
  queryKey: ['applications'],
  queryFn: getApplications,
})

const emptyJobs: JobListItem[] = []
const data = computed(() => jobs.value ?? emptyJobs)

const containerNames = computed(() => {
  const names = new Set<string>()
  for (const job of data.value) {
    if (job.container_name) {
      names.add(job.container_name)
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b))
})

const table = useTable({
  features,
  columns,
  data,
  getRowId: (row: JobListItem) => String(row.id),
  initialState: {
    sorting: [{id: 'last_execution', desc: true}],
  },
})

function sortMark(header: Header<typeof features, JobListItem, unknown>) {
  const sorted = header.column.getIsSorted()
  if (sorted === 'asc') {
    return '▲'
  }
  if (sorted === 'desc') {
    return '▼'
  }
  return '↕'
}

function onSelectFilter(header: Header<typeof features, JobListItem, unknown>, event: Event) {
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

const fetchJobsMutation = useMutation({
  mutationFn: fetchAgentJobs,
  onSuccess: async result => {
    if (!result.ok) {
      fetchError.value = result.error
      toast.error(`Fetch des jobs : ${result.error}`)
      return
    }
    fetchError.value = ''
    toast.success('Jobs de l’agent mis à jour')
    await Promise.all([
      queryClient.invalidateQueries({queryKey: ['agents']}),
      queryClient.invalidateQueries({queryKey: ['jobs']}),
    ])
  },
  onError: error => {
    fetchError.value = errorMessage(error)
    toast.error(`Fetch des jobs : ${fetchError.value}`)
  },
})

function fetchJobs() {
  if (agentId.value == null) {
    return
  }
  fetchError.value = ''
  fetchJobsMutation.mutate(agentId.value)
}

function isFetchingJobs() {
  return fetchJobsMutation.isPending.value
}

const fetchJobsTitle = computed(() => fetchError.value || 'Lancer un fetch des jobs de cet agent')
</script>

<template>
  <div class="agent-page">
    <header class="top">
      <RouterLink to="/" class="brand-link">
        <img :src="logo" alt="" class="logo"/>
        <span class="brand-name">CronFather</span>
      </RouterLink>
      <h1 v-if="agent" class="agent-title" :title="agent.name">{{ agent.name }}</h1>
      <h1 v-else-if="agentLoading" class="agent-title">Chargement…</h1>
      <h1 v-else class="agent-title">{{ !agentId || isNotFound(agentError) ? 'Agent introuvable' : errorMessage(agentError) }}</h1>
      <RouterLink to="/agents" class="back">Retour</RouterLink>
    </header>
    <template v-if="agent">
      <section class="info">
        <p class="host">{{ agent.host }}</p>
        <div class="fields">
          <div class="row row-main">
            <div class="group">
              <div class="field">
                <span class="label">Jobs</span>
                <span>{{ agent.job_count }}</span>
              </div>
            </div>
            <div class="group">
              <div class="field">
                <span class="label">Dernière réponse</span>
                <span class="freshness">
                  <span
                    class="badge"
                    :class="agentFreshness(agent.last_response)"
                    :title="formatAgentLastUpdate(agent.last_response)"
                  />
                  {{ formatAgentLastUpdate(agent.last_response) }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section class="jobs">
        <div class="jobs-head">
          <h2>Jobs</h2>
          <button
            type="button"
            class="fetch-btn"
            :disabled="isFetchingJobs()"
            :title="fetchJobsTitle"
            @click="fetchJobs"
          >
            Fetch des jobs
          </button>
        </div>
        <p v-if="jobsLoading">Chargement…</p>
        <p v-else-if="jobsError" class="error">{{ errorMessage(jobsError) }}</p>
        <div v-else class="table-wrap">
          <table>
            <thead>
              <tr v-for="group in table.getHeaderGroups()" :key="group.id">
                <th
                  v-for="header in group.headers"
                  :key="header.id"
                  :class="{
                    crontab: header.column.id === 'crontab',
                    tag: header.column.id === 'tag_name',
                    type: header.column.id === 'type',
                  }"
                >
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
                      v-if="header.column.id === 'application_name'"
                      :value="String(header.column.getFilterValue() ?? '')"
                      @change="onSelectFilter(header, $event)"
                      @click.stop
                    >
                      <option value="">Toutes</option>
                      <option value="none">Aucune</option>
                      <option
                        v-for="app in applications"
                        :key="app.id"
                        :value="String(app.id)"
                      >
                        {{ app.name }}
                      </option>
                    </select>
                    <select
                      v-else-if="header.column.id === 'type'"
                      :value="String(header.column.getFilterValue() ?? '')"
                      @change="onSelectFilter(header, $event)"
                      @click.stop
                    >
                      <option value="">Tous</option>
                      <option value="script">Script</option>
                      <option value="docker">Docker</option>
                    </select>
                    <select
                      v-else-if="header.column.id === 'container_name'"
                      :value="String(header.column.getFilterValue() ?? '')"
                      @change="onSelectFilter(header, $event)"
                      @click.stop
                    >
                      <option value="">Tous</option>
                      <option
                        v-for="name in containerNames"
                        :key="name"
                        :value="name"
                      >
                        {{ name }}
                      </option>
                    </select>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="table.getRowModel().rows.length === 0">
                <td :colspan="columns.length">Aucun job.</td>
              </tr>
              <tr v-for="row in table.getRowModel().rows" :key="row.id">
                <td
                  v-for="cell in row.getAllCells()"
                  :key="cell.id"
                  :class="{
                    crontab: cell.column.id === 'crontab',
                    tag: cell.column.id === 'tag_name',
                    type: cell.column.id === 'type',
                  }"
                >
                  <span v-if="cell.column.id === 'type'" class="type-cell">
                    <JobTypeIcon :container-name="row.original.container_name"/>
                  </span>
                  <RouterLink
                    v-else-if="cell.column.id === 'display_name'"
                    class="job-link"
                    :to="{name: 'job', params: {id: String(row.original.id)}}"
                  >
                    {{ row.original.display_name }}
                  </RouterLink>
                  <ApplicationBadge
                    v-else-if="cell.column.id === 'application_name'"
                    :name="row.original.application_name"
                    :color="row.original.application_color"
                    :to="row.original.application_id ? {name: 'application', params: {id: String(row.original.application_id)}} : undefined"
                  />
                  <span v-else-if="cell.column.id === 'container_name'">
                    {{ row.original.container_name || '' }}
                  </span>
                  <span v-else-if="cell.column.id === 'last_execution'">
                    {{ formatDateTime(row.original.last_execution) }}
                  </span>
                  <span
                    v-else-if="cell.column.id === 'next_execution'"
                    class="next-run"
                    :title="formatNextExecutionHover(row.original.next_execution) || undefined"
                  >
                    {{ formatDateTime(row.original.next_execution) }}
                  </span>
                  <FlexRender v-else :cell="cell"/>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.agent-page {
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

.agent-title {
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
.jobs {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 0 24px 24px;
}

.jobs-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 8px;
}

.jobs-head h2 {
  margin: 0;
}

.fetch-btn {
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg);
  color: var(--text-h);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.fetch-btn:hover:not(:disabled) {
  border-color: var(--accent-border);
  background: var(--accent-bg);
}

.fetch-btn:disabled {
  opacity: 0.6;
  cursor: default;
}

.host {
  margin: 2px 0 16px;
  text-align: center;
  color: var(--text);
  font-size: 16px;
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
  justify-content: flex-start;
  align-items: flex-start;
}

.group {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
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

.freshness {
  display: inline-flex;
  align-items: center;
  gap: 8px;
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

th.type,
td.type {
  width: 44px;
  padding-left: 6px;
  padding-right: 6px;
}

th.type select {
  padding: 4px;
  font-size: 12px;
}

.type-cell {
  display: flex;
  justify-content: center;
}

th.crontab,
td.crontab {
  width: 1%;
  white-space: nowrap;
}

th.tag,
td.tag {
  width: 38%;
  max-width: 38%;
  overflow-wrap: anywhere;
  word-break: break-word;
}

tbody tr:last-child td {
  border-bottom: none;
}

tbody tr:hover td {
  background: var(--accent-bg);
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

.job-link {
  color: inherit;
  text-decoration: none;
  cursor: pointer;
}

.job-link:hover {
  text-decoration: underline;
}

.next-run {
  cursor: help;
  text-decoration: underline dotted;
  text-underline-offset: 3px;
}

.error {
  color: #c0392b;
}
</style>
