// Extends app.json.
// - WEB_BASE_URL is set by the GitHub Pages build, where the web app is served from
//   https://<user>.github.io/<repo>/ instead of the root.
// - google-services.json (Firebase, for notifications on Android) is written by the GitHub
//   build from the GOOGLE_SERVICES_JSON secret. Without it the app still builds; it just
//   can't receive notifications.
// - EXPO_PUBLIC_BUILD_NUMBER (the GitHub build number) becomes the Android version, so each APK
//   is a newer version than the one before and installs over it as an update.
/* global __dirname */
const fs = require('fs');
const path = require('path');

const firebaseFile = path.join(__dirname, 'google-services.json');
const build = parseInt(process.env.EXPO_PUBLIC_BUILD_NUMBER ?? '', 10);

module.exports = ({ config }) => ({
  ...config,
  ...(build > 0 ? { version: `1.0.${build}` } : {}),
  android: {
    ...config.android,
    ...(build > 0 ? { versionCode: build } : {}),
    ...(fs.existsSync(firebaseFile) ? { googleServicesFile: './google-services.json' } : {}),
  },
  experiments: {
    ...config.experiments,
    ...(process.env.WEB_BASE_URL ? { baseUrl: process.env.WEB_BASE_URL } : {}),
  },
});
