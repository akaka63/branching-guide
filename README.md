# 手順書の分岐シミュレーター

[![CI](https://github.com/akaka63/branching-guide/actions/workflows/ci.yml/badge.svg)](https://github.com/akaka63/branching-guide/actions/workflows/ci.yml)

**デモ：** https://akaka63.github.io/branching-guide/

分岐のある手順書（トラブルシューティングなど）を作り、どの選択肢からも先へ進めるかを確認するためのアプリです。
インストール・ログイン不要で、PC・スマートフォンのブラウザで動きます。

## 主な機能

- 質問と終了の案内の追加・編集
- 選択肢ごとの移動先の指定（その場で新しいステップも作成可）
- 試行モード（選んだ経路の表示・1つ戻る）
- 行き止まり・開始から届かないステップ・抜け出せないループの検出
- 開始から終了までの全経路の一覧

## 技術構成

- **TypeScript**（`strict` モード）／ フレームワークは使わず DOM API を直接操作
- **Vite**：開発サーバーと静的サイトのビルド
- **Vitest**：単体テスト
- **GitHub Actions**：push ごとに型チェック・テスト・ビルドを自動実行

## 構成

```
├── index.html          画面の構造
├── public/             アイコン
└── src/
    ├── main.ts         画面の操作（DOM の読み書き・イベント処理）
    ├── logic.ts        計算・判定（DOM に依存しない純粋な関数）
    ├── logic.test.ts   logic.ts の単体テスト
    ├── dom.ts          DOM の小さな補助関数
    ├── base.css        共通のスタイル（ライト／ダークモード対応）
    └── style.css       このアプリ固有のスタイル
```

計算・判定の部分は `logic.ts` に分け、ブラウザ無しでテストできるようにしています。テストしている主な処理：

- 到達可能なステップの探索（深さ優先探索）
- 終了へたどり着けるステップの判定（逆方向の探索）
- 全経路の列挙（ループの打ち切り・件数上限付き）

## データの扱い

データベース・LocalStorage・Cookie・外部APIは使用しません。入力内容はページを開いている間のメモリにだけ保持され、再読み込みやタブを閉じると消えます。

## 動かし方

Node.js 20 以上が必要です。

```bash
npm install
npm run dev        # 開発サーバー（http://localhost:5173）
npm test           # 単体テスト
npm run typecheck  # 型チェック
npm run build      # dist/ に静的サイトを出力
```
