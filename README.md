# 買い目検討アプリ

競馬の買い目を作り、賭け金を配分するスマホ向けWebアプリ（React + Vite）。
出馬表のコピーを貼り付けて取り込み、単勝オッズから他券種のオッズを推定します。

## 編集して公開する
`src/` 内のファイルを編集して `main` ブランチにコミットすると、GitHub Actions が自動でビルドして GitHub Pages に公開します（反映まで1〜2分）。
GitHub上のエディタ（ファイルを開いて鉛筆アイコン、または `.` キー）からそのまま編集できます。

## ローカルで動かす
```
npm install
npm run dev     # 開発サーバー
npm run build   # dist/index.html（単一ファイル）を生成
```

## 構成
- `src/App.jsx` — 画面とロジック本体
- `src/parse.js` — 出馬表の貼り付けテキストの解析
- `src/oddsModel.js` — 単勝オッズからの推定オッズ

入力内容はブラウザのlocalStorageに保存され、サーバーには送信されません。
