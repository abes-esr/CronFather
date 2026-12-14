import {apiRequest} from './request'


export function getExecutions() {
  return apiRequest<Execution[]>('/v1/executions')
}

export function deleteExecution(id: number | string) {
  return apiRequest<Execution>(`/v1/executions/${id}`, {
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
}

export interface ExecutionWithJob extends Execution {
  tag_name: string
  display_name: string
}
