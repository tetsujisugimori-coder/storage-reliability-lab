"""Prepare a local copy of the backup labels for product UX review."""

import argparse
from difflib import unified_diff
from pathlib import Path


CHANGES = {
    "index.html": (
        ("メモと添付、コレクション、タグを収録します。保存先設定、完全削除の履歴、未保存の原稿は収録対象外です。",
         "標準ZIPは保存済みメモと添付の控えです。コレクション、タグ、テーマを含みます。完全削除の履歴、未保存原稿、競合原稿、端末の保存先設定は含みません。別プロファイルでは削除履歴の照合結果によって通常取り込みが停止します。"),
        ("<a href=\"backup-workspace/index.html\">完全バックアップ・隔離復元</a>",
         "<a href=\"backup-workspace/index.html\">完全バックアップ・隔離復元</a>\n"
         "          <p class=\"settings-note\">完全バックアップ（.mnbackup）は保存を止めてから取得します。別に保管した確定記録と照合して隔離復元できます。</p>"),
    ),
    "storage-guide.html": (
        ("完全バックアップZIP", "バックアップZIP"),
        ("バックアップ時点への巻き戻しではありません", "標準ZIPの通常取り込み条件"),
        ("復元は、現在のデータへの追加・更新です。バックアップにない既存メモは削除しません。同じIDのメモとコレクションは、バックアップ側の更新日時が厳密に新しい場合だけ採用し、同日時では既存を維持します。",
         "ZIPに対応する端末内の照合記録と削除履歴を確認します。照合できないときは停止します。同じIDの既存メモと添付は保持し、完全削除済みのIDは追加しません。別環境の全件移行は完全バックアップ・隔離復元で確認します。"),
        ("完全バックアップでは、追加・更新・既存維持・スキップのメモ一覧や、添付などの変更、注意事項を確認します。",
         "取込み画面で、既存として保持するメモ、スキップの理由、変更内容と注意事項を確認します。"),
        ("通常のMarkdown ZIPも取り込めます。完全バックアップとは扱いが異なります。",
         "通常のMarkdown ZIPも取り込めます。設定から書き出した標準ZIPとは扱いが異なります。"),
    ),
    "backup-workspace/index.html": (
        ('<h2>このブラウザーから取得</h2>',
         '<h2>このブラウザーから取得</h2>\n'
         '        <p>ここで保存するのは .mnbackup 本体です。復旧に使う確定記録、独立に控えたSHA-256と世代番号は別に保管してください。保存時の条件が揃わない場合は部分バックアップになります。</p>'),
    ),
}


def make_patch(app):
    edits = []
    for name, changes in CHANGES.items():
        before = (app / name).read_text(encoding="utf-8")
        after = before
        for old, new in changes:
            if old not in after:
                raise ValueError(f"Expected fixed text missing in {name}")
            after = after.replace(old, new)
        edits.extend(unified_diff(before.splitlines(keepends=True), after.splitlines(keepends=True),
                                 fromfile=f"a/{name}", tofile=f"b/{name}"))
    return "".join(edits).encode("utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("fixed_app", type=Path)
    parser.add_argument("new_patch", type=Path)
    args = parser.parse_args()
    with args.new_patch.open("xb") as stream:
        stream.write(make_patch(args.fixed_app))
