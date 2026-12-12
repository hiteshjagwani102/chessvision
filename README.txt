CHESS SQUARE TRAINER — MOBILE PWA

This is a static website/PWA. No laptop, backend, database, or build step is required.

To use on an Android phone:
1. Open the published HTTPS URL in Chrome.
2. Allow microphone access when prompted. The highlighted square is shown visually; say its name to answer.
3. Use the timer selector for 10-, 5-, or 3-second rounds, or turn the timer off. Use the flip icon to switch board sides.
4. In Chrome's menu, choose "Add to Home screen" or "Install app".
5. Launch it from the home screen. The board and timer work offline after the first successful load.

Voice recognition uses Vosk running on-device in the browser, so it does not use a remote speech-recognition service or repeatedly reconnect. The first use downloads an Indian English model of about 38 MB from this site's own GitHub Pages URL; Vosk saves it locally for offline use. Allow microphone access and keep the page open while training.
Square changes use a short generated move sound. On-device recognition is designed for current mobile browsers; performance depends on the device.

The bundled Vosk Browser runtime is version 0.0.8 and is licensed under Apache 2.0. Its notices and license are in vendor/NOTICE and vendor/COPYING. The Indian English model is the Vosk small English model, distributed under Apache 2.0 by Alpha Cephei; its notices are in models/NOTICE and models/COPYING. The Pages deployment workflow downloads the pinned archive from the upstream GitHub repository and verifies its SHA-256 digest.

GitHub Pages deployment:
- The workflow at .github/workflows/pages.yml deploys automatically when changes are pushed to main. It can also be run manually from the Actions tab.
- GitHub Pages must be available for the repository's plan and configured to use GitHub Actions.
- After deployment, open the repository's Pages URL in Chrome.

The PWA needs HTTPS for microphone permission and service worker installation. Do not open index.html directly as a local file.
