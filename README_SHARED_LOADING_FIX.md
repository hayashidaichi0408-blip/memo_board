# 共有ホワイトボード高速化について

今回の修正版では、共有ボードを「ホワイトボード全体を1つの巨大なFirestoreドキュメントとして毎回読む」方式から変更しています。

- `sharedBoards/{boardId}` は軽い一覧（manifest）だけを保存
- 実際のスライド本体は `sharedBoards/{boardId}/slides/{slideId}` に分離
- 共有一覧では画像・ペイント・カード本文などの巨大データを読み込まない
- スライドを開いたとき、その1枚だけ取得
- 以前のバージョンで作った共有データも読み込める互換処理を追加
- 7秒以上ネットワーク取得が進まない場合は無限に待たずエラーに戻す
- 一度開いた共有スライドはブラウザキャッシュにも保存して、次回は即表示しやすくする

## Firebase Rules

`firestore.rules` に以下のスライド用ルールが追加されています。Firebase Console の Firestore Rules に反映してください。

```text
match /users/{userId}/sharedBoards/{boardId}/slides/{slideId} {
  allow read: if request.auth != null && (request.auth.uid == userId || resource.data.ownerUid == request.auth.uid);
  allow create: if request.auth != null && request.resource.data.ownerUid == request.auth.uid;
  allow update: if request.auth != null && (request.auth.uid == userId || resource.data.ownerUid == request.auth.uid);
  allow delete: if request.auth != null && (request.auth.uid == userId || resource.data.ownerUid == request.auth.uid);
}
```

## 起動

```bash
npm install
npm run dev
```

既存のプロジェクトを置き換える場合は、現在のFirebase設定（`src/firebase.ts`）はそのまま使用してください。
