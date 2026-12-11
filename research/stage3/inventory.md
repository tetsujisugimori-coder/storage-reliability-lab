# 保存関連課題棚卸し・取得範囲

2026-12-11、Work Cloud の GitHub connector。検索索引に依存せず REST issues 一覧 state=all、per_page=100 をページ取得。Memo `tetsujisugimori-coder/memo` は5ページ478件（Issue 229、PR 249、重複0、番号1〜479、6ページ目空）。Calculator Memo は2ページ154件（Issue70、PR84、重複0、1〜154、3ページ目空）。欠番や番号の連続性だけで完全性を推定しない。各本文は一覧で取得したが、全会話、インラインレビュー、関連コミットの全取得と内容分類は未完。全件棚卸し PARTIAL。

|対象|事象・層|証拠と限界|
|---|---|---|
|[Memo #429](https://github.com/tetsujisugimori-coder/memo/issues/429)|2タブの無警告消失、整合性・競合|架空データ、実データ被害の証明ではない|
|[Memo #463](https://github.com/tetsujisugimori-coder/memo/issues/463)|旧版が旧保存先を書き共有状態に影響、最新性・原子性|P1 HOLD|
|[Memo #467](https://github.com/tetsujisugimori-coder/memo/issues/467)|同期フォルダーの新→旧配送で本文が旧版に置換、最新性|隔離再現|
|[Memo #472](https://github.com/tetsujisugimori-coder/memo/issues/472)|同一オリジン旧DB書込み・旧SW再有効化、最新性|既報 FAIL、全経路の網羅確認は未了|
|[Memo #476](https://github.com/tetsujisugimori-coder/memo/issues/476)|巻戻りと独立台帳、原稿救済|[研究方針共有](https://github.com/tetsujisugimori-coder/memo/issues/476#issuecomment-7623718251) を読戻し済み|
|[Calculator #121](https://github.com/tetsujisugimori-coder/calculator-memo/issues/121)|localStorageに原子的CASなし、原子性・競合|Stage3B 実保存 HOLD|
|[Calculator #128](https://github.com/tetsujisugimori-coder/calculator-memo/issues/128)|隔離 IndexedDB、原子性|過去の限定PASSを媒体や実データに拡張しない|
|[Calculator #146](https://github.com/tetsujisugimori-coder/calculator-memo/issues/146)・[ #152](https://github.com/tetsujisugimori-coder/calculator-memo/issues/152)|iPhone実機の保存・復旧|NOT_TESTED|

共通課題は巻戻り、原子的な競合制御、復旧と実機検証。Memo固有は旧版・Service Worker・既存共有データへの複数経路、Calculator 固有は当該製品の保存モデル・段階別適用。原因、修正履歴、再発状況と全対象の層分類は引き続き確認が必要。
