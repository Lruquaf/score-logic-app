import React from 'react'
import { Linking } from 'react-native'
import { FullScreenState } from './FullScreenState.tsx'

/** Full-screen "this version is too old" state (spec 8.9). One calm message and one action. */
export function UpdateRequired({ storeUrl }: { storeUrl: string }) {
  return (
    <FullScreenState
      icon="store"
      title="Update ScoreLogic"
      body="This version can no longer talk to the server. Update to keep playing. Your progress is safe."
      actions={[{ title: 'Open store', variant: 'primary', onPress: () => { void Linking.openURL(storeUrl).catch(() => undefined) } }]}
    />
  )
}
