import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { C, R } from '../theme';

// Screen title with an icon on the left, a short summary line and the settings button.
export function Header({ icon, title, subtitle, onSettings }: {
  icon: ReactNode; title: string; subtitle?: string; onSettings: () => void;
}) {
  return (
    <View style={s.row}>
      <View style={s.icon}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={s.title} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={s.sub} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      <Pressable hitSlop={10} onPress={onSettings} style={s.gear} accessibilityLabel="Settings">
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
  sub: { fontSize: 14, color: C.muted, marginTop: 1 },
  gear: {
    width: 40, height: 40, borderRadius: R.pill, backgroundColor: '#fff',
    alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line,
  },
});
