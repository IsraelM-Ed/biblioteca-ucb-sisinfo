import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateLateDays, calculateFine, canRegularizeFine } from '../src/lib/business.js'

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
