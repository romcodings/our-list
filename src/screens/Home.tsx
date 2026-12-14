// Home: everything at a glance. What's next, what to buy, what the other one wishes for and
// what's new, with one box to add anything. Each part opens its own tab for the rest.
import { ReactNode, useState } from 'react';
import {
  ActivityIndicator, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { Api, Item, ListKey, Who } from '../sync';
import {
  NewReminder, Reminder, RemindersApi, complete, dayDiff, dayText, isDue, occurrences, repeatText,
  startOfDay, timeText, useNow, weekdayLetter, whenText,
} from '../reminders';
import type { PushApi } from '../notifications';
import { ReminderSheet } from '../components/ReminderSheet';
import { Avatar } from '../components/Avatar';
import { useToast } from '../components/Toast';
import { addGroceries, addWish } from '../addItems';
import { useAtStore } from '../atStore';
import { groceryEmoji } from '../groceryEmoji';
import { currencySymbol, formatAmount, parseAmount } from '../linkInfo';
import { ago, alignStart, t, useLang } from '../i18n';
import { tap } from '../haptics';
import { C, R, shadow } from '../theme';
import { s as g } from './Groceries';

type Dest = 'groceries' | 'reminder' | 'wish';
type Row = { r: Reminder; at: number; current: boolean };
const DAY = 86_400_000;
const newest = (a: Item, b: Item) => b.created_at.localeCompare(a.created_at);

function greeting(hour: number) {
  if (hour >= 5 && hour < 12) return `${t('Good morning')} ☀️`;
  if (hour >= 12 && hour < 17) return `${t('Good afternoon')} 🌤️`;
  if (hour >= 17 && hour < 22) return `${t('Good evening')} 🌙`;
  return `${t('Good night')} ✨`;
}

export function Home({ api, who, rem, push, onSettings, go }: {
  api: Api; who: Who; rem: RemindersApi; push: PushApi; onSettings: () => void;
  go: (tab: ListKey | 'reminders') => void;
}) {
  const toast = useToast();
  const now = useNow();
  const { rtl } = useLang();
  const start = alignStart(rtl);
  const store = useAtStore(api);
  const [text, setText] = useState('');
  const [dest, setDest] = useState<Dest>('groceries');
  const [reading, setReading] = useState(false);
  const [day, setDay] = useState<number | null>(null); // a day of the week strip: 0 = today
  const [sheet, setSheet] = useState<{ title?: string; at?: Date } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const other: Who = who === 'her' ? 'him' : 'her';
  const myList: ListKey = who === 'her' ? 'her' : 'his';
  const otherList: ListKey = other === 'her' ? 'her' : 'his';
  const forHer = other === 'her';

  // ---------- What's on ----------
  const need = api.items.filter((i) => i.list === 'groceries' && !i.done);
  const wishes = api.items.filter((i) => i.list === otherList && !i.done).sort(newest);
  const missing = rem.state === 'missing';
  const open = rem.list.filter((r) => !r.done).sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at));
  const due = open.filter((r) => isDue(r, now));
  const today = startOfDay(new Date(now));
  const days = Array.from({ length: 7 }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + i));
  const weekEnd = days[6].getTime() + DAY;
  const week: Row[] = open
    .flatMap((r) => occurrences(r, today.getTime(), weekEnd).map((at) => ({ r, at, current: at === Date.parse(r.due_at) })))
    .sort((a, b) => a.at - b.at);
  // Today also holds what was due before today and is still waiting.
  const overdue: Row[] = due.filter((r) => Date.parse(r.due_at) < today.getTime())
    .map((r) => ({ r, at: Date.parse(r.due_at), current: true }));
  const onDay = (i: number) => [...(i === 0 ? overdue : []), ...week.filter((o) => dayDiff(new Date(o.at), now) === i)];
  const comingUp = week.filter((o) => o.at > now).length;

  // The agenda under the week strip: a picked day, or what's due and next.
  const rows: Row[] = day !== null
    ? onDay(day)
    : [
      ...due.map((r) => ({ r, at: Date.parse(r.due_at), current: true })),
      ...open.filter((r) => !isDue(r, now)).slice(0, Math.max(3, 5 - due.length))
        .map((r) => ({ r, at: Date.parse(r.due_at), current: true })),
    ];

  // One line under the greeting: what needs you, or what's next.
  const next = open.find((r) => !isDue(r, now));
  const headline = due.length === 1 ? t('⏰ Now: {x}', { x: due[0].title })
    : due.length > 1 ? t('⏰ {n} reminders need you now', { n: due.length })
      : next ? t('Next: {x} · {when}', { x: next.title, when: whenText(next.due_at, now) })
        : missing ? t('Here’s everything at a glance.')
          : t('Nothing planned. Enjoy your day 🌿');

  // The currency used most on the wishlist, for its total.
  const currencies = new Map<string, number>();
  wishes.forEach((w) => w.currency && currencies.set(w.currency, (currencies.get(w.currency) ?? 0) + 1));
  const currency = [...currencies.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const wishTotal = wishes.reduce((sum, w) => sum + parseAmount(w.price), 0);

  const lately = api.items
    .filter((i) => now - Date.parse(i.created_at) < 14 * DAY)
    .sort(newest)
    .slice(0, 5);

  // ---------- Doing things ----------
  const failed = (ok: boolean) => { if (!ok) toast(t("Couldn't save. Check your connection.")); };

  const add = async (raw = text) => {
    const v = raw.trim();
    if (dest === 'reminder') {
      if (missing) { toast(t('Reminders are being set up on the server. Pull down to check again in a few minutes.')); return; }
      setText('');
      setSheet({ title: v });
      return;
    }
    if (!v) return;
    setText('');
    tap();
    if (dest === 'groceries') {
      const n = await addGroceries(api, raw, { toast, reading: setReading });
      if (n) toast(n === 1 ? t('Added to groceries ✓') : t('Added {n} to groceries ✓', { n }));
    } else {
      const n = await addWish(api, myList, raw, { toast, reading: setReading });
      if (n) toast(t('Added to your wishlist ✓'));
    }
  };

  const save = (fields: NewReminder) => {
    setSheet(null);
    tap();
    rem.add(fields).then(failed);
    toast(t('Reminder set for {when}', { when: whenText(fields.due_at, now) }));
  };

  const tick = (r: Reminder) => {
    tap();
    const c = complete(rem, r, now);
    c.saved.then(failed);
    toast(c.text, c.undo);
  };

  const bought = (item: Item) => {
    tap();
    api.update(item.id, { done: true });
    toast(t('✓ In the basket: {x}', { x: item.title }), () => api.update(item.id, { done: false }));
  };

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([api.refresh(), rem.refresh()]);
    setRefreshing(false);
  };

  const dayName = (i: number) => (i === 0 ? t('Today') : i === 1 ? t('Tomorrow') : dayText(days[i]));
  const at9 = (i: number) => new Date(days[i].getFullYear(), days[i].getMonth(), days[i].getDate(), 9, 0);
  const where = (i: Item) => (i.list === 'groceries' ? t('Groceries')
    : i.list === myList ? t('My wishlist') : forHer ? t('Her wishlist') : t('His wishlist'));
  const addedBy = (i: Item): Who | null => i.added_by ?? (i.list === 'her' ? 'her' : i.list === 'his' ? 'him' : null);

  const DESTS: { key: Dest; icon: string; label: string; hint: string }[] = [
    { key: 'groceries', icon: '🛒', label: t('Groceries'), hint: t('Milk, eggs… or a link') },
    { key: 'reminder', icon: '⏰', label: t('Reminder'), hint: t('Remind me to…') },
    { key: 'wish', icon: '🎁', label: t('My wishlist'), hint: t('Paste a link or a wish') },
  ];
  const hint = DESTS.find((d) => d.key === dest)!.hint;

  const pushNote = !push.asked && (push.status === 'off' || push.status === 'blocked');

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 12, paddingBottom: 28 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.pink} />}
      >
        {/* ---------- Hello ---------- */}
        <View style={s.hero}>
          <View style={[s.bubble, { width: 180, height: 180, top: -70, right: -50 }]} />
          <View style={[s.bubble, { width: 90, height: 90, bottom: -40, right: 70 }]} />
          <View style={s.heroTop}>
            <Text style={[s.heroDate, start]} numberOfLines={1}>{dayText(new Date(now))}</Text>
            <Pressable hitSlop={10} onPress={onSettings} style={s.heroGear} accessibilityLabel={t('Settings')}>
              <Text style={{ fontSize: 18 }}>⚙️</Text>
            </Pressable>
          </View>
          <Text style={[s.hello, start]} numberOfLines={1}>{greeting(new Date(now).getHours())}</Text>
          <View style={s.heroMain}>
            <Text style={[s.headline, start]} numberOfLines={2}>{headline}</Text>
            <View style={s.couple}>
              <View style={s.ring}><Avatar who={other} avatars={api.avatars} size={42} /></View>
              <View style={[s.ring, { marginStart: -16 }]}><Avatar who={who} avatars={api.avatars} size={42} /></View>
            </View>
          </View>
        </View>

        {/* ---------- At a glance ---------- */}
        <View style={s.tiles}>
          <Tile icon={<Text style={s.tileIcon}>⏰</Text>} value={missing ? '–' : String(due.length || comingUp)}
            label={due.length ? t('Due now') : t('This week')} alert={due.length > 0} onPress={() => go('reminders')} />
          <Tile icon={<Text style={s.tileIcon}>🛒</Text>} value={String(need.length)} label={t('To buy')}
            onPress={() => go('groceries')} />
          <Tile icon={<Avatar who={other} avatars={api.avatars} size={22} />} value={String(wishes.length)}
            label={forHer ? t('Her wishes') : t('His wishes')} onPress={() => go(otherList)} />
        </View>

        {pushNote && (
          <View style={[g.ask, { marginTop: 12, marginBottom: 0 }]}>
            <Text style={{ fontSize: 22 }}>🔔</Text>
            <Text style={[g.askText, start]}>
              {push.status === 'blocked'
                ? t('Notifications are blocked on this phone. Tap ⚙️ to see how to allow them.')
                : push.note ?? t('Turn on notifications to get your reminders, even when the app is closed.')}
            </Text>
            {push.status === 'off' && (
              <Pressable style={g.askBtn} onPress={push.enable} disabled={push.busy}>
                <Text style={g.askBtnText}>{push.busy ? '…' : push.note ? t('Try again') : t('Turn on')}</Text>
              </Pressable>
            )}
            <Pressable hitSlop={10} onPress={push.notNow} accessibilityLabel={t('Not now')}>
              <Text style={g.x}>✕</Text>
            </Pressable>
          </View>
        )}

        {/* ---------- Add anything ---------- */}
        <View style={[s.card, s.quick]}>
          <View style={s.quickRow}>
            <TextInput
              style={[g.input, s.quickInput, start]} value={text} onChangeText={setText}
              placeholder={hint} placeholderTextColor={C.faint} accessibilityLabel={t('Add something')}
              onSubmitEditing={(e) => add(e.nativeEvent.text)} returnKeyType="done" submitBehavior="submit"
            />
            <Pressable style={[s.plus, reading && { opacity: 0.7 }]} onPress={() => add()} disabled={reading}
              accessibilityLabel={t('Add')}>
              {reading ? <ActivityIndicator color="#fff" /> : <Text style={s.plusText}>+</Text>}
            </Pressable>
          </View>
          <View style={s.dests}>
            {DESTS.map((d) => {
              const on = dest === d.key;
              return (
                <Pressable key={d.key} style={[s.dest, on && s.destOn]} onPress={() => { if (!on) tap(); setDest(d.key); }}
                  accessibilityRole="radio" aria-checked={on} accessibilityLabel={d.label}>
                  <Text style={[s.destIcon, !on && { opacity: 0.75 }]}>{d.icon}</Text>
                  <Text style={[s.destText, on && s.destTextOn]} numberOfLines={1}>{d.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* ---------- The week ---------- */}
        <View style={g.sectionHead}>
          <Text style={g.section}>{t('Your week')}</Text>
          <Pressable hitSlop={10} onPress={() => go('reminders')}><Text style={g.clear}>{t('All reminders ›')}</Text></Pressable>
        </View>
        <View style={[s.card, s.weekCard]}>
          <View style={s.strip}>
            {days.map((d, i) => {
              const n = onDay(i).length;
              const on = day === i;
              const late = i === 0 && due.length > 0;
              return (
                <Pressable key={i} style={[s.day, on && s.dayOn]} onPress={() => { tap(); setDay(on ? null : i); }}
                  accessibilityRole="button" aria-selected={on}
                  accessibilityLabel={t('{day} · {n} reminders', { day: dayName(i), n })}>
                  <Text style={[s.dayLetter, i === 0 && s.todayText, on && s.onText]}>{weekdayLetter(d)}</Text>
                  <Text style={[s.dayNum, i === 0 && s.todayText, on && s.onText]}>{d.getDate()}</Text>
                  <View style={s.dots}>
                    {Array.from({ length: Math.min(n, 3) }, (_, k) => (
                      <View key={k} style={[s.dot, late && { backgroundColor: C.danger }, on && { backgroundColor: '#fff' }]} />
                    ))}
                  </View>
                </Pressable>
              );
            })}
          </View>

          <Text style={[s.agendaTitle, start]}>{day === null ? t('Coming up') : dayName(day)}</Text>
          {missing ? (
            <Text style={[s.none, start]}>{t('Reminders are being set up on the server. Pull down to check again in a few minutes.')}</Text>
          ) : rows.length === 0 ? (
            <Text style={[s.none, start]}>{day === null ? t('Nothing planned.') : t('Nothing on this day.')}</Text>
          ) : rows.map((o, i) => {
            const late = o.current && isDue(o.r, now);
            return (
              <View key={`${o.r.id}-${o.at}`} style={[s.agendaRow, i > 0 && g.rowLine]}>
                {o.current ? (
                  <Pressable hitSlop={{ top: 12, bottom: 12, left: 12, right: 6 }} onPress={() => tick(o.r)}
                    accessibilityRole="checkbox" accessibilityLabel={t('Mark {x} as done', { x: o.r.title })}>
                    <View style={[g.circle, late && { borderColor: C.danger }]} />
                  </Pressable>
                ) : <Text style={s.repeatIcon}>🔁</Text>}
                <Pressable style={g.rowMain} onPress={() => go('reminders')}>
                  <Text style={[s.agendaText, start, late && { fontWeight: '700' }]} numberOfLines={1}>{o.r.title}</Text>
                  <Text style={[g.rowSub, start, late && { color: C.danger, fontWeight: '600' }]} numberOfLines={1}>
                    {[day === null ? whenText(new Date(o.at).toISOString(), now) : timeText(new Date(o.at)),
                      o.r.repeat !== 'none' ? `🔁 ${repeatText(o.r.repeat)}` : ''].filter(Boolean).join(' · ')}
                  </Text>
                </Pressable>
              </View>
            );
          })}
          <Pressable style={[s.more, missing && { opacity: 0.4 }]} disabled={missing}
            onPress={() => setSheet({ at: day !== null && day > 0 ? at9(day) : undefined })}>
            <Text style={s.moreText}>{day !== null && day > 0 ? t('+ Remind me on this day') : t('+ New reminder')}</Text>
          </Pressable>
        </View>

        {/* ---------- Groceries ---------- */}
        <View style={g.sectionHead}>
          <Text style={g.section}>{need.length ? t('To buy · {n}', { n: need.length }) : t('To buy')}</Text>
          <Pressable style={[g.store, store.told && g.storeDone]} onPress={store.atStore} hitSlop={6}>
            <Text style={[g.storeText, store.told && { color: C.green }]} numberOfLines={1}>
              {store.told ? store.knows : t("🛒 I'm at the store")}
            </Text>
          </Pressable>
        </View>
        <View style={[s.card, s.pad]}>
          {need.length === 0 ? (
            <Text style={[s.none, start, { paddingVertical: 4 }]}>{t('All stocked up')} 🎉</Text>
          ) : (
            <>
              <View style={s.chips}>
                {need.slice(0, 12).map((i) => {
                  const fresh = i.added_by === other && now - Date.parse(i.created_at) < DAY;
                  return (
                    <Pressable key={i.id} style={[s.chip, fresh && s.chipNew]} onPress={() => bought(i)}
                      accessibilityLabel={t('Mark {x} as bought', { x: i.title })}>
                      {i.image ? <Pic uri={i.image} size={22} fallback={groceryEmoji(i.title) ?? '🛒'} />
                        : <Text style={{ fontSize: 15 }}>{groceryEmoji(i.title) ?? '•'}</Text>}
                      <Text style={s.chipText} numberOfLines={1}>{i.title}</Text>
                      {i.note ? <Text style={s.chipNote} numberOfLines={1}>{i.note}</Text> : null}
                    </Pressable>
                  );
                })}
                {need.length > 12 && (
                  <Pressable style={[s.chip, s.chipMore]} onPress={() => go('groceries')}>
                    <Text style={[s.chipText, { color: C.pinkDark, fontWeight: '700' }]}>{t('+{n} more', { n: need.length - 12 })}</Text>
                  </Pressable>
                )}
              </View>
              <Text style={[s.small, start]}>{t('Tap something once it’s in the basket')}</Text>
            </>
          )}
        </View>

        {/* ---------- Gift ideas ---------- */}
        <View style={g.sectionHead}>
          <Text style={g.section} numberOfLines={1}>
            {forHer ? t('Gift ideas for her') : t('Gift ideas for him')}
            {wishTotal > 0 ? ` · ${formatAmount(wishTotal, currency)}` : ''}
          </Text>
          <Pressable hitSlop={10} onPress={() => go(otherList)}><Text style={g.clear}>{t('See all ›')}</Text></Pressable>
        </View>
        {wishes.length === 0 ? (
          <View style={[s.card, s.pad]}>
            <Text style={[s.none, start, { paddingVertical: 4 }]}>
              {forHer ? t('Her wishlist is empty for now.') : t('His wishlist is empty for now.')}
            </Text>
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }}
            contentContainerStyle={{ gap: 10, paddingHorizontal: 16, paddingBottom: 8, paddingTop: 2 }}>
            {wishes.slice(0, 10).map((w) => (
              <Pressable key={w.id} style={s.gift} onPress={() => go(otherList)} accessibilityLabel={w.title}>
                {w.image ? <Pic uri={w.image} size={112} fallback="🎁" />
                  : <View style={[s.giftEmpty]}><Text style={{ fontSize: 40 }}>🎁</Text></View>}
                <Text style={[s.giftTitle, start]} numberOfLines={2}>{w.title}</Text>
                {w.price ? <Text style={[s.giftPrice, start]}>{currencySymbol(w.currency)}{w.price}</Text> : null}
              </Pressable>
            ))}
          </ScrollView>
        )}

        {/* ---------- What's new ---------- */}
        {lately.length > 0 && (
          <>
            <View style={g.sectionHead}><Text style={g.section}>{t('Lately')}</Text></View>
            <View style={s.card}>
              {lately.map((i, n) => {
                const by = addedBy(i);
                return (
                  <Pressable key={i.id} style={[s.lateRow, n > 0 && g.rowLine]} onPress={() => go(i.list)}>
                    {by ? <Avatar who={by} avatars={api.avatars} size={30} />
                      : <View style={s.lateIcon}><Text style={{ fontSize: 16 }}>🛒</Text></View>}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[s.lateTitle, start, i.done && s.lateDone]} numberOfLines={1}>{i.title}</Text>
                      <Text style={[g.rowSub, start]} numberOfLines={1}>{where(i)} · {ago(i.created_at)}</Text>
                    </View>
                    {i.done ? <Text style={{ color: C.green, fontWeight: '800' }}>✓</Text> : null}
                  </Pressable>
                );
              })}
            </View>
          </>
        )}
      </ScrollView>

      {sheet && (
        <ReminderSheet key="home" title={sheet.title} at={sheet.at} now={now} onSave={save} onClose={() => setSheet(null)} />
      )}
    </View>
  );
}

