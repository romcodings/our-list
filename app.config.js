// Extends app.json. WEB_BASE_URL is set by the GitHub Pages build, where the
// web app is served from https://<user>.github.io/<repo>/ instead of the root.
module.exports = ({ config }) => ({
  ...config,
  experiments: {
    ...config.experiments,
    ...(process.env.WEB_BASE_URL ? { baseUrl: process.env.WEB_BASE_URL } : {}),
  },
});
