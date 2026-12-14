// Notifications on the Android app (Firebase Cloud Messaging through expo-notifications).
// The web version (iPhone home-screen app) is in push.web.ts.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

export type PushStatus =
  | 'on' // allowed by the phone (our own on/off switch is kept by usePush)
  | 'off' // can be turned on
  | 'blocked' // the phone's settings say no
  | 'install' // iPhone: add to Home Screen first (web only)
  | 'unsupported' // this phone or browser can't
  | 'not-ready'; // this build has no Firebase set up

export type Registration = { kind: 'fcm' | 'web'; token: string; p256dh?: string; auth?: string };

// Set by the GitHub build when the Firebase file was included.
const firebase = process.env.EXPO_PUBLIC_FCM === '1';

// While the app is open, still show the notification (she may be on another tab).
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
  }),
});

export async function pushStatus(): Promise<PushStatus> {
  if (Platform.OS !== 'android') return 'unsupported';
  if (!firebase) return 'not-ready';
  const p = await Notifications.getPermissionsAsync();
  if (p.granted) return 'on';
  return p.canAskAgain ? 'off' : 'blocked';
}

// The kinds of notification (each can have its own sound under the phone's settings).
async function channels() {
  const common = {
    // eslint-disable-next-line import/namespace -- re-exported enum the lint plugin can't follow
    importance: Notifications.AndroidImportance.HIGH,
    lightColor: '#E8567A',
    vibrationPattern: [0, 180, 120, 180],
  };
  await Notifications.setNotificationChannelAsync('groceries', {
    ...common, name: 'Groceries', description: 'When something is added to the grocery list',
  });
  await Notifications.setNotificationChannelAsync('reminders', {
    ...common, name: 'Reminders', description: 'Your own reminders',
  });
}

/** The address of this phone, if notifications are allowed. */
export async function current(): Promise<Registration | null> {
  if ((await pushStatus()) !== 'on') return null;
  await channels().catch(() => {}); // (phones that turned notifications on before reminders existed)
  const t = await Notifications.getDevicePushTokenAsync();
  return { kind: 'fcm', token: String(t.data) };
}

/**
 * Asks the phone for permission and returns its address.
 * (getKey is only needed by the web version.)
 */
export async function turnOn(getKey: () => Promise<string>): Promise<Registration | { error: PushStatus }> {
  const status = await pushStatus();
  if (status === 'unsupported' || status === 'not-ready' || status === 'blocked') return { error: status };
  // Android 13+ shows the permission prompt only once a channel exists.
  await channels();
  let p = await Notifications.getPermissionsAsync();
  if (!p.granted) p = await Notifications.requestPermissionsAsync();
  if (!p.granted) return { error: p.canAskAgain ? 'off' : 'blocked' };
  try {
    const t = await Notifications.getDevicePushTokenAsync();
    return { kind: 'fcm', token: String(t.data) };
  } catch {
    return { error: 'not-ready' };
  }
}

export async function turnOff(): Promise<void> {
  // The address stays valid; removing it from the server (unregister_push) is what stops them.
}

/** Calls back when the phone gets a new address (Firebase replaces it now and then). */
export function onNewAddress(cb: (r: Registration) => void): () => void {
  const sub = Notifications.addPushTokenListener((t) => cb({ kind: 'fcm', token: String(t.data) }));
  return () => sub.remove();
}

// Which tab a tapped notification asks for ('reminders'), from the data the server sent.
function target(r: Notifications.NotificationResponse | null): string | undefined {
  const content = r?.notification?.request?.content;
  const trigger = r?.notification?.request?.trigger as { remoteMessage?: { data?: Record<string, unknown> } } | null;
  const open = content?.data?.open ?? trigger?.remoteMessage?.data?.open;
  return typeof open === 'string' ? open : undefined;
}

/** Calls back when a notification is tapped (also when it opened the app). */
export function onOpenedFromNotification(cb: (open?: string) => void): () => void {
  const last = Notifications.getLastNotificationResponse();
  if (last) {
    Notifications.clearLastNotificationResponse();
    setTimeout(() => cb(target(last)), 0);
  }
  const sub = Notifications.addNotificationResponseReceivedListener((r) => cb(target(r)));
  return () => sub.remove();
}
