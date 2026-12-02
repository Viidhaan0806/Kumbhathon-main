# Kumbh Sahayak — Mobile (Capacitor wrapper)

This folder wraps the exact same web app from `../frontend` into a real
native Android/iOS project using [Capacitor](https://capacitorjs.com). I
ran this myself before shipping it: `npx cap init`, `npm install
@capacitor/android`, and `npx cap add android` all completed successfully
and produced a working native Android project with the app's actual files
copied into it (`android/app/src/main/assets/public/`).

**What I could not verify from here:** compiling the APK. Building requires
downloading Gradle and the Android SDK from Google's servers, which aren't
reachable from this sandboxed environment (confirmed — the build fails at
the Gradle download step with a 403, not a code problem). You'll need to
build it on your own machine with Android Studio installed, where this
will work normally.

## Android — tested scaffold, build it yourself

1. Install [Android Studio](https://developer.android.com/studio) (includes the SDK).
2. Open `mobile/android/` directly in Android Studio ("Open an existing project").
3. Let it sync Gradle (first time takes a few minutes — this is the step
   that failed here due to network restrictions, but will work fine on
   your machine).
4. Run on an emulator or a plugged-in phone via the Run button, or
   Build → Generate Signed Bundle/APK when you're ready to publish.

Permissions are already declared in `android/app/src/main/AndroidManifest.xml`:
`ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `POST_NOTIFICATIONS`,
`INTERNET`. Android will prompt the user for these at runtime when the
app's toggles are used — no extra plugin needed for the basic
`navigator.geolocation` / Notification API calls already in the frontend
code, since Capacitor's WebView treats the app as a secure context.

## iOS — cannot be scaffolded from this environment at all

`npx cap add ios` requires Xcode and CocoaPods, which only run on macOS —
there's no way to generate or verify this from a Linux sandbox. On your
own Mac, from this `mobile/` folder:

```bash
npm install @capacitor/ios
npx cap add ios
npx cap open ios
```

Before building, add to `ios/App/App/Info.plist` (Capacitor won't add
these for you):

```xml
<key>NSLocationWhenInUseUsageDescription</key>
<string>Kumbh Sahayak uses your location to share it with your group and control room during an SOS.</string>
<key>NSLocationAlwaysAndWhenInUseUsageDescription</key>
<string>Kumbh Sahayak uses your location to share it with your group and control room during an SOS.</string>
```

Without these two keys, iOS will silently kill the app the moment it asks
for location — this is a hard Apple requirement, not optional.

## Before you submit to either store

- **Point the app at your deployed backend.** Right now `API_BASE_URL` in
  `frontend/index.html` is empty (demo mode). Set it to your real deployed
  backend URL (see the main README's step 3) *before* running
  `npx cap sync`, so the compiled app talks to a real, shared server —
  otherwise every install is its own isolated demo with no real group
  sync, which will not pass review as a "safety" app making that claim.
- **Replace the placeholder emergency numbers** (100/108/1800-XXX-XXXX in
  the Safety tab) with real, verified helplines for your deployment
  region. Both Apple and Google review apps that request location/SOS
  permissions more carefully — a fake helpline number is a legitimate
  rejection reason.
- **Real app icons**: the generated `frontend/icons/` PNGs are fine for a
  PWA but Play Store/App Store want specific additional sizes and formats
  (adaptive icons for Android, various @1x/2x/3x for iOS). Android
  Studio's Image Asset tool and Xcode's asset catalog both generate these
  from a single source image — feed them the existing 512×512 icon.
- **Store listing requirements**: privacy policy URL (mandatory if you
  request location — both stores require this), screenshots at required
  sizes, and a content rating questionnaire. None of this is code — it's
  paperwork you'll do in the Play Console / App Store Connect directly.
- **Accounts and cost**: Google Play Console is $25 one-time. Apple
  Developer Program is $99/year and requires a Mac for the Xcode build
  step above.

## Keeping the wrapper in sync with the web app

Any time you change `frontend/index.html`, run this from `mobile/`:

```bash
npx cap sync
```

This re-copies the web files into both native projects and updates any
native plugin config. Do this before every native build.
