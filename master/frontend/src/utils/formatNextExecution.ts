import {differenceInMinutes, formatDistanceStrict, formatRelative} from 'date-fns'
import {fr} from 'date-fns/locale'

const NEAR_MINUTES = 60

const formatRelativeLocale = {
  lastWeek: "eeee 'dernier à' H'h'mm",
  yesterday: "'Hier à' H'h'mm",
  today: "'Aujourd’hui à' H'h'mm",
  tomorrow: "'Demain à' H'h'mm",
  nextWeek: "eeee 'à' H'h'mm",
  other: "dd/MM/yyyy 'à' H'h'mm",
} as const

const locale = {
  ...fr,
  formatRelative: (token: keyof typeof formatRelativeLocale) => formatRelativeLocale[token],
}

export function formatNextExecutionHover(value: string | null, now = new Date()): string {
  if (!value) {
    return ''
  }
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) {
    return ''
  }
  const minutes = differenceInMinutes(date, now)
  if (minutes >= 0 && minutes < NEAR_MINUTES) {
    return capitalize(formatDistanceStrict(date, now, {addSuffix: true, locale: fr}))
  }
  return capitalize(formatRelative(date, now, {locale}))
}

function capitalize(text: string): string {
  if (!text) {
    return text
  }
  return text.charAt(0).toUpperCase() + text.slice(1)
}
