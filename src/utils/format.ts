const dateTime = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

export const formatDateTime = (iso: string): string => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? 'Not available' : dateTime.format(date)
}

export const formatTimeAgo = (iso: string, now: number = Date.now()): string => {
  const time = new Date(iso).getTime()
  if (Number.isNaN(time)) return 'Not available'
  const minutes = Math.round((now - time) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return `${Math.round(hours / 24)} d ago`
}

/** Formats a value with unit, or "Not available" when the backend has no measurement. Never invents values. */
export const formatMeasure = (value: number | undefined | null, unit: string, digits = 1): string =>
  value === undefined || value === null || Number.isNaN(value) ? 'Not available' : `${value.toFixed(digits)} ${unit}`

export const formatOptional = (value: string | number | undefined | null): string =>
  value === undefined || value === null || value === '' ? 'Not available' : String(value)
