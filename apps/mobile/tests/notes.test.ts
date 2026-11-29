import assert from 'node:assert/strict'
import { test } from 'node:test'
import { candidateMarks, formatCandidates, parseCandidates } from '../src/core/notes.ts'

test('parseCandidates reads sorted unique candidates', () => {
  assert.deepEqual(parseCandidates('2,3'), [2, 3])
  assert.deepEqual(parseCandidates('3,2,2'), [2, 3])
  assert.deepEqual(parseCandidates(''), [])
  assert.deepEqual(parseCandidates('0,19'), [0, 19])
})
test('parseCandidates treats anything else as a legacy free-text note', () => {
  assert.equal(parseCandidates('maybe 2'), null)
  assert.equal(parseCandidates('20'), null)
  assert.equal(parseCandidates('2,'), null)
  assert.equal(parseCandidates('2, 3'), null)
  assert.equal(parseCandidates('1,2,100'), null)
})
test('formatCandidates sorts and dedupes', () => {
  assert.equal(formatCandidates([3, 1, 3]), '1,3')
  assert.equal(formatCandidates([]), '')
})
test('candidateMarks collapses 10 and above into one "10+" mark inside a 3x3 grid', () => {
  assert.deepEqual(candidateMarks([3, 1]), ['1', '3'])
  assert.deepEqual(candidateMarks([2, 12, 15]), ['2', '10+'])
  assert.equal(candidateMarks([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]).length, 9)
  assert.deepEqual(candidateMarks([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11]), ['0', '1', '2', '3', '4', '5', '6', '7', '10+'])
})
