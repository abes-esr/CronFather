<script setup lang="ts">
import {computed} from 'vue'
import {useQuery} from '@tanstack/vue-query'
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
import {getApplications} from '../api/applications'
import {getJobs, type JobListItem} from '../api/jobs'
import {ApiError} from '../api/request'
import {formatDateTime} from '../utils/agentStatus'
import {formatNextExecutionHover} from '../utils/formatNextExecution'
import ApplicationBadge from '../components/ApplicationBadge.vue'
import JobTypeIcon from '../components/JobTypeIcon.vue'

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

const emptyJobs: JobListItem[] = []
const {data: jobs, error: loadError, isPending: isLoading} = useQuery({
  queryKey: ['jobs'],
  queryFn: getJobs,
})
const {data: applications} = useQuery({
  queryKey: ['applications'],
  queryFn: getApplications,
})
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
  <section class="jobs">
    <h1>Jobs</h1>
    <p v-if="isLoading">Chargement…</p>
    <p v-else-if="loadError" class="error">{{ errorMessage(loadError) }}</p>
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
                  v-if="header.column.getCanSort()"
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
                :to="`/job/${row.original.id}`"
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

<style scoped>
.jobs {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  width: 100%;
}

.table-wrap {
  display: block;
  flex: 1;
  min-height: 0;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: 8px;
}

table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  text-align: left;
}

th,
td {
  padding: 10px 12px;
  border-bottom: 1px solid var(--border);
  vertical-align: middle;
}

th {
  position: sticky;
  top: 0;
  z-index: 3;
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

th.crontab,
td.crontab {
  width: 1%;
  white-space: nowrap;
}

th.type select {
  padding: 4px;
  font-size: 12px;
}

.type-cell {
  display: flex;
  justify-content: center;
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
  color: var(--text-h);
  text-decoration: none;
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
