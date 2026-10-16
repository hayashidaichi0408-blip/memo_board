# STEP 12 Stripe setup

## 1. Supabase Edge Function secrets

Supabase Dashboard → Edge Functions → Secrets で次の3つを設定します。

- `STRIPE_SECRET_KEY` = StripeのSecret key (`sk_...`)
- `STRIPE_PRICE_ID` = `price_1U8ZCa2NcsWTFsferQSqBhPY`
- `STRIPE_WEBHOOK_SECRET` = Stripe Webhook作成後に表示される `whsec_...`

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` はSupabase Edge Functionsの標準環境変数として利用します。

## 2. Edge Functionsをデプロイ

Supabase CLIでプロジェクトをリンクした後、プロジェクトルートで実行します。

```bash
supabase functions deploy create-checkout-session --no-verify-jwt
supabase functions deploy stripe-webhook --no-verify-jwt
```

`stripe-webhook` はStripeから直接呼ばれるため、JWT検証を無効にします。関数内でStripe署名を検証します。

## 3. Stripe Webhook

Stripe Dashboard → Developers → Webhooks → Add endpoint

Endpoint URL:

```text
https://YOUR_PROJECT_REF.supabase.co/functions/v1/stripe-webhook
```

イベントは最低限この3つを選択します。

- `checkout.session.completed`
- `customer.subscription.updated`
- `customer.subscription.deleted`

作成後に表示される `whsec_...` を `STRIPE_WEBHOOK_SECRET` に設定します。

## 4. Vorthink側

ホーム画面のPremiumボタンからStripe Checkoutを開きます。
決済後はWebhookが `profiles.plan` を `premium` に変更し、`premium_until` に契約期間終了日時を保存します。
