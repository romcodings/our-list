import { ReactNode, useEffect, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Linking, Platform, Pressable, StyleSheet, Text, View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { configured } from './src/supabase';
import { ListKey, Who, useOurLists } from './src/sync';
import { useAppUpdate } from './src/updates';
import { onOpenedFromNotification, usePush } from './src/notifications';
import { Avatar } from './src/components/Avatar';
import { ToastProvider } from './src/components/Toast';
import { Groceries } from './src/screens/Groceries';
import { Wishlist } from './src/screens/Wishlist';
import { Settings } from './src/screens/Settings';
import { Reminders } from './src/screens/Reminders';
import { Home } from './src/screens/Home';
import { isDue, useNow, useReminders } from './src/reminders';
import { Setup, inIosBrowser, ui } from './src/screens/Setup';
import { tap } from './src/haptics';
import { dirStyle, loadLang, t, useLang } from './src/i18n';
import { C, R } from './src/theme';

loadLang(); // the language picked under ⚙️, if any

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Main />
    </SafeAreaProvider>
  );
}

const TAB_BAR = 62;
type Tab = 'home' | ListKey | 'reminders';
const TIP_KEY = 'ourlists-homescreen-tip';
const ICON: Partial<Record<Tab, string>> = { home: '🏠', groceries: '🛒', reminders: '⏰' };

