const API_URL = String(import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')


export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}


export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const res = await fetch(`${API_URL}${path}`, {...init, headers})
  if (!res.ok) {
    throw new ApiError(res.status, await res.text())
  }
  return await res.json() as T
}
