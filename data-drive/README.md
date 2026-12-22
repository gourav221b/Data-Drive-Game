# Data Drive

A browser-based 3D driving game built with React, Three.js, and the Rapier3D physics engine. Draw your own track, pick a handling preset, customize your car, and race against AI opponents — all rendered client-side and shippable as a single self-contained HTML file.

## Features

- **Real vehicle physics** via `@dimforge/rapier3d-compat` — tyre friction circles, suspension, drift sustain, yaw/air assist, and body roll are all simulated, not scripted.
- **Three handling presets** — Arcade (big grip, AWD, stability aids), Sport, and Simulation, each tuning mass, torque split, braking, and steering feel.
- **Track drawer** — sketch a custom route and drive it, in addition to built-in routes.
- **AI racers** with their own autopilot driving your drawn or built-in track.
- **Garage** for customizing car appearance.
- **Three camera modes** — chase, far, and hood.
- **Touch controls** for mobile/tablet play alongside keyboard (WASD/arrows + space).
- **Procedural world** — road mesh, terrain, scenery, and sky themes generated at runtime.

## Getting started

```bash
cd data-drive
npm install
npm run dev
```

Open the printed local URL to play.

## Scripts

- `npm run dev` — start the Vite dev server.
- `npm run build` — type-check, build, then inline everything into a single `DATA-DRIVE.html` via `scripts/export-html.mjs`.
- `npm run preview` — preview the production build.
- `npm run test:physics` — run the physics sanity checks in `scripts/physics-test.ts`.

## Project structure

```
data-drive/
  src/
    game/
      physics/     # Rapier world, vehicle model, handling presets
      render/      # car model, road/terrain/scenery meshes, sky, effects
      track/       # route data and track sampling
      world/       # road geometry/layout and terrain generation
      Game.ts      # core game loop and state machine
      aiRacers.ts  # AI opponent driving logic
      autopilot.ts # path-following controller used by AI
      audio.ts     # engine/tyre sound
      camera.ts    # chase/far/hood camera rig
      input.ts     # keyboard + touch input handling
    ui/            # React UI: HUD, garage, track drawer, victory modal, controls
  scripts/
    export-html.mjs   # bundles the build into one HTML file
    physics-test.ts   # standalone physics checks
```

## Tech stack

React 19, Three.js, Rapier3D (WASM physics), Tailwind CSS, Vite, TypeScript.
