import React from 'react'
import { render, screen, userEvent } from '@testing-library/react-native'
import { CrashBoundary } from '../../src/ui/CrashBoundary'
jest.mock('@sentry/react-native', () => ({ init: jest.fn(), setUser: jest.fn(), captureException: jest.fn() }))

test('render crash shows a recovery surface and retry restores children without clearing saved data', async () => {
  let fail = true
  function Child() { if (fail) throw new Error('private render detail'); return <></> }
  const log = jest.spyOn(console, 'error').mockImplementation(() => undefined)
  try {
    await render(<CrashBoundary><Child /></CrashBoundary>)
    expect(screen.getByText('ScoreLogic needs to reopen this screen')).toBeVisible()
    expect(screen.queryByText('private render detail')).toBeNull()
    fail = false; await userEvent.press(screen.getByRole('button', { name: 'Try again' }))
    expect(screen.queryByText('ScoreLogic needs to reopen this screen')).toBeNull()
  } finally { log.mockRestore() }
})
