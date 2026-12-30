# AGENTS.md

Persistent context for AI agents working on this repository.

## Keeping this file small

This file is injected into every conversation, so every line is a token cost. It is a brief of rules: critical facts, invariants and gotchas only.

- Add the rule, invariant or gotcha in one or two lines.
- Do **not** add the rationale, measurements, history, rejected alternatives or UX justification behind a decision.
- If a fact would not change what you write or prevent a bug, it does not belong here.
- Keep entries terse; prefer a constraint over an explanation.

## Project

Muaps (**M**aps **U**sually **A**re **P**aper **S**heets — and these are maps with **u** in them) is a serverless, offline-first PWA built with Svelte 5 (runes mode) + Vite 5 for georeferencing map photos and viewing GPS position offline.
No backend: all data (map images, reference points) lives in IndexedDB in the browser.

## Commands

```bash
npm install          # Install dependencies
npm run dev          # Start Vite dev server (HTTPS, host: true - see Build Notes)
npm run build        # Production build to dist/
npm run preview      # Preview production build
npm test             # vitest run (jsdom; DOM-free files opt into node)
npm run test:watch   # vitest watch mode
npm run test:coverage # vitest run --coverage (per-file thresholds)
npm run mark         # Regenerate src/lib/brand-mark.svg
npm run icons        # Regenerate favicon/app icons in public/ from the brand mark
npm run social       # Regenerate docs/github-social-preview.png
npm run fonts        # Re-vendor webfonts into src/assets/fonts/ and src/styles/fonts.css
```

CI (.github/workflows/test.yml): Node 22, `npm ci`, `npm run build`, `npm run test:coverage`.

## Project Structure

```
src/
├── App.svelte                  # Main app + hash routing
├── MapList.svelte              # Landing page: classified sections + sort
├── MapViewer.svelte            # Full-screen viewer with gestures
├── About.svelte                # `#about`: privacy, safety, copyright, licence
├── components/
│   ├── GuideOverlay.svelte     # Guide modal
│   ├── UserPositionMarker.svelte
│   ├── PdfPagePicker.svelte
│   ├── PdfPagePreview.svelte
│   ├── MapNameDialog.svelte
│   ├── CropRotateDialog.svelte  # Import crop/rotate editor
│   ├── PointSheet.svelte       # Add/edit point sheet
│   ├── PointMoveBar.svelte
│   ├── InstallPrompt.svelte
│   ├── ExportDialog.svelte
│   ├── FeedbackPage.svelte
│   └── __tests__/
├── lib/                        # Pure, testable logic (see below)
├── assets/fonts/               # Vendored woff2 + OFL licences
├── styles/
└── main.js                     # Entry + service-worker registration
tests/setup.js                  # Global test setup (all mocks)
public/
├── sw.js                       # Service worker
├── manifest.json               # PWA manifest
├── screenshots/                # Install-UI screenshots
└── robots.txt
.github/workflows/              # test.yml, deploy.yml, tag-release.yml
```

`src/lib/`: `db.js`, `transforms.js` (georeferencing), `viewport.js`, `draw.js`, `grid.js`, `mapMatch.js`, `mapName.js`, `cropImage.js`, `coordinates.js`, `geolocation.js`, `pdf.js`, `mapArchive.js`, `libraryArchive.js`, `fileLaunch.js`, `shareTarget.js`, `saveFile.js`, `pageTitle.js`, `install.js`, `flagMark.js`, `demo.js`, `feedback.js`, `overlayColor.js`, `mapMode.js`, `theme.js`, `grounding.js`, `accuracy.js`, `brand-mark.svg`.
`README.md` is reader-facing; `SETUP.md` covers deployment/icons/fonts. Do not copy architecture, versioning or coverage detail into `README.md`.

## Testing

- `npm test` / `npm run test:coverage`; test glob `src/**/*.test.js`.
- jsdom is the default. Tests that touch no DOM global start with `// @vitest-environment node` (all pure `src/lib` tests and `src/sw.test.js`). If a test starts using `document`/`window`/canvas, drop the docblock.
- `tests/setup.js` stubs: recorded canvas (`globalThis.__canvasTestUtil.getCtxCalls()`), `FakeImage`, geolocation (`__geolocationTestUtil`), `fake-indexeddb/auto`, `URL.createObjectURL`; `confirm`/`alert` auto-mocked. Component tests mock `src/lib/db.js`.
- `MapViewer.test.js`: never `sleep()`. Use `settle()`; `stubReducedMotion()` for final-transform assertions; poll for mid-transition states.
- Per-file line thresholds live in `vitest.config.js`; raise when coverage improves, never lower. Excluded from coverage: `src/main.js`, `public/sw.js`, `svelte.config.js` (keep `/* v8 ignore */` in sync). Do not copy the numbers into prose.
- `src/sw.test.js` evaluates the real `public/sw.js` in a fake worker scope; keep it in step with `sw.js`.

