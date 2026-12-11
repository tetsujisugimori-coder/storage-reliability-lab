# 第2次 既存記録の確認（限定）

確認日 2026-12-12 JST。主体: /root/inventory、環境: Work Cloud、GitHub connector。取得結果は GitHub の当時のメタデータ／既報であり、既報の原ログを再実行・独立取得したものではない。

## 固定版
- SRL [#2](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/2) Draft HEAD a7c6ea76ac1b74341a8de609c8b2b1c34c0bc218 tree 5858d69e6d563aa6f6a53235d9cec5904873ff2d。
- SRL [#3](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/3) Draft、#2 を基底とする積み重ね、HEAD 382154df6d62361ffc71b5b23089cbbf4a9f0710 tree 8c889b40edab089391a4e96984c0ec95edd597d4。本文に正式CI 1/1・独立審査の限定PASS、原ログZIP取得と成果物照合の既報。正式保全は別判定。
- Memo-Nexus [#479](https://github.com/tetsujisugimori-coder/memo/pull/479) Draft HEAD d1771339700b95f40e4bd82341471a330bd85a7b tree d79aa9a30a8f525e218cd56919cbe848f1f8701b。本文に専用CI 4/4 と限定実験、別担当独立審査の既報。Windows通常Edge・実NTFS・外部媒体は NOT_TESTED、通常利用と移行は HOLD。
- 中央規約: [PR #43](https://github.com/tetsujisugimori-coder/git-preservation-gate/pull/43) merge 済み、merge commit 4b358f8ed53fa03d2ea4dbcbbbe72f388f706f99。main README により v0.5.0 が中央新規審査に発効。既存契約は個別移行。Drive の合成試験成功と原証拠運用認定 HOLD は別。

## 実記録と仮説
- [#429](https://github.com/tetsujisugimori-coder/memo/issues/429): 旧固定版の合成2タブで一方の変更が消え、双方が保存済みと表示されたとの観測記録。実利用者の消失の確認ではない。
- 同Issueの[旧版混在の反例](https://github.com/tetsujisugimori-coder/memo/issues/429#issuecomment-7381025740): 隔離Windows Edgeの同一origin OPFSで、新版がBへ切替後に旧版がAへ7出力、共有保存状態を旧Aの「保存済み」に上書き。実フォルダーやPWAの試験ではない。
- [旧版の停止注意](https://github.com/tetsujisugimori-coder/memo/issues/429#issuecomment-7392339322): #462 固定版の隔離Edgeで、非表示イベントを合成発火すると保留保存とドラフトミラーが動いた。タブを閉じること自体に保存発火リスクがあるため、実原稿と進行中保存の状態を把握せず一律に終了させない。
- 新規Webクリップで添付確定→本文前に停止すると孤立が生じうる件は[静的ソース上の仮説](https://github.com/tetsujisugimori-coder/memo/issues/429#issuecomment-7618014607)。製品実再現ではない。
- PR #479 は無改変旧版が同一オリジン・同一プロファイルに復帰する対照を FAIL と記述。データと受領票同時巻戻りは最新性 UNKNOWN。

## 緊急対策
[既存 #476](https://github.com/tetsujisugimori-coder/memo/issues/476) で隔離キット・原稿救済・実機適格性を追跡。[既存 #429](https://github.com/tetsujisugimori-coder/memo/issues/429) が競合受付。[中央 #48](https://github.com/tetsujisugimori-coder/git-preservation-gate/issues/48) は同時巻戻りの横断研究で、Windows限定受入に巨大クラウド基盤を前提としない。安全に原稿を保全し、版・プロファイル・保存先・進行中保存を特定し、新旧writerを分離し、不確実時は確定領域へ書かないことが優先。実運用への適用は別途試験・受入が必要。

## 棚卸し
第1次 [memo-audit](https://github.com/tetsujisugimori-coder/storage-reliability-lab/blob/a7c6ea76ac1b74341a8de609c8b2b1c34c0bc218/research/docs/memo-audit.md) に229 Issue・249 PR・389会話コメントと記載。候補402件、関連語の要手動判定41件、出力候補1件、未一致34件。自動候補分類であり全件手動確定と全PRインラインレビュー通読は未完、#274 は410削除済み。削除本文や非公開履歴は対象外。

GitHub issue search で作成日時 > 2026-12-11T07:54:04Z の is:issue と is:pr を各 top 100 で検索し該当0件。更新日時同条件の検索では #476 と #429 の2件を取得。検索インデックスの遅延、既存コメントの完全な差分、削除済みを担保せず、完全棚卸しとはしない。

## 未実施
関連7プロジェクトすべての確認・新規共有、全レビューの精査、実現用領域の状態確認、各ワークフロー原ログの再取得は未実施。投稿は行っていない。
確認時刻: 2026-12-11 22:36:32 JST
