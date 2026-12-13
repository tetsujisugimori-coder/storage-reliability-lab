# FX・FY 実行票

実行担当は主任から委任された Codex サブエージェント `/root/switch`。2026-12-14 06:12 JST、ギャラリアの Codex Local、Windows、Node.js 24.20.0、SQLite 3.53.4。仕様 SRL23-FX-FY-SQLITE/1。新規の合成専用SQLite、実Ed25519を使用した。書込み接続は `synchronous=FULL`、観測は別の読取り専用接続。ブラウザーとポートを使用していない。

| 範囲 | 結果 |
| --- | --- |
| FX 14対照 | 停止拒否、参加する旧側書込み拒否、後着書込み、同一世代の異内容、部分候補、同サイズ添付差替え、実バイト不一致、署名改変、期限切れ・差替え、候補変更、ステージ中止、切替中止、成功応答喪失、別接続の同時書込み要求 |
| FY 4対照 | 新規編集を保持した別復帰バンク、確定間近の新規編集で旧復帰候補を拒否、中止後の新領域保護と再試行、旧領域への後着変更を別資料として取り出し |
| 合成結果 | 18/18 PASS。実SQLiteから、確定トランザクション保持中の別接続に `SQLITE_BUSY` を観測。確定後に応答を失った対照は、同じ試行の新接続で受領票と正本を確認した。 |

| 操作実行 | 実行ID | 原票SHA-256 |
| --- | --- | --- |
| [通常切替から新しい復帰バンクまで](evidence/final-normal.json) | `91f0e468-c568-4a15-b7a7-4034d64eab3c` | `b4f2247ee4c0ad2ca1d5243b6589b85e8e56959c63aa9b189a8dd3d5c77f3e14` |
| [旧側の停止拒否](evidence/final-source-refusal.json) | `9767370d-c54f-4f8e-8ccb-a1a0df1132fb` | `24c7c382722a6b781e8f1780719a3148991a53b4980f92ba0926ab3d258d6d38` |
| [承認後の後着書込み](evidence/final-late-write.json) | `be83be2d-a6cb-4efc-8797-5cf04cf1977e` | `e2866787ecde8dc00f43cb19e4450d754c48b52b2ff7e77f1173c060efe0cddd` |
| [確定前中止と再試行](evidence/final-commit-abort.json) | `0c093dd8-42a1-4922-b101-fa082ad66e56` | `5c18dcf45ab8a1d5f8743e3c715224b6baf41a8c1c2a91cf425e912e2839488a` |
| [確定後の応答喪失](evidence/final-lost-response.json) | `c86eaa54-7b2d-4dfb-90a9-88ad81e1e1b8` | `a9f3daff7c2137166ec8443db86ce63ac69fd4e27d2269021ee6803a1c8a9377` |

[最終TAP原票](evidence/tests-final.tap) SHA-256 `7eaa48194503e26cc0864b9c3bbe016fc31bb1379e8b65e16498ed48b0ead36f`。初版の16件の原票と操作JSONを同じ `evidence` に保持した。

切替前後の故障は明示的な論理注入。Windowsの電源断、OSプロセスの強制終了、実ディスク容量障害、製品のIndexedDBをまたぐ確定、実原稿の移行、独立した物理障害領域は NOT_TESTED。現行製品 `b902c990a8f5e5a826cfa475db6de7490ced4da7` では `backup-workspace/storage.js` の `advanceEditorTransfer` にある通常編集バンクの確定HOLDをローカルで照合した。この実験から同フェンスを緩和しない。
