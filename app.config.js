// Extends app.json.
// - WEB_BASE_URL is set by the GitHub Pages build, where the web app is served from
//   https://<user>.github.io/<repo>/ instead of the root.
// - google-services.json (Firebase, for notifications on Android) is written by the GitHub
//   build from the GOOGLE_SERVICES_JSON secret. Without it the app still builds; it just
//   can't receive notifications.
/* global __dirname */
const fs = require('fs');
const path = require('path');

const firebaseFile = path.join(__dirname, 'google-services.json');

module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    ...(fs.existsSync(firebaseFile) ? { googleServicesFile: './google-services.json' } : {}),
  },
  experiments: {
    ...config.experiments,
    ...(process.env.WEB_BASE_URL ? { baseUrl: process.env.WEB_BASE_URL } : {}),
  },
});
