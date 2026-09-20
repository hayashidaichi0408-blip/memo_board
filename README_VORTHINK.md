# Vorthink 公開設定

この版はアプリ名・タイトル・favicon・ヘッダーを **Vorthink** に変更しています。

## Vercel の URL を Vorthink にする

Vercel の URL はコードだけでは決まりません。Vercel のプロジェクト設定で変更します。

1. Vercel の Dashboard でこのプロジェクトを開く。
2. **Settings → General → Project Name** を `vorthink` に変更する。
3. 保存後、通常は `vorthink.vercel.app` が利用候補になります。すでに使用されている場合は別名が必要です。
4. 独自ドメインを使う場合は **Settings → Domains** から追加し、表示された DNS 設定をドメイン側に設定します。

## Firebase Authentication

公開 URL を追加した場合は Firebase Console の Authentication → Settings → Authorized domains に、その Vercel ドメインを追加してください。

## この版の変更

- Vorthink のロゴをログイン画面・ホーム・ホワイトボードヘッダー・favicon に適用。
- ホワイトボード上の Text ツールにフォント指定欄を追加。フォント名を直接入力でき、候補も表示します。
- 図形の長方形／角丸四角形を明確に分離したアイコンに変更。
- 図形の右下リサイズを縦横独立に変更。縦横比を固定しません。
- 新規図形の外枠はなし（必要なら選択後の線設定から変更可能）。
- 消しゴムアイコンを専用 CSS アイコンに変更。
- Ctrl/Cmd+Z / Ctrl/Cmd+Shift+Z ではホワイトボードの表示位置・ズームを復元対象から除外。
- カードの三点メニューがカード外へ見切れないよう修正。
- 小メモの contentEditable を再レンダーで上書きしない方式に変更し、入力中のカーソル位置を維持。
