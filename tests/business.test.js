import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateLateDays, calculateFine, canRegularizeFine, getLoanStatus } from '../src/lib/business.js'

test('same-day return does not generate late days', () => {
  assert.equal(calculateLateDays('2026-11-29', '2026-11-29'), 0)
  assert.equal(calculateFine('2026-11-29', '2026-11-29', 5), 0)
})

test('return after due date calculates full calendar late days', () => {
  assert.equal(calculateLateDays('2026-11-29', '2026-12-02'), 3)
  assert.equal(calculateFine('2026-11-29', '2026-12-02', 5), 15)
})

test('regularization requires pending fine and receipt', () => {
  assert.equal(canRegularizeFine({ status: 'pendiente', receipt: 'CONST-1' }), true)
  assert.equal(canRegularizeFine({ status: 'pendiente', receipt: '' }), false)
  assert.equal(canRegularizeFine({ status: 'saldada', receipt: 'CONST-1' }), false)
})

test('loan becomes overdue at its Bolivia due instant', () => {
  const loan = { status: 'vigente', due_at: '2026-11-30T15:44:00.000Z' }
  const dueAt = Date.parse(loan.due_at)

  assert.equal(getLoanStatus(loan, dueAt - 1), 'vigente')
  assert.equal(getLoanStatus(loan, dueAt), 'vencido')
  assert.equal(getLoanStatus({ ...loan, status: 'devuelto' }, dueAt), 'devuelto')
})

test('date-only loans remain active through the due date in Bolivia', () => {
  const loan = { status: 'vigente', due_date: '2026-11-30' }
  const endOfDueDate = Date.parse('2026-12-01T04:00:00.000Z')

  assert.equal(getLoanStatus(loan, endOfDueDate - 1), 'vigente')
  assert.equal(getLoanStatus(loan, endOfDueDate), 'vencido')
})