## Core invariants

### Data model and coordinates
- Reference points are fractions, not pixels: `u = x / D`, `v = y / D` with `D = imageDivisor(w, h) = max(w, h)`, stored y-down. Exact image rect: `[0, W/D] x [0, H/D]`.
- Fitting uses one canonical y-up frame `(x, y) = (u, -v)`: a correct map has a **positive** determinant; `transformIsMirrored` means a likely misplaced point. Never fit raw y-down `(u, v)`. Test fixtures should include y-down (latitude decreases as `v` increases).
- View transform: `{ scale, translateX, translateY, rotation }`.
- Geo transform (`calculateTransform`): `{ m, type, lon0, lat0 }`; `m` row-major 3x3 maps canonical fractions to local east/north metres about `(lon0, lat0)`; `type` is `'similarity' | 'affine'`; `m[6]`/`m[7]` are 0.
- `createGeoreference(points)` is the single interface consumers hold: `{ type, lon0, lat0, uvToGeo(u,v), geoToUV(lon,lat), extentTransform, layout, isFolded(), isNearCollinear() }`. Module-level `uvToGeo`/`geoToUV`/`geoDistanceToUV` accept either shape.
- Model ladder is a pure function of point count: **2 → similarity, 3 → affine, 4+ → affine MLS**.
- Fit in the local metric plane, never raw degrees.
- Map records carry `imageWidth`/`imageHeight`; old rows are backfilled at boot by `backfillImageDimensions` (idempotent, retries failed decodes).
- Longitude is cyclic: `wrapLongitude` folds to `[-180, 180)`, `planeOrigin` averages wrapped offsets. Never average raw `lon`.
- Fitters throw `'Reference points must have finite coordinates'` on non-finite input (`assertFinitePoints`).

### Georeferencing
- **MLS (4+)**: affine Moving Least Squares ground → image; weights `1 / (sigma_i + d_i)^2` (`sigma_i` = accuracy in metres; `sigma = 0` interpolates exactly, `sigma > 0` is deliberately softened). `geoToUV` is direct; `uvToGeo` Newton-iterates from the `extentTransform` seed. A singular configuration falls back to `extentTransform`.
- **MLS extent**: least-squares affine fit of the control points (similarity fallback when near-collinear); image corners project through it, not through the MLS or the convex hull.
- **Fold detector**: finite-difference Jacobian determinant on a 48x48 grid over the padded control-point AABB, computed once per fit. Any `det <= 0` means folded; it generalises `transformIsMirrored`.
- **Near-collinear layout**: minor/major variance ratio below 1% in either plane, or ground margin below 3σ when all accuracies are known. Needs 3+ points. Prefer this warning over the fold warning; show both only in points view.
- Future least-squares fits use QR/SVD, never normal equations. Do not add a matrix dependency.

