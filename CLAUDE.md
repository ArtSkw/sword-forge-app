# Gustav's Forge: a map for coding agents

A 3D medieval sword configurator in the browser: seven historical sword types, reworked part by part (blade, guard,
grip, pommel, finish), each opening on a real museum object. A static single-page site with no backend.
React 19, TypeScript, React Three Fiber / three.js, zustand, Vite, Tailwind.

Follow the code where a document differs. `README.md` is the short current overview. `BRIEF.md` and `ROADMAP.md` hold
the original direction and are largely historical: Leva, the fantasy mode, JSON export, `public/hdri/`,
`TypeSelector.tsx` and `ControlPanel.tsx` do not exist, and fittings are no longer built only in code.

## Commands

```sh
npm ci            # install from the lock file
npm run dev       # http://localhost:5173/sword-forge-app/ (the base path matters)
npm run lint      # eslint
npm run build     # tsc -b (type check), then the production build into dist/
npm run preview   # serves dist/ at http://localhost:4173/sword-forge-app/
```

There is no test runner. Instead, some modules check themselves when the dev server loads the page and print to the
browser console: share links (`lib/shareUrl.ts`), Forms, dyes and periods (`lib/forms.ts`), finish values
(`presets/finishCharacter.ts`), guards (`scene/Crossguard.tsx`), the resolution governor (`lib/quality.ts`). After a change run lint and build, then
open the dev page and read the console.

## Where things live

- `src/App.tsx`: loads the 3D scene as its own chunk; `components/ui/AppShell.tsx`: entry screen, background, audio.
- `src/store/configStore.ts`: the `SwordConfig` type and the one store: the sword, plus the UI state.
- `src/presets/`: the catalogue as plain data; nothing here imports three.js.
- `src/lib/`: rules and measures: Forms, blade outline, hilt parts per type, weight, share links, audio, keepsakes.
- `src/components/scene/`: the sword in 3D. `Scene.tsx` camera and canvas, `Sword.tsx` assembly, `swordLayout.ts`
  heights, `fittings.ts` model loading, `surface.ts` the shared material shader, `ForgeLighting.tsx` the light.
- `src/components/forge/`: the editor. `ForgeUI.tsx`, `choices.tsx` (every option on offer), `HistoricalScroll.tsx`,
  `ClaimModal.tsx` ("Keep this sword"), `forge.css`.
- `src/dev/PartStudio.tsx`: development only; `?studio` shows one part alone, driven through `window.__studio`.
- `public/`: `models/`, `textures/`, `parts/` (option pictures), `type-cards/`, `sounds/`, `scroll/`, background.

## How one sword type is put together

A type (`ArchetypeKey`) has up to four Forms. A Form is a named starting point after a museum object: it picks a
blade profile and the hilt parts. The first Form in the list is how the type opens.

1. **Data.** `presets/swordTypes.ts` (defaults, section, grip length); `presets/catalogue.ts` (`BLADE_PROFILES`,
   `FORMS`, with source, link and story); `presets/guardShapes.ts` (`GUARDS_BY_TYPE`, sizes);
   `presets/pommelProfiles.ts`; `presets/archetypeDetails.ts` (grip and collars).
2. **Blade.** Always built in code: outline in `lib/bladeSpec.ts`, sections in `presets/bladeSections.ts`, mesh in
   `scene/Blade.tsx` (falchion: `scene/falchionBlade.ts`; two-hander ricasso and hooks: `lib/greatBlade.ts`).
3. **Fittings.** Most are glTF models; the rest, and the stand-ins shown until a model arrives, are built in
   `Crossguard.tsx`, `Pommel.tsx`, `Grip.tsx`, `HiltDetails.tsx`. Which model a sword wears is decided in
   `lib/hilt.ts` (arming, longsword), `bastardHilt.ts`, `estoc.ts`, `greatsword.ts`, `falchion.ts`; the Viking
   sword's in `scene/Sword.tsx`. File names, grouping and preloading are in `scene/fittings.ts`.
4. **Materials.** `presets/finishCharacter.ts` (marks per type), `presets/materialRecipes.ts` (colour, roughness),
   `scene/steel.ts` (blade), `scene/surface.ts` (all wear and finish), `presets/engravings.ts`.
5. **Words.** Part names, notes and years, `ARCHETYPE_ERA` and `ACCOUNT` in `presets/forge.ts`; blade and Form stories
   in `catalogue.ts`; wording for one type's parts in `components/forge/choices.tsx`.
6. **Pictures.** `public/type-cards/<type>.webp` and `public/parts/<station>-….webp` (216 × 216); the names are put
   together in `choices.tsx`.

## Every place a new or changed sword must reach

- [ ] Data, fittings, materials, words and pictures, as above. `Record<ArchetypeKey, …>` tables fail the type check
      when a type is missing; `Partial` tables and `archetype === '…'` branches do not, so search for the type's key.
- [ ] A model file: `<name>.glb` and `<name>.webp`, plus `<name>-low.glb` and `<name>-low.webp`, all four. The mesh is
      the scene's first child and has `uv`, `normal`, `tangent` and `_wire`, or it is refused.
- [ ] `fittings.ts`: the file map, its set in `earlySets` or `setOf`, and the `prepare…` list that fetches it early.
- [ ] `swordLayout.ts` heights, so the parts meet; `lib/physics.ts` for the weight and balance in the history scroll.
- [ ] `warmPrograms.ts`, if the part asks for a new shader variant.
- [ ] `lib/shareUrl.ts`: new options go in `SCHEMA`. When a Form changes, raise that type's `LINK_VERSION` and convert
      older links in `decodeSwordHash`, so a sword already shared keeps its look. Never rename or reuse an id.
- [ ] Keepsakes: `lib/keepsakeRenderer.ts` frames each sword; check all three pictures.
- [ ] The scroll, the part cards and the inspector text for every Form, on desktop and phone.

## Budgets and rules

- At most four Forms per type. Every part a Form uses must fall within the Form's years.
- Two tiers, decided once at start (`lib/tier.ts`): touch devices and screens whose short side is under 700 px take the `-low` models, the
  `-512` textures and a still background. Every model and shared texture needs both sizes.
- Resolution never exceeds 2× and steps down when frames run late (`lib/quality.ts`).
- Age and finish are uniforms: changing them must not compile a shader. Only blade nicks rebuild with age.
- Loaded models are shared and cached: never dispose or edit them; clone first and dispose the clone.
- Per-frame values go through refs and `lib/anchors.ts`, not React state.
- Respect reduced motion in new animation. Phone breakpoints in `Scene.tsx` and `forge.css` must match.
- No bloom or other screen-space effects: the canvas is transparent over a live video.
- Name magic numbers. Build asset paths from `import.meta.env.BASE_URL`.
- Every Form names the museum object it follows, with a link where there is one.

## Publishing

`npm run deploy` builds and pushes `dist/` to the `gh-pages` branch, which GitHub Pages serves at
https://artskw.github.io/sword-forge-app/. There is no CI, so nothing checks it first: run it only when asked.

## Out of scope

Accounts, a server or stored user data; fantasy parts (runes, gemstones); parts without a historical basis.
