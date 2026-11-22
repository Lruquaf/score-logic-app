import test from 'node:test'
import assert from 'node:assert/strict'
import { entranceDelay } from '../src/ui/motion/entrance-timing.ts'
import { motion } from '../src/ui/theme/tokens.ts'

test('entrance delays follow the spec stagger', () => {
  assert.equal(entranceDelay('block', 0), 0)
  assert.equal(entranceDelay('table', 3), 60 + 3 * 40)
  assert.equal(entranceDelay('fixture', 5), 300 + 5 * 50)
})

test('the last table row and fixture finish within one second', () => {
  assert.ok(entranceDelay('table', 3) + motion.entrance.item <= 1000)
  assert.ok(entranceDelay('fixture', 5) + motion.entrance.item <= 1000)
})
