# Install Shro on a phone

Shro can be installed as a Progressive Web App (PWA); it does not require an app-store download.

## Android

1. Open the HTTPS version of Shro in Chrome.
2. Tap **Install** in the top bar and confirm the browser prompt.
3. If the browser prompt is not available yet, open the browser menu and choose **Install app** or **Add to Home screen**.

## iPhone and iPad

1. Open Shro in Safari.
2. Tap **Install** in the top bar for instructions.
3. In the Share menu, choose **Add to Home Screen**, then tap **Add**.

The site must be served over HTTPS for installation and service workers to work. `localhost` is also treated as secure on the same device, but a phone cannot use a computer's `localhost` address. The service worker keeps the app shell available offline; movie metadata and playback still require an internet connection.
