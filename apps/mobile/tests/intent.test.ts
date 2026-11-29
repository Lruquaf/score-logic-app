import assert from 'node:assert/strict'
import { test } from 'node:test'
import { routeForIntent } from '../src/ui/navigation/intent.ts'

test('routeForIntent maps stored tab intents and targets to stack routes', () => {
  assert.deepEqual(routeForIntent({ tab: 'Home' }), { name: 'Home' })
  assert.deepEqual(routeForIntent({ tab: 'Daily' }), { name: 'Home' })
  assert.deepEqual(routeForIntent({ tab: 'Campaign' }), { name: 'Home' })
  assert.deepEqual(routeForIntent({ tab: 'Stats' }), { name: 'Stats' })
  assert.deepEqual(routeForIntent({ target: 'ckscorepuzzledaily000000002' }), { name: 'Game', params: { target: 'ckscorepuzzledaily000000002' } })
})

test('a stored "campaign" target is a legacy destination and opens Home, never a puzzle', () => {
  assert.deepEqual(routeForIntent({ target: 'campaign' }), { name: 'Home' })
})
