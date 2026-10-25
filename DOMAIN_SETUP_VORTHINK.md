# vorthink.com を既存の Vercel アプリに接続する手順

このプロジェクトは Vite + React で、バックエンドは Supabase、決済は Stripe を使用しています。ドメインを接続するだけでデータベースや Edge Functions の URL を変更する必要はありません。以下の順番で設定してください。

## 1. Vercel にドメインを追加

1. https://vercel.com/dashboard を開き、既存の Vorthink プロジェクトを選択します。
2. Settings → Domains を開きます。
3. `vorthink.com` を追加します。
4. `www.vorthink.com` も追加します。Vercel が表示する DNS レコードの値を確認してください。

## 2. Cloudflare DNS を設定

1. https://dash.cloudflare.com/ を開き、`vorthink.com` を選択します。
2. DNS → Records を開きます。
3. Vercel の Domains 画面に表示された値と完全に同じ A / CNAME / TXT レコードを登録します。ルートドメインと `www` では必要なレコードが異なる場合があります。
4. 初回の接続確認中は、Web 用 A / CNAME レコードの Proxy status を **DNS only（灰色の雲）** にしてください。
5. Vercel の Domains 画面に戻り、ドメインが Valid Configuration になるまで確認します。
6. Vercel 側で `www.vorthink.com` から `vorthink.com`（またはその逆）へのリダイレクトを設定し、正規 URL を1つに統一します。

**注意:** 既存の MX / TXT レコード（メール、SPF、DKIM、DMARC、ドメイン検証用など）をむやみに削除しないでください。DNS レコードは Vercel が画面に表示した値を使い、古い記録を推測で置き換えないでください。

## 3. Supabase Auth の URL 設定

1. Supabase Dashboard → Authentication → URL Configuration を開きます。
2. Site URL を `https://vorthink.com` に設定します。
3. Redirect URLs に以下を追加します。
   - `https://vorthink.com/**`
   - `https://www.vorthink.com/**`
4. 開発用ログインを続ける間は、`http://localhost:5173/**` も残します。

アプリのログイン戻り先と公開共有 URL は、現在開いているサイトの origin を利用するため、新ドメインでアクセスすれば新ドメインの URL が使われます。

## 4. Stripe の確認

- Stripe の Webhook URL は引き続き `https://jeirjjfvoqmgglbysbsd.supabase.co/functions/v1/stripe-webhook` を使用します。ドメイン変更だけを理由に Webhook URL を変更しないでください。
- Checkout の成功・キャンセル URL はリクエストの origin を使い、origin がない場合の予備 URL を `https://vorthink.com` に変更済みです。
- 本番決済前に Stripe テストモードで加入・キャンセルを確認してください。

## 5. デプロイ後の確認

1. Vercel の Deployments で新しいデプロイが Ready になっていることを確認します。
2. `https://vorthink.com` と `https://www.vorthink.com` を開き、正規 URL への転送と HTTPS を確認します。
3. Google / メールログイン、ボード保存、公開 URL のコピー、Stripe Checkout の戻り先をテストします。

DNS の反映には時間がかかる場合があります。Vercel の Domain 設定が Valid になる前にレコードを何度も変更しないでください。
