const layers = ['完全性', '整合性', '原子性', '永続性', '最新性', '復旧可能性'];
const unobserved = 'UNKNOWN';
let storedGeneration = 2;
let witnessGeneration = 2;
let recoveryKey = true;
let acknowledgedDb = false;
let restored = false;

function layerUpdate(message) {
  show('layers-result', message);
  const matched = storedGeneration === witnessGeneration;
  const proof = acknowledgedDb ? '合成確認' : unobserved;
  const current = witnessGeneration === null ? unobserved : matched ? '下限一致・後着UNKNOWN' : 'HOLD　旧世代';
  const restorable = !recoveryKey ? 'HOLD　鍵なし' : restored && matched ? '合成復元一致' : unobserved;
  const values = [proof, proof, proof, proof, current, restorable];
  find('layers-status').replaceChildren(...layers.map((label, i) => {
    const row = document.createElement('p');
    row.textContent = `${label}　${values[i]}`;
    return row;
  }));
}

find('layers-confirm').onclick = () => {
  acknowledgedDb = true; storedGeneration = 2; witnessGeneration = 2; recoveryKey = true; restored = false;
  layerUpdate('合成世代2のDB確定と保全先の読戻しを観測。');
};
find('layers-rollback').onclick = () => {
  storedGeneration = 1; restored = false;
  layerUpdate('保全先に世代1が伝播。下限の世代2を確認できれば復元を停止。');
};
find('layers-witness').onclick = () => {
  witnessGeneration = null; restored = false;
  layerUpdate('独立台帳に到達できず、最新性はUNKNOWN。');
};
find('layers-key').onclick = () => {
  recoveryKey = false; restored = false;
  layerUpdate('復旧鍵なし。暗号化したコピーの復元はHOLD。');
};
find('layers-restore').onclick = () => {
  restored = acknowledgedDb && recoveryKey && storedGeneration === witnessGeneration;
  layerUpdate(restored ? '合成の隔離先で本文・添付・参照が一致。' : '復元はHOLD。世代または鍵を確認してください。');
};
layerUpdate('保存と復元を比較する合成対照です。');
