// English / Hebrew. Text is written in English in the code: t('Add') gives "Add" or "הוספה".
// Hebrew turns the whole layout right-to-left.
import { useSyncExternalStore } from 'react';
import { Platform, ViewStyle } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type Lang = 'en' | 'he';
const KEY = 'ourlists-lang';

// The phone's own language decides at first; ⚙️ › Language changes it.
function deviceLang(): Lang {
  try {
    const l = (typeof navigator !== 'undefined' && navigator.language)
      || Intl.DateTimeFormat().resolvedOptions().locale || 'en';
    return /^(he|iw)\b/i.test(l) ? 'he' : 'en';
  } catch {
    return 'en';
  }
}

let lang: Lang = deviceLang();
const listeners = new Set<() => void>();

function apply() {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'he' ? 'rtl' : 'ltr';
  }
  listeners.forEach((f) => f());
}
apply();

export async function loadLang() {
  const saved = await AsyncStorage.getItem(KEY).catch(() => null);
  if ((saved === 'en' || saved === 'he') && saved !== lang) { lang = saved; apply(); }
}

export function setLang(l: Lang) {
  if (l === lang) return;
  lang = l;
  AsyncStorage.setItem(KEY, l);
  apply();
}

export const getLang = () => lang;

export function t(en: string, vars?: Record<string, string | number>): string {
  const s = lang === 'he' ? HE[en] ?? en : en;
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? '')) : s;
}

// Re-renders the component when the language changes.
export function useLang() {
  const l = useSyncExternalStore(
    (f) => { listeners.add(f); return () => { listeners.delete(f); }; },
    () => lang, () => lang,
  );
  return { lang: l, rtl: l === 'he' };
}

// For the phone app's screens and pop-ups (the web version uses the page's dir attribute).
export function dirStyle(rtl: boolean): ViewStyle | null {
  return Platform.OS === 'web' ? null : { direction: rtl ? 'rtl' : 'ltr' };
}

// Text and boxes line up on the reading side (right in Hebrew), whatever language the
// text itself is in, so English product names don't jump to the other side.
export const alignStart = (rtl: boolean) => ({ textAlign: rtl ? 'right' : 'left' } as const);

// "just now", "5 min ago", "yesterday", ...
export function ago(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 1) return t('just now');
  if (min < 60) return t('{n} min ago', { n: min });
  const h = Math.round(min / 60);
  if (h < 24) return t('{n} h ago', { n: h });
  const d = Math.round(h / 24);
  if (d === 1) return t('yesterday');
  if (d === 2 && lang === 'he') return 'לפני יומיים';
  return t('{n} days ago', { n: d });
}

