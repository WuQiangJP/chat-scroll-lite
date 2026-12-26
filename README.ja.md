<p>
  <img src="icons/icon-128.png" alt="Chat Scroll Lite アイコン" width="88">
</p>

# Chat Scroll Lite

[English](README.md) | **日本語**

[![CI](https://github.com/WuQiangJP/chat-scroll-lite/actions/workflows/ci.yml/badge.svg)](https://github.com/WuQiangJP/chat-scroll-lite/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-blue.svg)](manifest.json)
[![Chrome 105+](https://img.shields.io/badge/Chrome-105%2B-4285F4.svg)](https://developer.chrome.com/docs/extensions/get-started)

Gemini と ChatGPT の長い会話で、画面外メッセージの描画負荷を軽減する軽量な Manifest V3 拡張機能です。ブラウザ標準の CSS containment を使用し、会話データやモデルコンテキストは変更しません。

## 機能

- Gemini と ChatGPT の Web ページを対象にしています。
- 16 個以上のメッセージ単位を検出した場合のみ有効になります。
- 最新 4 個のメッセージ単位は元の描画方式を維持します。
- Canvas、メディア、iframe、フォーム部品、編集領域、または現在のフォーカスを含むメッセージを除外します。
- 元に戻せるデータ属性を追加し、ローカル CSS で `content-visibility: auto` を適用します。
- ローカルで動作するオン/オフスイッチだけを提供します。
- バックグラウンドプロセス、サードパーティ実行時依存関係、分析機能、リモートコードを使用しません。

メッセージの削除、ネットワーク通信の傍受、会話本文の読み取り、API レスポンスの変更、モデル生成の高速化は行いません。

## 検証状況

これは実験的なソース公開版です。以下の検証を完了しています。

- Node.js 組み込みモジュールによる 6 件のコア動作テスト。
- Chrome での 20 件のオフライン DOM・計算済み CSS 検証。
- Chrome に実際の拡張機能を読み込んだ 5 グループの統合テスト。ポップアップの storage スイッチ、本番既定値、動的メッセージ、短い会話、サイトアダプターを含みます。
- manifest、権限、アイコン、アーカイブ、機密情報パターンのチェック。

以下は**まだ検証していません**。

- 現在の本番 Gemini・ChatGPT ページとの互換性。
- 実際の長い会話におけるスクロール安定性と操作性。
- 実際のアカウントや端末での性能改善。

オフライン統合テストの成功は、実際の利用環境での性能改善を示す証拠ではありません。

## ソースからインストール

Manifest V3 と `content-visibility` をサポートするデスクトップ Chromium 系ブラウザを使用してください。

1. **Code → Download ZIP** を開き、ZIP を展開します。
2. Chrome では `chrome://extensions`、Edge では `edge://extensions` を開きます。
3. **デベロッパー モード**を有効にします。
4. **パッケージ化されていない拡張機能を読み込む**を選択します。
5. `manifest.json` を含む展開済みディレクトリを選択します。
6. 開いている Gemini または ChatGPT のタブを再読み込みします。

拡張機能は既定で有効です。ツールバーアイコンをクリックすると最適化を切り替えられます。拡張機能ストアの登録や自動更新チャンネルはありません。

## 対象サイト

- `https://gemini.google.com/*`
- `https://chatgpt.com/*`
- `https://chat.openai.com/*`

サイト更新によりメッセージコンテナが変わる可能性があります。セレクターが無効になった場合は、ページ全体へ広く一致させるのではなく、最適化しないことを安全側の動作としています。

## 権限とプライバシー

拡張機能の権限は `storage` のみで、上記対象サイトへのアクセス範囲を追加で使用します。設定はローカルに保存されます。拡張機能が会話内容を読み取り、保存、または送信することはありません。

## 開発とテスト

```bash
python3 tests/static_checks.py
node --test tests/core_checks.js
python3 tests/browser_checks.py
CHROME_BIN=/path/to/chrome node tests/extension_checks.js
```

`browser_checks.py` では `BROWSER_BIN` を指定できます。`extension_checks.js` では `CHROME_BIN` を使用し、Chrome DevTools Protocol 経由で模擬レスポンスを返します。統合テストは実際のアカウントへのサインインや操作を行いません。

ブラウザプロファイルは短寿命の一時ディレクトリを使用し、各テスト後に削除します。残りの手動検証手順は `tests/REAL_SITE_CHECKS.md` を参照してください。

## 制限事項

- 推定 intrinsic height によりスクロール位置が変化する可能性があり、実サイトでの検証が必要です。
- CSS containment は、サイト自身の JavaScript 状態やすべてのメモリ使用量を削除するものではありません。
- サイト自体が会話の仮想化を実装している場合、追加の効果は小さい可能性があります。
- この公開版はモバイルアプリとモバイルブラウザレイアウトをサポートしていません。

## ライセンス

MIT。詳細は `LICENSE` を参照してください。

本プロジェクトは非公式であり、Google または OpenAI との提携、承認、推奨はありません。製品名は互換性の対象を説明するためだけに使用しています。
