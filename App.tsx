import { ReactNode, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Image, KeyboardAvoidingView, Linking, Modal,
  Platform, Pressable, SectionList, Share, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Clipboard from 'expo-clipboard';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { configured } from './src/supabase';
import { Avatars, Item, ListKey, Who, useOurLists } from './src/sync';
import { pickAvatar } from './src/pickAvatar';
import {
  currencySymbol, extractUrl, fetchLinkInfo, formatAmount, parseAmount,
} from './src/linkInfo';

const PINK = '#e8567a';
type Api = ReturnType<typeof useOurLists>;

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Main />
    </SafeAreaProvider>
  );
}

function confirm(title: string, onYes: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(title)) onYes();
  } else {
    Alert.alert(title, undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: onYes },
    ]);
  }
}

const formatCode = (c: string) => c.slice(0, 4) + '-' + c.slice(4);

const EMOJI: Record<Who, string> = { him: '🧑', her: '👩' };

// A person's chosen picture in a circle, or their emoji if none is set.
function Avatar({ who, avatars, size, faded }: { who: Who; avatars: Avatars; size: number; faded?: boolean }) {
  const image = avatars[who];
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', opacity: faded ? 0.45 : 1 }}>
      {image
        ? <Image source={{ uri: image }} style={{ width: size, height: size, borderRadius: size / 2 }} />
        : <Text style={{ fontSize: size * 0.82, lineHeight: size }}>{EMOJI[who]}</Text>}
    </View>
  );
}

// iPhone Safari (not yet opened from the home-screen icon).
const inIosBrowser =
  Platform.OS === 'web' &&
  typeof navigator !== 'undefined' &&
  /iPhone|iPad|iPod/.test(navigator.userAgent) &&
  !(navigator as Navigator & { standalone?: boolean }).standalone;

function HomeScreenTip() {
  if (!inIosBrowser) return null;
  return (
    <Text style={[s.banner, { marginBottom: 24 }]}>
      First tap the Share button ⬆️ below, then “Add to Home Screen”. Open Our Lists from
      the new icon and continue there.
    </Text>
  );
}

