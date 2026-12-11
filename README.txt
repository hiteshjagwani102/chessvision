CHESS SQUARE TRAINER — MOBILE PWA

This is a static website/PWA. No laptop, backend, database, or build step is required.

To use on an Android phone:
1. Open the published HTTPS URL in Chrome.
2. Allow microphone access when prompted. The browser's English speech voice calls each square; the square name is hidden.
3. Use the timer selector for 10-, 5-, or 3-second rounds, or turn the timer off. Use the rotate icon to switch board sides.
4. In Chrome's menu, choose "Add to Home screen" or "Install app".
5. Launch it from the home screen. The board and manual input work offline after the first successful load.

Voice recognition uses the browser's Web Speech API. Chrome on Android is recommended; voice recognition may need an internet connection and may not work offline. Manual coordinate entry remains available.

GitHub Pages deployment:
- The workflow at .github/workflows/pages.yml deploys automatically when changes are pushed to main. It can also be run manually from the Actions tab.
- GitHub Pages must be available for the repository's plan and configured to use GitHub Actions.
- After deployment, open the repository's Pages URL in Chrome.

The PWA needs HTTPS for microphone permission and service worker installation. Do not open index.html directly as a local file.
