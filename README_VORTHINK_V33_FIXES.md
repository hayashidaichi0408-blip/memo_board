# Vorthink v33

## Changes
- Dark mode now auto-inverts black/white for shapes and text-shapes too, when the black/white auto-invert setting is enabled. Colored shapes remain unchanged.
- Added Simplified Chinese (`中文`) as a fourth UI language.
- Expanded localization across Home, sharing pages, tool guide, toolbar, sidebar/outline, settings, collaborators, card menus, editor controls, authentication UI, and board hints.
- User-entered board names, card titles, memo contents, labels, and other saved content are not translated.
- Added Chinese browser-language detection and persistent language selection.
- Mobile board gestures were rebuilt around a stable two-pointer pinch/pan baseline, with `touch-action: none`, `preventDefault`, and a larger zoom range (20%–400%).
- Desktop wheel zoom and toolbar zoom now also allow up to 400%.
- Dark-mode header continues to use the exact supplied `public/vorthink-header-dark.png` asset.

## Verification
- Static TypeScript parsing/checking was run in the build environment. Full Vite build could not be completed because dependency installation timed out in the tool environment, so Vercel should be used for the final production build verification.
