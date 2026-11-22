import type { NavigationIntent } from '../../core/player.ts'

export type IntentRoute = { name: 'Home' } | { name: 'Stats' } | { name: 'Game'; params: { target: string } }

/** Stored intents keep their old `tab` shape so saved intents stay readable; only the mapping to stack routes is new. */
export function routeForIntent(intent: NavigationIntent): IntentRoute {
  if ('target' in intent) return { name: 'Game', params: { target: intent.target } }
  return intent.tab === 'Stats' ? { name: 'Stats' } : { name: 'Home' }
}
