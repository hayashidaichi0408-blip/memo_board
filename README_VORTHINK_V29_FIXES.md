# Vorthink v29

- Removed the Paper background preset from Home/Settings and migrate legacy Paper values to Plain.
- Fixed text+shape objects: single click/drag selects and moves/resizes; double-click enters text editing.
- Simplified line movement to pointer-delta tracking with pointer capture to avoid slippery/jumping movement.
- Added Dark Mode auto black/white inversion for non-card lines, shapes, and free text. Colored elements remain unchanged.
- Added Settings toggle: "ダークモード時の白黒自動反転". Default ON. OFF leaves object colors unchanged when switching themes.
- Split Shared library into "共有中" and "共有されているもの".
- Free-plan users see a Premium-only message when opening either shared section.
- Added page-level search inside each shared section, matching both display name and email address.
- Added sharee/origin avatar strips and a detail modal showing the related shared boards.
