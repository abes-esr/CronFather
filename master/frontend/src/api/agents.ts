import {apiRequest} from './request'
import type {JobListItem} from './jobs'


export function getAgents() {
  return apiRequest<AgentListItem[]>('/api/v1/agents')
}

export function getAgent(id: number) {
  return apiRequest<AgentListItem>(`/api/v1/agents/${id}`)
}

export function getAgentJobs(id: number) {
  return apiRequest<JobListItem[]>(`/api/v1/agents/${id}/jobs`)
}

export function createAgent(name: string, host: string) {
  return apiRequest<Agent>('/api/v1/agents', {
    method: 'POST',
    body: JSON.stringify({name, host}),
  })
}

export function updateAgent(id: number, name: string, host: string) {
  return apiRequest<Agent>(`/api/v1/agents/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({name, host}),
  })
}

export function deleteAgent(id: number) {
  return apiRequest<Agent>(`/api/v1/agents/${id}`, {
    method: 'DELETE',
  })
}

export type AgentPingResponse =
  | {ok: true; last_response: string | null}
  | {ok: false; error: string}

export function pingAgent(id: number) {
  return apiRequest<AgentPingResponse>(`/api/v1/agents/${id}/ping`, {
    method: 'POST',
  })
}

export type AgentFetchJobsResponse =
  | {ok: true}
  | {ok: false; error: string}

export function fetchAgentJobs(id: number) {
  return apiRequest<AgentFetchJobsResponse>(`/api/v1/agents/${id}/fetch-jobs`, {
    method: 'POST',
  })
}


export interface Agent {
  id: number
  name: string
  host: string
  last_update: string | null
  last_response: string | null
}

export interface AgentListItem extends Agent {
  job_count: number
}
