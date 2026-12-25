# Pocket Tape

Live site: https://peterkuo.github.io/pocket-tape/ · Directory: https://peterkuo.github.io/webApps/

A Braun-inspired offline cassette voice memo recorder for phones, tablets, and desktop browsers. Designed as a single-take local memo deck: dual tape reels wind proportionally with area conservation, tactile push keys synthesize mechanical spring clicks via Web Audio, and recordings stay strictly in memory with zero upload.

## Key features

- **Proportional dual tape reels** — Left and right tape packs conserve total tape area and rotate inversely with pack radius (fuller reel turns slower, emptier reel turns faster).
- **Mechanical push-key clicks** — Pure Web Audio synthesized detent thuds and spring snaps (toggleable in **? → Preferences**). No external audio files, no silent keep-alive audio.
- **Timestamp marks (bookmarks)** — Press **MARK** while recording or playing to pin time markers along the tape bar, tap any mark to jump back, remove individual marks, or copy all timestamps.
- **Variable playback speed** — Review recordings at **0.75×**, **1×**, or **1.25×** with pitch preservation enabled.
- **Local WAV / WebM export** — Export a universal 16-bit PCM `.wav` file or the native recorded container (`.webm` / `.m4a` / `.ogg`).
- **Demo tape** — Open **? → Load demo** to test playback, reel winding, speed controls, marks, and WAV export without a microphone.

## Privacy and storage notice

- Audio recordings are held **only in browser memory** and are **never uploaded** or persisted in long-term browser cache. Always download **WAV** or **WebM** before closing the page or starting a new take.
- Only the selected language and lightweight preferences (`keySound`, `speed`) are stored in `localStorage`.
- On the official site, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page views under the fixed path `/pocket-tape/`. It excludes URL parameters, fragments, recordings, marks, and actions. Local previews, offline launches, and downloaded HTML files skip counting.

## Browser limits

- Microphone capture requires **HTTPS** (or `localhost`) and user permission.
- Locking the screen or switching apps on mobile browsers may pause recording.
- `file://` launches may restrict microphone access depending on browser security; the built-in demo memo remains usable completely offline.

## Updates and offline use

Browser tabs check for a new release each time you open or reload the page. An installed app keeps a separate copy; use **? → Check for updates and install** to upgrade it. Both modes can run offline using their last complete copy.

To keep a fixed copy, press `Ctrl+S`, `⌘S`, or use **? → Download offline HTML**. The saved HTML file stays on that version even when online. Download again for newer versions.

For iPhone and iPad, use Safari's Share menu → **Add to Home Screen**. For Android phones and tablets, open Chrome's menu → **Install** or **Add to Home screen**.

Automatic uses the browser's primary language or English if unsupported. Supports 18 languages.

## Version history

Open **? → Version history** while online to open or download earlier fixed releases in isolated tabs.

## Development

Use Node.js 22.15+ or 24+ and Git. Run from the project root:

```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

After release authorization on a clean `main` branch with verified `origin`, publish via `node tools/publish.mjs` (or from `../webapp-kit`: `node tools/publish-app.mjs pocket-tape --publish --queue`).

## Author and license

I write under the pen name TaiOne, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they'll bring Taiwan a little closer to your heart.

[MIT License](LICENSE) · [Handoff](docs/HANDOFF.md)
