import { useState } from 'react';
import {
  ActivityIndicator, Image, Linking, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text,
  TextInput, View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Api, Item } from '../sync';
import { groceryEmoji } from '../groceryEmoji';
import { currencySymbol, extractUrl, fetchLinkInfo, hostOf, productName } from '../linkInfo';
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
  const [reading, setReading] = useState(false);
  const [viewId, setViewId] = useState<string | null>(null);

  const all = api.items.filter((i) => i.list === 'groceries');
  const need = all.filter((i) => !i.done);
  const bought = all.filter((i) => i.done);
  const viewing = all.find((i) => i.id === viewId);

  // A product link: read its name and picture, so it's clear exactly what to buy.
  const addLink = async (raw: string, url: string) => {
    setText('');
    tap();
    const existing = all.find((i) => i.url === url);
    if (existing) {
      if (existing.done) api.update(existing.id, { done: false });
      else toast('Already on the list');
      return;
    }
    setReading(true);
    const info = await fetchLinkInfo(url, api.fetchPage);
    setReading(false);
    const note = raw.replace(url, '').trim();
    api.add('groceries', {
      url,
      title: (productName(info.title) || note || url).slice(0, 500),
      image: info.image ?? null,
      price: info.price ?? null,
      currency: info.currency ?? null,
    });
  };

  // "milk, eggs, bread" adds three items. Things bought before come back instead of duplicating.
  const add = (raw = text) => {
    const url = extractUrl(raw);
    if (url) { addLink(raw.trim(), url); return; }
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

  const paste = async () => {
    const t = await Clipboard.getStringAsync().catch(() => '');
    if (!t) { toast('Nothing to paste. Copy a product link first.'); return; }
    if (extractUrl(t)) add(t); else setText(t);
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
          placeholder="Milk, eggs… or a link" placeholderTextColor={C.faint}
          onSubmitEditing={(e) => add(e.nativeEvent.text)} returnKeyType="done" submitBehavior="submit"
        />
        <Pressable style={s.pasteBtn} onPress={paste} accessibilityLabel="Paste link">
          <Text style={s.pasteText}>Paste</Text>
        </Pressable>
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
        {reading && (
          <View style={[s.card, s.row, { marginBottom: 10 }]}>
            <ActivityIndicator color={C.pink} />
            <Text style={[s.rowText, { color: C.muted }]}>Reading the link…</Text>
          </View>
        )}
        {need.length === 0 && !reading ? (
          <View style={s.empty}>
            <Text style={{ fontSize: 44 }}>🎉</Text>
            <Text style={s.emptyTitle}>Nothing missing</Text>
            <Text style={s.emptyText}>
              When something runs out, add it here.{'\n'}You can add a few at once with commas.{'\n'}
              Paste a product link to show its picture.
            </Text>
          </View>
        ) : need.length > 0 && (
          <View style={s.card}>
            {need.map((item, i) => (
              <Pressable key={item.id} style={[s.row, i > 0 && s.rowLine]} onPress={() => toggle(item)}>
                <View style={s.circle} />
                {linked(item) ? (
                  <Pressable onPress={() => setViewId(item.id)} accessibilityLabel={`Show ${item.title}`}>
                    <Thumb item={item} size={48} />
                  </Pressable>
                ) : (
                  <Text style={s.rowEmoji}>{groceryEmoji(item.title) ?? '•'}</Text>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.rowText} numberOfLines={linked(item) ? 2 : undefined}>{item.title}</Text>
                  {linked(item) && <Text style={s.rowSub} numberOfLines={1}>{details(item)}</Text>}
                </View>
                <Pressable hitSlop={12} onPress={() => remove(item)} accessibilityLabel={`Remove ${item.title}`}>
                  <Text style={s.x}>✕</Text>
                </Pressable>
              </Pressable>
            ))}
          </View>
        )}
        {need.length > 0 && (
          <Text style={s.hint}>
            {need.some(linked) ? 'Tap an item once bought · tap a picture to see it big' : 'Tap an item when you’ve bought it'}
          </Text>
        )}

        {bought.length > 0 && (
          <>
            <View style={s.sectionHead}>
              <Text style={s.section}>Bought · tap to add back</Text>
              <Pressable hitSlop={10} onPress={clearBought}><Text style={s.clear}>Clear</Text></Pressable>
            </View>
            <View style={s.chips}>
              {bought.map((b) => (
                <Pressable key={b.id} style={s.chip} onPress={() => toggle(b)}
                  onLongPress={linked(b) ? () => setViewId(b.id) : undefined}>
                  {linked(b) && <Thumb item={b} size={22} />}
                  <Text style={s.chipText} numberOfLines={1}>
                    {!linked(b) && groceryEmoji(b.title) ? `${groceryEmoji(b.title)} ` : ''}{b.title}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </ScrollView>

      <Modal visible={!!viewing} transparent animationType="fade" onRequestClose={() => setViewId(null)}>
        <Pressable style={s.viewBack} onPress={() => setViewId(null)}>
          {viewing && (
            <Pressable style={s.viewCard} onPress={() => {}}>
              <Thumb item={viewing} size={260} />
              <Text style={s.viewTitle} selectable>{viewing.title}</Text>
              {details(viewing) ? <Text style={s.viewSub}>{details(viewing)}</Text> : null}
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 16, alignSelf: 'stretch' }}>
                {viewing.url ? (
                  <Pressable style={[s.viewBtn, s.viewBtnGhost]} onPress={() => Linking.openURL(viewing.url!)}>
                    <Text style={[s.viewBtnText, { color: C.pinkDark }]}>Open link ↗</Text>
                  </Pressable>
                ) : null}
                <Pressable style={s.viewBtn} onPress={() => { toggle(viewing); setViewId(null); }}>
                  <Text style={s.viewBtnText}>{viewing.done ? '↺ Add back' : '✓ Bought'}</Text>
                </Pressable>
              </View>
              <Pressable hitSlop={10} onPress={() => setViewId(null)} style={{ marginTop: 14 }}>
                <Text style={s.clear}>Close</Text>
              </Pressable>
            </Pressable>
          )}
        </Pressable>
      </Modal>
    </View>
  );
}

const linked = (i: Item) => !!(i.url || i.image);

// "₪12.90 · shop.co.il"
const details = (i: Item) =>
  [i.price ? `${currencySymbol(i.currency)}${i.price}` : '', hostOf(i.url)].filter(Boolean).join(' · ');

// The product's picture, or a plain tile if there is none (or it won't load).
function Thumb({ item, size }: { item: Item; size: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  const box = { width: size, height: size, borderRadius: Math.min(R.md, size / 4) };
  if (item.image && failed !== item.image) {
    return (
      <Image source={{ uri: item.image }} style={[s.thumb, box]} resizeMode="contain"
        onError={() => setFailed(item.image ?? null)} />
    );
  }
  return (
    <View style={[s.thumb, s.thumbEmpty, box]}>
      <Text style={{ fontSize: size * 0.45 }}>{groceryEmoji(item.title) ?? '🛒'}</Text>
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
  pasteBtn: { backgroundColor: C.pinkSoft, borderRadius: R.md, paddingHorizontal: 14, justifyContent: 'center' },
  pasteText: { color: C.pinkDark, fontWeight: '700', fontSize: 15 },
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
  rowSub: { fontSize: 13, color: C.muted, marginTop: 2 },
  thumb: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line },
  thumbEmpty: { backgroundColor: C.pinkSoft, borderColor: C.pinkSoft, alignItems: 'center', justifyContent: 'center' },
  viewBack: {
    flex: 1, backgroundColor: 'rgba(30, 10, 20, 0.45)', alignItems: 'center', justifyContent: 'center', padding: 20,
  },
  viewCard: {
    backgroundColor: C.card, borderRadius: R.lg, padding: 20, alignItems: 'center', width: '100%', maxWidth: 400,
  },
  viewTitle: { fontSize: 18, fontWeight: '800', color: C.text, textAlign: 'center', marginTop: 14 },
  viewSub: { fontSize: 14, color: C.muted, marginTop: 4, textAlign: 'center' },
  viewBtn: { flex: 1, backgroundColor: C.pink, borderRadius: R.md, paddingVertical: 13, alignItems: 'center' },
  viewBtnGhost: { backgroundColor: C.pinkSoft },
  viewBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  x: { color: C.faint, fontSize: 16, paddingHorizontal: 4 },
  hint: { color: C.faint, fontSize: 13, textAlign: 'center', marginTop: 8 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 22, marginBottom: 10 },
  section: { color: C.muted, fontWeight: '700', fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.4 },
  clear: { color: C.pink, fontWeight: '700' },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%', backgroundColor: '#fff',
    borderWidth: 1, borderColor: C.line, borderRadius: R.pill, paddingVertical: 8, paddingHorizontal: 12,
  },
  chipText: { color: C.muted, fontSize: 15, flexShrink: 1 },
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
