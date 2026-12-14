# Our Lists 💕

A shared app for two:

- **🏠 Home**: the app opens on a summary of everything:
  - a greeting with what needs you now, or what's next;
  - three tiles (reminders due or this week, groceries to buy, the other one's wishes) that open
    their tab;
  - one box to add anything: pick **Groceries**, **Reminder** or **My wishlist** under it;
  - your week: seven days with a dot for each reminder (repeating ones included). Tap a day to
    see it, then **+ Remind me on this day**;
  - what to buy, as chips: tap one once it's in the basket (with Undo). Things the other one
    added today stand out in pink. **🛒 I'm at the store** is here too;
  - gift ideas: the other one's wishlist with pictures and the total;
  - **Lately**: what was added in the last two weeks, by whom and when.
- **🛒 We ran out of**: type what's finished at home. Several at once works too
  ("milk, eggs, bread"), and each item gets a matching emoji. Tap the ○ when you buy it; it
  moves to "Bought", and tapping it there adds it back the next time you run out. Typing
  something you've had before suggests it. Paste a product link (or press **Paste**) to add
  that exact product with its picture: tap the picture to see it big or open the shop page.
  - **Amounts and notes:** type "milk x2" (or "2x milk"), or tap an item's name to rename it,
    pick ×2 / ×3 / ×4 / ×6 and add a note like "the 3% one, not 1%".
  - **Who added it:** each item shows the small picture of whoever added it.
  - **🛒 I'm at the store:** one tap tells the other phone "He's at the supermarket. Need
    anything?" with what's on the list. There are a few seconds to undo it, and the button
    stays quiet for 20 minutes after sending.
- **👩 Her wishlist** and **🧑 His wishlist**: paste a link from any store (or press
  **Paste**) and the name, price and picture fill in by themselves. Prices can be typed or
  corrected by hand, and the list shows the total. **✓ Got it** moves a wish to the
  "🎉 Got it" section.
- **⏰ Reminders**: your own private reminders, for later today or weeks ahead ("renew the
  passport", in 3 weeks). Pick a quick time (in 1 hour, tomorrow morning, in 2 weeks…) or any
  day and time on the calendar. Optionally get a heads-up a day, a week or two weeks before, and
  repeat it every day, week, month or year. Each reminder belongs to the person who wrote it:
  only they can see it, and only their phones get the notification. Due reminders move to the
  top with **⏰ 1 hour** / **⏰ Tomorrow** to snooze them; tap ○ when it's done.
  Reminders follow ⚙️ › **This phone belongs to** (Android starts as him, iPhone as her), so a
  reinstalled app or a new phone gets them back. (It also means a phone switched to the other
  person there shows that person's reminders.)
- **Undo**: removing, clearing or marking a wish as "Got it" shows a short message with **Undo**.
- **Your pictures**: under ⚙️ each of you can pick a photo from your phone to use instead of
  the 👩 / 🧑 emoji. It's cropped to a circle, shrunk to a tiny JPEG and stored in your own
  database, so it shows on both phones.
- **Works offline**: the lists are saved on the phone, so the app opens and shows them with
  no signal (the iPhone version too, once it has been opened online once).
- **Notifications**: when one of you adds groceries, the other's phone gets "🛒 She added to
  groceries · Milk and eggs". Turn it on from the card on the grocery list or under ⚙️.
  (Needs the one-time setup below.)
- **Update notice**: when a newer Android build is published, the app shows
  "A new version is ready" with a button to install it.
- **Hebrew**: the app follows the phone's language, English or Hebrew (right to left); change it
  under ⚙️ › **Language**. Notifications arrive in each phone's own language.

Both phones see the same lists, live. Android gets an installable app (APK); iPhone uses the
web version added to the home screen, so it opens from its own icon like an app.

Everything used here is free: Supabase (database), GitHub Actions (builds) and GitHub Pages
(web hosting).

## One-time setup

### 1. Database (Supabase)

1. Sign up at [supabase.com](https://supabase.com) and create a new project (free plan).
2. Open **SQL Editor**, paste the whole of [`supabase/1-schema.sql`](supabase/1-schema.sql),
   press **Run**. Do the same with [`supabase/2-link-reader.sql`](supabase/2-link-reader.sql),
   [`supabase/4-no-code.sql`](supabase/4-no-code.sql) and
   [`supabase/5-notes-and-hebrew.sql`](supabase/5-notes-and-hebrew.sql) (amounts, notes and
   who added each item; run it again after `3-notifications.sql` if you set that up later).
   Reminders need [`supabase/6-reminders.sql`](supabase/6-reminders.sql), run after
   `3-notifications.sql` (run it again when it changes; it's safe to). If the
   `SUPABASE_ACCESS_TOKEN` from step 5 is allowed to change the database, every build runs files
   5 and 6 by itself; a token that may only upload functions can't, and the build says so in a
   note.
3. Go to **Authentication → Sign In / Providers** and turn on both **Allow new users to sign
   up** and **Allow anonymous sign-ins**.
   (Nobody needs an email or password; every phone that opens the app joins your lists.)
4. Go to **Project Settings → API Keys** and copy:
   - the **Project URL** (`https://xxxx.supabase.co`)
   - the **publishable** key (or the legacy **anon** key).

   These two are safe to put in the app. Never use the **secret** / **service_role** key.

### 2. Builds (GitHub)

1. Create a **public** repository on GitHub and push this folder to it.
   (Public is needed for free GitHub Pages and for downloading the APK without logging in.
   The lists themselves stay private in your database.)
2. Repository **Settings → Pages → Source**: choose **GitHub Actions**.
3. Put the Project URL and publishable key in `.github/workflows/build.yml` (the `env:` block),
   or add repository variables `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_KEY` under
   **Settings → Secrets and variables → Actions → Variables**, which take precedence.
4. **Actions** tab → **Build app** → **Run workflow**. It takes about 10 minutes.

### 3. Install

- **Android:** on the phone, open `https://<you>.github.io/<repo>/our-lists.apk` in Chrome
  and install it (allow Chrome to install apps when asked). Wait for "Download complete", then
  open it from Chrome or Files, not from WhatsApp or Drive. (The same APK is also on GitHub:
  `https://github.com/<you>/<repo>/releases/latest/download/our-lists.apk`.)
  If Android says "package appears to be invalid", the downloaded copy is broken: delete it
  from Files › Downloads and download again. If it keeps happening on an update, uninstall Our
  Lists and install it fresh: your lists, pictures and reminders are kept on the server.
- **iPhone:** in **Safari**, open `https://<you>.github.io/<repo>/`, tap **Share**, then
  **Add to Home Screen**, and open Our Lists from the new icon from then on (home-screen apps
  keep their own storage, separate from Safari, and only they can get notifications).

### 4. Connect the phones

Nothing to do: with `4-no-code.sql` run, each phone joins your lists the first time it opens.
The iPhone is set to "her" and the Android app to "him"; change it under ⚙️ › **This phone
belongs to** if that's wrong.

**Privacy:** this means anyone who opens your web address also gets in. The page tells search
engines not to list it, but don't post the link publicly. To go back to join codes, run
`drop function if exists public.join_our_list(); notify pgrst, 'reload schema';` in the SQL Editor: the app then asks for
the code again, and shows it under ⚙️.

### 5. Notifications (optional, one time)

Both phones get notified through a small Supabase function (`supabase/functions/notify`).
The iPhone needs nothing extra. Android needs Firebase, Google's free notification service.

1. **Database:** in Supabase **SQL Editor**, run [`supabase/3-notifications.sql`](supabase/3-notifications.sql).
2. **Let GitHub upload the function and update the database:** in Supabase, open your account
   menu → **Access Tokens** (supabase.com/dashboard/account/tokens) → **Generate new token**,
   name it `github`. If it lets you choose what the token may do, allow the Edge Functions and
   the Database (read and write). Copy it.
   In GitHub: repository **Settings → Secrets and variables → Actions → New repository secret**,
   name `SUPABASE_ACCESS_TOKEN`, paste, **Add secret**. (To replace an older token: open the
   existing `SUPABASE_ACCESS_TOKEN` secret there, ✏️ **Update**, paste the new one.)
3. **Firebase (Android):**
   1. Go to [console.firebase.google.com](https://console.firebase.google.com), **Create a project**
      (any name, Google Analytics off).
   2. In the project: **Add app → Android**. Package name: `app.ourlists`. **Register app**, then
      **Download google-services.json**. You can skip the remaining steps of that wizard.
   3. Open `google-services.json` in a text editor, copy all of it, and add it as another GitHub
      secret named `GOOGLE_SERVICES_JSON`.
   4. In Firebase: ⚙️ **Project settings → Service accounts → Generate new private key**. This
      downloads another `.json` file. Keep it private.
   5. In Supabase: **Edge Functions → Secrets**, add Key `FCM_SERVICE_ACCOUNT` and paste the whole
      content of that file as the Value. **Save**.
4. In GitHub **Actions → Build app → Run workflow**. When it's done, install the new APK.
5. On each phone, tap **Turn on** on the grocery list (on iPhone, from the home-screen app), then
   ⚙️ → **Send a test**.

Reminders use the same notifications. A timer in the database (set up by `6-reminders.sql`,
using Supabase's `pg_cron` and `pg_net`) checks every minute and, only when a reminder is due,
calls the notify function, which sends it to the phones set to the person it belongs to.

## Updating the app

Push a change to `main`. The iPhone version updates by itself the next time it opens online.
The Android app shows "A new version is ready"; tap it (or open the APK link again) and install
over the old version. Your lists are kept. Each build has its own version number (shown at the
bottom of ⚙️), so a new APK always installs as an update.

## Working on it locally

```bash
cp .env.example .env   # fill in the two Supabase values
npm install
npx expo start         # scan the QR code with the Expo Go app
```

`npx tsc --noEmit` and `npx eslint .` check the code.

## How it works

- `App.tsx`: the frame: tabs, banners and which screen to show.
- `src/screens/`: Home, Groceries, Wishlist, Reminders, Settings and the first-time Setup.
- `src/addItems.ts`, `src/atStore.ts`: adding groceries and wishes, and "I'm at the store",
  shared by Home and the lists.
- `src/components/`: shared pieces (header, round picture, the Undo message).
- `src/theme.ts`: colours and corner sizes in one place.
- `src/sync.ts`: sign-in, the shared space, live sync and the offline copy.
- `src/groceryEmoji.ts`: picks an emoji for a grocery name (English or Hebrew).
- `src/i18n.ts`: the Hebrew translations, right-to-left layout and the language setting.
  Text is written in English in the code (`t('Add')`) and looked up in the Hebrew list.
- `src/components/EditItem.tsx`: the box for renaming a grocery and setting its amount or note.
- `src/reminders.ts`, `src/screens/Reminders.tsx`, `src/components/ReminderSheet.tsx`: the
  reminders, their times and the calendar. `supabase/6-reminders.sql` keeps them private
  (each person sees only their own, from any phone set to them) and runs the once-a-minute timer.
- `src/updates.ts`: checks GitHub for a newer Android build.
- `public/sw.js`: lets the iPhone home-screen app open without internet, and shows its
  notifications.
- `src/notifications.ts`, `src/push.ts` (Android), `src/push.web.ts` (iPhone): turning
  notifications on and off.
- `supabase/functions/notify`: sends the notifications (Web Push to the iPhone, Firebase to
  Android). GitHub deploys it on every push once `SUPABASE_ACCESS_TOKEN` is set.
- `src/linkInfo.ts`: reads product name, price, currency and picture from a store page.
  The Android app reads the page directly; the web version asks the database to download it
  (`fetch_page` in `2-link-reader.sql`), because browsers block reading other websites.
- `supabase/`: database tables and rules. Only phones that joined can read or change your
  lists (`join_our_list` in `4-no-code.sql` joins every phone that opens the app).

Some big stores (Amazon especially) block automatic reading. Then the item is still saved,
named from the link, and you can type the price yourself. Tap a title to rename it.
