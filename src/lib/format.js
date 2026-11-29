export const BOLIVIA_TIME_ZONE = 'America/La_Paz'

export const money = (value) =>
  new Intl.NumberFormat('es-BO', { style: 'currency', currency: 'BOB' }).format(Number(value || 0))

export const date = (value) => {
  if (!value) return '—'
  const dateValue = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00-04:00`)
    : new Date(value)
  return new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeZone: BOLIVIA_TIME_ZONE }).format(dateValue)
}

export const dateTime = (value) =>
  value ? new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short', timeZone: BOLIVIA_TIME_ZONE, hourCycle: 'h23' }).format(new Date(value)) : '—'

export function boliviaDateTimeInput(value = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BOLIVIA_TIME_ZONE,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(value))
  const part = (type) => parts.find((item) => item.type === type)?.value
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`
}

export function boliviaDateTimeToIso(value) {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2}))?$/.exec(value)
  if (!match) throw new RangeError('Fecha y hora de Bolivia inválidas')
  const instant = new Date(`${match[1]}:${match[2] || '00'}-04:00`)
  if (Number.isNaN(instant.getTime())) throw new RangeError('Fecha y hora de Bolivia inválidas')
  return instant.toISOString()
}

export const todayIso = () => boliviaDateTimeInput().slice(0, 10)
