import 'react-native-gesture-handler/jestSetup'
import mockSafeAreaContext from 'react-native-safe-area-context/jest/mock'
jest.mock('react-native-worklets', () => require('react-native-worklets/lib/module/mock'))
require('react-native-reanimated').setUpTests()
jest.mock('expo-haptics')
jest.mock('react-native-safe-area-context', () => mockSafeAreaContext)
jest.mock('expo-network', () => ({ useNetworkState: () => ({ isConnected: true, isInternetReachable: true }) }))
jest.mock('expo-linking', () => ({ addEventListener: () => ({ remove() {} }), getInitialURL: async () => null, openURL: jest.fn() }))

jest.mock('expo-navigation-bar', () => ({ setVisibilityAsync: jest.fn().mockResolvedValue(undefined), NavigationBar: { setHidden: jest.fn(), setStyle: jest.fn() } }))
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn().mockResolvedValue(true) }))
