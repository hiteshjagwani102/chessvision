CHESS SQUARE TRAINER — MOBILE PWA

This is a static website/PWA. No laptop, backend, database, or build step is required.

To use on an Android phone:
1. Upload the contents of this folder to a static HTTPS host (the hosting service must serve index.html at the site root).
2. Open the resulting HTTPS URL in Chrome.
3. Allow microphone access when prompted.
4. In Chrome's menu, choose "Add to Home screen" or "Install app".
5. Launch it from the home screen. The board and manual input work offline after the first successful load.

Voice recognition uses the browser's Web Speech API. Chrome on Android is recommended; voice recognition may need an internet connection and may not work offline. Manual coordinate entry remains available.

To deploy with GitHub Pages:
- Create a new public GitHub repository.
- Upload all files and the icons folder from this ZIP to the repository root (not the ZIP itself).
- In repository Settings > Pages, choose "Deploy from a branch", select the main branch and /(root), then Save.
- Wait for GitHub Pages to publish, then open the Pages URL in Chrome.

The PWA needs HTTPS for microphone permission and service worker installation. Do not open index.html directly as a local file.
