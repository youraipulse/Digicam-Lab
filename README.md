# Digicam Lab

A free Y2K digicam filter. Make any photo look like it came from a 2003 point-and-shoot: flash, noise,
JPEG crunch and a date stamp, all in your browser.

**Open it: [digicam-lab.vercel.app](https://digicam-lab.vercel.app)**

![Demo: comparing before and after, switching looks, then tuning the flash, the JPEG quality and the date stamp](docs/images/demo.gif)

Digicam Lab gives a photo the look of an early-2000s compact digital camera: a low-resolution sensor,
harsh direct flash, blown highlights, oversharpened edges, chroma noise, JPEG blockiness, purple
fringing, a vignette and the orange date stamp in the corner. It runs entirely in your browser.
Photos are processed on your device and never uploaded. There is no account, no server, no tracking,
and the page makes no network requests after it loads.

Made by AI Pulse.

![The built-in sample photo: original on the left, Point-and-Shoot look on the right](docs/images/before-after.jpg)

## How it works

1. **Drop** a photo anywhere on the page, pick files, or paste one. Up to 30 at once.
2. **Pick a look** on the LOOK page of the menu, then fine-tune it on the other pages.
3. **Export** the photo, or the whole batch as a ZIP, from the EXPORT page.

![The app: the photo with its on-screen info on the left, the settings menu on the right](docs/images/app.jpg)

## Features

- **Real-time preview** on the GPU (WebGL2). Only the stages after the slider you move are recomputed.
- **A real JPEG round trip.** The image is encoded with the browser's own JPEG encoder at the chosen
  quality and at the low sensor resolution, then decoded and upscaled. The 8x8 blocks and colour
  banding are genuine.
- **Sensor:** 0.3, 1, 2, 3 or 5 megapixels; output at sensor size, original size or a maximum long side;
  aspect crop (original, 4:3, 3:2, 1:1, 16:9) with a draggable crop position.
- **Colour:** contrast, black crush, highlight clip, white balance (temperature and tint), saturation, shadow tint.
- **Flash:** strength, hotspot size, falloff, corner darkening and an optional harsh shadow behind the subject.
- **Bloom, lens and noise:** highlight glow, vignette, soft corners, chromatic aberration, purple fringing,
  luminance and chroma noise (stronger in the shadows), hot pixels. The noise uses a seed, so results are reproducible.
- **Sharpening** with the visible halos of in-camera sharpening.
- **Date stamp:** seven-segment or pixel digits with a faint glow; date, date and time, or custom text;
  four formats (`YY MM DD`, `MM DD YYYY`, `DD.MM.YYYY`, `'YY MM DD`), five colours, four corners,
  size, glow, opacity and softness. It defaults to today's date. A button picks a random date between 2001 and 2008.
- **Hold to compare** (the button above the photo or `Space`) shows the original, and an optional before/after split.
- **Randomize** within a pleasant range, and reset per section or everything.
- **Save and load settings** as a small JSON file. Files are validated and unknown keys are ignored.
- **Copy to clipboard** as PNG where the browser allows it.
- **No metadata in exports.** Every image is re-encoded through a canvas, so no EXIF, GPS or camera data
  from the original survives. Nothing fake is added either.

## Looks

Eight looks, each of which sets every look control:

| | | | |
| --- | --- | --- | --- |
| ![Point-and-Shoot](docs/images/look-point-and-shoot.jpg) | ![Night Flash](docs/images/look-night-flash.jpg) | ![Sunny Overexposed](docs/images/look-sunny-overexposed.jpg) | ![Cheap Phone Cam](docs/images/look-cheap-phone-cam.jpg) |
| **Point-and-Shoot** (default) | **Night Flash** | **Sunny Overexposed** | **Cheap Phone Cam** |
| ![Cold Fluorescent](docs/images/look-cold-fluorescent.jpg) | ![Beach Day](docs/images/look-beach-day.jpg) | ![Party Flash](docs/images/look-party-flash.jpg) | ![Faded Print](docs/images/look-faded-print.jpg) |
| **Cold Fluorescent** | **Beach Day** | **Party Flash** | **Faded Print** |

Looks set the image character (sensor size, colour, flash, bloom, lens, noise, sharpening and JPEG
quality). Framing, the date stamp and export settings stay as you set them.

## The interface

The whole tool is styled after the menu screens of an early-2000s compact camera: dark blue pages,
a pixel font and an orange highlight on the active row.

- **Settings menu.** Tabs on the left (LOOK, PHOTO, SENSOR, COLOUR, FLASH, BLOOM, LENS, NOISE, SHARP,
  JPEG, DATE, EXPORT, SETUP) and the settings of that page on the right. Every section has its own
  reset button. On phones the tabs become a scrolling row above the page.
- **On-screen info** over the photo, like a camera LCD: the look name, the output size, the photo
  counter and the zoom. It can be set to full, minimal or off on the SETUP page, together with a
  rule-of-thirds grid.
- **Filmstrip** of the batch below the photo.

The on-screen info and the grid never appear in exported images. Only the date stamp does, if it is switched on.

| Settings menu | On a phone |
| --- | --- |
| <img src="docs/images/menu.png" width="300" alt="The settings menu on the FLASH page"> | <img src="docs/images/mobile.jpg" width="300" alt="The app on a phone: the photo on top, the menu tabs in a row below"> |

## Batch mode

Drop up to 30 photos. They appear in a filmstrip below the photo. The current look applies to
all of them; each photo can have its own stamp date. Export the batch as a ZIP: the files are named
`digicam-001.jpg`, `digicam-002.jpg`, ... in batch order, optionally with the original name as a suffix.
Photos are processed one at a time with progress and a Cancel button, and memory is released after each one.

Single exports are named `digicam-<original-name>-<timestamp>.jpg` (or `.png`).

## Keyboard

| Key | Action |
| --- | --- |
| `Space` (hold) | Show the original |
| `Ctrl`/`Cmd` + `S` | Export the current photo |
| `R` | Randomize the look |
| `Left` / `Right` | Previous / next photo |
| `Up` / `Down` on the menu tabs | Switch the menu page (`Home` / `End` jump to the first or last) |

Every control is a real button or input with an accessible name and visible focus. The menu follows
the ARIA tabs pattern, the looks are a radio group that works with arrow keys, and a "Skip to settings"
link is the first item for keyboard and screen reader users.

## Quick start

Requires Node.js 18 or newer.

```bash
npm install
npm run dev
```

Then open the address Vite prints.

## Build

```bash
npm run build              # static site in dist/
npm run preview            # serve dist/ locally
npm run build:standalone   # one self-contained file: dist-standalone/index.html
```

The standalone file has the scripts, styles and fonts inlined. It opens by double-click from disk with
no server and no internet connection.

The site is ready for static hosting such as Vercel. `vercel.json` sets strict security headers and a
content security policy that blocks requests to other hosts.

The page carries a canonical URL, Open Graph and Twitter card tags with a link-preview image,
structured data (`WebApplication` and `FAQPage`), `robots.txt`, `sitemap.xml`, a web app manifest
and an `llms.txt` summary for AI assistants. The first-screen fonts and the sample photo are preloaded.
If you host it under another address, replace `https://digicam-lab.vercel.app/` in `index.html` and `public/`.

## Tests

```bash
npm test             # unit tests (Vitest)
npm run test:smoke   # end-to-end tests in Chrome (Playwright)
npm run screenshots  # regenerate docs/images from the built-in sample photo
npm run demo         # record docs/images/demo.gif (needs ffmpeg)
npm run brand        # render the link-preview image and icons in public/
```

The smoke tests use the locally installed Chrome. They check the sample photo, every look and its
thumbnail, the stage cache, the JPEG quality, drop/pick/paste, all eight EXIF orientations, single,
ZIP and 30-photo batch export with cancel, the absence of EXIF in exports, settings files, hold to
compare, the date stamp, the settings menu and its keyboard operation, view controls and shortcuts,
360 px and 1920 px layouts, the absence of outside network requests and the standalone build opened from disk.

## Known limits

- It is an approximation of the era's look built from image filters, not an emulation of any real
  camera or sensor.
- The JPEG artefacts come from the browser's own JPEG encoder, so they differ slightly between browsers.
- The flash effect is a post-process on a normal photo. It cannot truly relight a scene, so it works
  best on photos that already have fairly even light.
- HEIC/HEIF photos open only where the browser can decode them (for example Safari); elsewhere you
  get a message asking you to convert them. RAW files are not supported.
- Photos are capped at 6000 px on the long side. Larger ones are scaled down when loaded, with a note.
- The live preview works on a reduced copy (about 1200 px, or the sensor size if larger); exports are
  processed at full size. Huge batches can be slow on weak devices.
- Exports carry no EXIF data, so the original capture date and camera details are not kept.

## Privacy

Photos are processed locally with WebGL2 and Canvas and are never uploaded. There are no cookies,
analytics or tracking. The only data stored on your device are display preferences (on-screen info and grid).

## Licence

MIT, (c) 2026 AI Pulse. See [LICENSE](LICENSE).

The bundled fonts (DSEG7 Classic and VT323) are under the SIL Open Font License 1.1,
and the ZIP library fflate is under the MIT licence. See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Credits

- Seven-segment digits: DSEG by keshikan.
- Pixel font: VT323 by The VT323 Project Authors.
- ZIP: fflate by Arjun Barrett.
- The sample photo and the fallback sample scene are original work made for this project.
