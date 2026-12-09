import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

// Set by the GitHub build (see .github/workflows/build.yml).
const BUILD = Number(process.env.EXPO_PUBLIC_BUILD_NUMBER ?? 0);
const REPO = process.env.EXPO_PUBLIC_REPO ?? '';

// Android app only: returns the download link when a newer build has been published.
// (The iPhone web version always loads the newest version by itself.)
export function useAppUpdate(): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'android' || !BUILD || !REPO) return;
    fetch(`https://api.github.com/repos/${REPO}/releases/latest`)
      .then((r) => (r.ok ? r.json() : null))
      .then((release: { tag_name?: string } | null) => {
        const latest = Number(/build-(\d+)/.exec(release?.tag_name ?? '')?.[1] ?? 0);
        if (latest > BUILD) {
          setUrl(`https://github.com/${REPO}/releases/latest/download/our-lists.apk`);
        }
      })
      .catch(() => {});
  }, []);
  return url;
}

export const buildNumber = BUILD;
