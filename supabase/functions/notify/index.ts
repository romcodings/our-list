// "notify": sends a notification to the other phone when something is added to groceries.
//
// Called by the app (signed in) with one of:
//   { action: 'key' }                                  -> the public key the iPhone app signs up with
//   { action: 'added', household, items: [ids], who }  -> notify the other person's phones
//   { action: 'shopping', household, who }             -> "I'm at the store" to the other person
//   { action: 'test', household }                      -> notify this person's own phones
//
// And, from the database's once-a-minute timer (6-reminders.sql), with no sign-in:
//   { action: 'due' } -> sends the reminders that are due, each only to the phones of the
//                        person who wrote it. Each reminder is sent once, however often this
//                        is called, so it's harmless for anyone to call it.
//
// Needs supabase/3-notifications.sql. For the Android app it also needs the secret
// FCM_SERVICE_ACCOUNT (the Firebase service account JSON) under Edge Functions > Secrets.

import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  generateVapidKeys, type Message, type SendResult, sendFcm, sendWebPush, type ServiceAccount,
  type VapidKeys,
} from './push.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: cors });

function secretKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    if (typeof keys.default === 'string') return keys.default;
  } catch { /* fall back to the legacy key */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const admin = createClient(SUPABASE_URL, secretKey(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

function serviceAccount(): ServiceAccount | null {
  try {
    const sa = JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT') ?? '');
    return sa?.project_id && sa?.client_email && sa?.private_key ? sa : null;
  } catch {
    return null;
  }
}

async function vapidKeys(): Promise<VapidKeys> {
  const read = () => admin.from('push_config').select('vapid_public, vapid_private').maybeSingle();
  let { data, error } = await read();
  if (error) throw new Error(`Can't read push_config. Did you run 3-notifications.sql? (${error.message})`);
  if (!data) {
    const fresh = await generateVapidKeys();
    await admin.from('push_config').upsert(
      { id: true, vapid_public: fresh.publicKey, vapid_private: fresh.privateJwk },
      { onConflict: 'id', ignoreDuplicates: true },
    );
    ({ data, error } = await read());
    if (error || !data) throw new Error(`Couldn't save the notification keys: ${error?.message}`);
  }
  return { publicKey: data.vapid_public, privateJwk: data.vapid_private };
}

type Device = {
  token: string; kind: 'fcm' | 'web'; who: string | null; user_id: string; household_id?: string;
  p256dh: string | null; auth: string | null; lang?: string | null;
};
type Who = 'her' | 'him';
type DueRow = {
  // Whose it is: a person (household + who), or, if those are empty, just the phone that wrote it.
  id: string; household_id?: string | null; who?: string | null; user_id: string | null; title: string; note: string | null; due_at: string; tz: string;
  repeat: string; kind: 'due' | 'early'; next_at: string;
};
type GroceryRow = { title: string; note?: string | null; image?: string | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "milk", "milk and eggs", "milk, eggs and bread", "milk, eggs, bread and 2 more" */
export function listText(titles: string[], lang = 'en'): string {
  const t = titles.map((x) => x.trim().replace(/\s+/g, ' ').slice(0, 60)).filter(Boolean);
  if (t.length <= 1) return t[0] ?? '';
  if (lang === 'he') {
    // Hebrew "and" is a ו joined to the word ("ולחם"), or "ו-" before a non-Hebrew word.
    const and = (w: string) => (/^[֐-׿]/.test(w) ? `ו${w}` : `ו-${w}`);
    if (t.length > 4) return `${t.slice(0, 3).join(', ')} ועוד ${t.length - 3}`;
    return `${t.slice(0, -1).join(', ')} ${and(t[t.length - 1])}`;
  }
  if (t.length > 4) return `${t.slice(0, 3).join(', ')} and ${t.length - 3} more`;
  return `${t.slice(0, -1).join(', ')} and ${t[t.length - 1]}`;
}

/** A product picture from a pasted link, if it is a normal web address. */
export function pictureUrl(image?: string | null): string | undefined {
  if (!image || image.length > 1000 || !/^https:\/\/[^\s]+$/.test(image)) return undefined;
  try {
    return new URL(image).href;
  } catch {
    return undefined;
  }
}

const named = (i: GroceryRow) => (i.note ? `${i.title} (${i.note.slice(0, 40)})` : i.title);
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

/** The notification text, in the language of the phone it goes to. */
export function words(
  kind: 'added' | 'shopping' | 'test', lang: string, from: Who | null, to: string | null, items: GroceryRow[],
): Message {
  const he = lang === 'he';
  const list = cap(listText(items.map(named), lang));
  if (kind === 'test') {
    return he
      ? { title: '🔔 ההתראות פועלות', body: 'כך תיראה התראה כשמשהו יתווסף לקניות.' }
      : { title: '🔔 Notifications are on', body: "You'll get one like this when something is added to groceries." };
  }
  if (kind === 'added') {
    const title = he
      ? { her: '🛒 היא הוסיפה לקניות', him: '🛒 הוא הוסיף לקניות', none: '🛒 נוסף לקניות' }[from ?? 'none']
      : { her: '🛒 She added to groceries', him: '🛒 He added to groceries', none: '🛒 Someone added to groceries' }[from ?? 'none'];
    return { title, body: list };
  }
  // At the store: ask the other person what else is needed.
  if (he) {
    const title = { her: '🛒 היא בסופר', him: '🛒 הוא בסופר', none: '🛒 מישהו בסופר' }[from ?? 'none'];
    const female = to === 'her';
    const body = items.length
      ? `${female ? 'צריכה' : 'צריך'} עוד משהו? ברשימה: ${list}`
      : female ? 'צריכה משהו? הוסיפי לרשימה עכשיו.' : 'צריך משהו? הוסף לרשימה עכשיו.';
    return { title, body };
  }
  const title = { her: "🛒 She's at the store", him: "🛒 He's at the store", none: "🛒 Someone's at the store" }[from ?? 'none'];
  const body = items.length ? `Need anything else? On the list: ${list}` : 'Need anything? Add it to the list now.';
  return { title, body };
}

// ---------- Reminders ----------

function zoned(tz: string, opts: Intl.DateTimeFormatOptions, lang: string) {
  try {
    return new Intl.DateTimeFormat(lang === 'he' ? 'he-IL' : 'en-GB', { ...opts, timeZone: tz });
  } catch {
    return new Intl.DateTimeFormat(lang === 'he' ? 'he-IL' : 'en-GB', { ...opts, timeZone: 'UTC' });
  }
}

/** "Thu 17 Dec, 09:00" / "יום ה׳, 17 בדצמ׳, 09:00", in the reminder's own time zone. */
export function whenText(iso: string, tz: string, lang: string): string {
  return zoned(tz, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }, lang)
    .format(new Date(iso));
}

/** Calendar days from now until then, counted in that time zone (0 = today). */
export function daysUntil(iso: string, tz: string, now = Date.now()): number {
  const ymd = (t: number) => {
    const parts = Object.fromEntries(
      zoned(tz, { year: 'numeric', month: '2-digit', day: '2-digit' }, 'en').formatToParts(new Date(t)).map((p) => [p.type, p.value]),
    );
    return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
  };
  return Math.round((ymd(Date.parse(iso)) - ymd(now)) / 86400000);
}

/** "Tomorrow", "In 2 weeks", "בעוד שבוע", ... */
export function inDays(n: number, lang: string): string {
  const he = lang === 'he';
  if (n <= 0) return he ? 'היום' : 'Today';
  if (n === 1) return he ? 'מחר' : 'Tomorrow';
  if (n === 2) return he ? 'בעוד יומיים' : 'In 2 days';
  if (n % 7 === 0) {
    const w = n / 7;
    if (he) return w === 1 ? 'בעוד שבוע' : w === 2 ? 'בעוד שבועיים' : `בעוד ${w} שבועות`;
    return w === 1 ? 'In 1 week' : `In ${w} weeks`;
  }
  return he ? `בעוד ${n} ימים` : `In ${n} days`;
}

/** The notification for a reminder, in the language of the phone it goes to. */
export function reminderWords(r: DueRow, lang: string, now = Date.now()): Message {
  const he = lang === 'he';
  const title = r.title.trim().replace(/\s+/g, ' ').slice(0, 120);
  const note = r.note?.trim().replace(/\s+/g, ' ').slice(0, 200) || null;
  const data = { open: 'reminders' };
  if (r.kind === 'early') {
    const when = `${inDays(daysUntil(r.due_at, r.tz, now), lang)} · ${whenText(r.due_at, r.tz, lang)}`;
    return {
      title: he ? `🔔 בקרוב: ${title}` : `🔔 Coming up: ${title}`,
      body: note ? `${when} · ${note}` : when,
      data, channel: 'reminders',
    };
  }
  return { title: `⏰ ${title}`, body: note ?? (he ? 'תזכורת' : 'Reminder'), data, channel: 'reminders' };
}

const person = (r: DueRow) => !!(r.household_id && r.who);
/** Whether this phone is the reminder owner's: set to that person, or (older reminders) the phone that wrote it. */
export const owns = (r: DueRow, d: Device) => (person(r)
  ? d.household_id === r.household_id && d.who === r.who
  : !!r.user_id && d.user_id === r.user_id);

/** Sends every reminder that is due, each only to its owner's phones. */
async function sendDue() {
  const { data, error } = await admin.rpc('claim_due_reminders');
  if (error) throw new Error(`Can't read reminders. Did you run 6-reminders.sql? (${error.message})`);
  const rows = (data ?? []) as DueRow[];
  if (!rows.length) return { reminders: 0, sent: 0, failed: [] };
  const households = [...new Set(rows.filter(person).map((r) => r.household_id!))];
  const phones = [...new Set(rows.filter((r) => !person(r) && r.user_id).map((r) => r.user_id!))];
  const found = await Promise.all([
    households.length ? admin.from('push_devices').select('*').in('household_id', households) : null,
    phones.length ? admin.from('push_devices').select('*').in('user_id', phones) : null,
  ]);
  const devices = [...new Map(found.flatMap((f) => (f?.data ?? []) as Device[]).map((d) => [d.token, d])).values()];
  const results = await Promise.all(rows.map((r) => {
    const mine = devices.filter((d) => owns(r, d));
    return mine.length ? send(mine, (d) => reminderWords(r, d.lang ?? 'en')) : null;
  }));
  return {
    reminders: rows.length,
    sent: results.reduce((n, x) => n + (x?.sent ?? 0), 0),
    failed: results.flatMap((x) => x?.failed ?? []),
  };
}

async function send(devices: Device[], messageFor: (d: Device) => Message) {
  const sa = devices.some((d) => d.kind === 'fcm') ? serviceAccount() : null;
  const vapid = devices.some((d) => d.kind === 'web') ? await vapidKeys() : null;
  const results = await Promise.all(devices.map(async (d): Promise<SendResult & { d: Device }> => {
    const msg = messageFor(d);
    try {
      if (d.kind === 'web' && vapid && d.p256dh && d.auth) {
        // Sign as this Supabase project (push services may use it as a contact address).
        return { d, ...(await sendWebPush(
          { endpoint: d.token, p256dh: d.p256dh, auth: d.auth }, msg, vapid, SUPABASE_URL,
        )) };
      }
      if (d.kind === 'fcm' && sa) return { d, ...(await sendFcm(sa, d.token, msg)) };
      return {
        d, status: 0, gone: false,
        reason: d.kind === 'fcm' ? 'The FCM_SERVICE_ACCOUNT secret is missing.' : 'Incomplete device.',
      };
    } catch (e) {
      return { d, status: 0, gone: false, reason: e instanceof Error ? e.message : String(e) };
    }
  }));

  const gone = results.filter((r) => r.gone).map((r) => r.d.token);
  if (gone.length) await admin.from('push_devices').delete().in('token', gone);
  // (A phone that has since been reset or uninstalled is cleaned up, not reported.)
  const failed = results.filter((r) => !r.gone && (r.status < 200 || r.status >= 300));
  for (const f of failed) console.error('notification failed', f.d.kind, f.status, f.reason);
  return {
    sent: results.filter((r) => r.status >= 200 && r.status < 300).length,
    failed: failed.map((f) => ({ kind: f.d.kind, status: f.status, reason: f.reason })),
  };
}

// "At the store" at most once a minute per person (per running copy of this function).
const lastShopping = new Map<string, number>();

export async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply({ error: 'Use POST' }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    // The database's timer: no sign-in needed (see the top of this file).
    if (body?.action === 'due') return reply(await sendDue());

    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: auth } = await admin.auth.getUser(jwt);
    const user = auth?.user;
    if (!user) return reply({ error: 'Not signed in' }, 401);

    if (body?.action === 'key') return reply({ key: (await vapidKeys()).publicKey });

    // Which shared list is this person part of?
    let membership = admin.from('members').select('household_id').eq('user_id', user.id);
    if (typeof body?.household === 'string' && UUID.test(body.household)) {
      membership = membership.eq('household_id', body.household);
    }
    const { data: member } = await membership.limit(1).maybeSingle();
    if (!member) return reply({ error: 'Not part of this list' }, 403);
    const household: string = member.household_id;
    const who: Who | null = body?.who === 'her' || body?.who === 'him' ? body.who : null;

    // (select * so this keeps working before 5-notes-and-hebrew.sql adds lang/note.)
    if (body?.action === 'test') {
      const { data } = await admin.from('push_devices').select('*')
        .eq('household_id', household).eq('user_id', user.id);
      const devices = (data ?? []) as Device[];
      if (!devices.length) return reply({ sent: 0, failed: [], reason: 'This phone has not turned notifications on.' });
      return reply(await send(devices, (d) => words('test', d.lang ?? 'en', null, d.who, [])));
    }

    // The other person's phones: not this phone, and not the same person's other phone.
    const others = async () => {
      const { data } = await admin.from('push_devices').select('*')
        .eq('household_id', household).neq('user_id', user.id);
      return ((data ?? []) as Device[]).filter((d) => !who || d.who !== who);
    };
    const groceries = (ids?: string[]) => {
      let q = admin.from('items').select('*')
        .eq('household_id', household).eq('list', 'groceries').eq('done', false);
      if (ids) q = q.in('id', ids);
      return q.order('created_at', { ascending: true });
    };

    if (body?.action === 'added') {
      const ids = (Array.isArray(body.items) ? body.items : [])
        .filter((x: unknown) => typeof x === 'string' && UUID.test(x)).slice(0, 30);
      if (!ids.length) return reply({ sent: 0, failed: [] });
      const { data: items } = await groceries(ids);
      const added = (items ?? []) as GroceryRow[];
      if (!added.length) return reply({ sent: 0, failed: [] });
      const devices = await others();
      if (!devices.length) return reply({ sent: 0, failed: [] });
      const image = added.length === 1 ? pictureUrl(added[0].image) : undefined;
      return reply(await send(devices, (d) => ({ ...words('added', d.lang ?? 'en', who, d.who, added), image })));
    }

    if (body?.action === 'shopping') {
      const now = Date.now();
      if (now - (lastShopping.get(user.id) ?? 0) < 60_000) return reply({ sent: 0, failed: [], reason: 'Just sent.' });
      lastShopping.set(user.id, now);
      const devices = await others();
      if (!devices.length) return reply({ sent: 0, failed: [], nobody: true });
      const { data: items } = await groceries();
      const need = ((items ?? []) as GroceryRow[]).slice(-30);
      return reply(await send(devices, (d) => words('shopping', d.lang ?? 'en', who, d.who, need)));
    }

    return reply({ error: 'Unknown action' }, 400);
  } catch (e) {
    console.error(e);
    return reply({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
}

export default { fetch: handle };
