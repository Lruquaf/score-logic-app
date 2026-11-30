// Build an Android APK locally with Gradle, then install and launch it on the one connected phone.
//   preview (default): standalone release APK, Metro-free, HTTPS test backend, arm64 only, build number bumped.
//   usb: debug development build (dev client) for Metro + local API over `adb reverse`, arm64 only.
// No EAS cloud build, no secrets: signing uses the template debug keystore, .env files are never read here.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, openSync, readSync, closeSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const mobileDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = resolve(mobileDir, '../..')
const outDir = join(repoRoot, '.local', 'mobile-builds', 'android')
const ABI = 'arm64-v8a'
const DEFAULT_BACKEND = 'https://score-logic-app-test.up.railway.app'
const MODES = {
  preview: { appId: 'dev.scorelogic.preview', task: ':app:assembleRelease', output: 'app/build/outputs/apk/release/app-release.apk', variant: 'test' },
  usb: { appId: 'dev.scorelogic.localpoc', task: ':app:assembleDebug', output: 'app/build/outputs/apk/debug/app-debug.apk', variant: 'usb' }
}

export const apkFileName = ({ variant, version, buildNumber }) => `scorelogic-${variant}-${version}-${buildNumber}-arm64.apk`

/**
 * Next versionCode: above both the installed app and every APK already built for this variant.
 * @param {{ installed?: number, builtFiles?: string[], variant: string, floor?: number }} options
 */
export function nextBuildNumber({ installed = 0, builtFiles = [], variant, floor = 0 }) {
  const pattern = new RegExp(`^scorelogic-${variant}-[^-]+-(\\d+)-arm64\\.apk$`)
  const built = builtFiles.map(name => Number(pattern.exec(name)?.[1] ?? 0))
  return Math.max(installed, floor, ...built) + 1
}

/**
 * Group `unzip -lv` rows into the parts that explain an APK's size.
 * @param {{ name: string, size: number, compressed: number }[]} entries
 */
export function summarizeApkEntries(entries) {
  /** @type {Record<string, { size: number, compressed: number }>} */
  const groups = {}
  for (const { name, size, compressed } of entries) {
    const key = name.startsWith('lib/') ? `native ${name.split('/')[1]}` : /^classes\d*\.dex$/.test(name) ? 'dex (Java/Kotlin)' : name === 'assets/index.android.bundle' ? 'JS bundle' : name.startsWith('assets/') ? 'assets' : name.startsWith('res/') || name === 'resources.arsc' ? 'resources' : 'other'
    groups[key] ??= { size: 0, compressed: 0 }
    groups[key].size += size
    groups[key].compressed += compressed
  }
  return Object.entries(groups).sort((a, b) => b[1].compressed - a[1].compressed)
}

const mb = bytes => `${(bytes / 1e6).toFixed(1)} MB`
const log = message => console.log(`[apk] ${message}`)
const fail = message => { console.error(`[apk] ERROR: ${message}`); process.exit(1) }
const run = (file, args, options = {}) => spawnSync(file, args, { encoding: 'utf8', ...options })
const runOrFail = (file, args, options = {}) => {
  const result = run(file, args, { stdio: 'inherit', ...options })
  if (result.status !== 0) fail(`${[file, ...args].join(' ')} failed (exit ${result.status}).`)
}

function findJdk17() {
  const isJdk17 = home => home && existsSync(join(home, 'bin', 'java')) && /version "17[."]/.test(run(join(home, 'bin', 'java'), ['-version']).stderr ?? '')
  const candidates = [process.env.JAVA_HOME, run('/usr/libexec/java_home', ['-v', '17']).stdout?.trim(), '/Applications/Android Studio.app/Contents/jbr/Contents/Home']
  const tmp = '/private/tmp/scorelogic-jdk17'
  if (existsSync(tmp)) for (const name of readdirSync(tmp)) candidates.push(join(tmp, name, 'Contents', 'Home'))
  return candidates.find(isJdk17)
}

function physicalDevices(adb) {
  const list = run(adb, ['devices'])
  if (list.status !== 0) return { error: 'adb could not start. Open Android Studio once and retry.' }
  const rows = list.stdout.split(/\r?\n/).slice(1).filter(Boolean).map(line => line.trim().split(/\s+/)).filter(([serial]) => serial && !serial.startsWith('emulator-'))
  const wanted = process.env.ANDROID_SERIAL ? rows.filter(([serial]) => serial === process.env.ANDROID_SERIAL) : rows
  if (wanted.some(([, state]) => state === 'unauthorized')) return { error: 'Phone is unauthorized: unlock it and accept "Allow USB debugging" (tick "Always allow").' }
  const ready = wanted.filter(([, state]) => state === 'device')
  if (ready.length === 0) return { error: 'No phone found: connect it with a data USB cable, unlock it, and enable Developer options > USB debugging.' }
  if (ready.length > 1) return { error: 'More than one phone is connected: unplug the others or set ANDROID_SERIAL.' }
  return { serial: ready[0][0] }
}

