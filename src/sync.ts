import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { t } from './i18n';

export type ListKey = 'groceries' | 'her' | 'his';
export type Item = {
  id: string;
  household_id: string;
  list: ListKey;
  title: string;
  done: boolean;
  url?: string | null;
  price?: string | null;
  currency?: string | null;
  image?: string | null;
  note?: string | null; // "×2", "the 3% one" (needs 5-notes-and-hebrew.sql)
  added_by?: Who | null;
  created_at: string;
};
export type Household = { id: string; code: string };
export type Phase = 'loading' | 'setup' | 'ready' | 'error';

// In the browser we can tell at once when there is no connection.
const webOffline = () =>
  Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.onLine === false;
export type Who = 'him' | 'her';
export type Avatars = Partial<Record<Who, string>>; // data: URLs

const CACHE_KEY = 'ourlists-cache-v1';
const WHO_KEY = 'ourlists-who';

// She has the iPhone (web app), he has the Android app. Anything else asks once.
// (Can be changed in ⚙️ › This phone belongs to.)
const iPhone = Platform.OS === 'web' && typeof navigator !== 'undefined'
  && /iPhone|iPad|iPod/.test(navigator.userAgent);
const defaultWho: Who | null = Platform.OS === 'android' ? 'him' : iPhone ? 'her' : null;

export const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

const message = (e: unknown) =>
  (e as { message?: string })?.message ?? 'Something went wrong';

async function ensureSession() {
  const { data } = await supabase.auth.getSession();
  if (data.session) return;
  const { error } = await supabase.auth.signInAnonymously();
  if (error) throw error;
}

export type Api = ReturnType<typeof useOurLists>;

