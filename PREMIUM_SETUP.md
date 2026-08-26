# Memo Board — Premium setup

## Current plan rules

- Free: maximum 3 owned whiteboards.
- Free: 1 slide per whiteboard.
- Free: sharing is disabled.
- Free: after a downgrade, only the fixed first three owned whiteboards remain editable. Older premium-created boards are view-only.
- Premium: ¥500/month, all existing Memo Board features enabled.
- When premium is active again, all previously created boards become editable again.
- Permanent administrator: `sitememo0@gmail.com`.
- The administrator is always treated as premium and can grant premium access to another registered account from the profile menu.

## Important: payment is not wired yet

This version implements the entitlement/permission layer and a 500-yen monthly plan definition, but it does **not** charge a credit card yet. Do not present the current UI as a completed payment flow.

For real recurring billing, connect a payment provider (recommended: Stripe) to a server-side webhook. The webhook should write only the following entitlement fields to `users/{uid}/profile`:

```text
plan: "premium"
premiumUntil: <server timestamp / milliseconds>
updatedAt: <server timestamp / milliseconds>
```

The client must never be allowed to write `plan` or `premiumUntil`. Firestore rules in this project already restrict profile writes to the permanent administrator.

## Deploy Firestore rules

From the project directory:

```bash
firebase deploy --only firestore:rules
```

If Firebase CLI is not installed/configured, install/login/select the existing Firebase project first.

## Administrator grant

Log in with the permanent administrator account, open the profile menu in the top-right, choose **プレミアム権限を管理**, enter a registered user's email, and select 30 days / 90 days / 1 year / no expiry.

The target account must have logged in at least once so its email exists in `emailDirectory`.

## Note about the requested email

The administrator email is intentionally stored exactly as requested:

`sitememo0@gmail.com`

If the actual Google account uses `gmail.com` rather than `gmial.com`, change `PREMIUM_ADMIN_EMAIL` in `src/entitlements.ts` and the matching email in `firestore.rules` before deploying.
