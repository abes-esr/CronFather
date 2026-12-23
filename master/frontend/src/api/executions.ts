import {apiRequest} from './request'


export function getExecutions() {
  return apiRequest<ExecutionListItem[]>('/api/v1/executions')
}

export function getErrorExecutions() {
  return apiRequest<ExecutionListItem[]>('/api/v1/executions/errors')
}

export function deleteExecution(id: number | string) {
  return apiRequest<Execution>(`/api/v1/executions/${id}`, {
    method: 'DELETE',
  })
}


export interface Execution {
  id: number | string
  job_id: number
  start_timestamp: string
  status: string
  pid: number | null
  last_time_alive: string | null
  supervision: string | null
}

export interface ExecutionWithJob extends Execution {
  tag_name: string
  display_name: string
}

export interface ExecutionListItem extends Execution {
  tag_name: string | null
  display_name: string | null
  application_id: number | null
  application_name: string | null
  application_color: string | null
  agent_id: number | null
  agent_name: string | null
}
