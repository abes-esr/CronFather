import {apiRequest} from './request'


export function getAgents() {
  return apiRequest<AgentListItem[]>('/v1/agents')
}

export function createAgent(name: string, host: string, scope = 'DEV') {
  return apiRequest<Agent>('/v1/agents', {
    method: 'POST',
    body: JSON.stringify({name, host, scope}),
  })
}

export function updateAgent(id: number, name: string, host: string, scope: string) {
  return apiRequest<Agent>(`/v1/agents/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({name, host, scope}),
  })
}

export function deleteAgent(id: number) {
  return apiRequest<Agent>(`/v1/agents/${id}`, {
    method: 'DELETE',
  })
}


export interface Agent {
  id: number
  name: string
  host: string
  last_update: string | null
  hash_token: string
  scope: string
}

export interface AgentListItem extends Agent {
  job_count: number
}
