# Vorthink v28 fixes

- Removed the Paper background option from Home and Settings.
- Existing saved Paper background values migrate to Plain so Paper does not remain active.
- Dark mode card surfaces now use dark gray/navy-gray tones instead of white.
- Dark mode menus, editors, controls, inputs, selection overlays and other UI surfaces avoid pure white backgrounds.
- White remains available for readable text.
- Line/arrow dragging was simplified to a single pointer handler and uses the exact pointer world-position delta so the object does not jump or slide away from the cursor.
- Text-in-shape objects now behave as follows in Select/Move mode:
  - Single click selects the shape (move/resize state).
  - Double click enters text editing.
  - Blur exits text editing.
