# Memo Board v8 updates

- Home: dedicated 共有 button on each owned whiteboard card.
- Home: three-dot menu now opens upward so it is not clipped by the tile.
- Sharing: enter an email address and choose 閲覧 / 編集 / 編集＋招待.
- Sharing recipients show their permission in the share dialog.
- Shared board payload stores permission metadata. View-only users are read-only; 編集 and 編集＋招待 users can edit the shared copy and the changes are persisted to their sharedBoards document.
- Card images: removed the CSS rule that forced image width back to auto. Image width is now controlled by the inline image's own resize handle and keeps its size when the card itself is resized.
- Image resize: corner handle keeps aspect ratio; side handle changes width and recalculates height automatically.
- Home and Google login screens received a more polished visual design.

## Firestore rules
Use the included `firestore.rules` in Firebase Console > Firestore Database > Rules.