function installedVersionCode(adb, serial, appId) {
  const dump = run(adb, ['-s', serial, 'shell', 'dumpsys', 'package', appId]).stdout ?? ''
  return Number(/versionCode=(\d+)/.exec(dump)?.[1] ?? 0)
}

function apkEntries(apk) {
  const listing = run('unzip', ['-lv', apk]).stdout ?? ''
  return listing.split('\n').map(line => line.trim().split(/\s+/)).filter(cols => cols.length >= 8 && /^\d+$/.test(cols[0]) && /^\d+$/.test(cols[2])).map(cols => ({ name: cols.slice(7).join(' '), size: Number(cols[0]), compressed: Number(cols[2]) }))
}

function isHermesBytecode(apk) {
  const tmp = join(outDir, '.bundle-head')
  run('sh', ['-c', `unzip -p "${apk}" assets/index.android.bundle | head -c 8 > "${tmp}"`])
  if (!existsSync(tmp)) return false
  const buffer = Buffer.alloc(8), fd = openSync(tmp, 'r'); readSync(fd, buffer, 0, 8, 0); closeSync(fd); rmSync(tmp)
  return buffer.readBigUInt64LE() === 0x1f1903c103bc1fc6n
}

function main() {
  const { values } = parseArgs({ options: {
    mode: { type: 'string', default: 'preview' }, 'build-number': { type: 'string' }, 'app-id': { type: 'string' }, 'api-url': { type: 'string', default: DEFAULT_BACKEND },
    clean: { type: 'boolean', default: false }, 'no-install': { type: 'boolean', default: false }, help: { type: 'boolean', default: false }
  } })
  if (values.help) {
    console.log('Usage: npm run build:android:apk -- [--mode preview|usb] [--build-number N] [--app-id id] [--api-url https://...] [--clean] [--no-install]')
    return
  }
  const mode = MODES[values.mode] ?? fail(`Unknown --mode ${values.mode}. Use preview or usb.`)
  const appId = values['app-id'] ?? mode.appId

  // 1. Preflight: toolchain, phone, git.
  if (Number(process.versions.node.split('.')[0]) !== 22) fail(`Use Node 22 (found ${process.versions.node}).`)
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(homedir(), 'Library', 'Android', 'sdk')
  const adb = join(sdk, 'platform-tools', 'adb')
  if (!existsSync(adb)) fail(`Android SDK not found at ${sdk}. Install Android Studio or set ANDROID_HOME (see docs/mobile/android-cihaz-kurulumu.md).`)
  const javaHome = findJdk17() ?? fail('JDK 17 not found. Set JAVA_HOME to a JDK 17 (see docs/mobile/android-cihaz-kurulumu.md §1).')
  if (!existsSync(join(mobileDir, 'node_modules', 'expo'))) fail('apps/mobile/node_modules is missing. Run `npm ci` in apps/mobile.')
  const device = values['no-install'] ? { error: 'skipped (--no-install)' } : physicalDevices(adb)
  if (device.error) log(`Phone: ${device.error} The APK is still built; install it later.`)
  const sha = run('git', ['rev-parse', '--short', 'HEAD'], { cwd: repoRoot }).stdout.trim()
  const branch = run('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repoRoot }).stdout.trim()
  const dirty = run('git', ['status', '--porcelain'], { cwd: repoRoot }).stdout.trim() !== ''
  log(`Source: ${branch} @ ${sha}${dirty ? ' (uncommitted changes are included)' : ''}`)
  if (branch !== 'main') log('Note: not on main. The APK contains this branch, not the latest main.')

  // 2. Build number: above the installed app and every earlier APK of this variant.
  mkdirSync(outDir, { recursive: true })
  const version = JSON.parse(readFileSync(join(mobileDir, 'package.json'), 'utf8')).version
  const installed = device.serial ? installedVersionCode(adb, device.serial, appId) : 0
  const easPreview = Number(JSON.parse(readFileSync(join(mobileDir, 'eas.json'), 'utf8')).build?.preview?.env?.MOBILE_BUILD_NUMBER ?? 0)
  const buildNumber = values['build-number'] ? Number(values['build-number']) : nextBuildNumber({ installed, builtFiles: readdirSync(outDir), variant: mode.variant, floor: easPreview })
  if (!Number.isInteger(buildNumber) || buildNumber < 1) fail('--build-number must be a positive integer.')
  if (buildNumber < installed) fail(`Build ${buildNumber} is below the installed versionCode ${installed}; Android refuses downgrades.`)
  log(`App id ${appId}, version ${version} (${buildNumber})${installed ? `, installed: ${installed}` : ''}`)

  // 3. Environment. Preview fixes every public value here and ignores .env files so local dev values never leak in.
  const env = { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: sdk, PATH: `${join(javaHome, 'bin')}:${join(sdk, 'platform-tools')}:${process.env.PATH}`, MOBILE_APPLICATION_ID: appId, MOBILE_BUILD_NUMBER: String(buildNumber) }
  delete env.MOBILE_RELEASE
  if (values.mode === 'preview') {
    Object.assign(env, {
      EXPO_NO_DOTENV: '1', MOBILE_PREVIEW: 'true', EXPO_PUBLIC_API_URL: values['api-url'], EXPO_PUBLIC_WEB_ORIGIN: values['api-url'],
      EXPO_PUBLIC_ALLOW_LOCAL_HTTP: 'false', EXPO_PUBLIC_CRASH_REPORTING_ENABLED: 'false', EXPO_PUBLIC_SCHEME: 'scorelogic-dev',
      EXPO_PUBLIC_BUILD_ID: `android-preview-${buildNumber}-${sha}${dirty ? '-dirty' : ''}`
    })
  } else {
    delete env.MOBILE_PREVIEW
  }

  // 4. Prebuild. A mode or app id switch regenerates android/ from scratch.
  const androidDir = join(mobileDir, 'android')
  const marker = join(androidDir, '.scorelogic-build')
  const stamp = `${values.mode} ${appId}`
  const clean = values.clean || !existsSync(marker) || readFileSync(marker, 'utf8') !== stamp
  log(`expo prebuild${clean ? ' --clean' : ''}`)
  runOrFail('npx', ['--no-install', 'expo', 'prebuild', '--platform', 'android', '--no-install', ...(clean ? ['--clean'] : [])], { cwd: mobileDir, env })
  writeFileSync(marker, stamp)

  // 5. Gradle, arm64 only (the test phone and every current Android phone; drops ~3 unused ABIs).
  log(`gradle ${mode.task} (${ABI}). The first build takes several minutes.`)
  runOrFail('./gradlew', [mode.task, `-PreactNativeArchitectures=${ABI}`, '--console=plain'], { cwd: androidDir, env })

  // 6. Copy and report size.
  const built = join(androidDir, mode.output)
  const apk = join(outDir, apkFileName({ variant: mode.variant, version, buildNumber }))
  copyFileSync(built, apk)
  log(`APK: ${relative(repoRoot, apk)}  ${mb(statSync(apk).size)} (${statSync(apk).size} bytes)`)
  for (const [part, { size, compressed }] of summarizeApkEntries(apkEntries(apk))) log(`  ${part.padEnd(20)} ${mb(compressed).padStart(9)} in APK, ${mb(size).padStart(9)} unpacked`)
  if (values.mode === 'preview') log(`  JS bundle is Hermes bytecode: ${isHermesBytecode(apk) ? 'yes' : 'NO'}`)

  // 7. Install and launch.
  if (!device.serial) {
    log(`Not installed: ${device.error}`)
    log(`Then run: "${adb}" install -r "${apk}"`)
    process.exitCode = values['no-install'] ? 0 : 2
    return
  }
  const adbArgs = ['-s', device.serial]
  runOrFail(adb, [...adbArgs, 'install', '-r', apk])
  if (values.mode === 'usb') for (const port of ['3109', '8081']) run(adb, [...adbArgs, 'reverse', `tcp:${port}`, `tcp:${port}`])
  run(adb, [...adbArgs, 'shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'])
  runOrFail(adb, [...adbArgs, 'shell', 'monkey', '-p', appId, '-c', 'android.intent.category.LAUNCHER', '1'], { stdio: 'ignore' })
  spawnSync('sleep', ['6'])
  const pid = run(adb, [...adbArgs, 'shell', 'pidof', appId]).stdout.trim()
  const screenshot = apk.replace(/\.apk$/, '.png')
  const shot = spawnSync(adb, [...adbArgs, 'exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 })
  if (shot.status === 0 && shot.stdout.length) writeFileSync(screenshot, shot.stdout)
  log(pid ? `Launched ${appId} (process running). Screenshot: ${relative(repoRoot, screenshot)}` : `WARNING: ${appId} is not running after launch. Check \`adb logcat -b crash\`.`)
  if (values.mode === 'usb') log('USB mode: start Metro with `npm start -- --localhost` and the local API on port 3109 (adb reverse is set).')
  if (!pid) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
