import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Api } from '../sync';
import { t } from '../i18n';
import { C, R, shadow } from '../theme';

// iPhone Safari (not yet opened from the home-screen icon).
export const inIosBrowser =
  Platform.OS === 'web' &&
  typeof navigator !== 'undefined' &&
  /iPhone|iPad|iPod/.test(navigator.userAgent) &&
  !(navigator as Navigator & { standalone?: boolean }).standalone;

function HomeScreenTip() {
  if (!inIosBrowser) return null;
  return (
    <Text style={ui.banner}>
      {t('First tap the Share button ⬆️ below, then “Add to Home Screen”. Open Our Lists from the new icon and continue there.')}
    </Text>
  );
}

export function Setup({ api, onCreated }: { api: Api; onCreated: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!api.who) {
    return (
      <View style={ui.center}>
        <HomeScreenTip />
        <Text style={ui.big}>💕</Text>
        <Text style={ui.title}>Our Lists</Text>
        <Text style={ui.sub}>{t('Who’s using this phone?')}</Text>
        <View style={{ flexDirection: 'row', gap: 14 }}>
          <Pressable style={ui.whoBtn} onPress={() => api.setWho('him')}>
            <Text style={ui.big}>🧑</Text><Text style={ui.whoText}>{t('Him')}</Text>
          </Pressable>
          <Pressable style={ui.whoBtn} onPress={() => api.setWho('her')}>
            <Text style={ui.big}>👩</Text><Text style={ui.whoText}>{t('Her')}</Text>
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
    <View style={ui.center}>
      <HomeScreenTip />
      <Text style={ui.big}>💕</Text>
      <Text style={ui.title}>{t('Connect your phones')}</Text>
      <Text style={ui.sub}>{t('One of you starts the lists, the other joins with the code.')}</Text>
      <Pressable style={ui.btn} disabled={busy} onPress={() => go()}>
        <Text style={ui.btnText}>{t('Start our lists')}</Text>
      </Pressable>
      <Text style={[ui.sub, { marginTop: 30 }]}>{t('Got a code?')}</Text>
      <View style={{ flexDirection: 'row', gap: 8, width: '100%', maxWidth: 360 }}>
        <TextInput style={[ui.input, { flex: 1, letterSpacing: 2 }]} value={code} onChangeText={setCode}
          placeholder="ABCD-1234" placeholderTextColor={C.faint} autoCapitalize="characters" autoCorrect={false}
          onSubmitEditing={(e) => e.nativeEvent.text.trim() && go(e.nativeEvent.text)} />
        <Pressable style={[ui.btn, { paddingHorizontal: 20 }]} disabled={busy || !code.trim()} onPress={() => go(code)}>
          <Text style={ui.btnText}>{t('Join')}</Text>
        </Pressable>
      </View>
      {busy && <ActivityIndicator color={C.pink} style={{ marginTop: 14 }} />}
      {err && <Text style={ui.err}>{err}</Text>}
    </View>
  );
}

export const ui = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  big: { fontSize: 48, textAlign: 'center' },
  title: { fontSize: 26, fontWeight: '800', color: C.text, marginVertical: 10, textAlign: 'center' },
  sub: { color: C.muted, marginBottom: 14, textAlign: 'center', fontSize: 15, lineHeight: 21 },
  banner: {
    backgroundColor: '#FFF4D6', color: '#7A5B00', padding: 10, borderRadius: R.md, marginBottom: 24,
    textAlign: 'center', overflow: 'hidden',
  },
  whoBtn: {
    backgroundColor: C.card, borderRadius: R.lg, paddingVertical: 20, paddingHorizontal: 34,
    alignItems: 'center', ...shadow,
  },
  whoText: { fontSize: 17, fontWeight: '700', marginTop: 6, color: C.text },
  btn: { backgroundColor: C.pink, borderRadius: R.md, paddingVertical: 14, paddingHorizontal: 30, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  input: {
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: R.md,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: C.text, minWidth: 0,
  },
  err: { color: C.danger, marginTop: 12, textAlign: 'center' },
});