function Main() {
  const { rtl } = useLang();
  const api = useOurLists();
  const insets = useSafeAreaInsets();
  const updateUrl = useAppUpdate();
  const [tab, setTab] = useState<Tab>('home');
  const [settings, setSettings] = useState(false);
  const push = usePush(api);
  const rem = useReminders(api.phase === 'ready' && !!api.household, api.who);
  const now = useNow();
  // Opened in a Safari tab instead of from the icon: point to the Home Screen app once.
  const [tipHidden, setTipHidden] = useState(true);
  useEffect(() => {
    if (inIosBrowser) AsyncStorage.getItem(TIP_KEY).then((v) => setTipHidden(v === 'hidden'));
  }, []);
  const hideTip = () => { setTipHidden(true); AsyncStorage.setItem(TIP_KEY, 'hidden'); };

  // Tapping a notification opens the grocery list (or, for a reminder, the reminders).
  useEffect(() => onOpenedFromNotification((open) => {
    setTab(open === 'reminders' ? 'reminders' : 'groceries');
    setSettings(false);
  }), []);

  const frame = (child: ReactNode) => (
    <View style={[s.root, dirStyle(rtl), { paddingTop: insets.top }]}>
      <View style={s.frame}>{child}</View>
    </View>
  );

  if (!configured) {
    return frame(
      <View style={ui.center}>
        <Text style={ui.title}>Almost there</Text>
        <Text style={ui.sub}>
          The app isn’t connected to its database yet. Add EXPO_PUBLIC_SUPABASE_URL and
          EXPO_PUBLIC_SUPABASE_KEY (see README.md), then restart.
        </Text>
      </View>,
    );
  }
  if (api.phase === 'loading') return frame(<View style={ui.center}><ActivityIndicator color={C.pink} /></View>);
  if (api.phase === 'error') {
    return frame(
      <View style={ui.center}>
        <Text style={ui.big}>📡</Text>
        <Text style={ui.title}>{t('Can’t connect')}</Text>
        <Text style={ui.sub}>{api.error}</Text>
        <Pressable style={ui.btn} onPress={api.retry}><Text style={ui.btnText}>{t('Try again')}</Text></Pressable>
      </View>,
    );
  }
  if (api.phase === 'setup' || !api.who) {
    return frame(<Setup api={api} onCreated={() => setSettings(true)} />);
  }

  const mine = (w: Who) => api.who === w;
  const tabs: { key: Tab; who?: Who; label: string; title: string }[] = [
    { key: 'home', label: t('Home'), title: t('Home') },
    { key: 'groceries', label: t('Groceries'), title: t('We ran out of') },
    { key: 'her', who: 'her', label: mine('her') ? t('Mine') : t('Hers'), title: mine('her') ? t('My wishlist') : t('Her wishlist') },
    { key: 'his', who: 'him', label: mine('him') ? t('Mine') : t('His'), title: mine('him') ? t('My wishlist') : t('His wishlist') },
    { key: 'reminders', label: t('Reminders'), title: t('My reminders') },
  ];
  const current = tabs.find((t) => t.key === tab)!;
  const openSettings = () => setSettings(true);
  const bottom = Math.max(insets.bottom, 8);

  return (
    <ToastProvider bottom={TAB_BAR + bottom + 10}>
      <View style={[s.root, dirStyle(rtl), { paddingTop: insets.top }]}>
        {updateUrl && (
          <Pressable style={s.update} onPress={() => Linking.openURL(updateUrl)}>
            <Text style={s.updateText}>{t('✨ A new version is ready · Tap to install')}</Text>
          </Pressable>
        )}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={s.frame}>
            {!tipHidden && (
              <Pressable style={s.tip} onPress={hideTip} accessibilityLabel={t('Hide tip')}>
                <Text style={s.tipText}>
                  {t('📲 Get the app: tap Share ⬆️ below, then “Add to Home Screen”, and open Our Lists from the icon.')}
                </Text>
                <Text style={s.tipX}>✕</Text>
              </Pressable>
            )}
            {api.offline && <Text style={s.banner}>{t('Offline · showing your saved lists')}</Text>}
            {api.error && <Text style={[s.banner, s.bannerErr]}>{api.error}</Text>}
            {tab === 'home'
              ? <Home api={api} who={api.who} rem={rem} push={push} onSettings={openSettings} go={setTab} />
              : tab === 'groceries'
              ? <Groceries api={api} push={push} onSettings={openSettings} />
              : tab === 'reminders'
                ? <Reminders push={push} rem={rem} onSettings={openSettings} />
                : <Wishlist key={tab} api={api} list={tab} who={current.who!} title={current.title} onSettings={openSettings} />}
          </View>
        </KeyboardAvoidingView>

        <View style={[s.tabBar, { paddingBottom: bottom }]}>
          {tabs.map((t) => {
            // Reminders: how many are due now. Lists: what's on them. Home: none.
            const count = t.key === 'home' ? 0 : t.key === 'reminders'
              ? rem.list.filter((r) => isDue(r, now)).length
              : api.items.filter((i) => i.list === t.key && !i.done).length;
            const on = tab === t.key;
            return (
              <Pressable key={t.key} style={s.tab} onPress={() => { if (!on) tap(); setTab(t.key); }}
                accessibilityRole="tab" aria-selected={on}>
                <View style={[s.tabInner, on && s.tabOn]}>
                  {t.who
                    ? <Avatar who={t.who} avatars={api.avatars} size={26} faded={!on} />
                    : <Text style={{ fontSize: 21, lineHeight: 26, opacity: on ? 1 : 0.5 }}>{ICON[t.key]}</Text>}
                  <Text style={[s.tabLabel, on && s.tabLabelOn]} numberOfLines={1}>{t.label}</Text>
                  {count > 0 && <View style={s.badge}><Text style={s.badgeText}>{count}</Text></View>}
                </View>
              </Pressable>
            );
          })}
        </View>
        <Settings api={api} push={push} visible={settings} onClose={() => setSettings(false)} />
      </View>
    </ToastProvider>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, overflow: 'hidden' },
  frame: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: 16 },
  update: { backgroundColor: C.pink, paddingVertical: 10, alignItems: 'center' },
  updateText: { color: '#fff', fontWeight: '700' },
  banner: {
    backgroundColor: '#FFF4D6', color: '#7A5B00', padding: 8, borderRadius: R.sm, marginTop: 10,
    textAlign: 'center', overflow: 'hidden',
  },
  bannerErr: { backgroundColor: '#FDE2E2', color: '#A11' },
  tip: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFF4D6', borderRadius: R.sm,
    paddingVertical: 8, paddingHorizontal: 12, marginTop: 10,
  },
  tipText: { flex: 1, color: '#7A5B00', fontSize: 14, lineHeight: 19 },
  tipX: { color: '#7A5B00', fontSize: 15 },
  tabBar: {
    flexDirection: 'row', backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: C.line,
    paddingTop: 6, paddingHorizontal: 4,
  },
  tab: { flex: 1, alignItems: 'center', minWidth: 0 },
  tabInner: {
    alignItems: 'center', justifyContent: 'center', height: TAB_BAR - 10, minWidth: 60, maxWidth: '100%',
    paddingHorizontal: 3, borderRadius: R.md,
  },
  tabOn: { backgroundColor: C.pinkSoft },
  tabLabel: { fontSize: 12, color: C.muted, marginTop: 2, fontWeight: '600', letterSpacing: -0.2 },
  tabLabelOn: { color: C.pinkDark, fontWeight: '800' },
  badge: {
    position: 'absolute', top: 2, right: 4, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5,
    backgroundColor: C.pink, alignItems: 'center', justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
});
