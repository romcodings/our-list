// "I'm at the store": tells the other person, with what's on the list. Used on the grocery list
// and on Home. A few seconds to undo a mistaken tap; then quiet for 20 minutes (on every screen).
import { useState } from 'react';
import { Api } from './sync';
import { useToast } from './components/Toast';
import { tap } from './haptics';
import { t } from './i18n';

const QUIET_MS = 20 * 60 * 1000;
let toldUntil = 0;
let pending: ReturnType<typeof setTimeout> | null = null;

export function useAtStore(api: Api) {
  const toast = useToast();
  const [told, setTold] = useState(() => toldUntil > Date.now());
  const toHer = api.who !== 'her'; // who gets told: the other person
  const knows = toHer ? t('✓ She knows') : t('✓ He knows');

  const atStore = () => {
    if (told || toldUntil > Date.now()) { toast(knows); return; }
    if (pending) return;
    tap();
    const cancel = () => {
      if (pending) clearTimeout(pending);
      pending = null;
    };
    toast(toHer ? t("Telling her you're at the store…") : t("Telling him you're at the store…"), cancel);
    pending = setTimeout(async () => {
      pending = null;
      const r = await api.atStore();
      if (!r) toast(t("Couldn't send. Check your connection."));
      else if (r.sent > 0) {
        toldUntil = Date.now() + QUIET_MS;
        setTold(true);
        setTimeout(() => setTold(false), QUIET_MS);
        toast(toHer ? t("Sent ✓ She'll get a notification.") : t("Sent ✓ He'll get a notification."));
      } else {
        toast(toHer ? t("She hasn't turned on notifications yet.") : t("He hasn't turned on notifications yet."));
      }
    }, 4000);
  };

  return { told, knows, atStore };
}
