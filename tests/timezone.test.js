import test from 'node:test'
import assert from 'node:assert/strict'
import { boliviaDateTimeInput, boliviaDateTimeToIso, date, dateTime } from '../src/lib/format.js'

test('Bolivia local date-time converts to the matching UTC instant', () => {
  assert.equal(boliviaDateTimeToIso('2026-11-29T13:30'), '2026-11-29T17:30:00.000Z')
})

test('UTC instants are shown and populated as Bolivia local time', () => {
  assert.equal(boliviaDateTimeInput('2026-11-29T17:30:00.000Z'), '2026-11-29T13:30')
  assert.match(dateTime('2026-11-29T17:30:00.000Z'), /13:30/)
})

test('date-only database values keep the same calendar day in Bolivia', () => {
  assert.match(date('2026-11-29'), /29/)
})
