// Private reminders. Each one belongs to a person (him or her: who this phone is set to). The
// database lets nobody else see it, and only that person's phones get its notification (sent by
// the database's once-a-minute timer through the notify function; see supabase/6-reminders.sql).
// A reinstalled app gets them back, once it's set to the same person.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { uuid, Who } from './sync';
import { getLang, t } from './i18n';

export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
export type Reminder = {
  id: string;
  title: string;
  note?: string | null;
  due_at: string;
  early_minutes: number; // also remind this long before (0 = no)
  repeat: Repeat;
  tz: string;
  done: boolean;
  sent_at?: string | null;
  early_sent_at?: string | null;
  created_at: string;
};
export type NewReminder = Pick<Reminder, 'title' | 'note' | 'due_at' | 'early_minutes' | 'repeat'>;

const MIN = 60_000;
export const DAY_MIN = 24 * 60;

const zone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

// ---------- A clock that moves every 30 seconds (so "due" items move up by themselves) ----------

let clock = Date.now();
const ticking = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
export const tickNow = () => { clock = Date.now(); ticking.forEach((f) => f()); };

export function useNow(): number {
  return useSyncExternalStore(
    (f) => {
      ticking.add(f);
      if (!timer) timer = setInterval(tickNow, 30_000);
      return () => {
        ticking.delete(f);
        if (!ticking.size && timer) { clearInterval(timer); timer = null; }
      };
    },
    () => clock,
    () => clock,
  );
}

// ---------- Data ----------

export type RemindersApi = ReturnType<typeof useReminders>;

