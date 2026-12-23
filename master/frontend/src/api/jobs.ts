import {apiRequest} from './request'
import type {Execution} from './executions'


export function getJobs() {
  return apiRequest<JobListItem[]>('/api/v1/jobs')
}

export function getJob(id: number) {
  return apiRequest<JobDetails>(`/api/v1/jobs/${id}`)
}

export function updateJob(
  id: number,
  displayName: string,
  description: string | null,
  applicationId: number | null,
) {
  return apiRequest<Job>(`/api/v1/jobs/${id}/settings`, {
    method: 'PATCH',
    body: JSON.stringify({
      display_name: displayName,
      description,
      application_id: applicationId,
    }),
  })
}

export function deleteJob(id: number) {
  return apiRequest<Job>(`/api/v1/jobs/${id}`, {
    method: 'DELETE',
  })
}

export function getJobExecutions(id: number) {
  return apiRequest<Execution[]>(`/api/v1/jobs/${id}/executions`)
}

export type JobFileKind = 'logfile' | 'errorfile' | 'supervision_file'

export type JobFileResponse =
  | {ok: true; path: string; content: string}
  | {ok: false; path: string; error: string}

export function getJobFile(id: number, query: {kind: JobFileKind} | {path: string}) {
  const params = new URLSearchParams('kind' in query ? {kind: query.kind} : {path: query.path})
  return apiRequest<JobFileResponse>(`/api/v1/jobs/${id}/file?${params}`)
}


export interface Job {
  id: number
  tag_name: string
  display_name: string
  description: string | null
  crontab: string
  logfile: string | null
  errorfile: string | null
  container_name: string | null
  application_id: number | null
  agent_id: number
  supervision_file: string
}

export interface JobListItem extends Job {
  application_name: string | null
  application_color: string | null
  last_execution: string | null
  next_execution: string | null
}

export interface JobDetails extends JobListItem {
  agent_name: string | null
}
