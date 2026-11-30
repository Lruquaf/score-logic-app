import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apkFileName, nextBuildNumber, summarizeApkEntries } from '../scripts/build-android-apk.mjs'

test('the next APK build number is above the installed app and every earlier APK of the same variant', () => {
  const builtFiles = ['scorelogic-test-0.1.0-2-arm64.apk', 'scorelogic-test-0.1.0-7-arm64.apk', 'scorelogic-usb-0.1.0-40-arm64.apk', 'scorelogic-test-0.1.0-7-arm64.png']
  assert.equal(nextBuildNumber({ installed: 3, builtFiles, variant: 'test' }), 8)
  assert.equal(nextBuildNumber({ installed: 12, builtFiles, variant: 'test' }), 13)
  assert.equal(nextBuildNumber({ installed: 0, builtFiles: [], variant: 'test', floor: 2 }), 3)
  assert.equal(apkFileName({ variant: 'test', version: '0.1.0', buildNumber: 8 }), 'scorelogic-test-0.1.0-8-arm64.apk')
})

test('the APK size summary groups native libraries per ABI, dex and the JS bundle', () => {
  const summary = Object.fromEntries(summarizeApkEntries([
    { name: 'lib/arm64-v8a/libhermes.so', size: 10, compressed: 10 },
    { name: 'lib/x86/libhermes.so', size: 9, compressed: 9 },
    { name: 'classes.dex', size: 8, compressed: 3 },
    { name: 'classes2.dex', size: 4, compressed: 2 },
    { name: 'assets/index.android.bundle', size: 5, compressed: 5 },
    { name: 'assets/fonts/Figtree-Bold.otf', size: 1, compressed: 1 }
  ]))
  assert.deepEqual(summary['native arm64-v8a'], { size: 10, compressed: 10 })
  assert.deepEqual(summary['native x86'], { size: 9, compressed: 9 })
  assert.deepEqual(summary['dex (Java/Kotlin)'], { size: 12, compressed: 5 })
  assert.deepEqual(summary['JS bundle'], { size: 5, compressed: 5 })
  assert.deepEqual(summary.assets, { size: 1, compressed: 1 })
})
