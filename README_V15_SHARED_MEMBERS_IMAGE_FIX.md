# Memo Board v15 - Shared Members & Image Resize Fix

Based on memo-board-v14-firebase.

## Changes
- Shared board list now also uses a lightweight `boardShares/{deckId}` index with `memberUids` for faster/reliable discovery.
- Shared boards retain member metadata (`sharedMembers` / `members`) so the board toolbar can show owner + members + current user.
- Clicking the member avatar stack opens a member/permission panel.
- Owner is explicitly protected and cannot be downgraded or removed.
- Users with `編集＋招待` permission can manage other members through the central share record; the owner remains immutable.
- Firestore rules prevent changing `ownerUid` after creation.
- Card-embedded image bottom-right resize handle is larger and the resize delta is smoother/predictable: dragging down/right enlarges, up/left shrinks.
- Image size remains independent from card size.

## Firebase
Deploy the included `firestore.rules` after installing this version.

```bash
firebase deploy --only firestore:rules
```
