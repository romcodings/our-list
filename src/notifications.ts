// "Turn on notifications": shared by the Android app and the web version.
import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import type { Api } from './sync';
import * as Push from './push';
import { getLang, t, useLang } from './i18n';

export type { PushStatus } from './push';

const ON_KEY = 'ourlists.notify.on';
const ASKED_KEY = 'ourlists.notify.asked';
const VAPID_KEY = 'ourlists.notify.key';

async function serverKey(): Promise<string> {
  const saved = await AsyncStorage.getItem(VAPID_KEY);
  if (saved) return saved;
  const { data, error } = await supabase.functions.invoke('notify', { body: { action: 'key' } });
  if (error || typeof data?.key !== 'string') throw new Error('notify function not reachable');
  await AsyncStorage.setItem(VAPID_KEY, data.key);
  return data.key;
}

async function register(household: string, who: string | null, r: Push.Registration) {
  const { error } = await supabase.rpc('register_push', {
    p_household: household, p_who: who ?? '', p_kind: r.kind, p_token: r.token,
    p_p256dh: r.p256dh ?? null, p_auth: r.auth ?? null,
  });
  // Which language this phone's notifications are written in. (Before the database has
  // 5-notes-and-hebrew.sql this call fails, and notifications stay in English.)
  if (!error) await supabase.rpc('set_push_lang', { p_token: r.token, p_lang: getLang() });
  return error;
}

export function usePush(api: Api) {
  const [status, setStatus] = useState<Push.PushStatus | 'loading'>('loading');
  const [asked, setAsked] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const hid = api.household?.id;
  const who = api.who;
  const { lang } = useLang(); // re-register when the language changes

  // Where do we stand? If it's on, make sure the server has this phone's current address.
  useEffect(() => {
    if (!hid) return;
    let gone = false;
    (async () => {
      const [on, wasAsked] = await Promise.all([AsyncStorage.getItem(ON_KEY), AsyncStorage.getItem(ASKED_KEY)]);
      let st = await Push.pushStatus().catch(() => 'unsupported' as const);
      if (st === 'on' && on !== '1') st = 'off';
      if (st === 'on') {
        const r = await Push.current().catch(() => null);
        if (r) await register(hid, who, r);
        else st = 'off';
      }
      // Stay quiet until the server side is set up (notify function deployed, SQL run).
      if (st === 'off' && !(await serverKey().then(() => true, () => false))) st = 'not-ready';
      if (!gone) { setStatus(st); setAsked(wasAsked === '1'); }
    })();
    const stop = Push.onNewAddress(async (r) => {
      if ((await AsyncStorage.getItem(ON_KEY)) === '1') await register(hid, who, r);
    });
    return () => { gone = true; stop(); };
  }, [hid, who, lang]);

  // Must run straight from a tap (the iPhone asks for permission only then).
  const enable = useCallback(async () => {
    if (!hid) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await Push.turnOn(serverKey);
      if ('error' in r) { setStatus(r.error); return; }
      const error = await register(hid, who, r);
      if (error) { setNote(t("Couldn't turn them on: {msg}", { msg: error.message })); return; }
      await Promise.all([AsyncStorage.setItem(ON_KEY, '1'), AsyncStorage.setItem(ASKED_KEY, '1')]);
      setAsked(true);
      setStatus('on');
    } catch {
      setNote(t("Couldn't turn them on. Check your connection and try again."));
    } finally {
      setBusy(false);
    }
  }, [hid, who]);

  const disable = useCallback(async () => {
    setBusy(true);
    setNote(null);
    try {
      const r = await Push.current().catch(() => null);
      if (r) await supabase.rpc('unregister_push', { p_token: r.token });
      await Push.turnOff();
      await AsyncStorage.setItem(ON_KEY, '0');
      setStatus('off');
    } finally {
      setBusy(false);
    }
  }, []);

  const test = useCallback(async () => {
    setBusy(true);
    setNote(null);
    try {
      const { data, error } = await supabase.functions.invoke('notify', { body: { action: 'test', household: hid } });
      if (error) setNote(t("Couldn't reach the notification service."));
      else if (data?.sent > 0) setNote(t('Sent ✓ Check your notifications.'));
      else setNote(data?.failed?.[0]?.reason ?? data?.reason ?? t('Nothing was sent.'));
    } finally {
      setBusy(false);
    }
  }, [hid]);

  const notNow = useCallback(() => {
    AsyncStorage.setItem(ASKED_KEY, '1');
    setAsked(true);
  }, []);

  return { status, asked, busy, note, enable, disable, test, notNow };
}

export type PushApi = ReturnType<typeof usePush>;

export const onOpenedFromNotification = Push.onOpenedFromNotification;
