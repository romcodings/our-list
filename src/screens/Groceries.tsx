import { useState } from 'react';
import {
  Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { Api, Item } from '../sync';
import { groceryEmoji } from '../groceryEmoji';
import { useToast } from '../components/Toast';
import { Header } from '../components/Header';
import type { PushApi } from '../notifications';
import { tap } from '../haptics';
import { C, R, shadow } from '../theme';

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function Groceries({ api, push, onSettings }: { api: Api; push: PushApi; onSettings: () => void }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const all = api.items.filter((i) => i.list === 'groceries');
  const need = all.filter((i) => !i.done);
  const bought = all.filter((i) => i.done);

  // "milk, eggs, bread" adds three items. Things bought before come back instead of duplicating.
  const add = (raw = text) => {
    const names = raw.split(/[,\n]+/).map((n) => n.trim()).filter(Boolean);
    if (!names.length) return;
    setText('');
    tap();
    for (const name of names) {
      const existing = all.find((i) => same(i.title, name));
      if (existing) {
        if (existing.done) api.update(existing.id, { done: false });
      } else {
        api.add('groceries', { title: name });
      }
    }
  };

  const toggle = (item: Item) => {
    tap();
    api.update(item.id, { done: !item.done });
  };

  const remove = (item: Item) => {
    api.remove([item.id]);
    toast(`Removed “${item.title}”`, () => api.restore([item]));
  };

  const clearBought = () => {
    const gone = bought;
    api.remove(gone.map((b) => b.id));
    toast(`Cleared ${gone.length} item${gone.length === 1 ? '' : 's'}`, () => api.restore(gone));
  };

  // While typing, offer matching things you've bought before.
  const q = text.trim().toLowerCase();
  const suggestions = q
    ? bought.filter((b) => b.title.toLowerCase().includes(q) && !same(b.title, q)).slice(0, 4)
    : [];

  const refresh = async () => {
    setRefreshing(true);
    await api.refresh();
    setRefreshing(false);
  };

  return (
    <View style={{ flex: 1 }}>
      <Header
        icon={<Text style={{ fontSize: 24 }}>🛒</Text>}
        title="We ran out of"
        subtitle={need.length ? `${need.length} to buy` : 'All stocked up'}
        onSettings={onSettings}
      />
      <View style={s.addRow}>
        <TextInput
          style={s.input} value={text} onChangeText={setText}
          placeholder="What ran out? e.g. milk, eggs" placeholderTextColor={C.faint}
          onSubmitEditing={(e) => add(e.nativeEvent.text)} returnKeyType="done" submitBehavior="submit"
        />
        <Pressable style={s.addBtn} onPress={() => add()} accessibilityLabel="Add">
          <Text style={s.addText}>Add</Text>
        </Pressable>
      </View>
      {!push.asked && (push.status === 'off' || push.status === 'blocked') && (
        <View style={s.ask}>
          <Text style={{ fontSize: 22 }}>🔔</Text>
          {push.status === 'blocked' ? (
            <Text style={s.askText}>Notifications are blocked on this phone. Tap ⚙️ to see how to allow them.</Text>
          ) : (
            <>
              <Text style={s.askText}>
                {push.note ?? `Get a notification when ${api.who === 'her' ? 'he' : 'she'} adds something?`}
              </Text>
              <Pressable style={s.askBtn} onPress={push.enable} disabled={push.busy}>
                <Text style={s.askBtnText}>{push.busy ? '…' : push.note ? 'Try again' : 'Turn on'}</Text>
              </Pressable>
            </>
          )}
          <Pressable hitSlop={10} onPress={push.notNow} accessibilityLabel="Not now">
            <Text style={s.x}>✕</Text>
          </Pressable>
        </View>
      )}
      {suggestions.length > 0 && (
        <View style={s.chips}>
          {suggestions.map((b) => (
            <Pressable key={b.id} style={s.suggest} onPress={() => { setText(''); toggle(b); }}>
              <Text style={s.suggestText}>↺ {b.title}</Text>
            </Pressable>
          ))}
        </View>
      )}

      <ScrollView
        style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.pink} />}
      >
        {need.length === 0 ? (
          <View style={s.empty}>
            <Text style={{ fontSize: 44 }}>🎉</Text>
            <Text style={s.emptyTitle}>Nothing missing</Text>
            <Text style={s.emptyText}>When something runs out, add it here.{'\n'}You can add a few at once with commas.</Text>
          </View>
        ) : (
          <View style={s.card}>
            {need.map((item, i) => (
              <Pressable key={item.id} style={[s.row, i > 0 && s.rowLine]} onPress={() => toggle(item)}>
                <View style={s.circle} />
                <Text style={s.rowEmoji}>{groceryEmoji(item.title) ?? '•'}</Text>
                <Text style={s.rowText}>{item.title}</Text>
                <Pressable hitSlop={12} onPress={() => remove(item)} accessibilityLabel={`Remove ${item.title}`}>
                  <Text style={s.x}>✕</Text>
                </Pressable>
              </Pressable>
            ))}
          </View>
        )}
        {need.length > 0 && <Text style={s.hint}>Tap an item when you’ve bought it</Text>}

        {bought.length > 0 && (
          <>
            <View style={s.sectionHead}>
              <Text style={s.section}>Bought · tap to add back</Text>
              <Pressable hitSlop={10} onPress={clearBought}><Text style={s.clear}>Clear</Text></Pressable>
            </View>
            <View style={s.chips}>
              {bought.map((b) => (
                <Pressable key={b.id} style={s.chip} onPress={() => toggle(b)}>
                  <Text style={s.chipText}>{groceryEmoji(b.title) ? `${groceryEmoji(b.title)} ` : ''}{b.title}</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

export const s = StyleSheet.create({
  addRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  input: {
    flex: 1, minWidth: 0, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
    borderRadius: R.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: C.text,
  },
  addBtn: { backgroundColor: C.pink, borderRadius: R.md, paddingHorizontal: 18, justifyContent: 'center' },
  addText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  suggest: { backgroundColor: C.pinkSoft, borderRadius: R.pill, paddingVertical: 7, paddingHorizontal: 12 },
  suggestText: { color: C.pinkDark, fontWeight: '600' },
  card: { backgroundColor: C.card, borderRadius: R.lg, paddingHorizontal: 14, ...shadow },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, gap: 10 },
  rowLine: { borderTopWidth: 1, borderTopColor: C.line },
  circle: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: C.pink },
  rowEmoji: { fontSize: 20, width: 26, textAlign: 'center', color: C.faint },
  rowText: { flex: 1, fontSize: 17, color: C.text },
  x: { color: C.faint, fontSize: 16, paddingHorizontal: 4 },
  hint: { color: C.faint, fontSize: 13, textAlign: 'center', marginTop: 8 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 22, marginBottom: 10 },
  section: { color: C.muted, fontWeight: '700', fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.4 },
  clear: { color: C.pink, fontWeight: '700' },
  chip: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: R.pill, paddingVertical: 8, paddingHorizontal: 12 },
  chipText: { color: C.muted, fontSize: 15 },
  empty: { alignItems: 'center', paddingVertical: 40 },
  ask: {
    flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: R.lg,
    paddingVertical: 10, paddingHorizontal: 14, marginBottom: 10, borderWidth: 1, borderColor: C.pinkLine,
  },
  askText: { flex: 1, color: C.text, fontSize: 15, lineHeight: 20 },
  askBtn: { backgroundColor: C.pink, borderRadius: R.pill, paddingVertical: 8, paddingHorizontal: 14 },
  askBtnText: { color: '#fff', fontWeight: '800' },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: C.text, marginTop: 8 },
  emptyText: { color: C.muted, textAlign: 'center', marginTop: 6, lineHeight: 21 },
});
