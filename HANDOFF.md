# IrunaDB v3.0.107 引き継ぎ

- 比較基準は v3.0.106 のコミット 6108d13。ローカルに backup/build-v3.0.106 を保存した。
- 修正前後の全能力と補正元は REPORT.md。再現構成は tests/fixtures/samurai-build.json。
- 集計は js/app-v3.0.55.js の collectTotalData。装備の確認済み差分と心眼Lv3は data/build-verified-effects.js。既存の装備ID、クリスタID、共有ビルドと保存データの形式を維持。
- 登録行の条件は共通評価へ渡す。複合能力は定義済みの組だけ分解し、固定値と割合は別扱い。意味が重複する条件欠落の後追い行は確認できたID単位で無効化する。
- 参照先URLは今回追加したデータと画面には含めていない。未確認のクリーンヒット率、実効戦闘式、戦闘状態や装備の網羅的な検証は REPORT.md を参照。
