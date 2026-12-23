<script setup lang="ts">
import {computed, ref} from 'vue'
import {useRouter} from 'vue-router'
import {useMutation, useQuery, useQueryClient} from '@tanstack/vue-query'
import {
  constructFilterFn,
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  columnFilteringFeature,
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
import {toast} from 'vue-sonner'
import {getAgents, pingAgent, type AgentListItem} from '../api/agents'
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
  columnHelper.accessor('job_count', {
    header: 'Jobs',
    filterFn: filterFn_greaterThanOrEqualTo,
    sortFn: sortFn_basic,
  }),
  columnHelper.accessor('last_response', {
    header: 'Dernière réponse',
    filterFn: filterFnFreshness,
    sortFn: sortFn_datetime,
  }),
  columnHelper.display({
    id: 'ping',
    header: '',
    enableSorting: false,
    enableColumnFilter: false,
  }),
])

const emptyAgents: AgentListItem[] = []
const router = useRouter()
const queryClient = useQueryClient()
const {data: agents, error: loadError, isPending: isLoading} = useQuery({
  queryKey: ['agents'],
  queryFn: getAgents,
})
const data = computed(() => agents.value ?? emptyAgents)
const pingErrors = ref<Record<number, string>>({})

function errorMessage(error: unknown) {
  if (error instanceof ApiError) {
    return error.message
  }
  if (error instanceof Error) {
    return error.message
  }
  return 'Une erreur est survenue'
}

function agentLabel(id: number) {
  return agents.value?.find(agent => agent.id === id)?.name ?? 'Agent'
}

const pingMutation = useMutation({
  mutationFn: pingAgent,
  onSuccess: async (result, id) => {
    const name = agentLabel(id)
    if (!result.ok) {
      pingErrors.value = {...pingErrors.value, [id]: result.error}
      toast.error(`Ping de « ${name} » : ${result.error}`)
      return
    }
    pingErrors.value = {...pingErrors.value, [id]: ''}
    toast.success(`« ${name} » a répondu`)
    await queryClient.invalidateQueries({queryKey: ['agents']})
  },
  onError: (error, id) => {
    const message = errorMessage(error)
    pingErrors.value = {...pingErrors.value, [id]: message}
    toast.error(`Ping de « ${agentLabel(id)} » : ${message}`)
  },
})

const pingAllError = ref('')

const pingAllMutation = useMutation({
  mutationFn: async (ids: number[]) => Promise.all(ids.map(async id => {
    try {
      return {id, result: await pingAgent(id)}
    } catch (error) {
      return {id, result: {ok: false as const, error: errorMessage(error)}}
    }
  })),
  onSuccess: async results => {
    const next: Record<number, string> = {}
    for (const {id, result} of results) {
      next[id] = result.ok ? '' : result.error
    }
    pingErrors.value = next
    pingAllError.value = failedPingSummary(next)
    if (pingAllError.value) {
      toast.error(pingAllError.value)
    } else {
      toast.success('Tous les agents ont répondu')
    }
    await queryClient.invalidateQueries({queryKey: ['agents']})
  },
  onError: error => {
    pingAllError.value = errorMessage(error)
    toast.error(pingAllError.value)
  },
})

function failedPingSummary(errors: Record<number, string>) {
  const failed = Object.values(errors).filter(Boolean).length
  if (failed === 0) {
    return ''
  }
  return failed === 1
    ? '1 agent sans réponse'
    : `${failed} agents sans réponse`
}

function pingRow(id: number) {
  pingErrors.value = {...pingErrors.value, [id]: ''}
  pingMutation.mutate(id)
}

function openAgent(id: number) {
  router.push({name: 'agent', params: {id: String(id)}})
}

function pingAll() {
  const ids = data.value.map(agent => agent.id)
  if (ids.length === 0) {
    return
  }
  pingErrors.value = {}
  pingAllError.value = ''
  pingAllMutation.mutate(ids)
}

function isPingingAll() {
  return pingAllMutation.isPending.value
}

function isPinging(id: number) {
  return isPingingAll() || (pingMutation.isPending.value && pingMutation.variables.value === id)
}

const canPingAll = computed(() => (
  !isPingingAll()
  && !pingMutation.isPending.value
  && data.value.length > 0
))

const pingAllTitle = computed(() => pingAllError.value || 'Ping tous les agents')

const table = useTable({
  features,
  columns,
  data,
  initialState: {
    sorting: [{id: 'last_response', desc: true}],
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
            <th
              v-for="header in group.headers"
              :key="header.id"
              :class="{ping: header.column.id === 'ping'}"
            >
              <button
                v-if="header.column.id === 'ping'"
                type="button"
                class="ping-btn"
                :disabled="!canPingAll"
                :title="pingAllTitle"
                @click="pingAll"
              >
                Ping
              </button>
              <div v-else class="th">
                <button
                  type="button"
                  class="sort"
                  @click="header.column.getToggleSortingHandler()?.($event)"
                >
                  <FlexRender :header="header"/>
                  <span class="dir">{{ sortMark(header) }}</span>
                </button>
                <select
                  v-if="header.column.id === 'last_response'"
                  :value="String(header.column.getFilterValue() ?? '')"
                  @change="onSelectFilter(header, $event)"
                  @click.stop
                >
                  <option value="">Tous</option>
                  <option value="green">Récent</option>
                  <option value="orange">En retard</option>
                  <option value="red">Inactif</option>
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
          <tr
            v-for="row in table.getRowModel().rows"
            :key="row.id"
            class="agent-row"
            @click="openAgent(row.original.id)"
          >
            <td
              v-for="cell in row.getAllCells()"
              :key="cell.id"
              :class="{ping: cell.column.id === 'ping'}"
              @click="cell.column.id === 'ping' ? $event.stopPropagation() : undefined"
            >
              <RouterLink
                v-if="cell.column.id === 'name'"
                class="agent-link"
                :to="{name: 'agent', params: {id: String(row.original.id)}}"
              >
                {{ row.original.name }}
              </RouterLink>
              <span
                v-else-if="cell.column.id === 'last_response'"
                class="freshness"
              >
                <span
                  class="badge"
                  :class="agentFreshness(row.original.last_response)"
                  :title="formatAgentLastUpdate(row.original.last_response)"
                />
                {{ formatAgentLastUpdate(row.original.last_response) }}
              </span>
              <button
                v-else-if="cell.column.id === 'ping'"
                type="button"
                class="ping-btn"
                :disabled="isPinging(row.original.id)"
                :title="pingErrors[row.original.id] || 'Envoyer un ping'"
                @click.stop="pingRow(row.original.id)"
              >
                Ping
              </button>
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

th.ping,
td.ping {
  width: 88px;
  text-align: right;
}

.ping-btn {
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg);
  color: var(--text-h);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.ping-btn:hover:not(:disabled) {
  border-color: var(--accent-border);
  background: var(--accent-bg);
}

.ping-btn:disabled {
  opacity: 0.6;
  cursor: default;
}

tbody tr:last-child td {
  border-bottom: none;
}

.agent-row {
  cursor: pointer;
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
