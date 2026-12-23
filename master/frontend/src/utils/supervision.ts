export interface ParsedSupervision {
  startAt: string | null
  pid: string | null
  heartbeats: string[]
  stopAt: string | null
  stopMessage: string | null
  endAt: string | null
  endCode: string | null
  activeDurationMs: number | null
  errors: string[]
}

const detailDateFormat = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'short',
  timeStyle: 'medium',
})

export function parseSupervision(content: string | null | undefined): ParsedSupervision {
  const empty: ParsedSupervision = {
    startAt: null,
    pid: null,
    heartbeats: [],
    stopAt: null,
    stopMessage: null,
    endAt: null,
    endCode: null,
    activeDurationMs: null,
    errors: [],
  }

  if (content == null || content.trim() === '') {
    return {...empty, errors: ['Fichier de supervision manquant']}
  }

  let startAt: string | null = null
  let pid: string | null = null
  const heartbeats: string[] = []
  let stopAt: string | null = null
  let stopMessage: string | null = null
  let endAt: string | null = null
  let endCode: string | null = null
  let validLines = 0

  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) {
      continue
    }
    const parts = line.split(';')
    if (parts.length < 2) {
      continue
    }
    const timestamp = parts[0]!.trim()
    const tag = parts[1]!.trim().toUpperCase()
    const extra = parts.slice(2).join(';').trim()
    if (!timestamp || !tag) {
      continue
    }
    validLines += 1
    switch (tag) {
      case 'START':
        if (startAt == null) {
          startAt = timestamp
          pid = extra || null
        }
        break
      case 'HRTBT':
      case 'HEARTBEAT':
        heartbeats.push(timestamp)
        break
      case 'STOP':
        stopAt = timestamp
        stopMessage = extra || null
        break
      case 'END':
        endAt = timestamp
        endCode = extra || null
        break
      default:
        break
    }
  }

  const errors: string[] = []
  if (validLines === 0) {
    errors.push('Fichier de supervision illisible')
  } else {
    if (!startAt) {
      errors.push('Démarrage non enregistré')
    }
    if (!endAt) {
      errors.push('Exécution non terminée')
    } else {
      if (!stopAt) {
        errors.push('Fin programme absente')
      }
      if (endCode != null && endCode !== '' && endCode !== '0') {
        errors.push(`Code de retour ${endCode}`)
      }
    }
  }

  return {
    startAt,
    pid,
    heartbeats,
    stopAt,
    stopMessage,
    endAt,
    endCode,
    activeDurationMs: durationFromHeartbeats(startAt, heartbeats),
    errors,
  }
}

export function formatSupervisionDate(value: string | null | undefined): string {
  if (!value) {
    return '—'
  }
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) {
    return value
  }
  return detailDateFormat.format(date)
}

export function formatActiveDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) {
    return '—'
  }
  const totalSeconds = Math.round(ms / 1000)
  if (totalSeconds < 1) {
    return "moins d'une seconde"
  }
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const parts: string[] = []
  if (hours > 0) {
    parts.push(`${hours} h`)
  }
  if (minutes > 0) {
    parts.push(`${minutes} min`)
  }
  if (seconds > 0 || parts.length === 0) {
    parts.push(`${seconds} s`)
  }
  return parts.join(' ')
}

function durationFromHeartbeats(startAt: string | null, heartbeats: string[]): number | null {
  if (heartbeats.length === 0) {
    return null
  }
  const last = parseTime(heartbeats[heartbeats.length - 1]!)
  if (last == null) {
    return null
  }
  const first = startAt ? parseTime(startAt) : parseTime(heartbeats[0]!)
  if (first == null) {
    return null
  }
  const ms = last - first
  return ms >= 0 ? ms : null
}

function parseTime(value: string): number | null {
  const time = new Date(value).getTime()
  return Number.isFinite(time) ? time : null
}
