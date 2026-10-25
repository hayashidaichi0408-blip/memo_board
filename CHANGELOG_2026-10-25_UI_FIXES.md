# 2026-10-25 UI fixes

- Removed the dedicated zoom tool from the toolbar and tool guide; wheel zoom and +/- controls remain.
- Improved dark-mode colors for share/team dialogs, inputs, selects, permission controls and tool-guide text.
- Set the shared-library search field to white in light mode and near-black in dark mode.
- Standardized the board toolbar height across themes.
- Increased the visibility of the lock badge for locked shared boards.
- Made the free-plan recipient-search restriction explicit in the error message. Free users can use the public read-only URL action; this UI patch does not change Supabase RLS/RPC authorization.

## Important remaining backend work

The current team list is stored in browser localStorage, not in Supabase, so it is not a shared team-management database across devices/users. Full team membership management and per-board share management in the shared-library page require a defined Supabase schema/RLS policy and corresponding data functions. This package does not claim those backend workflows are complete.
