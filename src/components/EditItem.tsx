import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Api, Item } from '../sync';
import { ago, alignStart, dirStyle, t, useLang } from '../i18n';
import { C, R } from '../theme';

// Amounts live at the start of the note: "×2" or "×2 · the 3% one".
const AMOUNT = /^×\d+\s*(·\s*)?/;
export const amountOf = (note?: string | null) => Number(/^×(\d+)/.exec(note ?? '')?.[1] ?? 0) || null;
export function withAmount(note: string | null | undefined, n: number | null): string | null {
  const rest = (note ?? '').replace(AMOUNT, '').trim();
  const out = n && n > 1 ? (rest ? `×${n} · ${rest}` : `×${n}`) : rest;
  return out || null;
}

// "milk x2", "milk ×2", "2x milk" -> { title: "milk", amount: 2 }
export function splitAmount(text: string): { title: string; amount: number | null } {
  const end = /^(.+?)(?:\s+[x*]|\s*×)\s*(\d{1,3})$/i.exec(text);
  if (end) return { title: end[1].trim(), amount: Number(end[2]) };
  const start = /^(\d{1,3})\s*[x×*]\s+(.+)$/i.exec(text);
  if (start) return { title: start[2].trim(), amount: Number(start[1]) };
  return { title: text, amount: null };
}

export function addedLine(item: Item): string {
  const when = ago(item.created_at);
  if (item.added_by === 'her') return t('Added by her · {when}', { when });
  if (item.added_by === 'him') return t('Added by him · {when}', { when });
  return t('Added {when}', { when });
}

// Change a grocery's name, amount or note.
export function EditItem({ item, api, onClose }: { item: Item; api: Api; onClose: () => void }) {
  const { rtl } = useLang();
  const [title, setTitle] = useState(item.title);
  const [note, setNote] = useState(item.note ?? '');
  const amount = amountOf(note);
  const start = alignStart(rtl);

  const save = () => {
    const patch: Partial<Item> = {};
    const name = title.trim().slice(0, 500);
    if (name && name !== item.title) patch.title = name;
    const n = note.trim().slice(0, 300) || null;
    if (api.extras && n !== (item.note ?? null)) patch.note = n;
    if (Object.keys(patch).length) api.update(item.id, patch);
    onClose();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[s.back, dirStyle(rtl)]} onPress={onClose}>
        <Pressable style={s.card} onPress={() => {}}>
          <Text style={s.heading}>{t('Edit item')}</Text>
          <TextInput style={[s.input, start]} value={title} onChangeText={setTitle} placeholder={t('Name')}
            placeholderTextColor={C.faint} accessibilityLabel={t('Name')} returnKeyType="done" onSubmitEditing={save} />
          {api.extras && (
            <>
              <Text style={[s.label, start]}>{t('Amount or note')}</Text>
              <View style={s.amounts}>
                {[2, 3, 4, 6].map((n) => (
                  <Pressable key={n} style={[s.amount, amount === n && s.amountOn]}
                    onPress={() => setNote(withAmount(note, amount === n ? null : n) ?? '')}>
                    <Text style={[s.amountText, amount === n && { color: '#fff' }]}>×{n}</Text>
                  </Pressable>
                ))}
              </View>
              <TextInput style={[s.input, start]} value={note} onChangeText={setNote} placeholder={t('e.g. the 3% one')}
                placeholderTextColor={C.faint} accessibilityLabel={t('Amount or note')} returnKeyType="done"
                onSubmitEditing={save} maxLength={300} />
            </>
          )}
          <Text style={s.meta}>{addedLine(item)}</Text>
          <View style={s.buttons}>
            <Pressable style={[s.btn, s.btnGhost]} onPress={onClose}>
              <Text style={[s.btnText, { color: C.muted }]}>{t('Cancel')}</Text>
            </Pressable>
            <Pressable style={s.btn} onPress={save}>
              <Text style={s.btnText}>{t('Save')}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  // Near the top, so the keyboard doesn't cover it.
  back: { flex: 1, backgroundColor: 'rgba(30, 10, 20, 0.45)', alignItems: 'center', padding: 20, paddingTop: 90 },
  card: { backgroundColor: C.card, borderRadius: R.lg, padding: 20, width: '100%', maxWidth: 420 },
  heading: { fontSize: 18, fontWeight: '800', color: C.text, marginBottom: 12, textAlign: 'center' },
  label: { color: C.muted, fontWeight: '700', fontSize: 13, marginTop: 14, marginBottom: 8 },
  input: {
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: R.md,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: C.text,
  },
  amounts: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  amount: {
    flex: 1, borderWidth: 1.5, borderColor: C.pinkLine, borderRadius: R.pill, paddingVertical: 8, alignItems: 'center',
  },
  amountOn: { backgroundColor: C.pink, borderColor: C.pink },
  amountText: { color: C.pinkDark, fontWeight: '800', fontSize: 15 },
  meta: { color: C.faint, fontSize: 13, marginTop: 12, textAlign: 'center' },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 16 },
  btn: { flex: 1, backgroundColor: C.pink, borderRadius: R.md, paddingVertical: 13, alignItems: 'center' },
  btnGhost: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
});
