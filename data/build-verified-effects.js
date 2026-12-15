"use strict";
window.IRUNA_BUILD_VERIFIED_EFFECTS = {
  "effectCorrections": {
    "CREFF001639": {"有効": false},
    "CREFF001528": {"有効": false},
    "CREFF001714": {"能力ID": "無属性に物理", "表示文": "無属性に物理+7%"},
    "CREFF001603": {"有効": false}
  },
  "effects": [
    {
      "効果ID": "V3107_BD000273_クリーンヒットダメージ",
      "アイテムID": "BD000273",
      "能力ID": "クリーンヒットダメージ",
      "値": 10,
      "単位": "%",
      "条件グループID": "",
      "効果種類": "加算",
      "表示文": "クリーンヒットダメージ+10%",
      "有効": true
    },
    {
      "効果ID": "V3107_AD000997_クリーンヒットダメージ",
      "アイテムID": "AD000997",
      "能力ID": "クリーンヒットダメージ",
      "値": 10,
      "単位": "%",
      "条件グループID": "",
      "効果種類": "加算",
      "表示文": "クリーンヒットダメージ+10%",
      "有効": true
    },
    {
      "効果ID": "V3107_BD000273_MaxHP・MP",
      "アイテムID": "BD000273",
      "能力ID": "MaxHP・MP",
      "値": 30,
      "単位": "%",
      "条件グループID": "BUILD107_IGNITE",
      "効果種類": "加算",
      "表示文": "MaxHP・MP+30%",
      "有効": true
    }
  ],
  "conditions": [
    {
      "条件ID": "BUILD107_IGNITE_ONLY",
      "条件グループID": "BUILD107_IGNITE",
      "条件項目": "状態",
      "演算子": "=",
      "比較値ID": "イグナイト中",
      "表示文": "イグナイト中",
      "有効": true
    }
  ],
  "skillEffects": [
    {
      "スキルID": "SAMSK000003",
      "効果ID": "BUILD107_SHINGAN_CH",
      "能力ID": "クリーンヒットダメージ",
      "値": 20,
      "単位": "%",
      "適用Lv": 3,
      "条件グループID": "BUILD107_SHINGAN_BLADE",
      "表示文": "刀装備時、クリーンヒットダメージ+20%",
      "ビルド反映": "TRUE",
      "有効": "TRUE"
    }
  ],
  "skillConditions": [
    {
      "条件ID": "BUILD107_SHINGAN_BLADE_ONLY",
      "条件グループID": "BUILD107_SHINGAN_BLADE",
      "条件項目": "武器種",
      "演算子": "=",
      "比較値ID": "刀",
      "表示文": "刀装備",
      "有効": "TRUE"
    }
  ]
};
