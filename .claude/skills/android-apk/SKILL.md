---
name: android-apk
description: Build the ScoreLogic Android APK locally with Gradle (arm64, no EAS cloud), install it on the USB-connected phone, launch it and report size. Use when asked to build/ship/install the app on the Android phone, make a test APK, or check why the APK/app is large.
---

# Build and install the Android APK

One command does it all: `npm --prefix apps/mobile run build:android:apk` (script: `apps/mobile/scripts/build-android-apk.mjs`). Full environment notes: `docs/mobile/android-cihaz-kurulumu.md` §5.

## Before

- Build from the code the user wants on the phone, usually latest `main`. The script prints branch/sha and warns when not on `main` or when the tree is dirty.
- `apps/mobile/node_modules` must exist (`npm ci` inside `apps/mobile`; lockfile only).
- Node 22 on PATH (`export PATH="/opt/homebrew/opt/node@22/bin:$PATH"`). The script finds JDK 17 itself (`JAVA_HOME`, `java_home -v 17`, Android Studio JBR, `/private/tmp/scorelogic-jdk17`) and the SDK at `~/Library/Android/sdk`.
- Never use EAS cloud builds or deploy without asking. Never read `.env*`.

## Run

Run it in the background; the first Gradle build takes 10+ minutes, later ones a few.

| Want | Command |
| --- | --- |
| Standalone test app (default, Metro-free, HTTPS test backend) | `npm --prefix apps/mobile run build:android:apk` |
| USB dev build for Metro + local API (port 3109) | `... -- --mode usb` then `cd apps/mobile && npm start -- --localhost` |
| Build only, no phone | `... -- --no-install` |
| Other backend / fixed build number / regenerate `android/` | `--api-url https://host`, `--build-number N`, `--clean` |

What it does: preflight (adb phone, JDK 17, SDK, git) → env (preview: `MOBILE_PREVIEW=true`, `EXPO_NO_DOTENV=1`, HTTPS URLs) → `expo prebuild` (`--clean` when mode or app id changes) → build number = max(installed versionCode, earlier APKs, eas.json) + 1 → `gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a` → copy to `.local/mobile-builds/android/scorelogic-<test|usb>-<version>-<build>-arm64.apk` → size breakdown → `adb install -r` → launch → screenshot next to the APK.

App ids: preview `dev.scorelogic.preview` ("ScoreLogic Test"), usb `dev.scorelogic.localpoc` ("ScoreLogic Dev"). Same template debug signing, so `install -r` keeps the user's data.

## If the phone is missing

The script still builds and exits 2 with the exact `adb install -r` command. Tell the user: connect with a data USB cable, unlock, accept "Allow USB debugging" (tick "Always allow"); `unauthorized` = accept the prompt, `offline` = replug. Then rerun or install by hand.

## Verify and report

- Read the screenshot (`.local/.../*.png`) to confirm the app opened, not a crash or red box. If "not running", check `adb logcat -b crash -d`.
- Report: APK path, size in MB, build number, branch@sha, install/launch result, what was not checked.
- Normal size: preview arm64 release ≈ 30–45 MB. A 100+ MB install means a debug (dev client) or 4-ABI universal build; `adb shell dumpsys package <appId> | grep flags` shows `DEBUGGABLE` for debug builds.
- Never commit APKs or screenshots (`.local/` is ignored).
