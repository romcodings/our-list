// Adding to the lists, the same way from each list's own screen and from Home.
import { Api, Item, ListKey } from './sync';
import { extractUrl, fetchLinkInfo, productName } from './linkInfo';
import { splitAmount, withAmount } from './components/EditItem';
import { t } from './i18n';

export const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

type Ui = { toast: (text: string) => void; reading?: (on: boolean) => void };

/**
 * Groceries: "milk, eggs, bread" adds three; "milk x2" adds milk with ×2. Things bought before
 * come back instead of duplicating. A product link reads its name and picture.
 * Returns how many things were added or brought back.
 */
export async function addGroceries(api: Api, raw: string, ui: Ui): Promise<number> {
  const all = api.items.filter((i) => i.list === 'groceries');
  const url = extractUrl(raw);
  if (url) {
    const existing = all.find((i) => i.url === url);
    if (existing) {
      if (!existing.done) { ui.toast(t('Already on the list')); return 0; }
      api.update(existing.id, { done: false, added_by: api.who });
      return 1;
    }
    ui.reading?.(true);
    const info = await fetchLinkInfo(url, api.fetchPage);
    ui.reading?.(false);
    const note = raw.trim().replace(url, '').trim();
    api.add('groceries', {
      url,
      title: (productName(info.title) || note || url).slice(0, 500),
      image: info.image ?? null,
      price: info.price ?? null,
      currency: info.currency ?? null,
    });
    return 1;
  }

  const names = raw.split(/[,\n]+/).map((n) => n.trim()).filter(Boolean);
  let changed = 0;
  for (const name of names) {
    const { title, amount } = api.extras ? splitAmount(name) : { title: name, amount: null };
    const existing = all.find((i) => same(i.title, title));
    if (existing) {
      const patch: Partial<Item> = {};
      if (existing.done) Object.assign(patch, { done: false, added_by: api.who });
      if (amount) patch.note = withAmount(existing.note, amount);
      if (Object.keys(patch).length) { api.update(existing.id, patch); changed++; }
      else if (names.length === 1) ui.toast(t('Already on the list'));
    } else {
      api.add('groceries', { title, note: amount && amount > 1 ? `×${amount}` : null });
      changed++;
    }
  }
  return changed;
}

/** A wish: a few words, or a product link (its name, price and picture fill in by themselves). */
export async function addWish(api: Api, list: ListKey, raw: string, ui: Ui): Promise<number> {
  const text = raw.trim();
  if (!text) return 0;
  const url = extractUrl(text);
  if (!url) { api.add(list, { title: text }); return 1; }
  ui.reading?.(true);
  const info = await fetchLinkInfo(url, api.fetchPage);
  ui.reading?.(false);
  const note = text.replace(url, '').trim();
  api.add(list, {
    url,
    title: (info.title || note || url).slice(0, 500),
    price: info.price ?? null,
    currency: info.currency ?? null,
    image: info.image ?? null,
  });
  return 1;
}