export function useOurLists() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [household, setHousehold] = useState<Household | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [avatars, setAvatars] = useState<Avatars>({});
  const [who, setWhoState] = useState<Who | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  // True only if the database doesn't have join_our_list yet (supabase/4-no-code.sql):
  // then phones still connect with the code, as before.
  const [needsCode, setNeedsCode] = useState(false);
  // Whether the database has the note / added_by columns yet (5-notes-and-hebrew.sql).
  const [extras, setExtras] = useState(false);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Groceries just added here, waiting to be announced to the other phone.
  const toAnnounce = useRef<{ household: string; who: Who | null; ids: string[] } | null>(null);
  const announceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const boughtAt = useRef(new Map<string, number>());

  const flash = (msg: string) => {
    setError(msg);
    setTimeout(() => setError((cur) => (cur === msg ? null : cur)), 4000);
  };

  // Tell the other phone (a notification) about new groceries. A few added in a row are
  // sent together. The server skips anything already bought or removed by then.
  const announceNow = useCallback(() => {
    if (announceTimer.current) clearTimeout(announceTimer.current);
    const batch = toAnnounce.current;
    toAnnounce.current = null;
    if (!batch?.ids.length) return;
    supabase.functions.invoke('notify', {
      body: { action: 'added', household: batch.household, items: batch.ids, who: batch.who },
    }).catch(() => {});
  }, []);

  // Start up: show the saved copy at once, then check with the server.
  const boot = useCallback(async () => {
    const [cachedRaw, whoRaw] = await Promise.all([
      AsyncStorage.getItem(CACHE_KEY),
      AsyncStorage.getItem(WHO_KEY),
    ]);
    if (whoRaw === 'him' || whoRaw === 'her') setWhoState(whoRaw);
    else if (defaultWho) {
      setWhoState(defaultWho);
      AsyncStorage.setItem(WHO_KEY, defaultWho);
    }
    const cached: { household: Household; items: Item[]; avatars?: Avatars } | null = cachedRaw
      ? JSON.parse(cachedRaw)
      : null;
    if (cached?.household) {
      setHousehold(cached.household);
      setItems(cached.items ?? []);
      setAvatars(cached.avatars ?? {});
      setPhase('ready');
    }
    if (webOffline()) setOffline(true);
    try {
      await ensureSession();
      // Every phone joins the same lists by itself: no code to type.
      const auto = await supabase.rpc('join_our_list');
      let data = auto.data as Household | null;
      if (auto.error) {
        if (auto.error.code !== 'PGRST202' && auto.error.code !== '42883') throw auto.error;
        // The database isn't updated yet (function not found): use codes, as before.
        setNeedsCode(true);
        const res = await supabase.from('households').select('id, code').limit(1).maybeSingle();
        if (res.error) throw res.error;
        data = res.data;
        // Signed out on this device (e.g. browser data cleared): rejoin with the saved code.
        if (!data && cached?.household) {
          const again = await supabase.rpc('join_household', { p_code: cached.household.code });
          if (!again.error) data = again.data as Household;
        }
      } else {
        setNeedsCode(false);
      }
      setOffline(false);
      if (data) {
        setHousehold({ id: data.id, code: data.code });
        setPhase('ready');
      } else {
        setHousehold(null);
        setItems([]);
        setPhase('setup');
      }
    } catch (e) {
      setOffline(true);
      if (!cached?.household) {
        setError(message(e));
        setPhase('error');
      }
    }
  }, []);

  // boot() and refresh() only set state after awaiting storage/network.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { boot(); }, [boot]);

  const hid = household?.id;
  const refresh = useCallback(async () => {
    if (!hid) return;
    const [res, pics, probe] = await Promise.all([
      supabase.from('items').select('*')
        .eq('household_id', hid)
        .order('created_at', { ascending: false }),
      supabase.from('avatars').select('who, image').eq('household_id', hid),
      supabase.from('items').select('note, added_by').eq('household_id', hid).limit(1),
    ]);
    if (res.error) { setOffline(true); return; }
    // 42703 = no such column: the database update hasn't been run yet.
    // (Any other error, e.g. no connection: keep what we knew.)
    if (!probe.error) setExtras(true);
    else if (probe.error.code === '42703') setExtras(false);
    setOffline(false);
    setItems(res.data as Item[]);
    if (!pics.error) {
      const next: Avatars = {};
      for (const p of pics.data as { who: Who; image: string }[]) next[p.who] = p.image;
      setAvatars(next);
    }
  }, [hid]);

  // Live updates from the other phone, plus a refresh when the app comes back.
  useEffect(() => {
    if (!hid) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
    const schedule = () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(refresh, 250);
    };
    const channel = supabase
      .channel(`items-${hid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'avatars' }, schedule)
      .subscribe();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refresh();
      else announceNow();
    });
    const onWeb = Platform.OS === 'web' && typeof window !== 'undefined';
    const back = () => refresh();
    const gone = () => setOffline(true);
    if (onWeb) { window.addEventListener('online', back); window.addEventListener('offline', gone); }
    return () => {
      supabase.removeChannel(channel);
      sub.remove();
      if (onWeb) { window.removeEventListener('online', back); window.removeEventListener('offline', gone); }
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
    };
  }, [hid, refresh, announceNow]);

  // Keep a copy on the device so the app opens instantly and works to read offline.
  useEffect(() => {
    if (phase === 'ready' && household) {
      AsyncStorage.setItem(CACHE_KEY, JSON.stringify({ household, items, avatars }));
    }
  }, [phase, household, items, avatars]);

  // Leave out the newer fields while the database doesn't have them.
  const fit = <T extends Partial<Item>>(fields: T): T => {
    if (extras) return fields;
    const rest = { ...fields };
    delete rest.note;
    delete rest.added_by;
    return rest;
  };

  const run = async (op: PromiseLike<{ error: unknown }>) => {
    const { error } = await op;
    if (error) {
      flash(t("Couldn't save. Check your connection."));
      refresh();
    }
    return !error;
  };

  const announce = (id: string) => {
    if (!household) return;
    const batch = toAnnounce.current ?? { household: household.id, who, ids: [] };
    batch.ids.push(id);
    toAnnounce.current = batch;
    if (announceTimer.current) clearTimeout(announceTimer.current);
    announceTimer.current = setTimeout(announceNow, 2000);
  };

  const add = (list: ListKey, fields: Partial<Item> & { title: string }) => {
    if (!household) return;
    const item: Item = fit({
      id: uuid(), household_id: household.id, list, done: false,
      created_at: new Date().toISOString(), added_by: who, ...fields,
    });
    setItems((prev) => [item, ...prev]);
    run(supabase.from('items').insert(item)).then((ok) => {
      if (ok && list === 'groceries') announce(item.id);
    });
  };

  const update = (id: string, change: Partial<Item>) => {
    const patch = fit(change);
    const before = items.find((i) => i.id === id);
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));
    const grocery = before?.list === 'groceries';
    if (grocery && patch.done === true) boughtAt.current.set(id, Date.now());
    // Back on the list. (Not when it was ticked by mistake a moment ago and is just being unticked.)
    const readded = grocery && before?.done && patch.done === false
      && Date.now() - (boughtAt.current.get(id) ?? 0) > 15000;
    run(supabase.from('items').update(patch).eq('id', id)).then((ok) => {
      if (ok && readded) announce(id);
    });
  };

  const remove = (ids: string[]) => {
    if (!ids.length) return;
    setItems((prev) => prev.filter((i) => !ids.includes(i.id)));
    run(supabase.from('items').delete().in('id', ids));
  };

  // Undo a delete: put the same items back, ids and all.
  const restore = (back: Item[]) => {
    if (!back.length) return;
    setItems((prev) => [...back, ...prev.filter((i) => !back.some((b) => b.id === i.id))]);
    run(supabase.from('items').upsert(back));
  };

  // image: a data: URL, or null to go back to the emoji.
  const setAvatar = (w: Who, image: string | null) => {
    if (!household) return;
    setAvatars((prev) => ({ ...prev, [w]: image ?? undefined }));
    run(image
      ? supabase.from('avatars').upsert({
          household_id: household.id, who: w, image, updated_at: new Date().toISOString(),
        })
      : supabase.from('avatars').delete().eq('household_id', household.id).eq('who', w));
  };

  const start = async (code?: string) => {
    try {
      await ensureSession();
      const res = code
        ? await supabase.rpc('join_household', { p_code: code })
        : await supabase.rpc('create_household');
      if (res.error) throw res.error;
      const h = res.data as Household;
      setHousehold({ id: h.id, code: h.code });
      setPhase('ready');
      return null;
    } catch (e) {
      return message(e);
    }
  };

  // "I'm at the store": tells the other person, with what's on the list.
  const atStore = async (): Promise<{ sent: number } | null> => {
    if (!household) return null;
    const { data, error } = await supabase.functions.invoke('notify', {
      body: { action: 'shopping', household: household.id, who },
    });
    return error || typeof data?.sent !== 'number' ? null : { sent: data.sent };
  };

  const setWho = (w: Who) => {
    setWhoState(w);
    AsyncStorage.setItem(WHO_KEY, w);
  };

  return {
    phase, household, items, avatars, who, error, offline, needsCode, extras,
    add, update, remove, restore, setAvatar, start, setWho, refresh, atStore, retry: boot,
    fetchPage: async (url: string) => {
      const { data, error } = await supabase.rpc('fetch_page', { p_url: url });
      return error ? null : (data as string);
    },
  };
}
