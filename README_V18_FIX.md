# v18 修正内容

## 黒画面の原因
Firestore のドキュメント参照が `users/{uid}/profile` になっていました。
Firestore の `doc()` は偶数個のパスセグメントが必要なので、この参照は不正で、ログイン後に `Invalid document reference` が発生して AppInner が停止していました。

今回、ユーザープラン情報を `users/{uid}` ドキュメントに統一しました。

- `src/App.tsx` のプラン読み込みを `doc(db, "users", user.uid)` に修正
- 管理者からプレミアム権限を付与するときも `doc(db, "users", uid)` に修正
- `firestore.rules` の profile 参照・match を `users/{userId}` に修正

`favicon.ico 404` は表示上のアイコンが存在しないだけで、アプリが黒画面になる原因ではありません。
`Cross-Origin-Opener-Policy` の警告も今回のクラッシュ原因ではありません。
