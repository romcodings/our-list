// Adding or changing a reminder: what, when (quick choices or a calendar, weeks or months
// ahead), an optional early heads-up, repeat, and a note.
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  DAY_MIN, EARLY_CHOICES, NewReminder, Reminder, Repeat, dayDiff, earlyText, monthText, presets, repeatText,
  timeText, untilText, weekdayLetter, whenText,
} from '../reminders';
import { alignStart, dirStyle, t, useLang } from '../i18n';
import { C, R } from '../theme';

const REPEATS: Repeat[] = ['none', 'daily', 'weekly', 'monthly', 'yearly'];
const MIN = 60_000;

export function ReminderSheet({ initial, title: startTitle = '', at: startAt, now, onSave, onDelete, onClose }: {
  initial?: Reminder | null;
  title?: string;
  at?: Date; // a new reminder's suggested time (e.g. a day picked on Home)
  now: number;
  onSave: (r: NewReminder) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const { rtl } = useLang();
  const start = alignStart(rtl);
  const [title, setTitle] = useState(initial?.title ?? startTitle);
  const [note, setNote] = useState(initial?.note ?? '');
  const [at, setAt] = useState<Date | null>(initial ? new Date(initial.due_at) : startAt ?? null);
  const [early, setEarly] = useState(initial?.early_minutes ?? 0);
  const [repeat, setRepeat] = useState<Repeat>(initial?.repeat ?? 'none');
  const [picking, setPicking] = useState(false);

  const unchanged = !!initial && !!at && at.getTime() === Date.parse(initial.due_at);
  const future = !!at && (at.getTime() > now + MIN || unchanged);
  const earlyOk = (m: number) => !m || (!!at && at.getTime() - m * MIN > now);
  const canSave = !!title.trim() && future;

  const save = () => {
    if (!canSave || !at) return;
    onSave({
      title: title.trim().slice(0, 200),
      note: note.trim().slice(0, 500) || null,
      due_at: at.toISOString(),
      early_minutes: earlyOk(early) ? early : 0,
      repeat,
    });
  };

  const quick = presets(now);
  const chosen = (d: Date) => !!at && Math.abs(at.getTime() - d.getTime()) < MIN;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[s.back, dirStyle(rtl)]} onPress={onClose}>
        <Pressable style={s.card} onPress={() => {}}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20 }}>
            <Text style={s.heading}>{initial ? t('Edit reminder') : t('New reminder')}</Text>
            <TextInput style={[s.input, start]} value={title} onChangeText={setTitle} placeholder={t('Remind me to…')}
              placeholderTextColor={C.faint} accessibilityLabel={t('What to remember')} autoFocus={!startTitle && !initial}
              maxLength={200} />

            <Text style={[s.label, start]}>{t('When')}</Text>
            <View style={s.chips}>
              {quick.map((p) => (
                <Pressable key={p.label} style={[s.chip, chosen(p.at) && !picking && s.chipOn]}
                  onPress={() => { setAt(p.at); setPicking(false); }}>
                  <Text style={[s.chipText, chosen(p.at) && !picking && s.chipTextOn]}>{p.label}</Text>
                </Pressable>
              ))}
              <Pressable style={[s.chip, picking && s.chipOn]} onPress={() => setPicking((x) => !x)}>
                <Text style={[s.chipText, picking && s.chipTextOn]}>📅 {t('Pick a date')}</Text>
              </Pressable>
            </View>
            {picking && <Calendar value={at} now={now} onChange={setAt} rtl={rtl} />}
            <Text style={[s.when, !at && { color: C.faint }, at && !future && { color: C.danger }]}>
              {!at ? t('Choose when') : `${whenText(at.toISOString(), now)}${untilText(at.toISOString(), now) ? ` · ${untilText(at.toISOString(), now)}` : ''}`}
              {at && !future ? `  ${t('(that’s in the past)')}` : ''}
            </Text>

            <Text style={[s.label, start]}>{t('Also remind me')}</Text>
            <View style={s.chips}>
              {EARLY_CHOICES.map((m) => {
                const ok = earlyOk(m);
                const on = (earlyOk(early) ? early : 0) === m;
                return (
                  <Pressable key={m} style={[s.chip, on && s.chipOn, !ok && s.chipOff]} disabled={!ok} onPress={() => setEarly(m)}>
                    <Text style={[s.chipText, on && s.chipTextOn]}>{m ? `🔔 ${earlyText(m)}` : earlyText(m)}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[s.label, start]}>{t('Repeat')}</Text>
            <View style={s.chips}>
              {REPEATS.map((r) => (
                <Pressable key={r} style={[s.chip, repeat === r && s.chipOn]} onPress={() => setRepeat(r)}>
                  <Text style={[s.chipText, repeat === r && s.chipTextOn]}>{repeatText(r)}</Text>
                </Pressable>
              ))}
            </View>

            <TextInput style={[s.input, start, { marginTop: 14 }]} value={note} onChangeText={setNote}
              placeholder={t('Note (optional)')} placeholderTextColor={C.faint} accessibilityLabel={t('Note')}
              maxLength={500} multiline />

            <Text style={s.private}>{t('🔒 Only you will see this and get the notification.')}</Text>

            <View style={s.buttons}>
              <Pressable style={[s.btn, s.btnGhost]} onPress={onClose}>
                <Text style={[s.btnText, { color: C.muted }]}>{t('Cancel')}</Text>
              </Pressable>
              <Pressable style={[s.btn, !canSave && { opacity: 0.4 }]} onPress={save} disabled={!canSave}>
                <Text style={s.btnText}>{initial ? t('Save') : t('Set reminder')}</Text>
              </Pressable>
            </View>
            {onDelete && (
              <Pressable onPress={onDelete} hitSlop={8} style={{ alignSelf: 'center', marginTop: 14 }}>
                <Text style={{ color: C.danger, fontWeight: '700' }}>{t('Delete reminder')}</Text>
              </Pressable>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// A month to tap a day in, and the time. Starts on Sunday, as calendars do in Israel.
function Calendar({ value, now, onChange, rtl }: {
  value: Date | null; now: number; onChange: (d: Date) => void; rtl: boolean;
}) {
  const base = value ?? new Date(now + DAY_MIN * MIN);
  const [month, setMonth] = useState(() => new Date(base.getFullYear(), base.getMonth(), 1));
  const today = new Date(now);
  const thisMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const lastMonth = new Date(today.getFullYear() + 3, today.getMonth(), 1);
  const y = month.getFullYear();
  const m = month.getMonth();
  const cells: (number | null)[] = [
    ...Array<null>(month.getDay()).fill(null),
    ...Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => i + 1),
  ];
  const hour = value?.getHours() ?? 9;
  const minute = value?.getMinutes() ?? 0;
  const day = value ?? base;

  const pick = (d: number) => onChange(new Date(y, m, d, hour, minute));
  const setTime = (h: number, mi: number) =>
    onChange(new Date(day.getFullYear(), day.getMonth(), day.getDate(), (h + 24) % 24, (mi + 60) % 60));
  const go = (n: number) => setMonth(new Date(y, m + n, 1));
  const canBack = month > thisMonth;
  const canNext = month < lastMonth;
  // A Sunday, for the weekday letters.
  const sunday = new Date(2026, 0, 4);

  return (
    <View style={s.cal}>
      <View style={s.calHead}>
        <Pressable hitSlop={10} onPress={() => go(-1)} disabled={!canBack} accessibilityLabel={t('Previous month')}>
          <Text style={[s.arrow, !canBack && { opacity: 0.25 }]}>{rtl ? '›' : '‹'}</Text>
        </Pressable>
        <Text style={s.calTitle}>{monthText(month)}</Text>
        <Pressable hitSlop={10} onPress={() => go(1)} disabled={!canNext} accessibilityLabel={t('Next month')}>
          <Text style={[s.arrow, !canNext && { opacity: 0.25 }]}>{rtl ? '‹' : '›'}</Text>
        </Pressable>
      </View>
      <View style={s.grid}>
        {Array.from({ length: 7 }, (_, i) => (
          <Text key={`w${i}`} style={s.weekday}>
            {weekdayLetter(new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + i))}
          </Text>
        ))}
        {cells.map((d, i) => {
          if (!d) return <View key={`e${i}`} style={s.cell} />;
          const date = new Date(y, m, d);
          const past = dayDiff(date, now) < 0;
          const on = !!value && value.getFullYear() === y && value.getMonth() === m && value.getDate() === d;
          const isToday = dayDiff(date, now) === 0;
          return (
            <Pressable key={d} style={s.cell} disabled={past} onPress={() => pick(d)}
              accessibilityLabel={`${d} ${monthText(month)}`}>
              <View style={[s.dayDot, isToday && s.today, on && s.dayOn]}>
                <Text style={[s.dayText, past && { color: C.line }, on && { color: '#fff', fontWeight: '800' }]}>{d}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      {/* Hours then minutes, left to right, in Hebrew too. */}
      <View style={[s.timeRow, rtl && { flexDirection: 'row-reverse' }]}>
        <Stepper label={String(hour).padStart(2, '0')} onMinus={() => setTime(hour - 1, minute)}
          onPlus={() => setTime(hour + 1, minute)} name={t('Hour')} rtl={rtl} />
        <Text style={s.colon}>:</Text>
        <Stepper label={String(minute).padStart(2, '0')} onMinus={() => setTime(hour, Math.ceil(minute / 5) * 5 - 5)}
          onPlus={() => setTime(hour, Math.floor(minute / 5) * 5 + 5)} name={t('Minutes')} rtl={rtl} />
      </View>
      <View style={[s.chips, { justifyContent: 'center', marginTop: 8, marginBottom: 0 }]}>
        {[8, 9, 12, 18, 20, 22].map((h) => (
          <Pressable key={h} style={[s.small, hour === h && minute === 0 && s.chipOn]} onPress={() => setTime(h, 0)}>
            <Text style={[s.smallText, hour === h && minute === 0 && s.chipTextOn]}>{timeText(new Date(2026, 0, 1, h, 0))}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Stepper({ label, onMinus, onPlus, name, rtl }: {
  label: string; onMinus: () => void; onPlus: () => void; name: string; rtl: boolean;
}) {
  return (
    <View style={[s.stepper, rtl && { flexDirection: 'row-reverse' }]}>
      <Pressable style={s.stepBtn} onPress={onMinus} hitSlop={6} accessibilityLabel={`${name} −`}>
        <Text style={s.stepText}>−</Text>
      </Pressable>
      <Text style={s.stepValue}>{label}</Text>
      <Pressable style={s.stepBtn} onPress={onPlus} hitSlop={6} accessibilityLabel={`${name} +`}>
        <Text style={s.stepText}>+</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  back: { flex: 1, backgroundColor: 'rgba(30, 10, 20, 0.45)', alignItems: 'center', padding: 16, paddingTop: 50 },
  card: { backgroundColor: C.card, borderRadius: R.lg, width: '100%', maxWidth: 440, maxHeight: '92%', overflow: 'hidden' },
  heading: { fontSize: 18, fontWeight: '800', color: C.text, marginBottom: 12, textAlign: 'center' },
  label: { color: C.muted, fontWeight: '700', fontSize: 13, marginTop: 16, marginBottom: 8 },
  input: {
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: R.md,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: C.text,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1.5, borderColor: C.pinkLine, borderRadius: R.pill, paddingVertical: 7, paddingHorizontal: 12,
  },
  chipOn: { backgroundColor: C.pink, borderColor: C.pink },
  chipOff: { opacity: 0.35 },
  chipText: { color: C.pinkDark, fontWeight: '700', fontSize: 14 },
  chipTextOn: { color: '#fff' },
  when: { color: C.text, fontWeight: '700', fontSize: 15, marginTop: 10, textAlign: 'center' },
  private: { color: C.muted, fontSize: 13, textAlign: 'center', marginTop: 14 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 14 },
  btn: { flex: 1, backgroundColor: C.pink, borderRadius: R.md, paddingVertical: 13, alignItems: 'center' },
  btnGhost: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  cal: { marginTop: 12, borderWidth: 1, borderColor: C.line, borderRadius: R.md, padding: 10 },
  calHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, marginBottom: 6 },
  arrow: { fontSize: 26, color: C.pinkDark, fontWeight: '700', paddingHorizontal: 6 },
  calTitle: { fontSize: 16, fontWeight: '800', color: C.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: `${100 / 7}%`, textAlign: 'center', color: C.faint, fontSize: 12, fontWeight: '700', paddingVertical: 4 },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 2 },
  dayDot: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  today: { borderWidth: 1.5, borderColor: C.pinkLine },
  dayOn: { backgroundColor: C.pink, borderColor: C.pink },
  dayText: { fontSize: 15, color: C.text },
  timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 10 },
  colon: { fontSize: 22, fontWeight: '800', color: C.text },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: {
    width: 34, height: 34, borderRadius: 17, backgroundColor: C.pinkSoft, alignItems: 'center', justifyContent: 'center',
  },
  stepText: { fontSize: 20, color: C.pinkDark, fontWeight: '800', lineHeight: 22 },
  stepValue: { fontSize: 22, fontWeight: '800', color: C.text, minWidth: 34, textAlign: 'center' },
  small: { borderWidth: 1, borderColor: C.line, borderRadius: R.pill, paddingVertical: 5, paddingHorizontal: 10 },
  smallText: { color: C.muted, fontWeight: '700', fontSize: 13 },
});
