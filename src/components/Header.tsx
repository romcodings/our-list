import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { t } from '../i18n';
import { C, R } from '../theme';

// Screen title with an icon on the left, a short summary line (with an optional button
// beside it) and the settings button.
export function Header({ icon, title, subtitle, extra, onSettings }: {
  icon: ReactNode; title: string; subtitle?: string; extra?: ReactNode; onSettings: () => void;
}) {
  return (
    <View style={s.row}>
      <View style={s.icon}>{icon}</View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.title} numberOfLines={1}>{title}</Text>
        <View style={s.subRow}>
          {subtitle ? <Text style={s.sub} numberOfLines={1}>{subtitle}</Text> : null}
          {extra}
        </View>
      </View>
      <Pressable hitSlop={10} onPress={onSettings} style={s.gear} accessibilityLabel={t('Settings')}>
        <Text style={{ fontSize: 20 }}>⚙️</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 14, paddingBottom: 12 },
  icon: {
    width: 46, height: 46, borderRadius: 23, backgroundColor: C.pinkSoft,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  title: { fontSize: 24, fontWeight: '800', color: C.text },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 1 },
  sub: { fontSize: 14, color: C.muted, flexShrink: 1 },
  gear: {
    width: 40, height: 40, borderRadius: R.pill, backgroundColor: '#fff',
    alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line,
  },
});