const HE: Record<string, string> = {
  // Frame
  'Can’t connect': 'אין חיבור',
  'Try again': 'לנסות שוב',
  'Groceries': 'קניות',
  'Mine': 'שלי',
  'Hers': 'שלה',
  'His': 'שלו',
  'We ran out of': 'נגמר לנו',
  'My wishlist': 'המשאלות שלי',
  'Her wishlist': 'המשאלות שלה',
  'His wishlist': 'המשאלות שלו',
  '✨ A new version is ready · Tap to install': '✨ גרסה חדשה מוכנה · הקישו להתקנה',
  'Offline · showing your saved lists': 'אין אינטרנט · מוצגות הרשימות השמורות',
  '📲 Get the app: tap Share ⬆️ below, then “Add to Home Screen”, and open Our Lists from the icon.':
    '📲 להתקנת האפליקציה: הקישו על שיתוף ⬆️ למטה, ואז ”הוספה למסך הבית“, ופתחו את Our Lists מהסמל.',
  'Hide tip': 'הסתרת הטיפ',
  'Settings': 'הגדרות',
  'Undo': 'ביטול',
  "Couldn't save. Check your connection.": 'לא נשמר. בדקו את החיבור.',

  // Groceries
  '{n} to buy': 'לקנות: {n}',
  'All stocked up': 'יש הכול בבית',
  'Milk, eggs… or a link': 'חלב, ביצים… או קישור',
  'Paste': 'הדבקה',
  'Add': 'הוספה',
  'Paste link': 'הדבקת קישור',
  'Already on the list': 'כבר ברשימה',
  'Nothing to paste. Copy a product link first.': 'אין מה להדביק. העתיקו קודם קישור למוצר.',
  'Removed “{x}”': 'נמחק: ”{x}“',
  'Cleared 1 item': 'נוקה פריט אחד',
  'Cleared {n} items': 'נוקו {n} פריטים',
  'Get a notification when she adds something?': 'לקבל התראה כשהיא מוסיפה משהו?',
  'Get a notification when he adds something?': 'לקבל התראה כשהוא מוסיף משהו?',
  'Turn on': 'להפעיל',
  'Not now': 'לא עכשיו',
  'Notifications are blocked on this phone. Tap ⚙️ to see how to allow them.':
    'ההתראות חסומות בטלפון הזה. הקישו על ⚙️ כדי לראות איך לאפשר אותן.',
  'Reading the link…': 'קורא את הקישור…',
  'Nothing missing': 'לא חסר כלום',
  'When something runs out, add it here.': 'כשמשהו נגמר, הוסיפו אותו כאן.',
  'You can add a few at once with commas.': 'אפשר להוסיף כמה ביחד, עם פסיקים.',
  'Paste a product link to show its picture.': 'הדביקו קישור למוצר כדי לראות את התמונה שלו.',
  'Tap ○ when it’s bought · tap a name to edit': 'הקישו על ○ כשנקנה · על השם כדי לערוך',
  'Bought · tap to add back': 'נקנה · הקישו כדי להחזיר',
  'Clear': 'ניקוי',
  'Open link ↗': 'פתיחת הקישור ↗',
  '↺ Add back': '↺ להחזיר לרשימה',
  '✓ Bought': '✓ נקנה',
  'Close': 'סגירה',
  'Mark {x} as bought': 'סימון {x} כנקנה',
  'Remove {x}': 'הסרת {x}',
  'Show {x}': 'הצגת {x}',
  // At the store
  "🛒 I'm at the store": '🛒 אני בסופר',
  '✓ She knows': '✓ היא יודעת',
  '✓ He knows': '✓ הוא יודע',
  "Telling her you're at the store…": 'מודיעים לה שאתה בסופר…',
  "Telling him you're at the store…": 'מודיעים לו שאת בסופר…',
  "Sent ✓ She'll get a notification.": 'נשלח ✓ היא תקבל התראה.',
  "Sent ✓ He'll get a notification.": 'נשלח ✓ הוא יקבל התראה.',
  "She hasn't turned on notifications yet.": 'היא עוד לא הפעילה התראות.',
  "He hasn't turned on notifications yet.": 'הוא עוד לא הפעיל התראות.',
  "Couldn't send. Check your connection.": 'לא נשלח. בדקו את החיבור.',
  // Editing an item
  'Edit item': 'עריכת פריט',
  'Name': 'שם',
  'Amount or note': 'כמות או הערה',
  'e.g. the 3% one': 'למשל: של 3%',
  'Added by her · {when}': 'היא הוסיפה · {when}',
  'Added by him · {when}': 'הוא הוסיף · {when}',
  'Added {when}': 'נוסף {when}',
  'Save': 'שמירה',
  'Cancel': 'ביטול',
  'just now': 'עכשיו',
  '{n} min ago': 'לפני {n} דק׳',
  '{n} h ago': 'לפני {n} שע׳',
  'yesterday': 'אתמול',
  '{n} days ago': 'לפני {n} ימים',

  // Wishlists
  '1 wish': 'משאלה אחת',
  '{n} wishes': '{n} משאלות',
  'No wishes yet': 'עוד אין משאלות',
  'Paste a link or a wish': 'הדביקו קישור או משאלה',
  '🎉 Moved to “Got it”': '🎉 הועבר ל”קיבלתי“',
  'Deleted “{x}”': 'נמחק: ”{x}“',
  'Start a wishlist': 'מתחילים רשימת משאלות',
  'Copy a product link from any shop, then tap Paste.': 'העתיקו קישור למוצר מכל חנות, ואז הקישו על הדבקה.',
  'The name, price and picture fill in by themselves.': 'השם, המחיר והתמונה ימולאו לבד.',
  '🎉 Got it · {n}': '🎉 קיבלתי · {n}',
  'Hide': 'הסתרה',
  'Show': 'הצגה',
  '+ add price': '+ הוספת מחיר',
  '✓ Got it': '✓ קיבלתי',
  'Open ↗': 'פתיחה ↗',
  'Delete': 'מחיקה',

  // Settings
  'Your pictures · tap to change': 'התמונות שלכם · הקישו להחלפה',
  'Her': 'היא',
  'Him': 'הוא',
  'Remove': 'הסרה',
  'Change her picture': 'החלפת התמונה שלה',
  'Change him picture': 'החלפת התמונה שלו',
  'Couldn’t use that picture. Try another one.': 'לא הצלחנו להשתמש בתמונה הזו. נסו תמונה אחרת.',
  'Connect a phone': 'חיבור טלפון',
  'On the other phone, open the app and enter this code.': 'בטלפון השני, פתחו את האפליקציה והקלידו את הקוד הזה.',
  'Share': 'שיתוף',
  'Copy': 'העתקה',
  'Copied ✓': 'הועתק ✓',
  'Join our lists 💕': 'הצטרפו לרשימות שלנו 💕',
  'Code': 'קוד',
  'App': 'אפליקציה',
  'Notifications': 'התראות',
  '🔔 On': '🔔 פועלות',
  'You’ll get a notification when she adds groceries.': 'תקבלו התראה כשהיא מוסיפה לקניות.',
  'You’ll get a notification when he adds groceries.': 'תקבלו התראה כשהוא מוסיף לקניות.',
  'Send a test': 'שליחת ניסיון',
  'Turn off': 'כיבוי',
  'Get a notification when she adds something to groceries.': 'קבלו התראה כשהיא מוסיפה משהו לקניות.',
  'Get a notification when he adds something to groceries.': 'קבלו התראה כשהוא מוסיף משהו לקניות.',
  'Turning on…': 'מפעיל…',
  '🔔 Turn on': '🔔 הפעלה',
  'Notifications are blocked for Our Lists. {help}': 'ההתראות של Our Lists חסומות. {help}',
  'To allow them, open your phone’s Settings → Apps → Our Lists → Notifications.':
    'כדי לאפשר אותן, פתחו בטלפון הגדרות ← אפליקציות ← Our Lists ← התראות.',
  'To allow them, open the iPhone Settings → Notifications → Our Lists.':
    'כדי לאפשר אותן, פתחו את ההגדרות של האייפון ← עדכונים ← Our Lists.',
  'First add Our Lists to your Home Screen: in Safari tap Share, then “Add to Home Screen”. Open it from there and turn notifications on here.':
    'קודם הוסיפו את Our Lists למסך הבית: בספארי הקישו על שיתוף, ואז ”הוספה למסך הבית“. פתחו משם והפעילו כאן התראות.',
  'This browser can’t show notifications.': 'הדפדפן הזה לא יכול להציג התראות.',
  'Notifications aren’t set up in this version of the app yet.': 'ההתראות עוד לא מוגדרות בגרסה הזו של האפליקציה.',
  'This phone belongs to': 'הטלפון הזה של',
  'Your reminders go with this: on a new or reinstalled phone, choose the same and they come back.': 'התזכורות שלך הולכות לפי הבחירה הזו: בטלפון חדש או אחרי התקנה מחדש, בחרו אותו דבר והן יחזרו.',
  '🧑 Him': '🧑 הוא',
  '👩 Her': '👩 היא',
  'Language': 'שפה',
  'iPhone tip: in Safari tap the Share button, then “Add to Home Screen” to get the app icon.':
    'טיפ לאייפון: בספארי הקישו על כפתור השיתוף, ואז ”הוספה למסך הבית“, כדי לקבל סמל של האפליקציה.',
  'Version {n}': 'גרסה {n}',
  'Done': 'סיום',
  "Couldn't turn them on: {msg}": 'לא הצלחנו להפעיל: {msg}',
  "Couldn't turn them on. Check your connection and try again.": 'לא הצלחנו להפעיל. בדקו את החיבור ונסו שוב.',
  "Couldn't reach the notification service.": 'אין חיבור לשירות ההתראות.',
  'Sent ✓ Check your notifications.': 'נשלח ✓ בדקו את ההתראות.',
  'Nothing was sent.': 'לא נשלח כלום.',

  // First start
  'Who’s using this phone?': 'של מי הטלפון הזה?',
  'First tap the Share button ⬆️ below, then “Add to Home Screen”. Open Our Lists from the new icon and continue there.':
    'קודם הקישו על כפתור השיתוף ⬆️ למטה, ואז ”הוספה למסך הבית“. פתחו את Our Lists מהסמל החדש והמשיכו משם.',
  'Connect your phones': 'מחברים את הטלפונים',
  'One of you starts the lists, the other joins with the code.': 'אחד מכם מתחיל את הרשימות, והשני מצטרף עם הקוד.',
  'Start our lists': 'מתחילים את הרשימות',
  'Got a code?': 'יש לכם קוד?',
  'Join': 'הצטרפות',

  // Reminders
  'Reminders': 'תזכורות',
  'My reminders': 'התזכורות שלי',
  '🔒 Private · only you can see these': '🔒 פרטי · גלוי רק לך',
  'Remind me to…': 'להזכיר לי…',
  'What to remember': 'על מה להזכיר',
  'Today {time}': 'היום {time}',
  'Tomorrow {time}': 'מחר {time}',
  'Yesterday {time}': 'אתמול {time}',
  'Once': 'פעם אחת',
  'Every day': 'כל יום',
  'Every week': 'כל שבוע',
  'Every month': 'כל חודש',
  'Every year': 'כל שנה',
  'Just on time': 'רק בזמן',
  '1 day before': 'יום לפני',
  '1 week before': 'שבוע לפני',
  '2 weeks before': 'שבועיים לפני',
  '{n} days before': '{n} ימים לפני',
  'In 1 hour': 'בעוד שעה',
  'This evening': 'הערב',
  'Tomorrow morning': 'מחר בבוקר',
  'In a week': 'בעוד שבוע',
  'In 2 weeks': 'בעוד שבועיים',
  'In a month': 'בעוד חודש',
  'Edit reminder': 'עריכת תזכורת',
  'New reminder': 'תזכורת חדשה',
  'When': 'מתי',
  'Pick a date': 'בחירת תאריך',
  'Choose when': 'בחרו מתי',
  '(that’s in the past)': '(זה כבר עבר)',
  'Also remind me': 'להזכיר גם מראש',
  'Repeat': 'חזרה',
  'Note (optional)': 'הערה (לא חובה)',
  'Note': 'הערה',
  '🔒 Only you will see this and get the notification.': '🔒 רק לך התזכורת תופיע, ורק אצלך תגיע ההתראה.',
  'Set reminder': 'קביעת תזכורת',
  'Delete reminder': 'מחיקת התזכורת',
  'Previous month': 'החודש הקודם',
  'Next month': 'החודש הבא',
  'Hour': 'שעה',
  'Minutes': 'דקות',
  'Saved ✓': 'נשמר ✓',
  'Reminder set for {when}': 'התזכורת נקבעה ל{when}',
  'Next: {when}': 'הבא: {when}',
  'Done ✓': 'בוצע ✓',
  'Snoozed until {when}': 'נדחה עד {when}',
  'Mark {x} as done': 'סימון {x} כבוצע',
  '⏰ 1 hour': '⏰ עוד שעה',
  '⏰ Tomorrow': '⏰ מחר',
  'Turn on notifications to get your reminders, even when the app is closed.':
    'הפעילו התראות כדי לקבל את התזכורות, גם כשהאפליקציה סגורה.',
  'To get reminders as notifications, open Our Lists from its Home Screen icon.':
    'כדי לקבל תזכורות כהתראות, פתחו את Our Lists מהסמל במסך הבית.',
  'This phone can’t get notifications here, so reminders only show in the app.':
    'הטלפון הזה לא יכול לקבל כאן התראות, אז התזכורות יופיעו רק באפליקציה.',
  'Reminders are being set up on the server. Pull down to check again in a few minutes.':
    'התזכורות עוד מוגדרות בשרת. משכו למטה כדי לבדוק שוב בעוד כמה דקות.',
  'No reminders': 'אין תזכורות',
  'Add one for later today, or weeks ahead.': 'אפשר להוסיף להמשך היום, או לעוד כמה שבועות.',
  'It can also remind you a day or a week before.': 'אפשר לקבל גם התראה יום או שבוע לפני.',
  'Only you will see it.': 'היא תופיע רק אצלך.',
  'Now': 'עכשיו',
  'Coming up': 'בהמשך',
  'Tap ○ when it’s done · tap a reminder to change it': 'הקישו על ○ כשזה בוצע · הקישו על תזכורת כדי לשנות',
  'Done · tap to bring back': 'בוצע · הקישו כדי להחזיר',
  // Home
  'Home': 'בית',
  'Good morning': 'בוקר טוב',
  'Good afternoon': 'צהריים טובים',
  'Good evening': 'ערב טוב',
  'Good night': 'לילה טוב',
  '⏰ Now: {x}': '⏰ עכשיו: {x}',
  '⏰ {n} reminders need you now': '⏰ {n} תזכורות מחכות לך עכשיו',
  'Next: {x} · {when}': 'הבא: {x} · {when}',
  'Here’s everything at a glance.': 'הכול כאן, במבט אחד.',
  'Nothing planned. Enjoy your day 🌿': 'אין שום דבר מתוכנן. יום נעים 🌿',
  'Added to groceries ✓': 'נוסף לקניות ✓',
  'Added {n} to groceries ✓': 'נוספו {n} לקניות ✓',
  'Added to your wishlist ✓': 'נוסף למשאלות שלך ✓',
  '✓ In the basket: {x}': '✓ בעגלה: {x}',
  'Today': 'היום',
  'Tomorrow': 'מחר',
  'Due now': 'הגיע הזמן',
  'This week': 'השבוע',
  'To buy': 'לקנות',
  'Her wishes': 'המשאלות שלה',
  'His wishes': 'המשאלות שלו',
  'Add something': 'להוסיף משהו',
  'Your week': 'השבוע שלך',
  'All reminders ›': 'כל התזכורות ›', // shows as ‹ in Hebrew text
  '{day} · {n} reminders': '{day} · {n} תזכורות',
  'Nothing planned.': 'אין שום דבר מתוכנן.',
  'Nothing on this day.': 'אין כלום ביום הזה.',
  '+ Remind me on this day': '+ תזכורת ליום הזה',
  '+ New reminder': '+ תזכורת חדשה',
  'To buy · {n}': 'לקנות · {n}',
  '+{n} more': 'ועוד {n}',
  'Tap something once it’s in the basket': 'הקישו על מה שכבר בעגלה',
  'Gift ideas for her': 'רעיונות למתנה בשבילה',
  'Gift ideas for him': 'רעיונות למתנה בשבילו',
  'See all ›': 'הכול ›',
  'Her wishlist is empty for now.': 'רשימת המשאלות שלה עוד ריקה.',
  'His wishlist is empty for now.': 'רשימת המשאלות שלו עוד ריקה.',
  'Lately': 'לאחרונה',
  'Reminder': 'תזכורת',
};

/** For the test that checks every text has a Hebrew version. */
export const hebrewKeys = () => Object.keys(HE);
