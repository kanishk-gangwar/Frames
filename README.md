# LightCraft Frames

**Android app:** download [`release/Frames.apk`](release/Frames.apk), open it on your phone (Android 10 or newer) and allow the install.

A small Mac and Android app that puts photo info frames around your shots: 36 templates (Hot, Param, Frame, Collage, Cover) plus your own presets.

- **Photos in:** drop files or folders on the window, choose files, or pick from your LightCraft library with your edits applied. The library is only read, through a temporary copy.
- **Change template** flips the same photo to the next template; the arrow beside it goes back. Collages that need more photos than you added are skipped.
- **Info:** camera, lens, exposure, date and credits fill in from the photo. Every field can be retyped, or hidden with its eye button. Title and caption show the template's sample text until you type your own.
- **Presets:** style any template, then *Save as my preset*. They appear under *Mine* and are stored in `~/Library/Application Support/LightCraft Frames/state.json`.
- **Logos:** Info › Change logo lists 39 camera and phone brands, as an icon, a text logo or both. *Match photo* follows the photo's own brand, using its icon if it has one. *My own image* uses your own file instead.
- **Fonts** include Mi Sans (Xiaomi, free to use, may not be modified) and Han Serif (Source Han Serif, SIL Open Font License), both bundled in `web/fonts`.
- **Exports** keep every pixel of the photo and are saved as sRGB JPEGs at the highest quality, carrying the visible info, never GPS. Very large photos (about 50 MP and up) can be scaled down on phones with little memory.

Build: `./build.sh` (needs Xcode's command line tools). Command line:

    "build/LightCraft Frames.app/Contents/MacOS/LightCraft Frames" --render one-line out.jpg location="Mysore Palace" photo.jpg

## Android

`android/` is a thin shell around the same `web/` folder. With a phone connected:

    cd android && ./gradlew installDebug

Release build: `./gradlew assembleRelease`, then copy the APK to `release/Frames.apk`. It is signed with the building Mac's debug key, so it suits testing, not the Play Store.

It opens photos from the picker or the share sheet, and saves to `Pictures/LightCraft Frames`. Each time you open it from its icon or the share sheet it starts without the last photo, and keeps your last template. It has no internet permission. The LightCraft library is Mac only.

`web/marks.js` is generated from the SVGs in `tools/logos` with `python3 tools/marks.py`. They were downloaded from Wikimedia Commons, Simple Icons and VectorSeek; the logos are trademarks of their owners. `web/templates.js` holds the templates, `web/render.js` the drawing helpers, `app/` the Mac shell, `android/` the Android one.
