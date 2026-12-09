import { useMemo, useState } from 'react';
import {
  ActivityIndicator, Image, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text,
  TextInput, View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Api, Item, ListKey, Who } from '../sync';
import { currencySymbol, extractUrl, fetchLinkInfo, formatAmount, parseAmount } from '../linkInfo';
import { useToast } from '../components/Toast';
import { Header } from '../components/Header';
import { Avatar } from '../components/Avatar';
import { success, tap } from '../haptics';
import { C, R, shadow } from '../theme';
import { s as g } from './Groceries';

export function Wishlist({ api, list, who, title, onSettings }: {
  api: Api; list: ListKey; who: Who; title: string; onSettings: () => void;
}) {
  const toast = useToast();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [showGot, setShowGot] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const items = useMemo(() => api.items.filter((i) => i.list === list), [api.items, list]);
  const open = items.filter((w) => !w.done);
  const got = items.filter((w) => w.done);

  // The currency used most across both wishlists; used for the total and typed-in prices.
  const counts = new Map<string, number>();
  api.items.forEach((w) => w.currency && counts.set(w.currency, (counts.get(w.currency) ?? 0) + 1));
  const mainCurrency = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const total = open.reduce((sum, w) => sum + parseAmount(w.price), 0);

  const add = async (raw = input) => {
    const text = raw.trim();
    if (!text) return;
    setInput('');
    tap();
    const url = extractUrl(text);
    if (!url) { api.add(list, { title: text }); return; }
    setLoading(true);
    const info = await fetchLinkInfo(url, api.fetchPage);
    setLoading(false);
    const note = text.replace(url, '').trim();
    api.add(list, {
      url,
      title: (info.title || note || url).slice(0, 500),
      price: info.price ?? null,
      currency: info.currency ?? null,
      image: info.image ?? null,
    });
  };

  const paste = async () => {
    const t = await Clipboard.getStringAsync().catch(() => '');
    if (!t) { toast('Nothing to paste. Copy a product link first.'); return; }
    if (extractUrl(t)) add(t); else setInput(t);
  };

  const markGot = (item: Item) => {
    success();
    api.update(item.id, { done: true });
    toast('🎉 Moved to “Got it”', () => api.update(item.id, { done: false }));
  };

  const remove = (item: Item) => {
    api.remove([item.id]);
    toast(`Deleted “${item.title.slice(0, 40)}”`, () => api.restore([item]));
  };

  const refresh = async () => {
    setRefreshing(true);
    await api.refresh();
    setRefreshing(false);
  };

  const summary = open.length
    ? `${open.length} wish${open.length === 1 ? '' : 'es'}${total > 0 ? ` · ${formatAmount(total, mainCurrency)}` : ''}`
    : 'No wishes yet';

  return (
    <View style={{ flex: 1 }}>
      <Header icon={<Avatar who={who} avatars={api.avatars} size={46} />} title={title} subtitle={summary} onSettings={onSettings} />
      <View style={g.addRow}>
        <TextInput
          style={g.input} value={input} onChangeText={setInput}
          placeholder="Paste a link or a wish" placeholderTextColor={C.faint}
          autoCapitalize="none" autoCorrect={false}
          onSubmitEditing={(e) => add(e.nativeEvent.text)} returnKeyType="done"
        />
        <Pressable style={s.pasteBtn} onPress={paste} accessibilityLabel="Paste link">
          <Text style={s.pasteText}>Paste</Text>
        </Pressable>
        <Pressable style={g.addBtn} onPress={() => add()} disabled={loading} accessibilityLabel="Add">
          <Text style={g.addText}>Add</Text>
        </Pressable>
      </View>

      <ScrollView
        style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.pink} />}
      >
        {loading && (
          <View style={[s.wish, { alignItems: 'center' }]}>
            <View style={[s.thumb, s.thumbEmpty]}><ActivityIndicator color={C.pink} /></View>
            <Text style={{ color: C.muted }}>Reading the link…</Text>
          </View>
        )}
        {open.length === 0 && !loading && (
          <View style={g.empty}>
            <Text style={{ fontSize: 44 }}>✨</Text>
            <Text style={g.emptyTitle}>Start a wishlist</Text>
            <Text style={g.emptyText}>
              Copy a product link from any shop, then tap Paste.{'\n'}The name, price and picture fill in by themselves.
            </Text>
          </View>
        )}
        {open.map((item) => (
          <WishCard key={item.id} item={item} api={api} fallbackCurrency={mainCurrency}
            onGot={() => markGot(item)} onDelete={() => remove(item)} />
        ))}

        {got.length > 0 && (
          <>
            <Pressable style={g.sectionHead} onPress={() => setShowGot((v) => !v)}>
              <Text style={g.section}>🎉 Got it · {got.length}</Text>
              <Text style={g.clear}>{showGot ? 'Hide' : 'Show'}</Text>
            </Pressable>
            {showGot && got.map((item) => (
              <WishCard key={item.id} item={item} api={api} fallbackCurrency={mainCurrency}
                onGot={() => api.update(item.id, { done: false })} onDelete={() => remove(item)} />
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function WishCard({ item, api, fallbackCurrency, onGot, onDelete }: {
  item: Item; api: Api; fallbackCurrency?: string; onGot: () => void; onDelete: () => void;
}) {
  // Drafts exist only while typing; otherwise show the saved (synced) values.
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [priceDraft, setPriceDraft] = useState<string | null>(null);
  const [imgOk, setImgOk] = useState(true);
  const price = priceDraft ?? item.price ?? '';
  const currency = item.currency || fallbackCurrency;

  const saveTitle = () => {
    if (titleDraft !== null && titleDraft.trim() && titleDraft.trim() !== item.title) {
      api.update(item.id, { title: titleDraft.trim() });
    }
    setTitleDraft(null);
  };
  const savePrice = () => {
    if (priceDraft !== null && priceDraft.trim() !== (item.price ?? '')) {
      api.update(item.id, {
        price: priceDraft.trim() || null,
        ...(!item.currency && fallbackCurrency ? { currency: fallbackCurrency } : {}),
      });
    }
    setPriceDraft(null);
  };
  const openLink = () => { if (item.url) Linking.openURL(item.url); };

  return (
    <View style={[s.wish, item.done && { opacity: 0.6 }]}>
      <Pressable onPress={openLink}>
        {item.image && imgOk
          ? <Image source={{ uri: item.image }} style={s.thumb} resizeMode="contain" onError={() => setImgOk(false)} />
          : <View style={[s.thumb, s.thumbEmpty]}><Text style={{ fontSize: 30 }}>🎁</Text></View>}
      </Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        {titleDraft === null ? (
          <Pressable onPress={() => setTitleDraft(item.title)}>
            <Text style={[s.title, item.done && s.struck]} numberOfLines={3}>{item.title}</Text>
          </Pressable>
        ) : (
          <TextInput style={[s.title, s.titleEdit]} value={titleDraft} onChangeText={setTitleDraft}
            autoFocus multiline submitBehavior="blurAndSubmit" onBlur={saveTitle} />
        )}
        <View style={s.priceRow}>
          {price ? <Text style={s.price}>{currencySymbol(currency)}</Text> : null}
          <TextInput style={[s.price, s.priceInput]} value={price} placeholder="+ add price" placeholderTextColor={C.faint}
            keyboardType="decimal-pad" onChangeText={setPriceDraft} onBlur={savePrice} />
        </View>
        <View style={s.actions}>
          <Pressable style={[s.pill, item.done ? s.pillGhost : s.pillGreen]} onPress={onGot}>
            <Text style={[s.pillText, { color: item.done ? C.muted : C.green }]}>{item.done ? 'Undo' : '✓ Got it'}</Text>
          </Pressable>
          {item.url ? (
            <Pressable style={[s.pill, s.pillGhost]} onPress={openLink}>
              <Text style={[s.pillText, { color: C.pinkDark }]}>Open ↗</Text>
            </Pressable>
          ) : null}
          <View style={{ flex: 1 }} />
          <Pressable hitSlop={10} onPress={onDelete} accessibilityLabel="Delete">
            <Text style={s.delete}>Delete</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  pasteBtn: { backgroundColor: C.pinkSoft, borderRadius: R.md, paddingHorizontal: 14, justifyContent: 'center' },
  pasteText: { color: C.pinkDark, fontWeight: '700', fontSize: 15 },
  wish: {
    flexDirection: 'row', gap: 12, padding: 12, borderRadius: R.lg, backgroundColor: C.card,
    marginBottom: 10, ...shadow,
  },
  thumb: { width: 88, height: 88, borderRadius: R.md, backgroundColor: '#fff' },
  thumbEmpty: { backgroundColor: C.pinkSoft, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 15, fontWeight: '700', color: C.text, padding: 0, lineHeight: 20 },
  titleEdit: { backgroundColor: C.bg, borderRadius: 6, padding: 4, minHeight: 44 },
  struck: { textDecorationLine: 'line-through', color: C.muted },
  priceRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  price: { fontSize: 17, color: C.text, fontWeight: '800' },
  priceInput: { minWidth: 100, paddingVertical: 2, flex: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  pill: { borderRadius: R.pill, paddingVertical: 6, paddingHorizontal: 12 },
  pillGreen: { backgroundColor: C.greenSoft },
  pillGhost: { backgroundColor: C.pinkSoft },
  pillText: { fontWeight: '700', fontSize: 14 },
  delete: { color: C.faint, fontSize: 13 },
});
