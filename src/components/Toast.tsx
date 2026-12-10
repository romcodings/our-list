import { createContext, ReactNode, useCallback, useContext, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { t } from '../i18n';
import { C, R } from '../theme';

type Toast = { id: number; text: string; undo?: () => void };
type Show = (text: string, undo?: () => void) => void;

const Ctx = createContext<Show>(() => {});
export const useToast = () => useContext(Ctx);

// A short message above the tab bar, with an Undo button when something was removed.
export function ToastProvider({ children, bottom }: { children: ReactNode; bottom: number }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  const show = useCallback<Show>((text, undo) => {
    if (timer.current) clearTimeout(timer.current);
    const id = ++seq.current;
    setToast({ id, text, undo });
    timer.current = setTimeout(() => setToast((t) => (t?.id === id ? null : t)), undo ? 5000 : 2500);
  }, []);

  return (
    <Ctx.Provider value={show}>
      {children}
      {toast && (
        <View pointerEvents="box-none" style={[s.wrap, { bottom }]}>
          <View style={s.toast}>
            <Text style={s.text} numberOfLines={2}>{toast.text}</Text>
            {toast.undo && (
              <Pressable hitSlop={10} onPress={() => { toast.undo?.(); setToast(null); }}>
                <Text style={s.undo}>{t('Undo')}</Text>
              </Pressable>
            )}
          </View>
        </View>
      )}
    </Ctx.Provider>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 16 },
  toast: {
    flexDirection: 'row', alignItems: 'center', gap: 16, maxWidth: 560, width: '100%',
    backgroundColor: '#2A2226', borderRadius: R.md, paddingVertical: 12, paddingHorizontal: 16,
  },
  text: { color: '#fff', flex: 1, fontSize: 15 },
  undo: { color: C.pinkLine, fontWeight: '800', fontSize: 15 },
});
