import { AccessibilityInfo, Alert } from 'react-native'
import * as Linking from 'expo-linking'
import { act, fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native'
import { DeleteScreen } from '../../src/ui/screens/account/DeleteScreen'
import type { Services } from '../../src/ui/services'
import { openApp } from './support/app-harness'
import { origin } from '../helpers'

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false)
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({ remove: jest.fn() })
})
afterEach(() => { jest.restoreAllMocks(); jest.clearAllMocks() })

const openAccount = async () => { await userEvent.press(screen.getByRole('button', { name: 'Account' })); await screen.findByTestId('account-screen') }
const fillRegister = async (confirm = 'test-password', username = 'Star_Player') => {
  await fireEvent.changeText(screen.getByLabelText('Email'), 'player@example.invalid')
  await fireEvent.changeText(screen.getByLabelText('Username'), username)
  await fireEvent.changeText(screen.getByLabelText('Password'), 'test-password')
  await fireEvent.changeText(screen.getByLabelText('Confirm password'), confirm)
}

test('guest account shows "Playing as guest", Create account first and Sign in second', async () => {
  const h = await openApp()
  try {
    await openAccount()
    expect(screen.getByText('Playing as guest')).toBeVisible()
    const names = screen.getAllByRole('button').map(button => button.props.accessibilityLabel)
    expect(names.indexOf('Create account')).toBeGreaterThan(-1)
    expect(names.indexOf('Create account')).toBeLessThan(names.indexOf('Sign in'))
    expect(screen.getByText('Your guest progress moves into your account when you sign up.')).toBeVisible()
    for (const name of ['How to play', 'Privacy', 'Support']) expect(screen.getByRole('button', { name })).toBeVisible()
    expect(screen.getByText('Version')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull()
  } finally { await h.close() }
})

test('signed-in account shows the username instead of the email, Sign out and a separate danger Delete account', async () => {
  const h = await openApp({ signedIn: true })
  try {
    await openAccount()
    expect(screen.getByText('@Star_Player')).toBeVisible()
    expect(screen.queryByText('player@example.invalid')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Create account' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Delete account' })).toBeVisible()
    expect(screen.getByTestId('delete-account-zone')).toBeVisible()
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined)
    await userEvent.press(screen.getByRole('button', { name: 'Sign out' }))
    expect(alert).toHaveBeenCalledWith('Sign out?', expect.any(String), expect.any(Array))
  } finally { await h.close() }
})

test('successful registration returns to the original intent', async () => {
  const h = await openApp()
  try {
    await openAccount()
    await userEvent.press(screen.getByRole('button', { name: 'Create account' }))
    await fillRegister()
    await userEvent.press(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByTestId('home-screen')).toBeVisible()
    expect(h.services.runtime.getSnapshot().identity!.isAnonymous).toBe(false)
    expect(h.authBodies).toHaveLength(1)
  } finally { await h.close() }
})

