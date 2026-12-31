"use strict";
(() => {
  const db = window.IRUNA_LOCATION_DATA;
  const factory = "ジンジャーブレッド工房", room = factory + "・検品室";
  const meta = {イベントID:"xm-2026",確認日:"2026-12-17",確認状態:"資料確認・実機未検証",有効:true};
  const effects = window.IRUNA_XMAS_2026_EFFECTS = [];
  const items = new Map();
  function add(key, name, category, source, description, stats=[], extra={}) {
    const id = "XM26_" + key;
    const weapon = category==="武器" ? "杖" : "";
    const slot = category==="アルクリスタ" ? "アポストリア" : category;
    const item = {アイテムID:id,名前:name,分類:category,サブ分類:weapon||category,表示分類:weapon||category,
      武器種:weapon,装着可能箇所:stats.length?slot:"",基礎ATK:"",基礎DEF:"",スロット数:"",
      説明文:description,特殊性能:"",入手区分:source?"ドロップ":"イベント",入手先:source||"クリスマス2026（詳細未確認）",
      マップ:source==="ジンジャーマン"?room:source?factory:"",実装日:"2026-12-16",有効:true,計算対象:!!stats.length,...extra};
    db.items.push(item);
    items.set(key,item);
    stats.forEach(([stat,value,unit=""],i)=>{
      const label=stat+(value>0?"+":"")+value+unit;
      item.説明文 += (item.説明文?" ":"")+label;
      effects.push({効果ID:id+"_"+i,アイテムID:id,能力ID:stat,値:value,単位:unit,効果種類:"加算",
        条件グループID:"",数式:"",丸め処理:"",表示文:label,表示順:i+1,有効:true});
    });
  }
  add("ROD","ジンジャーロッド","武器","ジンジャーマン","公式紹介値 ATK340〜350（最大品質未確認）",
    [["MATK",30,"%"],["MaxHP",25,"%"],["異常耐性",20,"%"],["VIT",10]],{基礎ATK:340,基礎DEF:0,スロット数:"0〜2"});
  add("AL","ジンジャーマン","アルクリスタ","ジンジャーマン","",
    [["アイテム回復",20,"%"],["アイテムディレイ",-1,"秒"],["異常耐性",10,"%"]]);
  add("CAP","キョップキャップ","追加","キョップ","DEF10〜30",
    [["STR",10],["VIT",10],["CRT",10]],{基礎ATK:0,基礎DEF:10});
  add("GINGER","くわえジンジャー","追加","リースバリ","DEF10〜30",
    [["INT",10],["AGI",10],["DEX",10]],{基礎ATK:0,基礎DEF:10});
  add("BAG","工房の香り袋","特殊","","DEF0〜2",
    [["MaxHP",22,"%"],["異常耐性",20,"%"],["凍結時間",-30,"%"]],
    {基礎ATK:0,基礎DEF:0,特殊性能:"防御時に一部の状態異常を確率で解除（発動率未確認）"});
  add("BREAD","ジンジャーブレッド","回復","キョップ、リースバリ、交換、クエスト","凍結解除・HP16%回復");
  add("EGG1","キョップの卵","消費","","島でキョップを育成できる卵");
  add("EGG2","リースバリの卵","消費","","島でリースバリを育成できる卵");
  add("EMOTE","エモチケット13","消費","","花火1のエモーションを解放");
  add("TICKET","工房のチケット","収集品","ジンジャーマン","イベント交換用。クエストでも入手可能。");
  add("STONE","かまどの石材","収集品","キョップ","");
  add("FLOUR","ふわふわ小麦粉","収集品","キョップ","");
  add("WOOD","工房特注の薪","収集品","リースバリ","");
  add("SUGAR","さらさらシュガー","収集品","リースバリ","");
  [factory,room].forEach((name,i)=>db.maps.push({...meta,マップID:"MAP_XM26_"+i,マップ名:name,期間限定:true,エピソード:"イベント"}));
  function encounter(key,name,level,element,boss,keys) {
    const id="MON_XM26_"+key;
    db.monsters.push({...meta,モンスターID:id,名前:name,Lv下限:level,Lv上限:level,属性:element,種別:boss?"ボス":"通常",難易度:""});
    db.spawns.push({...meta,出現ID:"SP_"+id,モンスターID:id,マップID:"MAP_XM26_"+Number(boss),出現条件:"クリスマスイベント"});
    keys.forEach((k,i)=>db.drops.push({...meta,ドロップID:id+"_"+(i+1),モンスターID:id,
      アイテムID:items.get(k).アイテムID,ドロップ枠:boss&&i>=2?"":i+1,"ドロップ率(%)":"",難易度:"",条件:boss&&i>=2?"レア枠の第3・第4は情報源で順序不一致・要実機確認":""}));
  }
  encounter("K","キョップ",410,"地",false,["STONE","FLOUR","BREAD","CAP"]);
  encounter("R","リースバリ",410,"風",false,["WOOD","SUGAR","BREAD","GINGER"]);
  encounter("G","ジンジャーマン",430,"無",true,["TICKET","TICKET","AL","ROD"]);
})();
