<script setup lang="ts">
import {computed} from 'vue'
import {useQuery} from '@tanstack/vue-query'
import {
  constructFilterFn,
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  columnFilteringFeature,
  filterFn_equals,
  filterFn_greaterThanOrEqualTo,
  filterFn_includesString,
  FlexRender,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  tableFeatures,
  useTable,
  type Header,
} from '@tanstack/vue-table'
import {getAgents, type AgentListItem} from '../api/agents'
import {ApiError} from '../api/request'
import {agentFreshness, formatAgentLastUpdate} from '../utils/agentStatus'

const features = tableFeatures({
  columnFilteringFeature,
  rowSortingFeature,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
})

const columnHelper = createColumnHelper<typeof features, AgentListItem>()

const filterFnFreshness = constructFilterFn({
  filter: (dataValue, filterValue) => (
    agentFreshness(typeof dataValue === 'string' ? dataValue : null) === filterValue
  ),
  autoRemove: val => !val,
})

const columns = columnHelper.columns([
  columnHelper.accessor('name', {
    header: 'Nom',
    filterFn: filterFn_includesString,
    sortFn: sortFn_alphanumeric,
  }),
  columnHelper.accessor('host', {
    header: 'Host',
    filterFn: filterFn_includesString,
    sortFn: sortFn_alphanumeric,
  }),
  columnHelper.accessor('scope', {
    header: 'Scope',
    filterFn: filterFn_equals,
    sortFn: sortFn_alphanumeric,
  }),
  columnHelper.accessor('job_count', {
    header: 'Jobs',
    filterFn: filterFn_greaterThanOrEqualTo,
    sortFn: sortFn_basic,
  }),
  columnHelper.accessor('last_update', {
    header: 'Dernière MAJ',
    filterFn: filterFnFreshness,
    sortFn: sortFn_datetime,
  }),
])

const emptyAgents: AgentListItem[] = []
const {data: agents, error: loadError, isPending: isLoading} = useQuery({
  queryKey: ['agents'],
  queryFn: getAgents,
})
const data = computed(() => agents.value ?? emptyAgents)
const scopes = computed(() => {
  const values = new Set<string>()
  for (const agent of data.value) {
    if (agent.scope) {
      values.add(agent.scope)
    }
  }
  return [...values].sort((a, b) => a.localeCompare(b, 'fr'))
})

const table = useTable({
  features,
  columns,
  data,
  initialState: {
    sorting: [{id: 'last_update', desc: true}],
  },
})

function sortMark(header: Header<typeof features, AgentListItem, unknown>) {
  const sorted = header.column.getIsSorted()
  if (sorted === 'asc') {
    return '▲'
  }
  if (sorted === 'desc') {
    return '▼'
  }
  return '↕'
}

function onTextFilter(header: Header<typeof features, AgentListItem, unknown>, event: Event) {
  header.column.setFilterValue((event.target as HTMLInputElement).value)
}

function onJobCountFilter(header: Header<typeof features, AgentListItem, unknown>, event: Event) {
  const raw = (event.target as HTMLInputElement).value
  header.column.setFilterValue(raw === '' ? undefined : Number(raw))
}

function onSelectFilter(header: Header<typeof features, AgentListItem, unknown>, event: Event) {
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
  <section class="agents">
    <h1>Agents</h1>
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
                  v-if="header.column.id === 'last_update'"
                  :value="String(header.column.getFilterValue() ?? '')"
                  @change="onSelectFilter(header, $event)"
                  @click.stop
                >
                  <option value="">Tous</option>
                  <option value="green">Récent</option>
                  <option value="orange">En retard</option>
                  <option value="red">Inactif</option>
                </select>
                <select
                  v-else-if="header.column.id === 'scope'"
                  :value="String(header.column.getFilterValue() ?? '')"
                  @change="onSelectFilter(header, $event)"
                  @click.stop
                >
                  <option value="">Tous</option>
                  <option v-for="scope in scopes" :key="scope" :value="scope">
                    {{ scope }}
                  </option>
                </select>
                <input
                  v-else-if="header.column.id === 'job_count'"
                  type="number"
                  min="0"
                  step="1"
                  placeholder="Min."
                  :value="header.column.getFilterValue() ?? ''"
                  @input="onJobCountFilter(header, $event)"
                  @click.stop
                />
                <input
                  v-else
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
            <td :colspan="columns.length">Aucun agent.</td>
          </tr>
          <tr v-for="row in table.getRowModel().rows" :key="row.id">
            <td v-for="cell in row.getAllCells()" :key="cell.id">
              <RouterLink
                v-if="cell.column.id === 'name'"
                class="agent-link"
                :to="{name: 'agent', params: {id: String(row.original.id)}}"
              >
                {{ row.original.name }}
              </RouterLink>
              <span
                v-else-if="cell.column.id === 'last_update'"
                class="freshness"
              >
                <span
                  class="badge"
                  :class="agentFreshness(row.original.last_update)"
                  :title="formatAgentLastUpdate(row.original.last_update)"
                />
                {{ formatAgentLastUpdate(row.original.last_update) }}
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
.agents {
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

.agent-link {
  color: inherit;
  text-decoration: none;
  cursor: pointer;
}

.agent-link:hover {
  text-decoration: underline;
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

.error {
  color: #c0392b;
}
</style>
