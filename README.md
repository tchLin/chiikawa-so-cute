# zenzen wakanai · 尖尖哇嘎奈

A quiet, full-screen fan playground with one friend at a time. Native Canvas 2D, JavaScript modules, and CSS; no runtime dependencies or backend.

## Run locally

Requires Node.js 20 or newer. No install step is needed.

```sh
npm run dev
```

Open **http://127.0.0.1:4173**. Use an HTTP server rather than opening `index.html` with `file://`.

```sh
npm run check  # syntax, behavior tests, and production build
npm run build # self-contained dist/ folder
```

## Play

The bottom icon toolbar contains character and scene pickers, grab/spin, pet, squish, softness settings, and reset. Language, sound, fullscreen, and help are in the upper corner. Names appear as tooltips; all controls have accessible names. Character and scene pickers stay closed until needed. There is no sidebar, headline, or persistent instructional text. A small combo badge appears only after a full spin and disappears when the combo ends.

- **Grab:** pinch the exact spot you touch. Lift a foot and gravity turns the body/head down; lift near the head and the body hangs underneath. Move in circles to spin continuously around the pinched spot, then release to coast or toss. Small or large circles work wherever you have dragged the character. Rotation follows your current stroke continuously, including slow pointer movement and direction changes. Stop moving to return smoothly to a natural dangle.
- **Spin combo:** complete full turns in either direction to count up to 99. Reversing a partial turn cancels that partial progress; little wobbles do not count. Each combo belongs to one continuous hold: pauses while holding keep it, and releasing immediately resets it. Released momentum does not count. Larger sparkles, hearts, petals, fireflies, blooms, moonlight, stars, and a pastel finale appear at **3, 5, 10, 20, 30, 50, 75, and 99**. Effects have no text captions. Bigger particles, a stronger glow, and an expanding ripple celebrate each milestone. They use at most 58 particles, finish fading after release, and stay still with reduced motion. Reset, character/scene changes, and switching away from the page clear the combo.
- **Pet:** hold and stroke to deform the surface gently and release small hearts.
- **Squish:** press to compress, drag to stretch, release to wobble.
- **Character:** switch between Chiikawa, Hachiware, and Usagi. Switching replaces the active character and cancels any active drag.
- **Scene:** grassland, Hachiware’s cave, Chiikawa’s home, forest clearing, or night grassland.

Keyboard: focus the playground; arrows move, Space pets, S squishes, R spins, G/P select modes, and Escape releases or closes a picker. Touch, pen, reduced motion, and page-visibility pausing are supported. English, Traditional Chinese (繁體中文), and Simplified Chinese (简体中文) are available through the globe icon. The browser language provides the initial default. Language, scene, character, and softness preferences stay in the browser. Sound starts off each session.

## Mobile and browser checks

Touch uses Pointer Events and pointer capture, with scrolling/long-press menus suppressed on the playground. Controls have 44px touch targets on phones; narrow screens use two toolbar rows, and popovers are kept inside the viewport. A mobile address-bar height change preserves an active grip; orientation changes release safely. The layout respects display cutouts and home-indicator safe areas. On touch devices, the renderer uses an 8×10 drawing grid (at most 198 texture draws with the exact grip vertex), caps the canvas scale at 1.5×, and avoids backdrop blurs. All 525 spring nodes still run; static spring weights are cached and settled nodes skip unnecessary work. Character preparation performs its one-time alpha read without opting into frequent CPU readbacks.

After starting `npm run dev`, optional browser QA can be run with **Node 22+ and Chrome**:

```sh
npm run test:browser
```

`CHROME_BIN` can select an installed Chrome executable, `PREVIEW_URL` can select a preview URL, and `QA_SCREENSHOT` can save the combo screenshot. This uses an isolated temporary headless profile and closes it afterward.

## Artwork

