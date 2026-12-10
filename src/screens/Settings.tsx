import { useState } from 'react';
import {
  ActivityIndicator, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Api, Who } from '../sync';
import { pickAvatar } from '../pickAvatar';
import { Avatar } from '../components/Avatar';
import { buildNumber } from '../updates';
import type { PushApi } from '../notifications';
import { inIosBrowser } from './Setup';
import { C, R } from '../theme';

const formatCode = (c: string) => c.slice(0, 4) + '-' + c.slice(4);

export function Settings({ api, push, visible, onClose }: {
  api: Api; push: PushApi; visible: boolean; onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [picError, setPicError] = useState<string | null>(null);

  const code = api.household ? formatCode(api.household.code) : '';
  const webUrl = Platform.OS === 'web'
    ? window.location.origin + window.location.pathname
    : process.env.EXPO_PUBLIC_WEB_URL;
  const invite = `Join our lists 💕\nCode: ${code}${webUrl ? `\nApp: ${webUrl}` : ''}`;

  const changePicture = async (w: Who) => {
    setPicError(null);
    try {
      const image = await pickAvatar();
      if (image) api.setAvatar(w, image);
    } catch {
      setPicError('Couldn’t use that picture. Try another one.');
    }
  };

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
          <ScrollView contentContainerStyle={{ paddingBottom: 8 }} showsVerticalScrollIndicator={false}>
            <View style={s.grabber} />

            <Text style={s.label}>Your pictures · tap to change</Text>
            <View style={s.picRow}>
              {(['her', 'him'] as Who[]).map((w) => (
                <View key={w} style={{ alignItems: 'center' }}>
                  <Pressable onPress={() => changePicture(w)} style={s.picCircle} accessibilityLabel={`Change ${w} picture`}>
                    <Avatar who={w} avatars={api.avatars} size={76} />
                  </Pressable>
                  <Text style={s.picName}>{w === 'her' ? 'Her' : 'Him'}</Text>
                  {api.avatars[w] && (
                    <Pressable hitSlop={8} onPress={() => api.setAvatar(w, null)}>
                      <Text style={s.picRemove}>Remove</Text>
                    </Pressable>
                  )}
                </View>
              ))}
            </View>
            {picError && <Text style={s.err}>{picError}</Text>}

            {api.needsCode && <Text style={s.label}>Connect a phone</Text>}
            {api.needsCode && <View style={s.box}>
              <Text style={s.code} selectable>{code}</Text>
              <Text style={s.small}>On the other phone, open the app and enter this code.</Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                <Pressable style={[s.btn, { flex: 1 }]} onPress={share}><Text style={s.btnText}>Share</Text></Pressable>
                <Pressable style={[s.btn, s.btnGhost, { flex: 1 }]}
                  onPress={async () => { await Clipboard.setStringAsync(invite); setCopied(true); }}>
                  <Text style={[s.btnText, { color: C.pinkDark }]}>{copied ? 'Copied ✓' : 'Copy'}</Text>
                </Pressable>
              </View>
            </View>}

            <Text style={s.label}>Notifications</Text>
            <View style={s.box}>
              <Notifications push={push} other={api.who === 'her' ? 'he' : 'she'} />
            </View>

            <Text style={s.label}>This phone belongs to</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {(['him', 'her'] as Who[]).map((w) => (
                <Pressable key={w} onPress={() => api.setWho(w)} style={[s.chip, api.who === w && s.chipOn]}>
                  <Text style={[s.chipText, api.who === w && { color: '#fff' }]}>{w === 'him' ? '🧑 Him' : '👩 Her'}</Text>
                </Pressable>
              ))}
            </View>

            {inIosBrowser && (
              <Text style={[s.small, { marginTop: 18 }]}>
                iPhone tip: in Safari tap the Share button, then “Add to Home Screen” to get the app icon.
              </Text>
            )}
            {buildNumber > 0 && <Text style={s.version}>Version {buildNumber}</Text>}
          </ScrollView>
          <Pressable style={[s.btn, { marginTop: 10 }]} onPress={onClose}><Text style={s.btnText}>Done</Text></Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const blockedHelp = Platform.OS === 'android'
  ? 'To allow them, open your phone’s Settings → Apps → Our Lists → Notifications.'
  : 'To allow them, open the iPhone Settings → Notifications → Our Lists.';

function Notifications({ push, other }: { push: PushApi; other: 'he' | 'she' }) {
  const { status, busy, note } = push;
  let body;
  if (status === 'loading') {
    body = <ActivityIndicator color={C.pink} />;
  } else if (status === 'on') {
    body = (
      <>
        <Text style={s.notifyTitle}>🔔 On</Text>
        <Text style={s.small}>You’ll get a notification when {other} adds groceries.</Text>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
          <Pressable style={[s.btn, s.btnGhost, { flex: 1 }]} disabled={busy} onPress={push.test}>
            <Text style={[s.btnText, { color: C.pinkDark }]}>Send a test</Text>
          </Pressable>
          <Pressable style={[s.btn, s.btnPlain, { flex: 1 }]} disabled={busy} onPress={push.disable}>
            <Text style={[s.btnText, { color: C.muted }]}>Turn off</Text>
          </Pressable>
        </View>
      </>
    );
  } else if (status === 'off') {
    body = (
      <>
        <Text style={s.small}>Get a notification when {other} adds something to groceries.</Text>
        <Pressable style={[s.btn, { marginTop: 12 }]} disabled={busy} onPress={push.enable}>
          <Text style={s.btnText}>{busy ? 'Turning on…' : '🔔 Turn on'}</Text>
        </Pressable>
      </>
    );
  } else {
    const why = {
      blocked: `Notifications are blocked for Our Lists. ${blockedHelp}`,
      install: 'First add Our Lists to your Home Screen: in Safari tap Share, then “Add to Home Screen”. '
        + 'Open it from there and turn notifications on here.',
      unsupported: 'This browser can’t show notifications.',
      'not-ready': 'Notifications aren’t set up in this version of the app yet.',
    }[status];
    body = <Text style={s.small}>{why}</Text>;
  }
  return (
    <>
      {body}
      {note && <Text style={[s.small, { marginTop: 10, color: C.text }]}>{note}</Text>}
    </>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(30, 10, 20, 0.35)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: C.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, paddingBottom: 34,
    width: '100%', maxWidth: 640, alignSelf: 'center', maxHeight: '92%',
  },
  grabber: { width: 40, height: 5, borderRadius: 3, backgroundColor: C.line, alignSelf: 'center', marginBottom: 6 },
  label: {
    color: C.muted, fontWeight: '700', fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.4,
    marginTop: 18, marginBottom: 10,
  },
  picRow: { flexDirection: 'row', justifyContent: 'center', gap: 44 },
  picCircle: { borderRadius: 44, borderWidth: 3, borderColor: C.pinkLine, padding: 3, backgroundColor: '#fff' },
  picName: { marginTop: 6, fontWeight: '700', color: C.text },
  picRemove: { color: C.danger, fontSize: 12, marginTop: 2 },
  box: { backgroundColor: '#fff', borderRadius: R.lg, padding: 16, borderWidth: 1, borderColor: C.line },
  code: { fontSize: 32, fontWeight: '800', letterSpacing: 4, textAlign: 'center', color: C.pink },
  small: { color: C.muted, textAlign: 'center', fontSize: 14, lineHeight: 20 },
  btn: { backgroundColor: C.pink, borderRadius: R.md, paddingVertical: 13, alignItems: 'center' },
  btnGhost: { backgroundColor: C.pinkSoft },
  btnPlain: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line },
  notifyTitle: { fontSize: 18, fontWeight: '800', color: C.text, textAlign: 'center', marginBottom: 4 },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  chip: { flex: 1, borderWidth: 1.5, borderColor: C.pink, borderRadius: R.pill, paddingVertical: 10, alignItems: 'center' },
  chipOn: { backgroundColor: C.pink },
  chipText: { color: C.pink, fontWeight: '700', fontSize: 15 },
  err: { color: C.danger, textAlign: 'center', marginTop: 8 },
  version: { color: C.faint, textAlign: 'center', fontSize: 12, marginTop: 18 },
});