test('a rejected sign-in remains editable and a successful retry returns to the original intent', async () => {
  const h = await openApp({ wrongLogin: true })
  try {
    await openAccount()
    await userEvent.press(screen.getByRole('button', { name: 'Sign in' }))
    await fireEvent.changeText(screen.getByLabelText('Email'), 'player@example.invalid')
    await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong-password')
    await userEvent.press(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Email or password is incorrect.')).toBeVisible()
    expect(screen.getByLabelText('Email').props.value).toBe('player@example.invalid')
    await fireEvent.changeText(screen.getByLabelText('Password'), 'correct-password')
    await userEvent.press(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByTestId('home-screen')).toBeVisible()
    await waitFor(() => expect(screen.queryByLabelText('Email')).toBeNull())
    expect(h.services.runtime.getSnapshot().identity!.email).toBe('player@example.invalid')
    expect(h.authBodies[1].guestBarrier).toEqual({ commandsSettled: true, draftsSynced: true })
  } finally { await h.close() }
})

test('registration checks confirmation; guest continuation returns without an auth request', async () => {
  const h = await openApp()
  try {
    await openAccount()
    await userEvent.press(screen.getByRole('button', { name: 'Create account' }))
    await fillRegister('different-password')
    await userEvent.press(screen.getByRole('button', { name: 'Create account' }))
    expect(screen.getByText('The passwords do not match.')).toBeVisible()
    expect(h.authBodies).toHaveLength(0)
    await userEvent.press(screen.getByRole('button', { name: 'Continue as guest' }))
    await waitFor(() => expect(screen.queryByLabelText('Email')).toBeNull())
    expect(await screen.findByTestId('home-screen')).toBeVisible()
    expect(h.authBodies).toHaveLength(0)
  } finally { await h.close() }
})

test('account fields have visible labels and hardware submit uses the same validated register action', async () => {
  const h = await openApp()
  try {
    await openAccount()
    await userEvent.press(screen.getByRole('button', { name: 'Create account' }))
    for (const text of ['Email', 'Password', 'Confirm password']) expect(screen.getByText(text, { exact: true })).toBeVisible()
    // An invalid submit via the keyboard is rejected by the same validation.
    await fireEvent.changeText(screen.getByLabelText('Email'), 'player@example.invalid')
    await fireEvent.changeText(screen.getByLabelText('Password'), 'short')
    await fireEvent.changeText(screen.getByLabelText('Confirm password'), 'short')
    await fireEvent(screen.getByLabelText('Confirm password'), 'submitEditing')
    expect(await screen.findByText('Enter a valid email and a password of 8–128 characters.')).toBeVisible()
    expect(h.authBodies).toHaveLength(0)
    await fillRegister()
    await fireEvent(screen.getByLabelText('Confirm password'), 'submitEditing')
    expect(await screen.findByTestId('home-screen')).toBeVisible()
    await waitFor(() => expect(screen.queryByLabelText('Email')).toBeNull())
    expect(h.authBodies).toHaveLength(1)
    // Focus shows the field-coloured ring.
  } finally { await h.close() }
})

test('a focused field shows the field ring', async () => {
  const h = await openApp()
  try {
    await openAccount()
    await userEvent.press(screen.getByRole('button', { name: 'Sign in' }))
    const email = screen.getByLabelText('Email')
    await fireEvent(email, 'focus')
    expect(screen.getByLabelText('Email')).toHaveStyle({ borderColor: '#307449' })
    await fireEvent(email, 'blur')
    expect(screen.getByLabelText('Email')).toHaveStyle({ borderColor: '#B9CDB4' })
  } finally { await h.close() }
})

test('guest deletion needs explicit confirmation and shows verified completion without another guest bootstrap', async () => {
  const h = await openApp()
  try {
    await openAccount()
    await userEvent.press(screen.getByRole('button', { name: 'Delete guest data' }))
    expect(screen.getByRole('button', { name: 'Permanently delete my data' })).toBeDisabled()
    await fireEvent.changeText(screen.getByLabelText('Type DELETE to confirm'), 'DELETE')
    await userEvent.press(screen.getByRole('button', { name: 'Permanently delete my data' }))
    expect(await screen.findByText('Your data has been deleted')).toBeVisible()
    expect(h.deleteBodies).toHaveLength(1)
    expect(h.deleteBodies[0].deletionSecret).toHaveLength(43)
    expect(h.reads.some(url => url.endsWith('/auth/guest'))).toBe(false)
  } finally { await h.close() }
})

test('privacy and support pages keep their copy', async () => {
  const h = await openApp({ supportUrl: 'https://support.example.invalid/help' })
  try {
    await openAccount()
    await userEvent.press(screen.getByRole('button', { name: 'Privacy' }))
    expect(await screen.findByText('Privacy and data')).toBeVisible()
    await userEvent.press(screen.getByRole('button', { name: 'Back' }))
    await userEvent.press(screen.getByRole('button', { name: 'Support' }))
    expect(await screen.findByText('Help and support')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Contact support' })).toBeVisible()
  } finally { await h.close() }
})
test('the delete screen treats an unknown identity as a guest, like Account: no password, guest title', async () => {
  const snapshot = { identity: null }, runtime = { subscribe: () => () => undefined, getSnapshot: () => snapshot }
  const services = { runtime } as unknown as Services
  await render(<DeleteScreen services={services} onBack={jest.fn()} />)
  expect(screen.queryByLabelText('Current password for deletion')).toBeNull()
  expect(screen.getByText('Delete guest data')).toBeVisible()
})

test('the delete screen asks for a password for a signed-in account', async () => {
  const snapshot = { identity: { id: 'u1', isAnonymous: false, email: 'a@b.c' } }, runtime = { subscribe: () => () => undefined, getSnapshot: () => snapshot }
  const services = { runtime } as unknown as Services
  await render(<DeleteScreen services={services} onBack={jest.fn()} />)
  expect(screen.getByLabelText('Current password for deletion')).toBeVisible()
  expect(screen.getByText('Delete account and data')).toBeVisible()
})

test('account info rows show a focus ring', async () => {
  const h = await openApp()
  try {
    await openAccount()
    await fireEvent(screen.getByRole('button', { name: 'Privacy' }), 'focus')
    expect(screen.getByRole('button', { name: 'Privacy' })).toHaveStyle({ outlineWidth: 3 })
  } finally { await h.close() }
})

test('sign-up asks for a username, checks it as you type and sends it with the account', async () => {
  jest.useFakeTimers()
  try {
    const h = await openApp()
    try {
      await openAccount()
      await userEvent.press(screen.getByRole('button', { name: 'Create account' }))
      await fireEvent.changeText(screen.getByLabelText('Username'), 'ab')
      expect(screen.getByText('Use 3–20 letters, numbers or _.')).toBeVisible()
      await fireEvent.changeText(screen.getByLabelText('Username'), 'Taken_1')
      await act(async () => { jest.advanceTimersByTime(450) })
      expect(await screen.findByText('This username is taken.')).toBeVisible()
      await fireEvent.changeText(screen.getByLabelText('Username'), 'Fresh_Name')
      await act(async () => { jest.advanceTimersByTime(450) })
      expect(await screen.findByText('Available')).toBeVisible()
      await fireEvent.changeText(screen.getByLabelText('Email'), 'player@example.invalid')
      await fireEvent.changeText(screen.getByLabelText('Password'), 'test-password')
      await fireEvent.changeText(screen.getByLabelText('Confirm password'), 'test-password')
      await userEvent.press(screen.getByRole('button', { name: 'Create account' }))
      await waitFor(() => expect(h.authBodies).toHaveLength(1))
      expect(h.authBodies[0].username).toBe('Fresh_Name')
      expect(await screen.findByTestId('home-screen')).toBeVisible()
      expect(h.services.runtime.getSnapshot().identity!.username).toBe('Fresh_Name')
    } finally { await h.close() }
  } finally { jest.useRealTimers() }
})

test('sign-up refuses an invalid username before sending anything', async () => {
  const h = await openApp()
  try {
    await openAccount()
    await userEvent.press(screen.getByRole('button', { name: 'Create account' }))
    await fillRegister('test-password', 'x')
    await userEvent.press(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('Choose a username: 3–20 letters, numbers or _.')).toBeVisible()
    expect(h.authBodies).toHaveLength(0)
  } finally { await h.close() }
})

test('an account without a username is asked once per launch, and "Not now" keeps the app usable', async () => {
  const h = await openApp({ signedIn: true, username: null, tutorialSeen: true })
  try {
    expect(await screen.findByTestId('username-screen')).toBeVisible()
    expect(screen.getByText('Choose your username')).toBeVisible()
    await userEvent.press(screen.getByRole('button', { name: 'Not now' }))
    expect(await screen.findByTestId('home-screen')).toBeVisible()
    await openAccount()
    expect(screen.getByRole('button', { name: 'Choose a username' })).toBeVisible()
    await userEvent.press(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByTestId('home-screen')).toBeVisible()
    expect(screen.queryByTestId('username-screen')).toBeNull()
  } finally { await h.close() }
})

test('changing the username saves it, and a taken name shows the error under the field', async () => {
  const h = await openApp({ signedIn: true })
  try {
    await openAccount()
    await userEvent.press(screen.getByRole('button', { name: 'Change username' }))
    expect(await screen.findByTestId('username-screen')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Not now' })).toBeNull()
    await fireEvent.changeText(screen.getByLabelText('Username'), 'Taken_1')
    await userEvent.press(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('This username is taken.')).toBeVisible()
    await fireEvent.changeText(screen.getByLabelText('Username'), 'New_Name')
    await userEvent.press(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByTestId('account-screen')).toBeVisible()
    expect(screen.getByText('@New_Name')).toBeVisible()
    expect(h.usernameBodies.at(-1)).toEqual({ username: 'New_Name' })
  } finally { await h.close() }
})

test('a launch from a puzzle link opens the puzzle and never slips the username prompt underneath it', async () => {
  jest.spyOn(Linking, 'getInitialURL').mockImplementation(() => new Promise(resolve => setTimeout(() => resolve(`${origin}/puzzles/ckscorepuzzledaily000000001`), 5)))
  const h = await openApp({ signedIn: true, username: null, tutorialSeen: true })
  try {
    expect(await screen.findByTestId('game-screen')).toBeOnTheScreen()
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)) })
    expect(screen.queryByTestId('username-screen', { includeHiddenElements: true })).toBeNull()
  } finally { await h.close() }
})

test('an unseen tutorial comes first; the username prompt follows once it is closed', async () => {
  const h = await openApp({ signedIn: true, username: null, firstRunTutorial: true })
  try {
    expect(await screen.findByTestId('howto-screen')).toBeOnTheScreen()
    expect(screen.queryByTestId('username-screen', { includeHiddenElements: true })).toBeNull()
    await userEvent.press(screen.getByRole('button', { name: 'Close How to play' }))
    expect(await screen.findByTestId('username-screen')).toBeOnTheScreen()
  } finally { await h.close() }
})

test('a second change within 7 days explains when the username can change again', async () => {
  const h = await openApp({ signedIn: true })
  try {
    await openAccount()
    await userEvent.press(screen.getByRole('button', { name: 'Change username' }))
    await fireEvent.changeText(await screen.findByLabelText('Username'), 'Too_Soon')
    await userEvent.press(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/^You can change your username again on \d{1,2} Dec 2026\.$/)).toBeVisible()
    expect(screen.getByTestId('username-screen')).toBeVisible()
  } finally { await h.close() }
})