### Rendering
- Reference flags are drawn in screen space (constant size, upright, foot on the point); the accuracy ring is drawn in image space as a real ground distance. Hit-test the flag using `FLAG_HIT` as well as the foot radius.
- Graticule: one base grid per georeference at `{1,2,5}x10^k`; display level picked from `transform.scale`. Lines are Catmull-Rom Béziers with `DEFAULT_SAMPLES` (32). Labels sit outside the image, white on black, counter-rotated.
- User marker: screen-space constant radius. Cancel the map scale with `scaleAbout` (one `ctx.transform`), never `translate/scale/translate` (the extra `translate` calls also perturb `MapViewer.test.js`'s `viewOffset()` heuristic). Draw the accuracy ring before cancellation. Off-map, draw an arrow at the ray's crossing of the image border (`projectToImageBorder`); Center on me aims at that border point.
- The flag glyph is based on barbuz's "b" flipped; its source geometry is `flagMark.js` (`POINT_FLAG`, `FLAG_HIT`). Do not redraw it ad hoc.
- Everything drawn on the image uses the map's `overlayColor` (additive field, optional in archives, no `DB_VERSION` bump), not the theme; details on it stay white. `DEFAULT_OVERLAY_COLOR` is `#1d4ed8`; normalise to `#rgb`/`#rrggbb` at every boundary. The picker is one hue slider whose stops keep white details at ≥4.5:1; preview updates live, Cancel/Escape/backdrop restore, Save persists via `db.setMapOverlayColor`. Use `overlayColorWithAlpha` for translucent rings/lines.
- Canvas overlays do not follow the day/night theme; chrome does (`data-theme`, face classes `face--leo`/`face--barbuz`, `localStorage['muaps:theme']`, inline resolver in `index.html`).
- Fonts are vendored and same-origin (`npm run fonts`); do not substitute files or change the Google request (it names Fraunces' custom axes). Nothing sets `font-variation-settings`. The SIL OFL licences sit beside the files and `NOTICE` records that they are not MIT.
- Generated assets are not hand-edited: `npm run mark` → `src/lib/brand-mark.svg`; `npm run icons` → favicon/app icons; `npm run social` → social card. `SHEET.h` in `scripts/gen-mark.mjs` is the sheet-height knob.

### Viewer and points
- Input is click-driven on mouse and touch: points mode adds/edits on tap; view mode only pans/zooms. No long-press path.
- Never call `e.preventDefault()` in `handleTouchStart`/`handleTouchMove` (Svelte 5 delegates them as passive). A mouse drag emits a trailing `click`, suppressed by `mouseDragged` past 5 px.
- Double-tap zoom is view-only, detected on `touchend`, animated through `animateView` (220 ms, geometric scale), clamped to `MIN_SCALE`/`MAX_SCALE`. `prefers-reduced-motion` applies in one step. Cancel animations before a new gesture. Two-finger gestures anchor on `touchStartCenter` captured at `touchstart`. There is no `dblclick` handler.
- Points mode is not persisted: open with `defaultPointsMode` (points mode when there is no valid georeference). The demo renders the button disabled and active.
- One GPS watch per viewer session (`createPositionWatch`, `maximumAge: 1000`); `UserPositionMarker` is presentational; `geolocation.js` stays a thin wrapper (no watchdog, no stale detection).
- `PointSheet` is the one add/edit sheet, driven by `activePoint` (`{ mode, id?, index, u, v, lon, lat, accuracy }`). Add's primary is **I'm here**; edit's primary is **Move on image**. Delete asks no confirmation and offers **Undo** via `db.restoreReferencePoint` (spread the Svelte proxy before writing). Add mode shows a dashed overlay-colour flag with the prospective number.
- Adds go through `addPointAt`; edits through `commitPointEdit`, which validates the candidate set through `createGeoreference` and writes with `db.updateReferencePoint`. A move skips validation when the set is already invalid. Move taps round to the image pixel grid (`Math.round(x)/divisor`). Validation errors show inline, never as alerts.
- **Grounding panel** (`GroundingPanel.svelte`, `GroundingMap.svelte`): photo tap writes `u`/`v`, map tap writes `lon`/`lat`; never derive `u`/`v` from the current fit (the prediction is only a dashed guide). MapLibre and its CSS are dynamic imports; the MapLibre container must be an inner div inside an absolutely positioned wrapper. The footprint, reset, locate and offline-tile states are part of the panel; save closes it, save-and-next clears the draft.
- Coordinate entry (`parseCoordinatePair`): decimal/DM/DMS, N/S/E/W, signs, comma/semicolon/space separators; unlabelled pairs are latitude first; reject ambiguous input and out-of-range components; store full doubles. `formatCoordinateExamples` builds the placeholder.
- Viewer menu: Grid, Report a bug, Rename, Color, Export map, Exit. Center on me is a separate bottom-right button, disabled until a fix and georeference exist. Hints follow the primary pointer (`(pointer: coarse)` → "tap").

### Import / export / sharing
- A map file is a ZIP (fflate) of `map.json` (metadata + points) and the original image; `.muap` stays an import alias. The shared file is an outer ZIP named `<name>.muap.zip` whose only entry is the `.muap`; `readMapArchive`/`readLibraryArchive` unwrap one level, so choosing the ZIP imports it. **Never store the fitted transform.** Writer deflates `map.json` and stores the image; reader accepts STORE and DEFLATE, rejects unsupported methods and oversized totals before inflating, then verifies name (no traversal), size and CRC-32.
- Library archive is a ZIP of one `.muap` per map plus `library.json` (`format: 'muaps-library'`); `readLibraryArchive` returns `null` when there is no manifest. Entry names are made unique; import is per-map best-effort; `maxEntries` allows one per map and the 256 MB uncompressed bound still applies.
- Import regenerates the thumbnail; `db.importMap` stores map + points in one transaction. A single map opens in the viewer; a library or multi-file selection stays on the list. A newer `formatVersion` imports best-effort with a warning.
- PDFs are rasterised at import (`renderPdfPageToBlob`), then follow the image path. PDF.js is a dynamic import; resolve the worker with `new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url)`; cap at `MAX_RENDER_DIMENSION` (3000 px). Multi-page PDFs use `PdfPagePicker`; imports run sequentially. `PdfReaderUnavailableError` gets the "needs a connection" message.
- `PdfPagePreview` owns rasterising: `renderPdfPageToCanvas` returns the render task; `PREVIEW_DIMENSION` is 1400 px; one `$effect` with a 120 ms debounce; a fresh `<canvas>` per render; one `.pdf-preview-stage` root; canvas host uses `display: contents`; props are `{ doc, page }` only.
- `saveFile.js` is the shared share-sheet-or-download step; `AbortError` is a no-op. `buildMapArchive` returns `application/x-muap`; `buildShareArchive` wraps it in the `.muap.zip` that is actually shared (a ZIP whose only entry is the `.muap`), because WhatsApp and other messaging apps only deliver a fixed extension list and may offer only to unzip. `suggestedShareName` supplies the name. Chrome still downloads rather than shares, so the download path and `ExportDialog` (copy message) must work.
- `isMuapsFile` matches `.muap`, or muap/ZIP/octet-stream/empty MIME plus `PK\x03\x04`; a `.muap.zip` is a one-entry envelope that the readers unwrap. `NotMuapsError` only for no ZIP structure or no `map.json`; a damaged real archive keeps the generic error.
- Share target: `share_target` in the manifest (`POST`, `multipart/form-data`, `files`) plus the `POST` branch in `public/sw.js`, which stashes files in the `muaps-share-target` cache and `303`s to `/?share-target=1`; `shareTarget.js` consumes and deletes them and sweeps entries older than an hour. The cache name and key shape are duplicated between worker and module — keep them in sync, and keep the cache in `CURRENT_CACHES`.
- File Handling is desktop Chromium only: `file_handlers` in the manifest + `fileLaunch.js` (`launchQueue`); it is a no-op elsewhere.
- Received-file prompt: `#add-muap` routes `MapList` with `addMapIntent` and shows a prompt with its own hidden input (`accept=".muap,.zip"`); a route cannot open a file dialog (no user activation). `dismissAddMapPrompt` is the only hider (it also clears the route with `history.replaceState`); a failed import leaves it up.
- **Add Map** opens one `<input accept="image/*,application/pdf,.muap,.zip">` directly, with no `capture` and no in-app pre-menu. Do not add a second chooser.
- Map names: `deriveMapName` produces the default from the filename (camera codes, dates, screenshots, PDF page suffixes, `Map · <date>` fallback). Each image/PDF import opens `MapNameDialog` with a preview and an optional **Edit image** button; Cancel skips that file (the rest of a batch still imports). `.muap` imports keep the archive name. Rename uses `db.renameMap`; `name` is already indexed, so no `DB_VERSION` bump.
- Crop/rotate on import (`cropImage.js`, `CropRotateDialog.svelte`): bakes a new image blob before the map exists, so nothing downstream stores crop/rotation. Offered only for image/PDF imports; `.muap` and library imports skip it. JPEG re-encodes as JPEG (0.92), everything else PNG; long edge capped at 3000 px. Rotating resets the crop to the full image.
- Map cards and the "Distance" sort use the same measure: `mapCenterDistanceMeters`, the ground distance to the centre of the footprint bounds. Never use a bounding-box-clamped distance for the badge.

### Offline / service worker
- Two caches: `muaps-shell-<version>-<buildId>` (versioned per deploy, purged on activate) and `muaps-assets` (unversioned, content-hashed only). Keep the `!CURRENT_CACHES.includes(name)` guard so the asset and share-target caches survive.
- `serveShell` never touches the network while a shell exists; it matches with `ignoreSearch` and falls back to `index.html`. Routing is hash-based. `SHELL_PATHS` also matches `ignoreSearch` because the build stamps `?v=` onto fixed-URL files.
- `muaps:service-worker-versioning` injects `BUNDLE_ASSETS` (entry JS/CSS + latin font assets) and `PREWARM_ASSETS` (PDF reader + worker) into `public/sw.js`. `install` awaits prewarm; `prewarm()` never rejects, and every navigation retries it. MapLibre is not prewarmed.
- Vendor libraries (PDF.js, MapLibre) must stay dynamic imports so their content-hashed chunks survive releases. `REPLACED_ASSET_PATTERNS` prunes only what a deploy or PDF.js upgrade replaces.
- `PRECACHED_FONT_SUBSETS` is `latin`; other scripts cache at runtime. Fonts are imported from `src/main.js` via `src/styles/fonts.css` and keep `font-display: swap`.
- Icons, favicon and manifest keep fixed URLs; `muaps:public-asset-versioning` stamps `?v=<app version>` so releases bust caches, and `sw.js` serves those from the versioned shell cache. `npm run icons` generates them; never hand-edit. Declare `any` and `maskable` icons separately; `apple-touch-icon.png` is for iOS.
- User data lives in IndexedDB and survives updates. There is deliberately no `sitemap.xml` (one root URL, hash routes); `robots.txt` stays and `<link rel="canonical">` in `index.html` identifies `?debug`/`?share-target`/`?v=` as the same document.

### Feedback / demo / about
- Feedback is a hash route `#feedback` rendered as a fixed overlay above the mounted app; closing returns to the last non-feedback hash without resetting view state. The diagnostic log is held in memory (`attachFeedbackLog`), not `localStorage`, and includes coordinates. The page shows the log in full and lets the reader drop it. Delivery is Web3Forms (public access key), a `website` honeypot, and a `mailto:` fallback capped at 1800 characters (drops the log and says so). `clipLog` keeps head/tail past 256 KB. The map list sends a different `formatLibraryLog`; `?debug` opens the debug modal; the guide's note link is `#feedback/note`.
- The introduction demo (`#demo`) is drawing-only and in memory: no map record, no reference points read or written. The first fix anchors `createDemoKnownPoint`; the ring tap snaps the pending point, and **I'm here** fits a similarity via `applyDemoFit`. Menu actions that need a saved map (Rename, Export) are gated; Color/Grid stay in memory. Exit/Add a real map/Quit clear the hash.
- `About.svelte` (`#about`) is a route, not a modal; back is `#/` because Svelte rejects a bare `#` href and it does not fire `hashchange`. Its statements must stay true: it names every network request (same-origin version check and font subsets; MapLibre renderer + OSM tiles; Web3Forms bug report), says a `.muap.zip` contains the image (photocopier test), and says the app is not a substitute for official navigation.
- `GuideOverlay.svelte` is a modal, not a route; the landing page's fixed **?** opens it with a `showTutorial` link to `#demo`.
- Per-route titles come from `src/lib/pageTitle.js`. The viewer keeps the app title.

### Landing page
- Three sections (maps-here / incomplete / other) in `mapMatch.js`: `buildMapSummaries` does fit/invert/bounds once; `classifyMaps` applies the precomputed inverse per fix. Containment is a Tier-1 metric AABB of projected corners, then the exact `[0, W/D] x [0, H/D]` check.
- `MapList` recomputes only after a fix moves at least `MOVEMENT_THRESHOLD_M` (5 m) and skips while hidden.
- Sort keys are distance/size/lastModified/name with per-section defaults and per-key natural directions; changing the key resets the direction to that key's default; `availableSortKeys` disables unsupported keys (Incomplete has no size/distance).
- The position watch starts only once the library has at least one map (so an empty first visit does not prompt) and stops when the last map is deleted. A denied permission (code 1) shows "Location unavailable."; timeouts keep waiting.
- The empty-state hint is a button that opens the same picker as **Add a map**; the footer holds about/tip, **report a bug** and (when maps exist) **export all maps**. The GitHub link lives only on the about page.

### Mobile, install and storage
- Support target: iOS Safari 15+, Chrome Android 80+, Firefox for Android (its GPS caveats are in `README.md`).
- `#app`/`.container` use `100dvh` with a `100vh` fallback; `index.html` omits `maximum-scale`/`user-scalable=no`; the canvas sets `touch-action: none`; modal/viewer backdrops set `overscroll-behavior`; keep the legacy `apple-mobile-web-app-*` tags and the manifest's `id`/`scope`/`start_url`.
- `main.js` calls `initInstallPrompt()` before mount. Chromium shows **Install** when `beforeinstallprompt` fired; iOS Safari (including iPadOS `MacIntel`) shows instructions; dismissal lives in `localStorage['muaps:install-dismissed']` and collapses to an icon; nothing renders when standalone or unsupported. Installing is a prerequisite for the Android share target and desktop File Handling.
- Surface storage failures specifically (`SecurityError`/`InvalidStateError` on load, `QuotaExceededError`/`NS_ERROR_DOM_QUOTA_REACHED` on import) and call `navigator.storage.persist()` after a successful import.
- Modal backdrops use `role="dialog"`, `tabindex="-1"`, backdrop-click and Escape dismissal; keep the `MapNameDialog`/`PdfPagePicker` handlers if restructured.

## Versioning

Three independent identifiers — do not conflate them:

- **App version**: CalVer `YYYY.M.PATCH` in `package.json`. A user-facing PR bumps it **exactly once, in that PR**, in a single commit (amend). Internal-only changes (tests, docs, CI, pure refactors) do not bump. Pick the next free patch when ready to merge. Keep `package-lock.json` in sync (`npm install --package-lock-only`). `__APP_VERSION__` is set in **both** `vite.config.js` and `vitest.config.js`. Tagging is automated by `.github/workflows/tag-release.yml`; never tag by hand. The counter counts releases, so one bump per PR.
- **Build id**: commit SHA (`GITHUB_SHA`) injected into `public/sw.js`; never hand-edit. Local builds use a timestamp.
- **`DB_VERSION`** (`src/lib/db.js`): IndexedDB schema only; bump only with an `onupgradeneeded` migration.

`src/main.js` registers the worker on every load; `updateViaCache: 'none'` is a guard for future imports (the worker script is already fetched `no-cache`). A deploy lands on the next navigation via the browser's own update check.

## Build / Deployment Notes

- `vite.config.js`: `base: '/'` (custom domain `muaps.app` root); HTTPS dev certs `localhost-key.pem`/`localhost-cert.pem`; `host: true` for LAN. Changing `base` means updating the manifest, `sw.js` paths, workflow and `og:`/canonical URLs together.
- `deploy.yml` deploys `dist/` to GitHub Pages on pushes to `main`; use feature branches.
- Workflows use `ubuntu-latest` and Node 24 action majors (checkout v7, setup-node v7, configure-pages v6, upload-pages-artifact v5, deploy-pages v5).

## Gotchas

- **Svelte 5 components are functions**: mount with `mount(App, { target })`, never `new App({ target })` (throws `effect_orphan`). `src/main.test.js` guards this; component tests use testing-library `mount()` and will not catch a broken `main.js`.
- `$effect` is only for syncing to ongoing reactive change; `onMount` for once-only work. No `$effect` may read nothing reactive. Reads after `await` are untracked, so read dependencies before the IIFE. `MapViewer`'s tracked effect keys on `const id = mapId` and starts/stops the single position watch.
- Keep the `await` in `MapViewer`'s load-then-canvas path: dropping it sets `image.src = null`, `drawImage` throws `InvalidStateError`, and the viewer stays black.
- `$state` deep-proxies arrays/objects; IndexedDB's structured clone rejects a proxy (`DataCloneError`). Spread into a plain object before writing back.
- Shallow/grafted clone: `git rev-parse --is-shallow-repository` is `true`; deepen if you need history.
- PWA caching can serve stale builds; hard-reload or unregister the SW after switching branches.
- No backend: the only network service is MapLibre OSM tiles (needed while grounding a point).
- CI uses `npm ci`; keep `package-lock.json` in sync.
