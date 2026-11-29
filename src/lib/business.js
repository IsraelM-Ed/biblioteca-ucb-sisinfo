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

export function canRegularizeFine(fine) {
  return Boolean(fine && fine.status === 'pendiente' && String(fine.receipt || '').trim())
}
