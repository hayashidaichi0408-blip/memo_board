# 共有したホワイトボードが相手側に表示されない場合の修正

この修正版では、Premium・無料のどちらの受信者でも共有一覧の取得を試みます。無料プランは共有一覧にロック表示し、開く操作はアプリ側で制限します。

## 必須：SupabaseでSQLを1回実行

1. Supabase Dashboard → SQL Editor を開きます。
2. `supabase/sql/FIX_SHARED_BOARD_VISIBILITY.sql` を開き、中身をすべてコピーします。
3. SQL Editorに貼り付けて Run を押します。
4. 共有した側・受け取る側の両方で、いったんログアウトして再ログインするか、ページを再読み込みします。

このSQLは共有一覧を取得するための読み取りポリシーを追加・整理するものです。共有データを削除しません。共有の追加・編集権限は既存のPremium所有者向けポリシーに委ねます。

## それでも表示されない場合

Supabaseの Table Editor で `board_share_members` に、共有先の `user_id` と対象 `deck_id` の行が存在するか確認してください。行がなければ共有操作がメンバー登録まで保存できていません。行があるのに表示されなければ、ブラウザの Network で `board_share_members` と `shared_slides` のリクエストの Response を確認してください。
