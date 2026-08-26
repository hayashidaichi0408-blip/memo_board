# MEMO BOARD

Vite + React + TypeScript のホワイトボード型メモアプリ。

## 起動
```bash
npm install
npm run dev
```

## 保存
現在はブラウザの localStorage に自動保存。
同じPC・同じブラウザならVercel公開後も保持されます。
別端末同期・ログイン・共有が必要になったら Supabase + Storage へ移行する構成がおすすめです。
