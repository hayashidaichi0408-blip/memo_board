# Vorthink v26 — theme / background real fix

This package is intended to replace the contents of the existing Vorthink project directory.

## Included fixes
- Light / dark mode on the Home screen and in Settings, persisted in localStorage.
- Home background presets: soft grid / aurora / paper / dots / plain.
- Whiteboard background presets: soft grid / aurora / paper / dots / plain.
- Exact supplied Vorthink header logos: black logo for Light and cyan logo for Dark.
- Supplied Vorthink V icon is cut out from its dark square background and used for favicon, login and board header.
- Selection tool has a distinct marquee icon and visible dashed selection rectangle.
- Arrow rendering has a larger arrow head and avoids the old transition-based movement lag.
- The board canvas is transparent so the selected whiteboard background actually appears.

## Run
```bash
npm install
npm run build
npm run dev
```
