# Android app (Capacitor)

Chess Square Trainer keeps its existing HTML, CSS and JavaScript app. Capacitor packages those assets in an Android WebView; no rewrite is required.

## Build locally

Requirements: Node.js 22, Android Studio, Android SDK, and Java 21.

1. Download the offline Vosk model archive into models/vosk-model-small-en-in-0.4.tar.gz (the GitHub Actions workflow downloads and verifies it automatically).
2. Run npm install.
3. Run npm run build:web.
4. Run npx cap add android once.
5. Add this permission to android/app/src/main/AndroidManifest.xml directly under the manifest element: <uses-permission android:name="android.permission.RECORD_AUDIO" />
6. Run npx cap sync android.
7. Open the project with npx cap open android, or build with cd android && ./gradlew assembleDebug.

## GitHub Actions APK

The Build Android APK workflow runs on relevant pushes to main and can also be started manually from the Actions tab. Download the square-trainer-android-debug artifact from a successful run and install the APK on an Android device.

The app bundles the Vosk model, so first-time voice-model use does not need a separate 38 MB download. Microphone access is requested by Android when voice training starts.
