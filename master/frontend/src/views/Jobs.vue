<script setup lang="ts">
import {computed, onMounted, onUnmounted, ref} from 'vue'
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

const columns = columnHelper.columns([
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
  columnHelper.display({
    id: 'actions',
    header: '',
    enableSorting: false,
    enableColumnFilter: false,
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

const table = useTable({
  features,
  columns,
  data,
  initialState: {
    sorting: [{id: 'last_execution', desc: true}],
  },
})

type JobMenu = {
  jobId: number
  top: number
  right: number
}

const menu = ref<JobMenu | null>(null)
const copiedPath = ref('')
let copiedTimer: ReturnType<typeof setTimeout> | undefined

const menuJob = computed(() => {
  if (!menu.value) {
    return null
  }
  return data.value.find(job => job.id === menu.value?.jobId) ?? null
})

const menuItems = computed(() => {
  const job = menuJob.value
  if (!job) {
    return []
  }
  const items: {label: string; path: string}[] = []
  if (job.logfile) {
    items.push({label: 'Copier logfile', path: job.logfile})
  }
  if (job.errorfile) {
    items.push({label: 'Copier errorfile', path: job.errorfile})
  }
  if (job.supervision_file) {
    items.push({label: 'Copier supervision_file', path: job.supervision_file})
  }
  return items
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

function closeMenu() {
  menu.value = null
  copiedPath.value = ''
}

function toggleMenu(job: JobListItem, event: MouseEvent) {
  event.stopPropagation()
  if (menu.value?.jobId === job.id) {
    closeMenu()
    return
  }
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  copiedPath.value = ''
  menu.value = {
    jobId: job.id,
    top: rect.bottom + 4,
    right: window.innerWidth - rect.right,
  }
}

async function copyPath(path: string) {
  try {
    await navigator.clipboard.writeText(path)
    copiedPath.value = path
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => {
      closeMenu()
    }, 800)
  } catch {
    closeMenu()
  }
}

function onDocumentClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null
  if (target?.closest('[data-job-actions]')) {
    return
  }
  closeMenu()
}

function onDocumentKey(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    closeMenu()
  }
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onDocumentKey)
  window.addEventListener('scroll', closeMenu, true)
})

onUnmounted(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onDocumentKey)
  window.removeEventListener('scroll', closeMenu, true)
  clearTimeout(copiedTimer)
})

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
              :class="{actions: header.column.id === 'actions'}"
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
              :class="{actions: cell.column.id === 'actions'}"
            >
              <RouterLink
                v-if="cell.column.id === 'display_name'"
                class="job-link"
                :to="`/job/${row.original.id}`"
              >
                {{ row.original.display_name }}
              </RouterLink>
              <span
                v-else-if="cell.column.id === 'application_name'"
                class="app"
              >
                <span
                  v-if="row.original.application_color"
                  class="swatch"
                  :style="{background: row.original.application_color}"
                />
                {{ row.original.application_name || 'Aucune' }}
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
              <button
                v-else-if="cell.column.id === 'actions'"
                type="button"
                class="menu-btn"
                data-job-actions
                title="Actions"
                :aria-expanded="menu?.jobId === row.original.id"
                aria-haspopup="menu"
                @click="toggleMenu(row.original, $event)"
              >
                ⋮
              </button>
              <FlexRender v-else :cell="cell"/>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div
      v-if="menu && menuItems.length > 0"
      class="menu"
      data-job-actions
      role="menu"
      :style="{top: `${menu.top}px`, right: `${menu.right}px`}"
    >
      <button
        v-for="item in menuItems"
        :key="item.path"
        type="button"
        role="menuitem"
        @click="copyPath(item.path)"
      >
        {{ copiedPath === item.path ? 'Copié' : item.label }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.jobs {
  display: flex;
  flex-direction: column;
  min-height: 0;
  width: 100%;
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

th.actions,
td.actions {
  width: 44px;
  text-align: right;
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

.app {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.swatch {
  width: 12px;
  height: 12px;
  border-radius: 4px;
  border: 1px solid var(--border);
  flex-shrink: 0;
}

.menu-btn {
  padding: 4px 8px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg);
  color: var(--text-h);
  cursor: pointer;
  font: inherit;
  line-height: 1;
}

.menu-btn:hover,
.menu-btn[aria-expanded='true'] {
  border-color: var(--accent-border);
  background: var(--accent-bg);
}

.menu {
  position: fixed;
  z-index: 20;
  flex-direction: column;
  min-width: 220px;
  padding: 6px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg);
  box-shadow: var(--shadow);
}

.menu button {
  padding: 8px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text-h);
  cursor: pointer;
  font: inherit;
  text-align: left;
}

.menu button:hover {
  background: var(--accent-bg);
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