Playable characters use the **unmodified official transparent PNGs** in `assets/references/*-transparent.png`. The renderer preserves their aspect ratios, faces, colors, and irregular outlines. A 21 × 25 spring lattice (525 independently moving nodes), local sag, and neighbor coupling animate the actual artwork. Ear and edge nodes flex more, and deformation spreads and settles after release. While squeezing or spinning quickly, a runtime-drawn `> <` expression replaces only the eye regions, then returns to the original face. [Expression-reference images](assets/sources.json) record the manga/anime sources used for line style and reactions. Picking uses the artwork’s alpha mask, so transparent corners do not grab the character. These source PNGs are small (174 px wide); they are smoothed when enlarged and are not claimed to be high-resolution redraws.

The five `assets/scenes/*-clean.png` background masters are **AI-assisted edits of official anime episode frames**, made with the built-in Imagegen tool. Existing characters were removed and the occluded scenery reconstructed while retaining the reference linework and colors. They are edited fan assets, not official empty background plates. The original reference frames remain in `assets/scenes/*.jpg`. The page serves full-dimension WebP copies (about 346 KB total instead of 9.2 MB) and small, lazy-loaded scene thumbnails. Backgrounds use a static CSS layer and do not get repainted into the animated canvas each frame.

- [Exact source URLs and provenance](assets/sources.json)
- [Full editing prompts and saved asset paths](assets/art-direction.json)
- [Official Chiikawa website](https://www.anime-chiikawa.jp/)
- [Interaction inspiration: Usa Nade](https://usa-nade.pages.dev/)

This is an unofficial fan project. Characters and source anime imagery belong to Nagano and their respective rights holders; inclusion does not grant an asset redistribution license. Nunito is bundled under the [SIL Open Font License](assets/Nunito-OFL.txt).

## GitHub Pages

Live site: **https://tchLin.github.io/chiikawa-so-cute/**

Repository: **https://github.com/tchLin/chiikawa-so-cute**

The included GitHub Actions workflow checks pushes and pull requests and deploys `main` to GitHub Pages. Pages uses **GitHub Actions** as its source. All asset paths support repository subpaths. Production builds version the stylesheet and every JavaScript module import so a reload gets a consistent release rather than mixing cached engines. Push updates to `main` to publish them automatically.

## Source files

| File | Purpose |
| --- | --- |
| `src/app.js` | Single-character lifecycle, input, drawing, popovers, sound, settings |
| `src/art.js` | Official sprite preparation, alpha masks, local deformation mesh |
| `src/physics.js` | Pinch constraints, pendulum torque, springs, motion, hit testing, rotation |
| `src/soft-mesh.js` | Spring lattice simulation and deformation sampling |
| `src/i18n.js` | English and both Chinese translations, browser language matching |
| `src/spin-combo.js` | Full-turn counting per hold, milestones, 99 cap |
| `src/cozy-effects.js` | Lightweight milestone particles and local glow |
| `src/scenes.js` | Clean background assets and character ground positions |
| `assets/art-direction.json` | Imagegen prompts and output manifest |
| `tests/` | Interaction wiring, single-character regression, physics, asset checks |
| `scripts/` | Dependency-free local server and static build |

The scene images and native Canvas renders of characters under deformation and foot-grab spinning were visually inspected. Regression tests cover slow subpixel input, 60–1000 Hz pointer input with 30–120 fps rendering, small circles, drag-then-spin, pauses, reversals, and grip attachment. Headless Chrome mobile emulation verifies 320×568, 375×812, 390×844, and 844×390 layouts, all pickers, real touch input, combo milestones, height changes during a grip, and translated tab titles. A mobile screenshot was visually inspected. Physical iOS Safari and Android devices have not been tested.

Performance comparison: the same mobile Chrome emulation run with 4× CPU throttling dropped median image draws from 1,051 to 198 per animation frame and median callback processing from 4.5 ms to 1.1 ms. These are emulation measurements, not a physical iPhone frame-rate claim.
