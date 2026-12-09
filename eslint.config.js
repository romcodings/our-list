// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  // supabase/functions runs on Deno (Supabase Edge Functions) and is checked separately.
  { ignores: ['dist/*', 'android/*', 'ios/*', 'supabase/functions/*'] },
]);
