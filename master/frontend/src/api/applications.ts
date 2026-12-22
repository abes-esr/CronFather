import {apiRequest} from './request'
import type {ExecutionWithJob} from './executions'
import type {JobListItem} from './jobs'


export function getApplications() {
  return apiRequest<Application[]>('/api/v1/applications')
}

export function getApplication(id: number) {
  return apiRequest<ApplicationDetails>(`/api/v1/applications/${id}`)
}

export function getApplicationJobs(id: number) {
  return apiRequest<JobListItem[]>(`/api/v1/applications/${id}/jobs`)
}

export function createApplication(name: string, color: string | null) {
  return apiRequest<Application>('/api/v1/applications', {
    method: 'POST',
    body: JSON.stringify({name, color}),
  })
}

export function updateApplication(id: number, name: string, color: string | null) {
  return apiRequest<Application>(`/api/v1/applications/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({name, color}),
  })
}

export function deleteApplication(id: number) {
  return apiRequest<Application>(`/api/v1/applications/${id}`, {
    method: 'DELETE',
  })
}

export function getApplicationExecutions(id: number) {
  return apiRequest<ExecutionWithJob[]>(`/api/v1/applications/${id}/executions`)
}


export interface Application {
  id: number
  name: string
  color: string | null
}

export interface ApplicationDetails extends Application {
  job_count: number
}