export function useReminders(signedIn: boolean, who: Who | null) {
  const [list, setList] = useState<Reminder[]>([]);
  // 'missing': the database doesn't have the reminders table yet.
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading');
  const fresh = useRef(false);
  const asked = useRef(0); // so an older answer can't overwrite a newer one
  const told = useRef<Who | null>(null); // who the server knows this phone as
  const cacheKey = `ourlists-reminders-v2-${who ?? 'phone'}`;

  // The saved copy first, so they show at once (and offline). Each person has their own.
  useEffect(() => {
    fresh.current = false;
    let stale = false;
    AsyncStorage.getItem(cacheKey).then((raw) => {
      if (stale || fresh.current) return;
      try { setList(raw ? JSON.parse(raw) : []); } catch { setList([]); }
    });
    return () => { stale = true; };
  }, [cacheKey]);

  const refresh = useCallback(async () => {
    if (!signedIn) return;
    tickNow();
    const n = ++asked.current;
    // Tell the server whose phone this is first: that decides which reminders it shows.
    if (who && told.current !== who) {
      const res = await supabase.rpc('set_my_who', { p_who: who });
      // PGRST202 / 42883: an older database (reminders still belong to the phone). Fine.
      if (!res.error || res.error.code === 'PGRST202' || res.error.code === '42883') told.current = who;
    }
    const { data, error } = await supabase.from('reminders').select('*').order('due_at', { ascending: true });
    if (n !== asked.current) return;
    if (error) {
      // PGRST205 / 42P01: no such table (6-reminders.sql hasn't run yet). Anything else,
      // e.g. no connection: keep what we have.
      if (error.code === 'PGRST205' || error.code === '42P01') setState('missing');
      return;
    }
    fresh.current = true;
    setList(data as Reminder[]);
    setState('ready');
  }, [signedIn, who]);

  useEffect(() => {
    if (!signedIn) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sets state only after the network answers
    refresh();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh(); });
    return () => sub.remove();
  }, [signedIn, refresh]);

  useEffect(() => {
    if (fresh.current) AsyncStorage.setItem(cacheKey, JSON.stringify(list));
  }, [list, cacheKey]);

  const run = async (op: PromiseLike<{ error: unknown }>) => {
    const { error } = await op;
    if (error) refresh();
    return !error;
  };

  const add = (r: NewReminder) => {
    const row: Reminder = {
      id: uuid(), done: false, tz: zone(), created_at: new Date().toISOString(), ...r,
      note: r.note || null,
    };
    setList((prev) => [...prev, row]);
    return run(supabase.from('reminders').insert(row));
  };

  const update = (id: string, change: Partial<Reminder>) => {
    // A new time means it notifies again (the database does the same).
    const patch = 'due_at' in change || 'early_minutes' in change
      ? { ...change, sent_at: null, early_sent_at: null }
      : change;
    setList((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    return run(supabase.from('reminders').update(patch).eq('id', id));
  };

  const remove = (ids: string[]) => {
    setList((prev) => prev.filter((r) => !ids.includes(r.id)));
    return run(supabase.from('reminders').delete().in('id', ids));
  };

  const restore = (back: Reminder[]) => {
    setList((prev) => [...prev.filter((r) => !back.some((b) => b.id === r.id)), ...back]);
    return run(supabase.from('reminders').upsert(back));
  };

  return { list, state, refresh, add, update, remove, restore };
}

export const isDue = (r: Reminder, now: number) => !r.done && Date.parse(r.due_at) <= now;

// ---------- Times ----------

const locale = () => (getLang() === 'he' ? 'he-IL' : 'en-GB');
function fmt(d: Date, o: Intl.DateTimeFormatOptions) {
  try {
    return new Intl.DateTimeFormat(locale(), o).format(d);
  } catch {
    return d.toLocaleString();
  }
}
export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysIn = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

/** Calendar days from today (0 = today, 1 = tomorrow, -1 = yesterday). */
export const dayDiff = (d: Date, now: number) =>
  Math.round((startOfDay(d).getTime() - startOfDay(new Date(now)).getTime()) / 86_400_000);

export const timeText = (d: Date) => fmt(d, { hour: '2-digit', minute: '2-digit', hour12: false });
export const monthText = (d: Date) => fmt(d, { month: 'long', year: 'numeric' });
export const weekdayLetter = (d: Date) => fmt(d, { weekday: 'narrow' });
/** "Monday, 14 December" */
export const dayText = (d: Date) => fmt(d, { weekday: 'long', day: 'numeric', month: 'long' });

/** "Today 20:00", "Tomorrow 09:00", "Thu 17 Dec, 09:00", "3 Feb 2028, 09:00" */
export function whenText(iso: string, now: number): string {
  const d = new Date(iso);
  const n = dayDiff(d, now);
  const time = timeText(d);
  if (n === 0) return t('Today {time}', { time });
  if (n === 1) return t('Tomorrow {time}', { time });
  if (n === -1) return t('Yesterday {time}', { time });
  const date = Math.abs(n) < 180
    ? fmt(d, { weekday: 'short', day: 'numeric', month: 'short' })
    : fmt(d, { day: 'numeric', month: 'short', year: 'numeric' });
  return `${date}, ${time}`;
}

type Unit = 'min' | 'hour' | 'day' | 'week' | 'month';
function inText(n: number, unit: Unit): string {
  if (getLang() === 'he') {
    const one = { min: 'דקה', hour: 'שעה', day: 'יום', week: 'שבוע', month: 'חודש' }[unit];
    const two = { min: '2 דקות', hour: 'שעתיים', day: 'יומיים', week: 'שבועיים', month: 'חודשיים' }[unit];
    const many = { min: 'דקות', hour: 'שעות', day: 'ימים', week: 'שבועות', month: 'חודשים' }[unit];
    return `בעוד ${n === 1 ? one : n === 2 ? two : `${n} ${many}`}`;
  }
  return `in ${n} ${unit}${n === 1 || unit === 'min' ? '' : 's'}`;
}

/** "in 20 min", "in 3 hours", "in 5 days", "in 3 weeks", "in 4 months" (empty once it's due) */
export function untilText(iso: string, now: number): string {
  const min = Math.round((Date.parse(iso) - now) / MIN);
  if (min <= 0) return '';
  if (min < 60) return inText(min, 'min');
  if (min < 24 * 60) return inText(Math.round(min / 60), 'hour');
  const days = dayDiff(new Date(iso), now);
  if (days <= 1) return ''; // "Tomorrow 20:00" says it already
  if (days < 14) return inText(days, 'day');
  if (days < 60) return inText(Math.round(days / 7), 'week');
  return inText(Math.round(days / 30.4), 'month');
}

export const repeatText = (r: Repeat) => ({
  none: t('Once'), daily: t('Every day'), weekly: t('Every week'), monthly: t('Every month'), yearly: t('Every year'),
}[r]);

export const EARLY_CHOICES = [0, DAY_MIN, 7 * DAY_MIN, 14 * DAY_MIN];
export function earlyText(minutes: number): string {
  if (!minutes) return t('Just on time');
  if (minutes === DAY_MIN) return t('1 day before');
  if (minutes === 7 * DAY_MIN) return t('1 week before');
  if (minutes === 14 * DAY_MIN) return t('2 weeks before');
  const days = Math.round(minutes / DAY_MIN);
  return t('{n} days before', { n: days });
}

/** Quick choices: "In 1 hour", "This evening", "Tomorrow morning", "In a week", ... */
export function presets(now: number): { label: string; at: Date }[] {
  const d = new Date(now);
  const at = (days: number, h: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, h, 0);
  const step = 5 * MIN;
  const list = [{ label: t('In 1 hour'), at: new Date(Math.ceil((now + 60 * MIN) / step) * step) }];
  if (d.getHours() < 19) list.push({ label: t('This evening'), at: at(0, 20) });
  list.push({ label: t('Tomorrow morning'), at: at(1, 9) });
  list.push({ label: t('In a week'), at: at(7, 9) });
  list.push({ label: t('In 2 weeks'), at: at(14, 9) });
  const m = d.getMonth() + 1;
  list.push({ label: t('In a month'), at: new Date(d.getFullYear(), m, Math.min(d.getDate(), daysIn(d.getFullYear(), m)), 9, 0) });
  return list;
}

/** The n-th repeat after `base`, at the same local time (the 31st stays the 31st where it can). */
function shift(b: Date, repeat: Repeat, n: number): Date {
  if (repeat === 'daily' || repeat === 'weekly') {
    const days = repeat === 'daily' ? n : 7 * n;
    return new Date(b.getFullYear(), b.getMonth(), b.getDate() + days, b.getHours(), b.getMinutes());
  }
  const months = repeat === 'monthly' ? n : 12 * n;
  const y = b.getFullYear() + Math.floor((b.getMonth() + months) / 12);
  const m = (b.getMonth() + months) % 12;
  return new Date(y, m, Math.min(b.getDate(), daysIn(y, m)), b.getHours(), b.getMinutes());
}

/** When a repeating reminder comes up next, after `after`. */
export function nextAfter(iso: string, repeat: Repeat, after: number): string {
  if (repeat === 'none') return iso;
  const base = new Date(iso);
  for (let n = 1; n < 10_000; n++) {
    const d = shift(base, repeat, n);
    if (d.getTime() > after) return d.toISOString();
  }
  return iso;
}

/** Every time a reminder comes up from `from` until `to` (repeats included), as times in ms. */
export function occurrences(r: Reminder, from: number, to: number): number[] {
  let at = Date.parse(r.due_at);
  if (r.repeat === 'none') return at >= from && at < to ? [at] : [];
  if (at < from) at = Date.parse(nextAfter(r.due_at, r.repeat, from - 1));
  const out: number[] = [];
  while (at < to && out.length < 50) {
    if (at >= from) out.push(at);
    const next = Date.parse(nextAfter(r.due_at, r.repeat, at));
    if (!(next > at)) break;
    at = next;
  }
  return out;
}

/** Ticking a reminder: a repeating one moves on to its next time, others are done. */
export function complete(rem: RemindersApi, r: Reminder, now: number) {
  if (r.repeat !== 'none') {
    const next = nextAfter(r.due_at, r.repeat, Math.max(now, Date.parse(r.due_at)));
    return {
      saved: rem.update(r.id, { due_at: next }),
      text: t('Next: {when}', { when: whenText(next, now) }),
      undo: () => { rem.update(r.id, { due_at: r.due_at }); },
    };
  }
  return {
    saved: rem.update(r.id, { done: true }),
    text: t('Done ✓'),
    undo: () => { rem.update(r.id, { done: false }); },
  };
}
