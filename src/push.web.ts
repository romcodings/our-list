// Notifications in the web version (Web Push). On iPhone this works in the home-screen app
// (iOS 16.4 or newer), not in a Safari tab. The Android app's version is in push.ts.
import type { PushStatus, Registration } from './push';

export type { PushStatus, Registration };

const ios = typeof navigator !== 'undefined' && (
  /iPad|iPhone|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
);
const homeScreen = () =>
  window.matchMedia?.('(display-mode: standalone)').matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const supported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window
  && 'Notification' in window;

const fromB64url = (s: string) => {
  const b = s.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(b + '==='.slice((b.length + 3) % 4)), (c) => c.charCodeAt(0));
};
const toB64url = (buf: ArrayBuffer | null) => {
  if (!buf) return '';
  let s = '';
  for (const x of new Uint8Array(buf)) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

async function worker(): Promise<ServiceWorkerRegistration | null> {
  // sw.js is registered by index.html. Give up rather than wait forever if it isn't.
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
  ]);
}

const asRegistration = (sub: PushSubscription): Registration => {
  const j = sub.toJSON();
  return { kind: 'web', token: sub.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth };
};

export async function pushStatus(): Promise<PushStatus> {
  if (!supported()) return ios && !homeScreen() ? 'install' : 'unsupported';
  if (ios && !homeScreen()) return 'install';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission !== 'granted') return 'off';
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ? 'on' : 'off';
}

export async function current(): Promise<Registration | null> {
  if (!supported() || Notification.permission !== 'granted') return null;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? asRegistration(sub) : null;
}

/** Must be called straight from a tap: iPhone only shows the question then. */
export async function turnOn(getKey: () => Promise<string>): Promise<Registration | { error: PushStatus }> {
  if (!supported()) return { error: ios && !homeScreen() ? 'install' : 'unsupported' };
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return { error: permission === 'denied' ? 'blocked' : 'off' };
  const reg = await worker();
  if (!reg) return { error: 'unsupported' };
  const key = await getKey();
  let sub = await reg.pushManager.getSubscription();
  // Signed up earlier with a different key: start over.
  if (sub && toB64url(sub.options.applicationServerKey) !== key) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64url(key) });
  return asRegistration(sub);
}

export async function turnOff(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration();
  await (await reg?.pushManager.getSubscription())?.unsubscribe();
}

export function onNewAddress(cb: (r: Registration) => void): () => void {
  void cb; // Browsers rarely change the address; it's refreshed each time the app opens.
  return () => {};
}

/** Calls back when a notification is tapped while the app is already open. */
export function onOpenedFromNotification(cb: (open?: string) => void): () => void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return () => {};
  // The app was closed: the service worker opened it with ?open=reminders.
  if (typeof location !== 'undefined' && /[?&]open=reminders\b/.test(location.search)) {
    setTimeout(() => cb('reminders'), 0);
    history.replaceState(null, '', location.pathname);
  }
  const listener = (e: MessageEvent) => { if (e.data?.type === 'open-groceries') cb(e.data.open); };
  navigator.serviceWorker.addEventListener('message', listener);
  return () => navigator.serviceWorker.removeEventListener('message', listener);
}