function Main() {
  const api = useOurLists();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<ListKey>('groceries');
  const [settings, setSettings] = useState(false);

  const frame = (child: ReactNode) => (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <View style={s.frame}>{child}</View>
    </View>
  );

  if (!configured) {
    return frame(
      <View style={s.center}>
        <Text style={s.title}>Almost there</Text>
        <Text style={s.sub}>
          The app isn’t connected to its database yet. Add EXPO_PUBLIC_SUPABASE_URL and
          EXPO_PUBLIC_SUPABASE_KEY (see README.md), then restart.
        </Text>
      </View>,
    );
  }
  if (api.phase === 'loading') return frame(<View style={s.center}><ActivityIndicator color={PINK} /></View>);
  if (api.phase === 'error') {
    return frame(
      <View style={s.center}>
        <Text style={s.title}>Can’t connect</Text>
        <Text style={s.sub}>{api.error}</Text>
        <Pressable style={s.btnWide} onPress={api.retry}><Text style={s.btnText}>Try again</Text></Pressable>
      </View>,
    );
  }
  if (api.phase === 'setup' || !api.who) {
    return frame(<Setup api={api} onCreated={() => setSettings(true)} />);
  }

  const mine = (w: Who) => api.who === w;
  const tabs: { key: ListKey; who?: Who; label: string; title: string }[] = [
    { key: 'groceries', label: 'Ran out', title: '🛒 We ran out of' },
    { key: 'her', who: 'her', label: mine('her') ? 'Mine' : 'Hers', title: mine('her') ? 'My wishlist' : 'Her wishlist' },
    { key: 'his', who: 'him', label: mine('him') ? 'Mine' : 'His', title: mine('him') ? 'My wishlist' : 'His wishlist' },
  ];
  const current = tabs.find((t) => t.key === tab)!;

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.frame}>
          <View style={s.header}>
            <View style={s.titleRow}>
              {current.who && <Avatar who={current.who} avatars={api.avatars} size={36} />}
              <Text style={s.title}>{current.title}</Text>
            </View>
            <Pressable hitSlop={12} onPress={() => setSettings(true)}><Text style={{ fontSize: 22 }}>⚙️</Text></Pressable>
          </View>
          {api.offline && <Text style={s.banner}>Offline: showing saved lists</Text>}
          {api.error && <Text style={[s.banner, s.bannerErr]}>{api.error}</Text>}
          {tab === 'groceries'
            ? <Groceries api={api} />
            : <Wishlist key={tab} api={api} list={tab} />}
        </View>
      </KeyboardAvoidingView>
      <View style={[s.tabBar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        {tabs.map((t) => {
          const count = api.items.filter((i) => i.list === t.key && !i.done).length;
          const on = tab === t.key;
          return (
            <Pressable key={t.key} style={s.tab} onPress={() => setTab(t.key)}>
              {t.who
                ? <Avatar who={t.who} avatars={api.avatars} size={28} faded={!on} />
                : <Text style={{ fontSize: 24, lineHeight: 28, opacity: on ? 1 : 0.45 }}>🛒</Text>}
              <Text style={[s.tabLabel, on && { color: PINK, fontWeight: '700' }]}>
                {t.label}{count ? ` · ${count}` : ''}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Settings api={api} visible={settings} onClose={() => setSettings(false)} />
    </View>
  );
}

function Setup({ api, onCreated }: { api: Api; onCreated: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!api.who) {
    return (
      <View style={s.center}>
        <HomeScreenTip />
        <Text style={s.big}>💕</Text>
        <Text style={s.title}>Our Lists</Text>
        <Text style={s.sub}>Who’s using this phone?</Text>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Pressable style={s.whoBtn} onPress={() => api.setWho('him')}>
            <Text style={s.big}>🧑</Text><Text style={s.whoText}>Him</Text>
          </Pressable>
          <Pressable style={s.whoBtn} onPress={() => api.setWho('her')}>
            <Text style={s.big}>👩</Text><Text style={s.whoText}>Her</Text>
          </Pressable>
        </View>
      </View>
    );
  }
  if (api.phase === 'ready') return null; // picked "who" after already joining

  const go = async (withCode?: string) => {
    setBusy(true); setErr(null);
    const e = await api.start(withCode);
    setBusy(false);
    if (e) setErr(e); else if (!withCode) onCreated();
  };

  return (
    <View style={s.center}>
      <HomeScreenTip />
      <Text style={s.big}>💕</Text>
      <Text style={s.title}>Connect your phones</Text>
      <Text style={s.sub}>One of you starts the lists, the other joins with the code.</Text>
      <Pressable style={s.btnWide} disabled={busy} onPress={() => go()}>
        <Text style={s.btnText}>Start our lists</Text>
      </Pressable>
      <Text style={[s.sub, { marginTop: 28 }]}>Got a code?</Text>
      <View style={[s.addRow, { width: '100%', maxWidth: 360 }]}>
        <TextInput style={[s.input, { flex: 1, letterSpacing: 2 }]} value={code} onChangeText={setCode}
          placeholder="ABCD-1234" autoCapitalize="characters" autoCorrect={false}
          onSubmitEditing={(e) => e.nativeEvent.text.trim() && go(e.nativeEvent.text)} />
        <Pressable style={s.btn} disabled={busy || !code.trim()} onPress={() => go(code)}>
          <Text style={s.btnText}>Join</Text>
        </Pressable>
      </View>
      {busy && <ActivityIndicator color={PINK} />}
      {err && <Text style={s.errText}>{err}</Text>}
    </View>
  );
}

function Settings({ api, visible, onClose }: { api: Api; visible: boolean; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const [picError, setPicError] = useState<string | null>(null);

  const changePicture = async (w: Who) => {
    setPicError(null);
    try {
      const image = await pickAvatar();
      if (image) api.setAvatar(w, image);
    } catch {
      setPicError('Couldn’t use that picture. Try another one.');
    }
  };
  const code = api.household ? formatCode(api.household.code) : '';
  const webUrl = Platform.OS === 'web'
    ? window.location.origin + window.location.pathname
    : process.env.EXPO_PUBLIC_WEB_URL;
  const invite = `Join our lists 💕\nCode: ${code}${webUrl ? `\nApp: ${webUrl}` : ''}`;

  const share = async () => {
    try {
      await Share.share({ message: invite });
    } catch {
      await Clipboard.setStringAsync(invite);
      setCopied(true);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose}>
        <Pressable style={s.sheet} onPress={() => {}}>
          <Text style={s.title}>Share with your partner</Text>
          <Text style={s.sub}>On the other phone, open the app and enter this code:</Text>
          <Text style={s.code} selectable>{code}</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 18 }}>
            <Pressable style={[s.btnWide, { flex: 1 }]} onPress={share}><Text style={s.btnText}>Share</Text></Pressable>
            <Pressable style={[s.btnWide, s.btnGhost, { flex: 1 }]}
              onPress={async () => { await Clipboard.setStringAsync(invite); setCopied(true); }}>
              <Text style={[s.btnText, { color: PINK }]}>{copied ? 'Copied ✓' : 'Copy'}</Text>
            </Pressable>
          </View>
          <Text style={s.sub}>Your pictures (tap to change):</Text>
          <View style={s.picRow}>
            {(['her', 'him'] as Who[]).map((w) => (
              <View key={w} style={{ alignItems: 'center' }}>
                <Pressable onPress={() => changePicture(w)} style={s.picCircle}>
                  <Avatar who={w} avatars={api.avatars} size={72} />
                </Pressable>
                <Text style={s.picLabel}>{w === 'her' ? 'Her' : 'Him'}</Text>
                {api.avatars[w] && (
                  <Pressable onPress={() => api.setAvatar(w, null)}><Text style={s.picRemove}>Remove</Text></Pressable>
                )}
              </View>
            ))}
          </View>
          {picError && <Text style={s.errText}>{picError}</Text>}
          <Text style={s.sub}>This phone belongs to:</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 18 }}>
            {(['him', 'her'] as Who[]).map((w) => (
              <Pressable key={w} onPress={() => api.setWho(w)}
                style={[s.chip, api.who === w && s.chipOn]}>
                <Text style={[s.chipText, api.who === w && { color: '#fff' }]}>{w === 'him' ? '🧑 Him' : '👩 Her'}</Text>
              </Pressable>
            ))}
          </View>
          {Platform.OS === 'web' && (
            <Text style={s.hint}>
              iPhone tip: in Safari tap the Share button, then “Add to Home Screen” to get the app icon.
            </Text>
          )}
          <Pressable onPress={onClose}><Text style={s.done}>Done</Text></Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Groceries({ api }: { api: Api }) {
  const [text, setText] = useState('');
  const all = api.items.filter((i) => i.list === 'groceries');
  const need = all.filter((i) => !i.done);
  const bought = all.filter((i) => i.done);

  const add = (raw = text) => {
    const t = raw.trim();
    if (!t) return;
    setText('');
    const same = all.find((i) => i.title.toLowerCase() === t.toLowerCase());
    if (same) { if (same.done) api.update(same.id, { done: false }); return; }
    api.add('groceries', { title: t });
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={s.addRow}>
        <TextInput style={[s.input, { flex: 1 }]} value={text} onChangeText={setText}
          placeholder="Milk, eggs…" onSubmitEditing={(e) => add(e.nativeEvent.text)}
          returnKeyType="done" submitBehavior="submit" />
        <Pressable style={s.btn} onPress={() => add()}><Text style={s.btnText}>Add</Text></Pressable>
      </View>
      {all.length === 0 && <Text style={s.empty}>Nothing missing 🎉{'\n'}Add things as you run out.</Text>}
      <SectionList
        sections={[
          { key: 'need', title: need.length ? `Need to buy · ${need.length}` : '', data: need },
          { key: 'bought', title: bought.length ? 'Bought · tap to add again' : '', data: bought },
        ]}
        keyExtractor={(i) => i.id}
        keyboardShouldPersistTaps="handled"
        renderSectionHeader={({ section }) =>
          section.title ? (
            <View style={s.sectionHead}>
              <Text style={s.sectionText}>{section.title}</Text>
              {section.key === 'bought' && (
                <Pressable onPress={() => confirm(`Clear ${bought.length} bought items?`, () => api.remove(bought.map((b) => b.id)))}>
                  <Text style={s.link}>Clear</Text>
                </Pressable>
              )}
            </View>
          ) : null
        }
        renderItem={({ item }) => (
          <Pressable style={s.row} onPress={() => api.update(item.id, { done: !item.done })}>
            <Text style={s.check}>{item.done ? '✓' : '○'}</Text>
            <Text style={[s.rowText, item.done && s.struck]}>{item.title}</Text>
            <Pressable hitSlop={10} onPress={() => api.remove([item.id])}><Text style={s.x}>✕</Text></Pressable>
          </Pressable>
        )}
      />
    </View>
  );
}

function Wishlist({ api, list }: { api: Api; list: ListKey }) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const items = useMemo(
    () => api.items.filter((i) => i.list === list).sort((a, b) => Number(a.done) - Number(b.done)),
    [api.items, list],
  );

  const add = async (raw = input) => {
    const text = raw.trim();
    if (!text) return;
    setInput('');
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
    if (!t) return;
    if (extractUrl(t)) add(t); else setInput(t);
  };

  const open = items.filter((w) => !w.done);
  const total = open.reduce((sum, w) => sum + parseAmount(w.price), 0);
  // The currency used most across both wishlists; used for totals and typed-in prices.
  const counts = new Map<string, number>();
  api.items.forEach((w) => w.currency && counts.set(w.currency, (counts.get(w.currency) ?? 0) + 1));
  const mainCurrency = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

  return (
    <View style={{ flex: 1 }}>
      <View style={s.addRow}>
        <TextInput style={[s.input, { flex: 1 }]} value={input} onChangeText={setInput}
          placeholder="Paste a link or type a wish" autoCapitalize="none" autoCorrect={false}
          onSubmitEditing={(e) => add(e.nativeEvent.text)} returnKeyType="done" />
        <Pressable style={[s.btn, s.btnGhost]} onPress={paste}><Text style={{ fontSize: 18 }}>📋</Text></Pressable>
        <Pressable style={s.btn} onPress={() => add()} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Add</Text>}
        </Pressable>
      </View>
      {loading && <Text style={s.hint}>Reading the link…</Text>}
      {total > 0 && <Text style={s.sub}>Wishlist total: {formatAmount(total, mainCurrency)}</Text>}
      <FlatList
        data={items}
        keyExtractor={(w) => w.id}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Text style={s.empty}>Paste a product link from any store ✨{'\n'}The name, price and picture fill in by themselves.</Text>}
        renderItem={({ item }) => <WishRow item={item} api={api} fallbackCurrency={mainCurrency} />}
      />
    </View>
  );
}

