import type { PuzzleController } from '../core/controller'
import type { SessionClient } from '../core/session'
import type { LifecycleCoordinator, MobileRuntime } from '../core/runtime'
export interface Services {
  controller: PuzzleController
  client: SessionClient
  runtime: MobileRuntime
  lifecycle: LifecycleCoordinator
  config: {
    apiOrigin: string; webOrigin: string; scheme: string; supportUrl?: string; crashReporting?: boolean; buildId?: string
    /** Open How to play once, the first time Home shows for a player who has not seen it. The app sets it; tests and the studio opt in. */
    firstRunTutorial?: boolean
    /** Design studio only: open a game sheet or run Check once when the board first shows; `offline` pins the offline state against the web network probe. */
    design?: { offline?: boolean; sheet?: 'hint' | 'more' | 'reveal'; check?: boolean; notes?: boolean; analyze?: boolean; pack?: 'BEGINNER' | 'EASY' | 'MEDIUM' | 'HARD' | 'EXPERT'; route?: 'Account' | 'Login' | 'Register' | 'Delete' | 'Help'; card?: number }
  }
}
