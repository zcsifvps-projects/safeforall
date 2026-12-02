# Getting BEKA through Google Play and the Apple App Store

Checked against Google's and Apple's published policies in November 2026. Policies change, so read the linked
pages again before you submit.

## Before you start

* **Apple Developer Program** (paid). Because BEKA handles sensitive personal and health-related information, Apple expects
  it to be submitted by a legal entity (an organisation), not an individual. Enrol the organisation that will own the app.
* **Google Play Console** developer account. Use an organisation account for the same reason.
* A **privacy policy** at a public web address, linked inside the app and in both store listings. The draft legal pages on
  safe4all.online need a lawyer's review before you publish them.
* A **public account-deletion page** (both stores want a web link as well as the in-app option, which BEKA has).
* A **demo account** (Apple and Google reviewers will ask) and the backend running and reachable during review.

## Build commands

```bash
cd ~/beka/mobile
node patch-app-json.js                     # makes app.json store-ready (safe to run again)
npx eas-cli@latest build -p android --profile production   # produces an .aab for Play (an .apk is not accepted)
npx eas-cli@latest build -p ios --profile production       # asks you to sign in to Apple, then makes an .ipa
npx eas-cli@latest submit -p android   # to the internal testing track first
npx eas-cli@latest submit -p ios       # to TestFlight first
```
Test on real phones through **Play internal testing** and **TestFlight** before any public release.
For an iPhone you can install without TestFlight, register it first with `npx eas-cli device:create` and use the `preview` profile.
Point `extra.apiUrl` in `app.json` at the real server (not a trycloudflare tunnel) before a production build.

## Google Play

| Topic | What BEKA does | What to do |
|---|---|---|
| Target level | Expo SDK 54 targets the current Android level | Keep Expo up to date; Play raises the minimum every year |
| Background location | Shares location **only while a panic alert is active**, as a foreground service, until the person taps "I'm safe" | Fill in the **Permissions declaration form** for background location. Explain it is for personal safety. Record the short demo video Google asks for (press HELP, show the notice, show location sharing, tap I'm safe). The first-run screen is the required in-app disclosure |
| Foreground service (location) | Started by the person pressing HELP | Declare the type `location` in the form, same video |
| Contacts | **Android: no contacts permission is requested.** Contacts are typed in. On iPhone the system chooser is used, which needs no permission | Nothing. This avoids Google's contacts policy |
| Notifications, SMS | Not requested. Alerts to contacts are sent by the server, not from the phone | Nothing |
| Microphone | Optional audio clip, off by default, switched on in Settings | Declare it, and say why |
| Camera, photos | Evidence photos chosen by the person | Declare |
| Data safety form | See the table below | Fill in honestly. Mark data as encrypted in transit |
| Account deletion | In the app: Settings, Delete account | Add the web page address in Play Console |
| Content rating | Sensitive subject matter (abuse) | Answer the questionnaire truthfully |
| Health/safety apps | BEKA is not a medical device | Do not claim diagnosis or treatment. It helps reach responders and services |

**Data safety answers** (collected, linked to the person, not sold, not used for ads):
email, name, phone, precise location (during alerts and reports), photos and audio the person chooses to save, reports and
messages. Shared with: the response team handling the case and the contacts the person chose. Encrypted in transit: yes.
Can the person delete it: yes.

## Apple App Store

| Topic | What BEKA does | What to do |
|---|---|---|
| Privacy policy, nutrition labels | Same data as above | Fill in App Privacy honestly. Not used for tracking, so no tracking prompt is needed |
| Permission texts | Written in plain words in `app.json` for location, camera, photos, microphone, Face ID, contacts | Check they match what the app really does |
| Location for emergencies (guideline 5.1.5) | Clear on-screen notice that location goes to responders and contacts | Mention it in the review notes |
| Account deletion (5.1.1) | In-app deletion | Mention where it is |
| Hidden features (2.3.1) | **Quick exit**, a **decoy screen** and an **app lock** exist to protect people in danger | **Describe them in the review notes** so the reviewer knows they are intentional and how to see them. Never ship them undocumented |
| Sign in | Email and password, plus a demo account | Put the demo login in the review notes |
| Privacy manifest | Added in `app.json` for the system APIs React Native uses | Nothing |
| Encryption export | Only the encryption built into iOS | `ITSAppUsesNonExemptEncryption` is set to false |
| Push notifications | Not used yet | The push background mode is removed so Apple does not ask about it |

### Review notes to paste into App Store Connect

> BEKA helps people at risk of gender-based violence in Zambia send an emergency alert with their location to
> responders and trusted contacts, report incidents and find support services.
> Demo account: (email) / (password). The backend is live for review.
> Intentional safety features: "Quick exit" (top right of Home) immediately switches to a plain decoy screen so someone
> can hide the app if an abuser walks in. App lock (Settings, Safety) asks for a PIN or Face ID. Location is shared only
> when the person holds the HELP button and keeps sharing until they tap "I'm safe". The HELP button needs a 2.5 second
> hold and then a short cancel countdown to prevent accidental alerts.

## Known gaps before the first submission

* Privacy policy and terms need legal review and a public address.
* Push notifications are off until Firebase (Android) and Apple push keys are set up; then re-enable the permission and the iOS background mode.
* Screenshots for each store, an app description, and a support email that is monitored.
