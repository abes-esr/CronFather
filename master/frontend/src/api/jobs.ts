import {apiRequest} from './request'
import type {Execution} from './executions'


export function getJobs() {
  return apiRequest<Job[]>('/v1/jobs')
}

export function updateJob(
  id: number,
  displayName: string,
  description: string | null,
  applicationId: number | null,
) {
  return apiRequest<Job>(`/v1/jobs/${id}/settings`, {
    method: 'PATCH',
    body: JSON.stringify({
      display_name: displayName,
      description,
      application_id: applicationId,
    }),
  })
}

export function deleteJob(id: number) {
  return apiRequest<Job>(`/v1/jobs/${id}`, {
    method: 'DELETE',
  })
}

export function getJobExecutions(id: number) {
  return apiRequest<Execution[]>(`/v1/jobs/${id}/executions`)
}


export interface Job {
  id: number
  tag_name: string
  display_name: string
  description: string | null
  crontab: string
  logfile: string | null
  errorfile: string | null
  application_id: number | null
  agent_id: number
  supervision_file: string
}
