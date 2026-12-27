# LightCraft Frames

Photo info frames for your shots, on Android, iPhone and Mac: 57 templates (Popular, Minimal, Frames, Collage, Covers) plus your own presets.

![The template gallery on a phone](docs/templates.png)

## Download

Get both files from the [latest release](https://github.com/kanishk-gangwar/Frames/releases/latest).

- **Android 10 or newer:** open `Frames-Android.apk` on the phone and allow the install. It installs over an older version. From 1.5 on, the app finds and installs new versions itself.
- **iPhone, iOS 17 or newer:** `Frames-iPhone-unsigned.ipa` has no Apple signature, so an iPhone won't open it directly. Sign it with your own Apple ID in a sideloading tool, or [run it from Xcode](#iphone). With a free Apple ID it stops opening after 7 days until you install it again.
- **Mac:** build it with `./build.sh`.

## How it works

1. Pick a template, then choose a photo.
2. Tap **Change template**, or swipe the photo, until you like one.
3. Tap **Edit** to change the text, logo, colours or crop, then **Save**.

## Features

- **Photos in:** choose or share photos on a phone. On the Mac, drop files or folders on the window, choose files, or pick from your LightCraft library with your edits applied. The library is only read, through a temporary copy.
- **Change template** flips the same photo to the next template; swipe the photo on a phone, or use the arrow on the Mac, to go back. Collages that need more photos than you added are skipped.
- **Info:** camera, lens, exposure, date and credits fill in from the photo. Only the fields the current template prints are listed. Each can be retyped, or hidden with its eye button; the rest of the frame then closes up. Each template remembers its own hidden fields. Title and caption show the template's sample text until you type your own.
- **Presets:** style any template, then *Save as my preset*. They appear under *Mine* and on the Mac are stored in `~/Library/Application Support/LightCraft Frames/state.json`.
- **Logos:** *Logo* on a phone, or Info › Change logo on the Mac, lists 39 camera and phone brands, as an icon, a text logo or both. *Match photo* follows the photo's own brand, using its icon if it has one. *My own image* uses your own file instead.
- **Fonts** are bundled in `web/fonts`, so a template uses the same ones on every device: Mi Sans (Xiaomi, free to use, may not be modified), Han Serif (Source Han Serif), Inter, Libre Bodoni, GFS Didot, Libre Baskerville, Gelasio, Jost, Nunito Sans, Marcellus, Courier Prime and JetBrains Mono. All but Mi Sans use the SIL Open Font License.
- **Updates:** the version button on the first screen (bottom left on the Mac) turns amber when a newer release is out. Android downloads and installs it; an iPhone or Mac opens the release page. The app asks GitHub for the latest version each time it starts, and sends nothing about you or your photos.
- **Exports** keep every pixel of the photo and are saved as sRGB JPEGs at the highest quality, carrying the visible info, never GPS. Very large photos (about 50 MP and up) can be scaled down on phones with little memory.

## Mac

Build: `./build.sh` (needs Xcode's command line tools). Command line:

    "build/LightCraft Frames.app/Contents/MacOS/LightCraft Frames" --render one-line out.jpg location="Mysore Palace" photo.jpg

## Android

`android/` is a thin shell around the same `web/` folder. With a phone connected:

    cd android && ./gradlew installDebug

Release build: `./gradlew assembleRelease`, then copy the APK to `release/Frames.apk`. It is signed with the building Mac's debug key, so it suits testing, not the Play Store.

To reach installed apps, a GitHub release needs a tag with a higher version (such as `v1.6`), a higher `versionCode`, and the APK attached as `Frames-Android.apk`. Lines of its notes that start with `-` are shown in the app. Always build on the same Mac: Android refuses an update signed with another key.

It opens photos from the picker or the share sheet, and saves to `Pictures/LightCraft Frames`. Each time you open it from its icon or the share sheet it starts without the last photo, and keeps your last template. It uses the internet only for updates. The LightCraft library is Mac only.

## iPhone

`ios/Frames.xcodeproj` is the same kind of shell for iOS 17 or newer. It opens photos from the picker or the share sheet and saves to Photos. Open it in Xcode, choose your team under *Signing & Capabilities*, connect the iPhone and press Run. With a free Apple ID the app stops opening after 7 days until you run it again.

## Layout

Templates place text with `stack`, `sides` and `spread` in `web/templates.js` rather than fixed positions, so hidden details leave no gap. The app icons are drawn by `swift tools/icon.swift`.

`web/marks.js` is generated from the SVGs in `tools/logos` with `python3 tools/marks.py`. They were downloaded from Wikimedia Commons, Simple Icons and VectorSeek; the logos are trademarks of their owners. `web/templates.js` holds the templates, `web/render.js` the drawing helpers, `app/` the Mac shell, `android/` and `ios/` the phone ones.
