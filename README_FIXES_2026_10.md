# 2026-10 requested fixes

This patch updates the existing Vite/React whiteboard project:
- Free-plan locked boards can still be renamed/deleted from the three-dot menu when owned by the current user; sharing remains Premium-only.
- Board list can be sorted by creation date (oldest first) or last-opened time.
- The share dialog suggests previously used email addresses and accepts multiple email addresses separated by commas, semicolons, or spaces.
- A team editor allows teams to be created and then selected from the share field; team/member lists are stored in this browser's localStorage (not synced between browsers/devices).
- Read-only shared boards show a small non-blocking permission note rather than a Premium upsell. Share-owner plan metadata is checked where Supabase policies allow it, to lock shared boards when the owner has moved to Free.
- Dark-mode controls and first paint are adjusted to avoid white flashes/surfaces.
- Share removal errors are shown in the share dialog.

Build note: dependency installation timed out in this environment, so a TypeScript/Vite production build and live Supabase cross-account test could not be completed here.
