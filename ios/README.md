# maps+ for iPhone

A native app around the live site (maps-plus.vercel.app). Changes to the site show up here without a new build; only changes in
this folder need one. The site talks to the phone through `src/lib/native.js`, which does nothing in Safari.

- Location comes from the phone itself, and directions carry on with the screen off or another app open.
- Turn alerts play over your music. The next turn shows on the Lock Screen and in the Dynamic Island.
- `Shared/Route.swift` mirrors `src/lib/geo.js` and the alert timing in `src/App.jsx`. `Tests/drive.json` is a drive worked out by the
  web code (`node ios/Tests/make-drive.mjs`); every build checks that the phone gives the same alerts at the same spots.
- The voice is Kokoro, run on the phone by sherpa-onnx (`App/NaturalVoice.swift`). `ci/get-voice.sh` downloads both. The next few turns are made
  ahead of time; the iPhone's own voice fills in if one isn't ready.
- The watch app (`Watch/`) shows the next turn and buzzes. The iPhone sends each change (`App/WatchLink.swift`). Without the app open, the Live
  Activity does it in the Smart Stack.
- Widgets: search and one-tap directions to your places (`Shared/GoWidgets.swift`, fed by `src/lib/widget.js`).

The look: the site sends what's picked in Customize (`theme.set`, from `src/lib/theme.js`), and `Theme.swift` turns it into the colors, fonts and
corners everything outside the page is drawn with. It copies the numbers in `src/looks.css`, so a change there needs one here too. The file is
the same in all four apps. The fonts in `Fonts/` are open source (`FONT-LICENSES.txt`), renamed so they can't clash with others.

## Getting it on your phone

One time, with an Apple Developer membership:

1. [App Store Connect](https://appstoreconnect.apple.com) → Users and Access → Integrations → App Store Connect API → make a
   **Team key** with the **Admin** role and download the `.p8` file (Apple only lets you download it once).
2. GitHub → this repo → Settings → Secrets and variables → Actions → add:
   - `ASC_KEY_ID`: the key's ID
   - `ASC_ISSUER_ID`: the Issuer ID above the list of keys
   - `ASC_KEY_P8`: everything in the `.p8` file
   - `APPLE_TEAM_ID`: from [your membership page](https://developer.apple.com/account)
3. GitHub → Actions → iPhone app → Run workflow (on `main`). The first run registers `com.eramaekers.mapsplus` and then stops within a minute.
4. App Store Connect → Apps → + → New App: iOS, any unused name, bundle ID `com.eramaekers.mapsplus`, any SKU.
5. Run the workflow again. When it's done, add yourself under TestFlight → Internal Testing and open TestFlight on your phone.

Pushing to `iphone-app` instead makes a practice release build and sends nothing.

After that, any change to `ios/` on `main` builds and uploads by itself. TestFlight builds last 90 days.
