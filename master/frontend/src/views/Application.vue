<script setup lang="ts">
import {computed} from 'vue'
import {useRoute} from 'vue-router'
import {useQuery} from '@tanstack/vue-query'
import {
  createColumnHelper,
  createSortedRowModel,
  FlexRender,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_datetime,
  tableFeatures,
  useTable,
  type Header,
} from '@tanstack/vue-table'
import {getApplication, getApplicationJobs} from '../api/applications'
import type {JobListItem} from '../api/jobs'
import {ApiError} from '../api/request'
import {formatDateTime} from '../utils/agentStatus'
import {formatNextExecutionHover} from '../utils/formatNextExecution'
import ApplicationBadge from '../components/ApplicationBadge.vue'
import JobTypeIcon from '../components/JobTypeIcon.vue'
import logo from '../assets/icon.png'

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
})

const columnHelper = createColumnHelper<typeof features, JobListItem>()

const columns = columnHelper.columns([
  columnHelper.accessor(row => (row.container_name ? 'docker' : 'script'), {
    id: 'type',
    header: 'Type',
    sortFn: sortFn_alphanumeric,
  }),
  columnHelper.accessor('display_name', {
    header: 'Nom',
    sortFn: sortFn_alphanumeric,
  }),
  columnHelper.accessor('tag_name', {
    header: 'Tag',
    sortFn: sortFn_alphanumeric,
  }),
  columnHelper.accessor('container_name', {
    header: 'Container',
    sortFn: sortFn_alphanumeric,
  }),
  columnHelper.accessor('crontab', {
    header: 'Crontab',
    sortFn: sortFn_alphanumeric,
  }),
  columnHelper.accessor('last_execution', {
    header: 'Dernière exécution',
    sortFn: sortFn_datetime,
  }),
  columnHelper.accessor('next_execution', {
    header: 'Prochaine exécution',
    sortFn: sortFn_datetime,
  }),
])

const route = useRoute()
const applicationId = computed(() => {
  const id = Number(route.params.id)
  return Number.isInteger(id) && id >= 1 ? id : null
})
const applicationEnabled = computed(() => applicationId.value != null)

const {data: application, error: applicationError, isPending: applicationLoading} = useQuery({
  queryKey: ['applications', applicationId],
  queryFn: () => getApplication(applicationId.value as number),
  enabled: applicationEnabled,
})
const {data: jobs, error: jobsError, isPending: jobsLoading} = useQuery({
  queryKey: ['applications', applicationId, 'jobs'],
  queryFn: () => getApplicationJobs(applicationId.value as number),
  enabled: computed(() => application.value != null),
})

const emptyJobs: JobListItem[] = []
const data = computed(() => jobs.value ?? emptyJobs)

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
  <div class="application-page">
    <header class="top">
      <RouterLink to="/" class="brand-link">
        <img :src="logo" alt="" class="logo"/>
        <span class="brand-name">CronFather</span>
      </RouterLink>
      <h1 v-if="application" class="application-title" :title="application.name">
        <ApplicationBadge :name="application.name" :color="application.color"/>
      </h1>
      <h1 v-else-if="applicationLoading" class="application-title">Chargement…</h1>
      <h1 v-else class="application-title">{{ !applicationId || isNotFound(applicationError) ? 'Application introuvable' : errorMessage(applicationError) }}</h1>
      <RouterLink to="/" class="back">Retour</RouterLink>
    </header>
    <template v-if="application">
      <section class="info">
        <div class="fields">
          <div class="row row-main">
            <div class="group">
              <div class="field">
                <span class="label">Jobs</span>
                <span>{{ application.job_count }}</span>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section class="jobs">
        <h2>Jobs</h2>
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
                    type: header.column.id === 'type',
                    crontab: header.column.id === 'crontab',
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
                    type: cell.column.id === 'type',
                    crontab: cell.column.id === 'crontab',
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
.application-page {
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

.application-title {
  position: absolute;
  left: 50%;
  bottom: 0;
  transform: translateX(-50%);
  margin: 0;
  max-width: min(52%, calc(100% - 420px));
  overflow: hidden;
  text-align: center;
  line-height: 1.15;
}

.application-title :deep(.app-badge) {
  font-size: inherit;
  font-weight: inherit;
  padding: 0.15em 0.6em;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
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
  padding: 16px 24px 24px;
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
  justify-content: center;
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
  align-items: center;
}

.label {
  color: var(--text);
  font-size: 14px;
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

th.type,
td.type {
  width: 44px;
  padding-left: 6px;
  padding-right: 6px;
}

th.crontab,
td.crontab {
  width: 1%;
  white-space: nowrap;
}

.type-cell {
  display: flex;
  justify-content: center;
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
