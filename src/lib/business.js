export function calculateLateDays(dueDate, returnDate) {
  const due = new Date(`${dueDate}T12:00:00`)
  const returned = new Date(`${returnDate}T12:00:00`)
  if (Number.isNaN(due.getTime()) || Number.isNaN(returned.getTime())) return 0
  const milliseconds = returned.getTime() - due.getTime()
  return milliseconds > 0 ? Math.ceil(milliseconds / 86400000) : 0
}

export function calculateFine(dueDate, returnDate, finePerDay) {
  return calculateLateDays(dueDate, returnDate) * Math.max(0, Number(finePerDay || 0))
}

export function calculateLateDaysFromTimestamps(dueAt, returnedAt) {
  const due = new Date(dueAt).getTime()
  const returned = new Date(returnedAt).getTime()
  if (!Number.isFinite(due) || !Number.isFinite(returned) || returned <= due) return 0
  return Math.ceil((returned - due) / 86400000)
}

export function canRegularizeFine(fine) {
  return Boolean(fine && fine.status === 'pendiente' && String(fine.receipt || '').trim())
}

export function getLoanStatus(loan, now = Date.now()) {
  if (!loan || loan.status !== 'vigente') return loan?.status

  if (loan.due_at) {
    const dueAt = new Date(loan.due_at).getTime()
    return Number.isFinite(dueAt) && now >= dueAt ? 'vencido' : 'vigente'
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(loan.due_date || '')) {
    const endOfDueDate = new Date(`${loan.due_date}T00:00:00-04:00`).getTime() + 86400000
    return now >= endOfDueDate ? 'vencido' : 'vigente'
  }

  return 'vigente'
}
