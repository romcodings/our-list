// "My reminders": private to this phone. Due ones on top, then what's coming up, then done.
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { PushApi } from '../notifications';
import {
  NewReminder, Reminder, RemindersApi, earlyText, isDue, nextAfter, repeatText, untilText, useNow, whenText,
} from '../reminders';
import { ReminderSheet } from '../components/ReminderSheet';
import { Header } from '../components/Header';
import { useToast } from '../components/Toast';
import { s as g } from './Groceries';
import { alignStart, t, useLang } from '../i18n';
import { tap } from '../haptics';
import { C, R } from '../theme';

const HOUR = 3_600_000;

export function Reminders({ push, rem, onSettings }: {
  push: PushApi; rem: RemindersApi; onSettings: () => void;
}) {
  const toast = useToast();
  const now = useNow();
  const { rtl } = useLang();
  const start = alignStart(rtl);
  const [text, setText] = useState('');
  const [sheet, setSheet] = useState<{ edit?: Reminder; title?: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const open = rem.list.filter((r) => !r.done).sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at));
  const due = open.filter((r) => isDue(r, now));
  const later = open.filter((r) => !isDue(r, now));
  const done = rem.list.filter((r) => r.done).sort((a, b) => Date.parse(b.due_at) - Date.parse(a.due_at));
  const missing = rem.state === 'missing';

  const failed = (ok: boolean) => { if (!ok) toast(t("Couldn't save. Check your connection.")); };

  const save = (fields: NewReminder) => {
    const edit = sheet?.edit;
    setSheet(null);
    setText('');
    tap();
    if (edit) {
      rem.update(edit.id, { ...fields, done: false }).then(failed);
      toast(t('Saved ✓'));
    } else {
      rem.add(fields).then(failed);
      toast(t('Reminder set for {when}', { when: whenText(fields.due_at, now) }));
    }
  };

  // Ticking a repeating reminder moves it to its next time; others go to "Done".
  const tick = (r: Reminder) => {
    tap();
    if (r.repeat !== 'none') {
      const next = nextAfter(r.due_at, r.repeat, Math.max(now, Date.parse(r.due_at)));
      rem.update(r.id, { due_at: next }).then(failed);
      toast(t('Next: {when}', { when: whenText(next, now) }), () => rem.update(r.id, { due_at: r.due_at }));
    } else {
      rem.update(r.id, { done: true }).then(failed);
      toast(t('Done ✓'), () => rem.update(r.id, { done: false }));
    }
  };

  const snooze = (r: Reminder, until: Date) => {
    tap();
    rem.update(r.id, { due_at: until.toISOString() }).then(failed);
    toast(t('Snoozed until {when}', { when: whenText(until.toISOString(), now) }), () => rem.update(r.id, { due_at: r.due_at }));
  };
  const tomorrow9 = () => { const d = new Date(now); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 9, 0); };
  const inAnHour = () => new Date(Math.ceil((now + HOUR) / 300_000) * 300_000);

  const remove = (r: Reminder) => {
    setSheet(null);
    rem.remove([r.id]).then(failed);
    toast(t('Removed “{x}”', { x: r.title }), () => rem.restore([r]));
  };

  const clearDone = () => {
    const gone = done;
    rem.remove(gone.map((r) => r.id)).then(failed);
    toast(gone.length === 1 ? t('Cleared 1 item') : t('Cleared {n} items', { n: gone.length }), () => rem.restore(gone));
  };

  const refresh = async () => {
    setRefreshing(true);
    await rem.refresh();
    setRefreshing(false);
  };

  const meta = (r: Reminder) => [
    whenText(r.due_at, now),
    untilText(r.due_at, now),
    r.repeat !== 'none' ? `🔁 ${repeatText(r.repeat)}` : '',
    r.early_minutes ? `🔔 ${earlyText(r.early_minutes)}` : '',
  ].filter(Boolean).join(' · ');

  const row = (r: Reminder, i: number, overdue: boolean) => (
    <View key={r.id} style={[g.row, i > 0 && g.rowLine, { alignItems: 'flex-start' }]}>
      <Pressable style={[g.tick, { paddingTop: 2 }]} hitSlop={{ top: 14, bottom: 14, left: 14, right: 4 }} onPress={() => tick(r)}
        accessibilityRole="checkbox" accessibilityLabel={t('Mark {x} as done', { x: r.title })}>
        <View style={[g.circle, overdue && { borderColor: C.danger }]} />
      </Pressable>
      <Pressable style={g.rowMain} onPress={() => setSheet({ edit: r })}>
        <Text style={[g.rowText, start, overdue && { fontWeight: '700' }]}>{r.title}</Text>
        {r.note ? <Text style={[g.rowNote, start]}>{r.note}</Text> : null}
        <Text style={[g.rowSub, start, overdue && { color: C.danger, fontWeight: '600' }]}>{meta(r)}</Text>
        {overdue && (
          <View style={s.snoozeRow}>
            <Pressable style={s.snooze} onPress={() => snooze(r, inAnHour())}>
              <Text style={s.snoozeText}>{t('⏰ 1 hour')}</Text>
            </Pressable>
            <Pressable style={s.snooze} onPress={() => snooze(r, tomorrow9())}>
              <Text style={s.snoozeText}>{t('⏰ Tomorrow')}</Text>
            </Pressable>
          </View>
        )}
      </Pressable>
      <Pressable hitSlop={12} onPress={() => remove(r)} accessibilityLabel={t('Remove {x}', { x: r.title })}>
        <Text style={[g.x, { paddingTop: 2 }]}>✕</Text>
      </Pressable>
    </View>
  );

  // Reminders arrive as notifications, so say so if this phone can't get them.
  const pushNote = (() => {
    switch (push.status) {
      case 'off': return push.note ?? t('Turn on notifications to get your reminders, even when the app is closed.');
      case 'blocked': return t('Notifications are blocked on this phone. Tap ⚙️ to see how to allow them.');
      case 'install': return t('To get reminders as notifications, open Our Lists from its Home Screen icon.');
      case 'not-ready': case 'unsupported': return t('This phone can’t get notifications here, so reminders only show in the app.');
      default: return null;
    }
  })();

  return (
    <View style={{ flex: 1 }}>
      <Header
        icon={<Text style={{ fontSize: 24 }}>⏰</Text>}
        title={t('My reminders')}
        subtitle={t('🔒 Private · only you can see these')}
        onSettings={onSettings}
      />
      <View style={g.addRow}>
        <TextInput
          style={[g.input, start]} value={text} onChangeText={setText} editable={!missing}
          placeholder={t('Remind me to…')} placeholderTextColor={C.faint} returnKeyType="next" submitBehavior="submit"
          onSubmitEditing={(e) => { if (e.nativeEvent.text.trim()) setSheet({ title: e.nativeEvent.text.trim() }); }}
        />
        <Pressable style={[g.addBtn, missing && { opacity: 0.4 }]} disabled={missing}
          onPress={() => setSheet({ title: text.trim() })} accessibilityLabel={t('Add')}>
          <Text style={g.addText}>{t('Add')}</Text>
        </Pressable>
      </View>

      {missing && (
        <View style={g.ask}>
          <Text style={{ fontSize: 22 }}>🛠️</Text>
          <Text style={[g.askText, start]}>{t('Reminders are being set up on the server. Pull down to check again in a few minutes.')}</Text>
        </View>
      )}
      {!missing && pushNote && (
        <View style={g.ask}>
          <Text style={{ fontSize: 22 }}>🔔</Text>
          <Text style={[g.askText, start]}>{pushNote}</Text>
          {push.status === 'off' && (
            <Pressable style={g.askBtn} onPress={push.enable} disabled={push.busy}>
              <Text style={g.askBtnText}>{push.busy ? '…' : push.note ? t('Try again') : t('Turn on')}</Text>
            </Pressable>
          )}
        </View>
      )}

      <ScrollView
        style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.pink} />}
      >
        {open.length === 0 && !missing && (
          <View style={g.empty}>
            <Text style={{ fontSize: 44 }}>⏰</Text>
            <Text style={g.emptyTitle}>{t('No reminders')}</Text>
            <Text style={g.emptyText}>
              {t('Add one for later today, or weeks ahead.')}{'\n'}
              {t('It can also remind you a day or a week before.')}{'\n'}
              {t('Only you will see it.')}
            </Text>
          </View>
        )}

        {due.length > 0 && (
          <>
            <Text style={[g.section, s.head, { color: C.danger }]}>{t('Now')}</Text>
            <View style={[g.card, s.dueCard]}>{due.map((r, i) => row(r, i, true))}</View>
          </>
        )}
        {later.length > 0 && (
          <>
            <Text style={[g.section, s.head]}>{t('Coming up')}</Text>
            <View style={g.card}>{later.map((r, i) => row(r, i, false))}</View>
          </>
        )}
        {open.length > 0 && <Text style={g.hint}>{t('Tap ○ when it’s done · tap a reminder to change it')}</Text>}

        {done.length > 0 && (
          <>
            <View style={g.sectionHead}>
              <Text style={g.section}>{t('Done · tap to bring back')}</Text>
              <Pressable hitSlop={10} onPress={clearDone}><Text style={g.clear}>{t('Clear')}</Text></Pressable>
            </View>
            <View style={g.chips}>
              {done.map((r) => (
                <Pressable key={r.id} style={g.chip} onPress={() => { tap(); rem.update(r.id, { done: false }).then(failed); }}>
                  <Text style={[g.chipText, { textDecorationLine: 'line-through' }]} numberOfLines={1}>✓ {r.title}</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </ScrollView>

      {sheet && (
        <ReminderSheet
          key={sheet.edit?.id ?? 'new'} initial={sheet.edit} title={sheet.title} now={now}
          onSave={save} onClose={() => setSheet(null)} onDelete={sheet.edit ? () => remove(sheet.edit!) : undefined}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  head: { marginTop: 6, marginBottom: 8 },
  dueCard: { borderWidth: 1, borderColor: '#F7C9C9', marginBottom: 14 },
  snoozeRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  snooze: { backgroundColor: C.pinkSoft, borderRadius: R.pill, paddingVertical: 5, paddingHorizontal: 10 },
  snoozeText: { color: C.pinkDark, fontWeight: '700', fontSize: 13 },
});
