import {apiRequest} from './request'
import type {ExecutionWithJob} from './executions'


export function getApplications() {
  return apiRequest<Application[]>('/v1/applications')
}

export function createApplication(name: string, color: string | null) {
  return apiRequest<Application>('/v1/applications', {
    method: 'POST',
    body: JSON.stringify({name, color}),
  })
}

export function updateApplication(id: number, name: string, color: string | null) {
  return apiRequest<Application>(`/v1/applications/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({name, color}),
  })
}

export function deleteApplication(id: number) {
  return apiRequest<Application>(`/v1/applications/${id}`, {
    method: 'DELETE',
  })
}

export function getApplicationExecutions(id: number) {
  return apiRequest<ExecutionWithJob[]>(`/v1/applications/${id}/executions`)
}


export interface Application {
  id: number
  name: string
  color: string | null
}
