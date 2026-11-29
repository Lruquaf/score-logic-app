import test from 'node:test'
import assert from 'node:assert/strict'
import { markTutorialSeen, tutorialSeen } from '../src/core/tutorial.ts'
import { store } from './helpers.ts'

test('a new player has not seen the tutorial; marking it is per player', async () => {
  const database = store()
  assert.equal(await tutorialSeen(database, 'guest-one'), false)
  await markTutorialSeen(database, 'guest-one')
  assert.equal(await tutorialSeen(database, 'guest-one'), true)
  assert.equal(await tutorialSeen(database, 'guest-two'), false)
})

test('an account inherits the flag from a guest merged into it', async () => {
  const database = store()
  await markTutorialSeen(database, 'guest-one')
  await database.saveResource('account-one', '@merged-owners', ['guest-one'])
  assert.equal(await tutorialSeen(database, 'account-one'), true)
})

test('unreadable merge metadata does not hide the tutorial or throw', async () => {
  const database = store()
  await database.saveResource('account-one', '@merged-owners', 'broken')
  assert.equal(await tutorialSeen(database, 'account-one'), false)
})

test('a failing store read never throws: the tutorial counts as seen so it cannot block Home', async () => {
  const database = store()
  database.getResource = async () => { throw new Error('disk') }
  assert.equal(await tutorialSeen(database, 'guest-one'), true)
})

test('deleting the player data forgets the flag', async () => {
  const database = store()
  await markTutorialSeen(database, 'guest-one')
  await database.clearOwner('guest-one')
  assert.equal(await tutorialSeen(database, 'guest-one'), false)
})
