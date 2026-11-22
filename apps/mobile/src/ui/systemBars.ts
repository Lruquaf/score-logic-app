import { useEffect } from 'react'
import { AppState, Platform } from 'react-native'
import * as NavigationBar from 'expo-navigation-bar'

/**
 * Android: hides the system navigation bar for the whole app (immersive: a swipe up from the bottom edge shows it
 * briefly, then it hides again). Re-applied whenever the app returns to the foreground. iOS and web: nothing.
 *
 * The app.config plugin entry hides it natively before JS starts; this call also sets the transient swipe behaviour.
 * `setVisibilityAsync` reaches the native setter on every call, while `NavigationBar.setHidden` skips a value it
 * already sent and so could not re-apply after Android shows the bar again.
 */
export function useHiddenNavigationBar() {
  useEffect(() => {
    if (Platform.OS !== 'android') return
    // TODO: setVisibilityAsync is deprecated in expo-navigation-bar 58; it is the only call that re-applies a hidden bar
    // (NavigationBar.setHidden skips a value it already sent). Move once the package offers a non-deduped setter.
    const hide = () => { void NavigationBar.setVisibilityAsync('hidden').catch(() => undefined) }
    hide()
    const listener = AppState.addEventListener('change', next => { if (next === 'active') hide() })
    return () => listener.remove()
  }, [])
}
