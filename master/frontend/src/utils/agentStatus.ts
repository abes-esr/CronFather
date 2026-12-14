/** Last update within this window is green. */
export const AGENT_STATUS_GREEN_MS = 2 * 60 * 60 * 1000
/** Last update within this window (but older than green) is orange. */
export const AGENT_STATUS_ORANGE_MS = 2 * 24 * 60 * 60 * 1000

export type AgentFreshness = 'green' | 'orange' | 'red'

export function agentFreshness(lastUpdate: string | null, now = Date.now()): AgentFreshness {
  if (!lastUpdate) {
    return 'red'
  }
  const then = new Date(lastUpdate).getTime()
  if (!Number.isFinite(then)) {
    return 'red'
  }
  const age = now - then
  if (age <= AGENT_STATUS_GREEN_MS) {
    return 'green'
  }
  if (age <= AGENT_STATUS_ORANGE_MS) {
    return 'orange'
  }
  return 'red'
}

const dateTimeFormat = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'short',
  timeStyle: 'short',
})

export function formatDateTime(value: string | null): string {
  if (!value) {
    return 'Jamais'
  }
  const then = new Date(value)
  if (!Number.isFinite(then.getTime())) {
    return 'Jamais'
  }
  return dateTimeFormat.format(then)
}

export function formatAgentLastUpdate(lastUpdate: string | null): string {
  return formatDateTime(lastUpdate)
}
