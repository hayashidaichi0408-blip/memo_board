# Firebase版 MEMO BOARD

1. `npm install`
2. `npm run dev`
3. Googleでログイン

Firebase AuthenticationのGoogleプロバイダとFirestoreを使用します。
データは `users/{ログインユーザーUID}/app/main` に保存され、ユーザーごとに分離されます。

Firestore Rulesには同じルールを設定してください。