function WishRow({ item, api, fallbackCurrency }: { item: Item; api: Api; fallbackCurrency?: string }) {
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

  return (
    <View style={[s.wish, item.done && { opacity: 0.5 }]}>
      <Pressable onPress={() => item.url && Linking.openURL(item.url)}>
        {item.image && imgOk
          ? <Image source={{ uri: item.image }} style={s.thumb} resizeMode="contain" onError={() => setImgOk(false)} />
          : <View style={[s.thumb, s.thumbEmpty]}><Text style={{ fontSize: 30 }}>🎁</Text></View>}
      </Pressable>
      <View style={{ flex: 1 }}>
        {titleDraft === null ? (
          <Pressable onPress={() => setTitleDraft(item.title)}>
            <Text style={[s.wishTitle, item.done && s.struck]} numberOfLines={3}>{item.title}</Text>
          </Pressable>
        ) : (
          <TextInput style={[s.wishTitle, s.titleEdit]} value={titleDraft} onChangeText={setTitleDraft}
            autoFocus multiline submitBehavior="blurAndSubmit" onBlur={saveTitle} />
        )}
        <View style={s.priceRow}>
          {price ? <Text style={s.cur}>{currencySymbol(currency)}</Text> : null}
          <TextInput style={s.priceInput} value={price} placeholder="add price" placeholderTextColor="#bbb"
            keyboardType="decimal-pad" onChangeText={setPriceDraft} onBlur={savePrice} />
        </View>
        <View style={s.actions}>
          {item.url ? <Pressable onPress={() => Linking.openURL(item.url!)}><Text style={s.link}>Open</Text></Pressable> : null}
          <Pressable onPress={() => api.update(item.id, { done: !item.done })}>
            <Text style={s.link}>{item.done ? 'Undo' : 'Got it 🎉'}</Text>
          </Pressable>
          <Pressable onPress={() => confirm(`Delete "${item.title.slice(0, 40)}"?`, () => api.remove([item.id]))}>
            <Text style={[s.link, { color: '#c33' }]}>Delete</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#fff', overflow: 'hidden' },
  frame: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  picRow: { flexDirection: 'row', justifyContent: 'center', gap: 36, marginBottom: 14 },
  picCircle: { borderRadius: 40, borderWidth: 2, borderColor: '#f6c6d3', padding: 2 },
  picLabel: { marginTop: 4, fontWeight: '600', color: '#444' },
  picRemove: { color: '#c33', fontSize: 12, marginTop: 2 },
  title: { fontSize: 26, fontWeight: '700', marginVertical: 14, color: '#222', textAlign: 'center' },
  big: { fontSize: 44, textAlign: 'center' },
  sub: { color: '#666', marginBottom: 10, textAlign: 'center' },
  hint: { color: '#999', fontSize: 13, textAlign: 'center', marginBottom: 10 },
  banner: { backgroundColor: '#fff4d6', color: '#7a5b00', padding: 8, borderRadius: 8, marginBottom: 8, textAlign: 'center', overflow: 'hidden' },
  bannerErr: { backgroundColor: '#fde2e2', color: '#a11' },
  errText: { color: '#c33', marginTop: 10, textAlign: 'center' },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 12, padding: 12, fontSize: 16, backgroundColor: '#fff', minWidth: 0 },
  addRow: { flexDirection: 'row', marginBottom: 10, gap: 8 },
  btn: { backgroundColor: PINK, borderRadius: 12, paddingHorizontal: 16, justifyContent: 'center', alignItems: 'center', minWidth: 56 },
  btnWide: { backgroundColor: PINK, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 28, alignItems: 'center' },
  btnGhost: { backgroundColor: '#fdf0f3' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  whoBtn: { backgroundColor: '#fdf0f3', borderRadius: 16, paddingVertical: 18, paddingHorizontal: 30, alignItems: 'center' },
  whoText: { fontSize: 17, fontWeight: '600', marginTop: 4 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, backgroundColor: '#fff', marginTop: 6 },
  sectionText: { color: '#999', fontWeight: '600', fontSize: 13, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13, borderBottomWidth: 1, borderColor: '#f2f2f2' },
  check: { fontSize: 20, width: 30, color: PINK },
  rowText: { flex: 1, fontSize: 17, color: '#222' },
  struck: { textDecorationLine: 'line-through', color: '#aaa' },
  x: { color: '#ccc', fontSize: 16, paddingHorizontal: 6 },
  empty: { textAlign: 'center', color: '#aaa', marginTop: 50, lineHeight: 22 },
  link: { color: PINK, fontWeight: '600' },
  wish: { flexDirection: 'row', padding: 10, borderRadius: 14, backgroundColor: '#fdf0f3', marginBottom: 10 },
  thumb: { width: 84, height: 84, borderRadius: 10, marginRight: 12, backgroundColor: '#fff' },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  wishTitle: { fontSize: 15, fontWeight: '600', color: '#222', padding: 0 },
  titleEdit: { backgroundColor: '#fff', borderRadius: 6, padding: 4, minHeight: 44 },
  priceRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  cur: { fontSize: 16, color: '#333', fontWeight: '600' },
  priceInput: { fontSize: 16, minWidth: 90, paddingVertical: 2, color: '#333', fontWeight: '600' },
  actions: { flexDirection: 'row', gap: 18, marginTop: 6 },
  tabBar: { flexDirection: 'row', borderTopWidth: 1, borderColor: '#eee', backgroundColor: '#fff', paddingTop: 6 },
  tab: { flex: 1, alignItems: 'center' },
  tabLabel: { fontSize: 11, color: '#888', marginTop: 2 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 24, paddingBottom: 40, width: '100%', maxWidth: 640, alignSelf: 'center' },
  code: { fontSize: 34, fontWeight: '800', letterSpacing: 4, textAlign: 'center', color: PINK, marginVertical: 14 },
  chip: { borderWidth: 1, borderColor: PINK, borderRadius: 20, paddingVertical: 8, paddingHorizontal: 18 },
  chipOn: { backgroundColor: PINK },
  chipText: { color: PINK, fontWeight: '600' },
  done: { textAlign: 'center', color: PINK, fontWeight: '700', fontSize: 16, marginTop: 6 },
});
