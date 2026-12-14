import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

// Set by the GitHub build (see .github/workflows/build.yml).
const BUILD = Number(process.env.EXPO_PUBLIC_BUILD_NUMBER ?? 0);
const REPO = process.env.EXPO_PUBLIC_REPO ?? '';
const WEB = (process.env.EXPO_PUBLIC_WEB_URL ?? '').replace(/\/?$/, '/');

const buildOf = (tag?: string) => Number(/build-(\d+)/.exec(tag ?? '')?.[1] ?? 0);

// Android app only: returns the download link when a newer build has been published.
// (The iPhone web version always loads the newest version by itself.)
// The website keeps a copy of the newest APK with a note saying which build it is: a plain link
// that a slow download can't outlive (GitHub's own download links expire after a few minutes),
// and that opens in the browser rather than in another app. GitHub's releases are the fallback.
export function useAppUpdate(): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'android' || !BUILD) return;
    (async () => {
      if (WEB !== '/') {
        const note = await fetch(`${WEB}apk.json?t=${Date.now()}`)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null) as { build?: number } | null;
        if (typeof note?.build === 'number') {
          if (note.build > BUILD) setUrl(`${WEB}our-lists.apk?build=${note.build}`);
          return;
        }
      }
      if (!REPO) return;
      const release = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null) as { tag_name?: string } | null;
      if (buildOf(release?.tag_name) > BUILD) {
        setUrl(`https://github.com/${REPO}/releases/latest/download/our-lists.apk`);
      }
    })();
  }, []);
  return url;
}

export const buildNumber = BUILD;
