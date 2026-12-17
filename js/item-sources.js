"use strict";
(() => {
  const {aliases, fix, routes} = window.IRUNA_SOURCES_112;
  const canonical = id => Object.hasOwn(aliases,id) ? aliases[id] : id;
  const visible = item => canonical(item.アイテムID) === item.アイテムID;
  const same = (a,b) => canonical(a) === canonical(b);
  const stage = value => String(value ?? "").replace(/クレセントムーン[（(]再々再強化版[)）]/g,"クレセントムーン(覚醒版)").replace(/\s*[（(](再[々再]*)?強化(版|[1-9１-９])?[)）]/g,
    (_,repeat,n) => "(強化" + (Number(n?.normalize("NFKC")) || 1+(repeat?.length||0)) + ")");
  const pending = new Set(window.IRUNA_SOURCES_112.pending);
  const display = item => {
    const id=item.アイテムID;
    const name=id==="CN000057" ? "クレセントムーン(覚醒版)" : fix[id] || stage(item.名前);
    return {...item, 名前:name, oldName:item.oldName||item.名前||"", reviewId:pending.has(id)?id:""};
  };
  const manual = [], sources = new Map();
  const list = id => [...(sources.get(canonical(id)) || [])];
  const add = (id,line) => {
    const key = canonical(id);
    if (!sources.has(key)) sources.set(key,new Set());
    sources.get(key).add(line);
  };
  for (const {ids,method,place} of routes) {
    for (const id of new Set(ids.map(canonical))) {
      manual.push({id,method,place});
      add(id,method+" · "+place);
    }
  }
  const active = r => String(r.有効).toUpperCase() !== "FALSE";
  function index(data,forge) {
    const monsters = new Map(data.monsters.filter(active).map(m=>[m.モンスターID,m.名前]));
    const recipes = new Map(data.recipes.filter(active).map(r=>[r.レシピID,r]));
    for (const d of data.drops.filter(active)) {
      const name=monsters.get(d.モンスターID);
      if (name && !/未確認|要確認/.test(d.確認状態))
        add(d.アイテムID,["ドロップ",name,d.難易度,d.条件].filter(Boolean).join(" · "));
    }
    for (const r of data.results.filter(active)) {
      const recipe=recipes.get(r.レシピID);
      if (recipe && recipe.生産種別!=="強化" && r.結果区分!=="強化")
        add(r.完成アイテムID,"生産 · "+stage(recipe.レシピ名)+(r.結果区分==="通常"?"":" · "+r.結果区分));
    }
    for (const f of forge) add(f.to,[f.from?"鍛冶強化":"鍛冶作成",f.place,f.npc,f.legacy?"旧資料・現行未確認":""].filter(Boolean).join(" · "));
  }
  function prepare(rows) {
    for (const r of rows) {
      if (!visible(r) && r.入手先 && !/未確認|不明|未登録/.test(r.入手先))
        add(r.アイテムID,[r.入手区分,r.マップ,r.入手先].filter(Boolean).join(" · "));
    }
    return rows.map(r=>{
      const item=display(r), lines=list(r.アイテムID);
      if (["SW000108","SW000036","SW000301"].includes(r.アイテムID)) item.サブ分類="刀";
      if (lines.length && (!item.入手先 || /^(未確認|不明|未登録)$/.test(item.入手先))) {
        item.入手先=lines[0]+(lines.length>1?" ほか"+(lines.length-1)+"件":"");
      }
      return item;
    });
  }
  window.IrunaItemSources={stage,display,prepare,index,canonical,same,visible,list,manual,aliases};
})();
