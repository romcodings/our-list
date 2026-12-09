# Our Lists 💕

A shared app for two:

- **🛒 We ran out of**: type what's finished at home. Several at once works too
  ("milk, eggs, bread"), and each item gets a matching emoji. Tap an item when you buy it; it
  moves to "Bought", and tapping it there adds it back the next time you run out. Typing
  something you've had before suggests it.
- **👩 Her wishlist** and **🧑 His wishlist**: paste a link from any store (or press
  **Paste**) and the name, price and picture fill in by themselves. Prices can be typed or
  corrected by hand, and the list shows the total. **✓ Got it** moves a wish to the
  "🎉 Got it" section.
- **Undo**: removing, clearing or marking a wish as "Got it" shows a short message with **Undo**.
- **Your pictures**: under ⚙️ each of you can pick a photo from your phone to use instead of
  the 👩 / 🧑 emoji. It's cropped to a circle, shrunk to a tiny JPEG and stored in your own
  database, so it shows on both phones.
- **Works offline**: the lists are saved on the phone, so the app opens and shows them with
  no signal (the iPhone version too, once it has been opened online once).
- **Update notice**: when a newer Android build is published, the app shows
  "A new version is ready" with a button to install it.

Both phones see the same lists, live. Android gets an installable app (APK); iPhone uses the
web version added to the home screen, so it opens from its own icon like an app.

Everything used here is free: Supabase (database), GitHub Actions (builds) and GitHub Pages
(web hosting).

## One-time setup

### 1. Database (Supabase)

1. Sign up at [supabase.com](https://supabase.com) and create a new project (free plan).
2. Open **SQL Editor**, paste the whole of [`supabase/1-schema.sql`](supabase/1-schema.sql),
   press **Run**. Do the same with [`supabase/2-link-reader.sql`](supabase/2-link-reader.sql).
3. Go to **Authentication → Sign In / Providers** and turn on both **Allow new users to sign
   up** and **Allow anonymous sign-ins**.
   (Nobody needs an email or password; the join code is what links the two phones.)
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

- **Android:** on the phone, open
  `https://github.com/<you>/<repo>/releases/latest/download/our-lists.apk`
  and install it (allow your browser to install apps when asked).
- **iPhone:** in **Safari**, open `https://<you>.github.io/<repo>/`, tap **Share**, then
  **Add to Home Screen**. Open Our Lists from the new icon *before* joining (home-screen apps
  keep their own storage, separate from Safari).

### 4. Connect the phones

1. On one phone, choose who you are and tap **Start our lists**. A code appears; tap **Share**.
2. On the other phone, choose who you are and enter the code.

The code is always available under ⚙️.

## Updating the app

Push a change to `main`. The iPhone version updates by itself the next time it opens online.
The Android app shows "A new version is ready"; tap it (or open the APK link again) and install
over the old version. Your lists are kept.

## Working on it locally

```bash
cp .env.example .env   # fill in the two Supabase values
npm install
npx expo start         # scan the QR code with the Expo Go app
```

`npx tsc --noEmit` and `npx eslint .` check the code.

## How it works

- `App.tsx`: the frame: tabs, banners and which screen to show.
- `src/screens/`: Groceries, Wishlist, Settings and the first-time Setup.
- `src/components/`: shared pieces (header, round picture, the Undo message).
- `src/theme.ts`: colours and corner sizes in one place.
- `src/sync.ts`: sign-in, the shared space, live sync and the offline copy.
- `src/groceryEmoji.ts`: picks an emoji for a grocery name.
- `src/updates.ts`: checks GitHub for a newer Android build.
- `public/sw.js`: lets the iPhone home-screen app open without internet.
- `src/linkInfo.ts`: reads product name, price, currency and picture from a store page.
  The Android app reads the page directly; the web version asks the database to download it
  (`fetch_page` in `2-link-reader.sql`), because browsers block reading other websites.
- `supabase/`: database tables and rules. Only phones that joined with your code can read or
  change your lists.

Some big stores (Amazon especially) block automatic reading. Then the item is still saved,
named from the link, and you can type the price yourself. Tap a title to rename it.
