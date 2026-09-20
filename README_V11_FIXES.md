# Memo Board v11 fixes

- Shared boards: direct Firestore load when opening a shared board; no infinite loading state.
- Shared load errors now exit the loading state and show an actionable error.
- Card embedded image corner resize uses a stable bottom-right handle.
- Image resize direction is intuitive: right/down grows, left/up shrinks.
- Image resize sensitivity reduced.

This build is based on the previously working Firebase project.
