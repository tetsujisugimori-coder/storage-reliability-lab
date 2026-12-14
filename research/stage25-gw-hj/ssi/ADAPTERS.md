# 三系統SSI合成イベント契約
第25次HGの追加固定候補。Memo-Nexus、Calculator Memo、EAMの合成イベントを原稿/ノート/証拠ID、世代、イベントID、状態、SHA-256、証拠参照へ変換する。製品ソースへの接続、証拠参照の真正性や実データのdigestの独立確認は未実装。証拠参照・digestは合成イベントの形式制約のみであり正式保全の証明ではない。
- memoAdapter：manuscriptId、revision → 原稿ID・世代。transaction_completeはDB保存、independent_readbackは別読戻し、mirror_verifiedはミラー確認。
- calculatorAdapter：noteId、revision → ノートID・世代。commit_complete、independent_readback、projection_verifiedをSSI状態に対応させる。
- eamAdapter：evidenceId、generation → 証拠ID・世代。receipt_issuedをDB保存と扱わず、独立取得の後に媒体保全・隔離復元の合成候補を認める。
- Projection：source+IDで名前空間を分け、世代別結果を保持する。遅延完了を新世代の完了と扱わず、同世代のhash競合では証拠状態を保留表示。要求段階に先行観測がなければHOLD。入力イベントIDの重複不整合を拒否。
- 試験方法：Node v24.24.0、`node --test --test-reporter=tap adapters.test.mjs`。合成9件PASS。既存SSI本体とは別候補。本体のハッシュ変更なし。
