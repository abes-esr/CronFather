<script setup lang="ts">
import {computed, ref} from 'vue'
import {useQuery} from '@tanstack/vue-query'
import {
  constructFilterFn,
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  columnFilteringFeature,
  filterFn_equals,
  filterFn_includesString,
  FlexRender,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_datetime,
  tableFeatures,
  useTable,
  type Header,
} from '@tanstack/vue-table'
import {getApplications} from '../api/applications'
import {getExecutions, type ExecutionListItem} from '../api/executions'
import {ApiError} from '../api/request'
import {formatDateTime} from '../utils/agentStatus'
import ApplicationBadge from '../components/ApplicationBadge.vue'
import ExecutionDetail from '../components/ExecutionDetail.vue'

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

const columnHelper = createColumnHelper<typeof features, ExecutionListItem>()

const filterFnApplication = constructFilterFn({
  filter: (_dataValue, filterValue, row) => {
    if (filterValue === 'none') {
      return row.original.application_id == null
    }
    return row.original.application_id === Number(filterValue)
  },
  autoRemove: val => !val,
})

const filterFnAgent = constructFilterFn({
  filter: (_dataValue, filterValue, row) => {
    if (filterValue === 'none') {
      return !row.original.agent_name
    }
    return row.original.agent_name === filterValue
  },
  autoRemove: val => !val,
})

const columns = columnHelper.columns([
  columnHelper.accessor('start_timestamp', {
    header: 'Début',
    enableColumnFilter: false,
    sortFn: sortFn_datetime,
  }),
  columnHelper.accessor(row => row.display_name || row.tag_name || '', {
    id: 'job_name',
    header: 'Job',
    filterFn: filterFn_includesString,
    sortFn: sortFn_alphanumeric,
  }),
  columnHelper.accessor('application_name', {
    header: 'Application',
    filterFn: filterFnApplication,
    sortFn: sortFn_alphanumeric,
  }),
  columnHelper.accessor('agent_name', {
    header: 'Agent',
    filterFn: filterFnAgent,
    sortFn: sortFn_alphanumeric,
  }),
  columnHelper.accessor('status', {
    header: 'Statut',
    filterFn: filterFn_equals,
    sortFn: sortFn_alphanumeric,
  }),
])

const emptyExecutions: ExecutionListItem[] = []
const {data: executions, error: loadError, isPending: isLoading} = useQuery({
  queryKey: ['executions'],
  queryFn: getExecutions,
})
const {data: applications} = useQuery({
  queryKey: ['applications'],
  queryFn: getApplications,
})
const data = computed(() => executions.value ?? emptyExecutions)
const agents = computed(() => {
  const values = new Set<string>()
  for (const execution of data.value) {
    if (execution.agent_name) {
      values.add(execution.agent_name)
    }
  }
  return [...values].sort((a, b) => a.localeCompare(b, 'fr'))
})

const table = useTable({
  features,
  columns,
  data,
  getRowId: (row: ExecutionListItem) => String(row.id),
  initialState: {
    sorting: [{id: 'start_timestamp', desc: true}],
  },
})

function jobLabel(execution: ExecutionListItem) {
  return execution.display_name || execution.tag_name || 'Job supprimé'
}

function statusLabel(status: string) {
  return STATUS_LABELS[status] ?? status
}

function sortMark(header: Header<typeof features, ExecutionListItem, unknown>) {
  const sorted = header.column.getIsSorted()
  if (sorted === 'asc') {
    return '▲'
  }
  if (sorted === 'desc') {
    return '▼'
  }
  return '↕'
}

function onTextFilter(header: Header<typeof features, ExecutionListItem, unknown>, event: Event) {
  header.column.setFilterValue((event.target as HTMLInputElement).value)
}

function onSelectFilter(header: Header<typeof features, ExecutionListItem, unknown>, event: Event) {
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

const selectedExecution = ref<ExecutionListItem | null>(null)

function openExecution(execution: ExecutionListItem) {
  selectedExecution.value = execution
}

function closeExecution() {
  selectedExecution.value = null
}
</script>

<template>
  <section class="executions">
    <h1>Dernières exécutions</h1>
    <p v-if="isLoading">Chargement…</p>
    <p v-else-if="loadError" class="error">{{ errorMessage(loadError) }}</p>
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
                  v-else-if="header.column.id === 'agent_name'"
                  :value="String(header.column.getFilterValue() ?? '')"
                  @change="onSelectFilter(header, $event)"
                  @click.stop
                >
                  <option value="">Tous</option>
                  <option value="none">Aucun</option>
                  <option v-for="agent in agents" :key="agent" :value="agent">
                    {{ agent }}
                  </option>
                </select>
                <select
                  v-else-if="header.column.id === 'status'"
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
                <input
                  v-else-if="header.column.id === 'job_name'"
                  type="search"
                  placeholder="Filtrer…"
                  :value="String(header.column.getFilterValue() ?? '')"
                  @input="onTextFilter(header, $event)"
                  @click.stop
                />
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
              <RouterLink
                v-else-if="cell.column.id === 'job_name' && (row.original.display_name || row.original.tag_name)"
                class="job-link"
                :to="{name: 'job', params: {id: String(row.original.job_id)}}"
                @click.stop
              >
                {{ jobLabel(row.original) }}
              </RouterLink>
              <span v-else-if="cell.column.id === 'job_name'">
                {{ jobLabel(row.original) }}
              </span>
              <ApplicationBadge
                v-else-if="cell.column.id === 'application_name'"
                :name="row.original.application_name"
                :color="row.original.application_color"
                :to="row.original.application_id ? {name: 'application', params: {id: String(row.original.application_id)}} : undefined"
                @click.stop
              />
              <RouterLink
                v-else-if="cell.column.id === 'agent_name' && row.original.agent_id && row.original.agent_name"
                class="job-link"
                :to="{name: 'agent', params: {id: String(row.original.agent_id)}}"
                @click.stop
              >
                {{ row.original.agent_name }}
              </RouterLink>
              <span v-else-if="cell.column.id === 'agent_name'">
                {{ row.original.agent_name || '—' }}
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
    <ExecutionDetail
      v-if="selectedExecution"
      :execution="selectedExecution"
      @close="closeExecution"
    />
  </section>
</template>

<style scoped>
.executions {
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

input,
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

.status {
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
