# BEKA mobile app (Android + iOS)

One codebase (React Native + Expo, JavaScript) that builds a real Android app (.aab for Google Play, .apk for testing)
and an iOS app (.ipa for the App Store). It talks to the **same backend** as the website: `https://app.safe4all.online/api`.

## What the app does
- Sign up / sign in / password reset / email verification
- **Hold-to-trigger panic button** (2.5 s), silent mode, alert sent with GPS; contacts get an SMS; staff get push + SMS
- **Live location keeps updating with the screen off** (Android foreground service / iOS background location)
- **No signal?** the alert is saved on the phone, a text to your contacts is prepared in the SMS app, and it is re-sent automatically when signal returns
- Report an incident (optionally hiding identity from responders), case list, case status and chat with the response team
- Private evidence vault (camera / gallery); screenshots are blocked on the vault and home screens
- Emergency contacts, find-help directory with tap-to-call
- **Quick exit** → looks like a weather app (press and hold the temperature for 3 s to return)
- In-app **account deletion** (required by Apple and Google)
- **Statement builder:** guided 4-step form that produces a PDF to take to the police (preparation aid, not the official Form 32)
- **App lock:** optional PIN with fingerprint/face unlock; the lock screen always keeps an "I need help now" button
- **Opt-in panic audio:** 20-second clip saved to the evidence vault, only if the person switches it on (off by default)
- Consent is recorded at sign-up (existing accounts are asked once)
- Responders / admins signing in on a phone get live alerts, push notifications, an open-case queue, take-a-case, status updates and chat. Administrators sign in with an emailed code (two-factor)

## One-time setup (your accounts)
1. Create an **Expo account** (free) and run `npm install -g eas-cli && eas login`
2. `cd mobile && npm install && npx expo install --fix` (aligns package versions with your Expo SDK)
3. `eas init` — copy the project id it prints into `app.json` → `extra.eas.projectId`
4. Replace the placeholder images in `assets/` (icon 1024×1024, adaptive-icon, splash)
5. Google Play Console account ($25 one-off) and Apple Developer Program ($99/year) — needed to publish

## Build
```bash
npm run build:apk       # installable test APK (share directly / put on your landing page for testing)
npm run build:android   # .aab for Google Play
npm run build:ios       # .ipa for the App Store (built in Expo's cloud — no Mac needed)
eas submit -p android   # upload to Google Play
eas submit -p ios       # upload to App Store Connect
```
Push notifications on Android also need Firebase: in the Firebase console create a project, add the Android app
`online.safe4all.beka`, and run `eas credentials` → upload the FCM v1 service-account key. iOS push is handled by EAS.

## Store review notes (prepare these)
- **Background location:** both stores ask you to justify it. Wording: "Used only while the user has an active panic alert,
  to let emergency responders and the user's chosen contacts follow their location when the screen is off." Record a short demo video.
- **Privacy policy URL** and the **data-safety / privacy nutrition label** (location, email, phone, photos; no ads, no tracking).
- **Account deletion** is built in (More → Delete account); also provide a web URL if the store asks.
- Because this is a safety app, expect extra review questions. Say clearly that it is a gender-based-violence reporting and emergency app.

## Not done / needs you
- **Never run on a real phone.** The Android and iOS JavaScript bundles compile (checked), but nothing has been tested on a device. Test panic online/offline/screen-locked, push, app lock, audio and PDF export on one Android phone and one iPhone before release.
- **You must build and publish it** (accounts, signing keys, Firebase push key, store listings) — see the steps above.
- Replace the placeholder icon/splash and put real **privacy policy and terms URLs** in the store listings and the consent text.
- Disguised launcher icon is not included (needs a native icon-swapping module and store-policy thought).
- Panic audio records while the app is open; Android/iOS limit microphone use with the screen off.
