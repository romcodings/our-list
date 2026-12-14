// Sending notifications, using only the Web Crypto API (works on Supabase Edge Functions).
//
// - Web Push: the iPhone home-screen app (RFC 8291 encryption + RFC 8292 VAPID signature).
// - Firebase Cloud Messaging (FCM) HTTP v1: the Android app.

const enc = new TextEncoder();

type Bytes = Uint8Array<ArrayBuffer>;

function bytes(...parts: (ArrayLike<number> | ArrayBuffer)[]): Bytes {
  const arrays = parts.map((p) => (p instanceof ArrayBuffer ? new Uint8Array(p) : Uint8Array.from(p)));
  const out = new Uint8Array(arrays.reduce((n, a) => n + a.length, 0));
  let at = 0;
  for (const a of arrays) { out.set(a, at); at += a.length; }
  return out;
}

export function b64url(data: ArrayLike<number> | ArrayBuffer): string {
  let s = '';
  for (const b of bytes(data)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64url(text: string): Bytes {
  const s = text.replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
}

const json64 = (value: unknown) => b64url(enc.encode(JSON.stringify(value)));

// ---------- Web Push ----------

export type VapidKeys = { publicKey: string; privateJwk: JsonWebKey };

export async function generateVapidKeys(): Promise<VapidKeys> {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'],
  ) as CryptoKeyPair;
  const raw = await crypto.subtle.exportKey('raw', pair.publicKey);
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return {
    publicKey: b64url(raw),
    privateJwk: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d },
  };
}

/** The signed token that proves to Apple/Google that these notifications come from us. */
export async function vapidJwt(endpoint: string, keys: VapidKeys, subject: string, now = Date.now()) {
  const unsigned = `${json64({ typ: 'JWT', alg: 'ES256' })}.${json64({
    aud: new URL(endpoint).origin,
    exp: Math.floor(now / 1000) + 12 * 3600,
    sub: subject,
  })}`;
  const key = await crypto.subtle.importKey(
    'jwk', keys.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'],
  );
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned));
  return `${unsigned}.${b64url(sig)}`;
}

async function hmac(key: Bytes, data: Bytes): Promise<Bytes> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

/** Encrypts a message so only the receiving phone can read it ("aes128gcm", RFC 8291). */
export async function encryptPayload(
  payload: Bytes, p256dh: string, authSecret: string,
  salt: Bytes = crypto.getRandomValues(new Uint8Array(16)),
): Promise<Bytes> {
  const uaPublic = fromB64url(p256dh);
  const auth = fromB64url(authSecret);
  const local = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'],
  ) as CryptoKeyPair;
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256),
  );

  const prkKey = await hmac(auth, shared);
  const ikm = await hmac(prkKey, bytes(enc.encode('WebPush: info\0'), uaPublic, asPublic, [1]));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, bytes(enc.encode('Content-Encoding: aes128gcm\0'), [1]))).slice(0, 16);
  const nonce = (await hmac(prk, bytes(enc.encode('Content-Encoding: nonce\0'), [1]))).slice(0, 12);

  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, bytes(payload, [2]));
  const rs = 4096;
  return bytes(salt, [rs >>> 24, (rs >>> 16) & 255, (rs >>> 8) & 255, rs & 255], [asPublic.length], asPublic, sealed);
}

export type WebSubscription = { endpoint: string; p256dh: string; auth: string };
export type SendResult = { status: number; gone: boolean; reason?: string };

export async function sendWebPush(
  sub: WebSubscription, message: unknown, keys: VapidKeys, subject: string,
): Promise<SendResult> {
  const body = await encryptPayload(enc.encode(JSON.stringify(message)), sub.p256dh, sub.auth);
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      TTL: '86400',
      Urgency: 'high',
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      Authorization: `vapid t=${await vapidJwt(sub.endpoint, keys, subject)}, k=${keys.publicKey}`,
    },
    body,
  });
  const reason = res.ok ? undefined : (await res.text().catch(() => '')).slice(0, 300);
  if (res.ok) await res.body?.cancel();
  // 404/410: the phone turned notifications off or the app was removed.
  return { status: res.status, gone: res.status === 404 || res.status === 410, reason };
}

// ---------- Firebase Cloud Messaging ----------

export type ServiceAccount = {
  project_id: string; client_email: string; private_key: string; token_uri?: string;
};

let googleToken: { value: string; until: number } | null = null;

/** Signs in to Google with the Firebase service account and returns a short-lived token. */
export async function fcmAccessToken(sa: ServiceAccount, now = Date.now()): Promise<string> {
  const t = Math.floor(now / 1000);
  if (googleToken && googleToken.until > t + 60) return googleToken.value;
  const der = fromB64url(
    sa.private_key.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '').replace(/\+/g, '-').replace(/\//g, '_'),
  );
  const key = await crypto.subtle.importKey(
    'pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'],
  );
  const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const unsigned = `${json64({ alg: 'RS256', typ: 'JWT' })}.${json64({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: tokenUri,
    iat: t,
    exp: t + 3600,
  })}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(unsigned));
  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${b64url(sig)}`,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`Google sign-in failed (${res.status}): ${JSON.stringify(data).slice(0, 200)}`);
  }
  googleToken = { value: data.access_token, until: t + (Number(data.expires_in) || 3600) };
  return googleToken.value;
}

/**
 * image: a product picture (https), shown in the notification on Android.
 * data.open: which tab tapping it opens. channel: the Android notification channel.
 */
export type Message = {
  title: string; body: string; image?: string; data?: Record<string, string>; channel?: string;
};

export async function sendFcm(sa: ServiceAccount, token: string, msg: Message): Promise<SendResult> {
  const result = await fcmOnce(sa, token, msg);
  // A picture Google won't accept shouldn't stop the notification: send it without one.
  if (result.status === 400 && msg.image) return fcmOnce(sa, token, { ...msg, image: undefined });
  return result;
}

async function fcmOnce(sa: ServiceAccount, token: string, msg: Message): Promise<SendResult> {
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await fcmAccessToken(sa)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: msg.title, body: msg.body, ...(msg.image ? { image: msg.image } : {}) },
        data: msg.data ?? {},
        android: {
          priority: 'HIGH',
          notification: { channel_id: msg.channel ?? 'groceries', color: '#E8567A' },
        },
      },
    }),
  });
  const reason = res.ok ? undefined : (await res.text().catch(() => '')).slice(0, 300);
  if (res.ok) await res.body?.cancel();
  // The app was uninstalled or the token was replaced.
  const gone = res.status === 404 || /UNREGISTERED|not a valid FCM registration token/i.test(reason ?? '');
  return { status: res.status, gone, reason };
}