function Tile({ icon, value, label, alert, onPress }: {
  icon: ReactNode; value: string; label: string; alert?: boolean; onPress: () => void;
}) {
  const { rtl } = useLang();
  return (
    <Pressable style={[s.tile, alert && s.tileAlert]} onPress={() => { tap(); onPress(); }}
      accessibilityRole="button" accessibilityLabel={`${label}: ${value}`}>
      <View style={s.tileIcons}>{icon}<Text style={s.chev}>{rtl ? '‹' : '›'}</Text></View>
      <Text style={[s.tileValue, alert && { color: C.danger }]}>{value}</Text>
      <Text style={[s.tileLabel, alert && { color: C.danger }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

// A product picture, or an emoji tile if there is none (or it won't load).
function Pic({ uri, size, fallback }: { uri: string; size: number; fallback: string }) {
  const [broken, setBroken] = useState(false);
  const box = { width: size, height: size, borderRadius: Math.min(R.md, size / 4) };
  if (broken) {
    return <View style={[s.picEmpty, box]}><Text style={{ fontSize: size * 0.45 }}>{fallback}</Text></View>;
  }
  return <Image source={{ uri }} style={[s.pic, box]} resizeMode="contain" onError={() => setBroken(true)} />;
}

const s = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: R.lg, paddingHorizontal: 14, ...shadow },
  pad: { paddingVertical: 12 },

  hero: {
    backgroundColor: C.pink, borderRadius: R.lg + 4, padding: 18, paddingBottom: 20, overflow: 'hidden', ...shadow,
  },
  bubble: { position: 'absolute', borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.12)' },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroDate: {
    flex: 1, color: 'rgba(255,255,255,0.88)', fontSize: 12.5, fontWeight: '800', letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  heroGear: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center', justifyContent: 'center',
  },
  hello: { color: '#fff', fontSize: 27, fontWeight: '800', marginTop: 6 },
  heroMain: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 2 },
  headline: { flex: 1, minWidth: 0, color: '#fff', fontSize: 15, lineHeight: 21, opacity: 0.95 },
  couple: { flexDirection: 'row' },
  ring: { borderRadius: 999, borderWidth: 2.5, borderColor: '#fff', backgroundColor: C.pinkSoft, overflow: 'hidden' },

  tiles: { flexDirection: 'row', gap: 10, marginTop: 12 },
  tile: {
    flex: 1, minWidth: 0, backgroundColor: C.card, borderRadius: R.lg, paddingVertical: 12, paddingHorizontal: 12,
    borderWidth: 1, borderColor: 'transparent', ...shadow,
  },
  tileAlert: { backgroundColor: '#FFF3F3', borderColor: '#F7C9C9' },
  tileIcons: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 24 },
  tileIcon: { fontSize: 19 },
  chev: { color: C.faint, fontSize: 18, fontWeight: '700' },
  tileValue: { fontSize: 28, fontWeight: '800', color: C.text, marginTop: 6 },
  tileLabel: { fontSize: 12.5, color: C.muted, fontWeight: '600', marginTop: 1 },

  quick: { marginTop: 12, paddingVertical: 12 },
  quickRow: { flexDirection: 'row', gap: 8 },
  quickInput: { backgroundColor: C.bg },
  plus: { width: 50, borderRadius: R.md, backgroundColor: C.pink, alignItems: 'center', justifyContent: 'center' },
  plusText: { color: '#fff', fontSize: 28, fontWeight: '700', lineHeight: 32 },
  dests: { flexDirection: 'row', gap: 8, marginTop: 10 },
  dest: {
    flex: 1, minWidth: 0, alignItems: 'center', paddingVertical: 7, paddingHorizontal: 4, borderRadius: R.md,
    backgroundColor: C.bg, borderWidth: 1, borderColor: C.line,
  },
  destOn: { backgroundColor: C.pinkSoft, borderColor: C.pinkLine },
  destIcon: { fontSize: 18, lineHeight: 23 },
  destText: { color: C.muted, fontWeight: '600', fontSize: 13, marginTop: 1 },
  destTextOn: { color: C.pinkDark, fontWeight: '800' },

  weekCard: { paddingTop: 12, paddingHorizontal: 10 },
  strip: { flexDirection: 'row', gap: 4 },
  day: { flex: 1, alignItems: 'center', paddingTop: 7, paddingBottom: 6, borderRadius: R.md },
  dayOn: { backgroundColor: C.pink },
  dayLetter: { fontSize: 12, color: C.muted, fontWeight: '700' },
  dayNum: { fontSize: 18, color: C.text, fontWeight: '800', marginTop: 1 },
  todayText: { color: C.pink },
  onText: { color: '#fff' },
  dots: { flexDirection: 'row', gap: 3, height: 6, marginTop: 3 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: C.pink },
  agendaTitle: {
    color: C.muted, fontWeight: '700', fontSize: 12.5, letterSpacing: 0.3, marginTop: 14, marginBottom: 2,
    paddingHorizontal: 4, textTransform: 'uppercase',
  },
  agendaRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 4 },
  agendaText: { fontSize: 16, color: C.text },
  repeatIcon: { width: 22, textAlign: 'center', fontSize: 13, opacity: 0.6 },
  none: { color: C.muted, fontSize: 15, paddingVertical: 10, paddingHorizontal: 4 },
  more: { borderTopWidth: 1, borderTopColor: C.line, paddingVertical: 12, alignItems: 'center', marginTop: 2 },
  moreText: { color: C.pink, fontWeight: '800', fontSize: 15 },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%', backgroundColor: C.bg,
    borderWidth: 1, borderColor: C.line, borderRadius: R.pill, paddingVertical: 7, paddingHorizontal: 11,
  },
  chipNew: { borderColor: C.pinkLine, backgroundColor: C.pinkSoft },
  chipMore: { backgroundColor: '#fff', borderColor: C.pinkLine },
  chipText: { color: C.text, fontSize: 15, flexShrink: 1 },
  chipNote: { color: C.pinkDark, fontSize: 13, fontWeight: '700' },
  small: { color: C.faint, fontSize: 12.5, marginTop: 10 },

  gift: { width: 132, backgroundColor: C.card, borderRadius: R.lg, padding: 10, ...shadow },
  giftEmpty: {
    width: 112, height: 112, borderRadius: R.md, backgroundColor: C.pinkSoft, alignItems: 'center', justifyContent: 'center',
  },
  giftTitle: { color: C.text, fontSize: 13.5, lineHeight: 18, marginTop: 8 },
  giftPrice: { color: C.pinkDark, fontSize: 13.5, fontWeight: '800', marginTop: 3 },
  pic: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line },
  picEmpty: { backgroundColor: C.pinkSoft, alignItems: 'center', justifyContent: 'center' },

  lateRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  lateIcon: { width: 30, height: 30, borderRadius: 15, backgroundColor: C.pinkSoft, alignItems: 'center', justifyContent: 'center' },
  lateTitle: { fontSize: 15.5, color: C.text },
  lateDone: { color: C.muted, textDecorationLine: 'line-through' },
});
