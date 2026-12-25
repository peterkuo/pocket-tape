# Rights and asset audit

- Checked date: 2026-12-25
- Author pen name: TaiOne (previously cleared per shared `legal.md`; plain-text credit only, not a brand).
- License: MIT License (`LICENSE`, `Copyright (c) 2026 TaiOne`).

## Assets and code provenance

| Asset / Component | Origin | License / Rights | Notes |
| --- | --- | --- | --- |
| `index.html`, `style.css`, `app.js`, `locales.js` | Original code written for Pocket Tape | MIT (TaiOne) | Inspired by classic Braun industrial design principles; no proprietary logos, brand marks, or copyrighted artwork copied. |
| `icons/app-180.png`, `app-192.png`, `app-512.png` | Generated locally by `tools/icons.mjs` using Node built-in `zlib` | MIT (TaiOne) | Original geometric cassette recorder icon. |
| Speaker grille, cassette SVG, transport icons | Original inline SVG authored in `index.html` | MIT (TaiOne) | Zero third-party icon packs or emoji glyphs. |
| Mechanical key click & demo memo audio | Synthesized locally via Web Audio API / PCM buffer | MIT (TaiOne) | Zero sampled or external audio files. |
| Template runtime (`sw.js`, `site.js`, `download.js`, `versions.js`, `tools/*`) | `webapp-kit` template | MIT (TaiOne) | Self-contained offline static tooling. |
| Analytics | GoatCounter (`https://taione.goatcounter.com/count`) | First-party configured endpoint | Fires only on `https://peterkuo.github.io/pocket-tape/` online page views; fixed path/title only, zero audio/marks/query/private data sent. |

## Privacy & trademark checks

- Product name **Pocket Tape** (`百靈磁帶錄音機`) is a descriptive utility name in the classic industrial aesthetic lineage; the app uses **no Braun logo or trademark** inside UI, icons, metadata, or English product name.
- All voice recordings stay strictly in local browser memory; zero network uploads, zero backend storage.
- External CDN / font / script dependencies: **None**.
