import { Platform } from 'react-native';

export type LinkInfo = { title?: string; price?: string; currency?: string; image?: string };

const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|&#x27;/gi, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ').trim();

function meta(html: string, names: string[]): string | undefined {
  for (const n of names) {
    const a = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${n}["'][^>]*content=(["'])(.*?)\\1`, 'i').exec(html);
    const b = new RegExp(`<meta[^>]+content=(["'])(.*?)\\1[^>]*(?:property|name|itemprop)=["']${n}["']`, 'i').exec(html);
    const v = (a || b)?.[2];
    if (v) return decode(v);
  }
}

// Walk JSON-LD blocks looking for a Product with an offer.
function fromJsonLd(html: string): LinkInfo {
  const out: LinkInfo = {};
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  const visit = (node: any): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(visit);
    const type = ([] as string[]).concat(node['@type'] ?? []).join(',');
    if (/Product/i.test(type)) {
      if (!out.title && typeof node.name === 'string') out.title = decode(node.name);
      const img = Array.isArray(node.image) ? node.image[0] : node.image;
      out.image ||= typeof img === 'string' ? img : img?.url;
      const offers = node.offers?.offers ?? node.offers;
      const offer = Array.isArray(offers) ? offers[0] : offers;
      const p = offer?.price ?? offer?.lowPrice ?? offer?.priceSpecification?.price;
      if (p != null && p !== '') out.price ||= String(p);
      out.currency ||= offer?.priceCurrency ?? offer?.priceSpecification?.priceCurrency;
    }
    Object.values(node).forEach(visit);
  };
  while ((m = re.exec(html))) {
    try { visit(JSON.parse(m[1])); } catch {}
  }
  return out;
}

const BLOCKED = /robot check|captcha|access denied|just a moment|attention required|are you a human|verify you are|forbidden|page not found|404/i;

export function parseHtml(html: string, url: string): LinkInfo {
  const ld = fromJsonLd(html);
  let title =
    ld.title || meta(html, ['og:title', 'twitter:title']) ||
    decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '');
  if (title && BLOCKED.test(title)) return {};
  const price = ld.price || meta(html, ['product:price:amount', 'og:price:amount', 'price']);
  const currency =
    ld.currency || meta(html, ['product:price:currency', 'og:price:currency', 'priceCurrency']);
  let image = ld.image || meta(html, ['og:image', 'og:image:secure_url', 'twitter:image']);
  if (image) { try { image = new URL(image, url).href; } catch {} }
  return { title: title || undefined, price, currency, image };
}

// "amazon.com/Sony-WH-1000XM5-Headphones/dp/B09..." -> "Sony WH 1000XM5 Headphones"
export function titleFromUrl(url: string): string {
  try {
    const u = new URL(url);
    const parts = u.pathname.split('/').map((p) => decodeURIComponent(p).replace(/\.\w{2,5}$/, ''));
    const best = parts
      .filter((p) => /[a-z]/i.test(p) && /[-_]/.test(p))
      .sort((a, b) => b.length - a.length)[0];
    if (best) {
      // Keep real words and short numbers; drop product IDs like "s69305967".
      const words = best.split(/[-_+]+/).filter((w) => /[a-z]{2}/i.test(w) || /^\d{1,3}$/.test(w));
      const text = words.join(' ').trim();
      if (text.length > 3) return text.charAt(0).toUpperCase() + text.slice(1);
    }
    return u.hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

async function fetchDirect(url: string): Promise<string | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    return (await res.text()).slice(0, 1_500_000);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const good = (i: LinkInfo) => !!i.title && !!(i.price || i.image);

// On the phone app, read the page directly. In a browser (the iPhone web app),
// websites can't be read directly, so ask the database to fetch it (fetchPage).
export async function fetchLinkInfo(
  url: string,
  fetchPage: (url: string) => Promise<string | null>,
): Promise<LinkInfo> {
  let info: LinkInfo = {};
  if (Platform.OS !== 'web') {
    const html = await fetchDirect(url);
    if (html) info = parseHtml(html, url);
    if (good(info)) return info;
  }
  const html = await fetchPage(url);
  if (html) {
    const server = parseHtml(html, url);
    info = {
      title: info.title || server.title,
      price: info.price || server.price,
      currency: info.currency || server.currency,
      image: info.image || server.image,
    };
  }
  return { ...info, title: info.title || titleFromUrl(url) };
}

export function extractUrl(text: string): string | undefined {
  return /https?:\/\/[^\s<>"']+/i.exec(text)?.[0]?.replace(/[).,!?]+$/, '');
}

// "1,299.00" / "1.299,00" / "₪49.90" -> 1299 / 1299 / 49.9
export function parseAmount(price?: string | null): number {
  if (!price) return 0;
  let s = price.replace(/[^\d.,]/g, '');
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastComma > lastDot && s.length - lastComma <= 3) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else {
    s = s.replace(/,/g, '');
  }
  const n = Number(s);
  return isFinite(n) ? n : 0;
}

const SYMBOLS: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', ILS: '₪', JPY: '¥', CAD: 'C$', AUD: 'A$' };
export const currencySymbol = (c?: string | null) => (c ? SYMBOLS[c.toUpperCase()] ?? c.toUpperCase() + ' ' : '');

export function formatAmount(n: number, currency?: string | null) {
  const v = Number.isInteger(n) ? String(n) : n.toFixed(2);
  return currencySymbol(currency) + v;
}

// "shop.example.co.il" from a link, for showing where something comes from.
export function hostOf(url?: string | null): string {
  if (!url) return '';
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

// "Oat Milk 1L | Big Shop Online" -> "Oat Milk 1L" (shops often add their name after a "|").
export function productName(title?: string): string {
  const t = (title ?? '').trim();
  const cut = t.split(/\s+\|\s+/)[0].trim();
  return cut.length >= 3 ? cut : t;
}
