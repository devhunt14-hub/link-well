# Building the LinkWell Android APK

This guide explains how to build the **LinkWell** Android APK (`com.linkwell.app`) using Capacitor 9 and native Firebase Cloud Messaging (FCM).

## Prerequisites

- **Node.js 20+** and **npm**
- **Java JDK 17+** (or JDK 21)
- **Android Studio / Android SDK** (with Platform 35+ and Build Tools installed)
- A **Firebase project** with Android app registered for package name `com.linkwell.app`

## 1. Add `google-services.json`

1. Open your Firebase Console → **Project Settings** → **Your apps** → **Add app (Android)**.
2. Enter Android package name: **`com.linkwell.app`**.
3. Download **`google-services.json`**.
4. Place the file at:
   ```
   mobile-apk/android/app/google-services.json
   ```
   > `mobile-apk/android/app/build.gradle` automatically detects `google-services.json` and applies `com.google.gms.google-services`.

## 2. Configure the Live URL (Optional)

By default, `mobile-apk/capacitor.config.json` points to the deployed production site:
```json
{
  "appId": "com.linkwell.app",
  "appName": "LinkWell",
  "webDir": "www",
  "server": {
    "url": "https://linkwell-six.vercel.app",
    "androidScheme": "https"
  }
}
```
If you deploy to a different Vercel domain, update `"url"` in `mobile-apk/capacitor.config.json`.

## 3. Sync Capacitor & Build the Debug APK

From the `mobile-apk/` directory:

```bash
cd mobile-apk
npm install
npx cap sync android
```

Then build the debug APK using Gradle:

- **macOS / Linux:**
  ```bash
  cd android
  ./gradlew assembleDebug
  ```
- **Windows (PowerShell / CMD):**
  ```powershell
  cd android
  .\gradlew.bat assembleDebug
  ```

The generated APK will be at:
```
mobile-apk/android/app/build/outputs/apk/debug/app-debug.apk
```

## 4. Native Push, Full-Screen Calls & Alarms

The Android project includes:
- **`LinkWellMessagingService.java`**: Replaces the default `@capacitor/push-notifications` service to handle data-only high-priority FCM messages when the app is closed.
  - **`call`** → `linkwell_calls_v1` high-importance channel, ringtone + looping vibration, full-screen over lock screen, **Answer** / **Decline** buttons, and 60-second timeout.
  - **`alarm`** → `linkwell_alarms_v1` high-importance channel, alarm sound, full-screen intent.
  - **`chat` / `other`** → `linkwell_general_v1` normal channel.
- **`LinkWellNativePlugin.java`**: Exposes `getDeviceSettingsStatus`, `openFullScreenIntentSettings`, and `requestIgnoreBatteryOptimizations` so the app's **Permissions** popup and **Settings** page can guide users to enable lock-screen full-screen calls/alarms and disable battery optimization.
