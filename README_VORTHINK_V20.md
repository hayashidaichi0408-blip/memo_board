# Vorthink v20 changes

- Lines/arrows are always rendered behind shapes, images, cards, and text.
- Board text is kept in the front layer.
- Removed the custom font-family UI from the Text tool.
- Text box height is no longer auto-expanded when bold is toggled.
- Shape menu now exposes exactly three creation choices: square/rectangle, rounded rectangle, and ellipse.
- Rectangles can be resized freely in width and height.
- New rectangles have no outline and automatically contain an editable text area.
- Rectangle text uses a contenteditable ref and does not rewrite its DOM while typing, so the caret stays at the correct position.
- Right-clicking a rectangle opens a fill-color palette.
- Removed the old shape fill/stroke color controls; shape color is changed via the rectangle context menu.
- Text tool icon is a T inside a square.

The existing `BoardShape` type keeps legacy shape kinds for backward compatibility with already-saved boards, but the creation toolbar only offers the three requested shapes.
