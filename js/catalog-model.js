"use strict";
(() => {
  const fields = ["鍛冶", "木工", "裁縫", "彫金", "錬金術", "調理"];
  const key = "irunadb.craft.user.v1";
  const normalize = value => (globalThis.IrunaItemSources?.stage(value) ?? String(value ?? "")).normalize("NFKC").toLowerCase().replace(/\s/g, "");
  function validate(data) {
    if (data?.schemaVersion !== 1) throw new Error("生産データの形式が未対応です");
    const ids = {};
    const idKeys = {items:"アイテムID", maps:"マップID", monsters:"モンスターID", spawns:"出現ID", drops:"ドロップID", recipes:"レシピID", materials:"素材行ID", results:"完成品行ID"};
    for (const [table, idKey] of Object.entries(idKeys)) {
      if (!Array.isArray(data[table])) throw new Error(`${table}がありません`);
      ids[table] = new Set();
      for (const row of data[table]) {
        if (typeof row[idKey] !== "string" || !row[idKey] || ids[table].has(row[idKey])) throw new Error(`${table}のIDが不正または重複しています`);
        ids[table].add(row[idKey]);
      }
    }
    const ref = (row, field, table) => { if (!ids[table].has(row[field])) throw new Error(`${field}の参照先がありません`); };
    const count = n => { if (!Number.isInteger(n) || n < 1) throw new Error("個数が不正です"); };
    data.recipes.forEach(r => {
      if (!fields.includes(r["生産分野"]) || !Number.isInteger(r["レシピLv"]) || r["レシピLv"] < 0) throw new Error("生産Lvが不正です");
      const requirements = requiredLevels(r);
      if (!requirements || typeof requirements !== "object" || Array.isArray(requirements) || Object.entries(requirements).some(([f,n]) => !fields.includes(f) || !Number.isInteger(n) || n < 0)) throw new Error("他必要Lvが不正です");
    });
    data.materials.forEach(r => { ref(r,"レシピID","recipes"); ref(r,"素材アイテムID","items"); count(r["必要個数"]); });
    data.results.forEach(r => { ref(r,"レシピID","recipes"); ref(r,"完成アイテムID","items"); if (r["完成個数"] !== null) count(r["完成個数"]); if (!["通常","大成功A","大成功B","強化"].includes(r["結果区分"])) throw new Error("完成品区分が不正です"); });
    data.maps.forEach(r => { if (typeof r['マップ名'] !== 'string' || !r['マップ名'].trim()) throw new Error('マップ名が不正です'); });
    data.monsters.forEach(r => {
      if (typeof r['名前'] !== 'string' || !r['名前'].trim()) throw new Error('モンスター名が不正です');
      const min=r['Lv下限'],max=r['Lv上限'];
      if (!(min === '' && max === '') && (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min)) throw new Error('モンスターLvが不正です');
    });
    data.spawns.forEach(r => { ref(r,"モンスターID","monsters"); ref(r,"マップID","maps"); });
    data.drops.forEach(r => { ref(r,"モンスターID","monsters"); ref(r,"アイテムID","items"); if (r["ドロップ率(%)"] !== "" && (!Number.isFinite(r["ドロップ率(%)"]) || r["ドロップ率(%)"] < 0 || r["ドロップ率(%)"] > 100)) throw new Error("ドロップ率が不正です"); });
    const aliases=data.itemAliases||[],aliasIds=new Set();
    if(!Array.isArray(aliases))throw new Error('同一アイテムの照合形式が不正です');
    const canonicalIds=new Set(aliases.map(r=>r.canonicalId));
    for(const row of aliases){
      if(!ids.items.has(row.aliasId)||!ids.items.has(row.canonicalId)||row.aliasId===row.canonicalId||aliasIds.has(row.aliasId)||canonicalIds.has(row.aliasId)||!row.url||!row.reason)throw new Error('同一アイテムの照合ID・根拠が不正です');
      aliasIds.add(row.aliasId);
    }
    return data;
  }
  function relatedItemIds(data,id){const canonical=(data.itemAliases||[]).find(r=>r.aliasId===id)?.canonicalId||id;return new Set([canonical,...(data.itemAliases||[]).filter(r=>r.canonicalId===canonical).map(r=>r.aliasId)]);}
  function groupDrops(data,rows){
    const aliases=new Map((data.itemAliases||[]).flatMap(r=>[[r.aliasId,r.canonicalId],[r.canonicalId,r.canonicalId]])),groups=new Map();
    for(const row of rows){
      const canonical=aliases.get(row['アイテムID']);
      const key=canonical?JSON.stringify([canonical,...['モンスターID','ドロップ枠','ドロップ率(%)','難易度','条件','イベントID'].map(k=>row[k])]):row['ドロップID'];
      if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);
    }
    return [...groups.values()];
  }
  const defaults = () => ({levels:Object.fromEntries(fields.map(f => [f,0])), favorites:[]});
  function mergeLocations(base, extra) {
    if (!extra) return base;
    if (extra.schemaVersion !== 1) throw new Error("入手先データの形式が未対応です");
    const keys={items:"アイテムID",maps:"マップID",monsters:"モンスターID",spawns:"出現ID",drops:"ドロップID"};
    const next={...base,updatedAt:extra.updatedAt || base.updatedAt};
    for(const [table,key] of Object.entries(keys)) {
      if(!Array.isArray(extra[table]))throw new Error(`${table}の補足データが不正です`);
      const rows=new Map(base[table].map(r=>[r[key],r]));
      const updates=extra.updates?.[table] || [];
      if(!Array.isArray(updates))throw new Error("入手先の更新形式が不正です");
      if(updates.length && !['maps','monsters','drops'].includes(table))throw new Error('この種類の入手先更新はできません');
      const updated=new Set();
      for(const row of updates){
        if(!rows.has(row[key]) || updated.has(row[key]))throw new Error("入手先の更新IDが不正です");
        const old=rows.get(row[key]);
        if(table==='drops' && Object.keys(row).some(field=>!['出典ID','出典URL','確認日','確認状態','備考'].includes(field)&&row[field]!==old[field]))throw new Error('ドロップの照合では参照先・条件・確率を置換できません');
        if((table==='maps'&&old['マップ名']!==row['マップ名'])||(table==='monsters'&&old['名前']!==row['名前']))throw new Error("別の場所・モンスターへの置換はできません");
        rows.set(row[key],{...old,...row});updated.add(row[key]);
      }
      for(const row of extra[table]){if(rows.has(row[key]))throw new Error("入手先の補足IDが重複しています");rows.set(row[key],row);}
      next[table]=[...rows.values()];
    }
    return validate(next);
  }
  const requiredLevels = recipe => JSON.parse(recipe["他必要Lv"] || "{}");
  const canCraft = (recipe, settings) => !String(recipe["確認状態"] || "").startsWith("要確認") && recipe["レシピLv"] <= settings.levels[recipe["生産分野"]] + 10 && Object.entries(requiredLevels(recipe)).every(([f,n]) => settings.levels[f] >= n);
  function moveFavorite(list, id, offset) {
    const next = [...list], index = next.indexOf(id), target = index + offset;
    if (index < 0 || target < 0 || target >= next.length) return next;
    [next[index],next[target]] = [next[target],next[index]]; return next;
  }
  function mergeAdditions(data, additions) {
    const next={...data};
    for(const table of ["items","recipes","materials","results","maps","monsters","spawns","drops"]) {
      next[table]=[...data[table],...additions[table]];
    }
    for(const [table,id,patches] of [
      ["recipes","レシピID",additions.recipeUpdates],
      ["monsters","モンスターID",additions.monsterUpdates],
      ["drops","ドロップID",additions.slotUpdates]
    ]){
      const changes=new Map(patches.map(row=>[row[id],row]));
      next[table]=next[table].map(row=>{
        const change=changes.get(row[id]);
        if(!change)return row;
        if(table==="drops"){
          if(row.ドロップ枠!==""||row.モンスターID!==change.モンスターID||row.アイテムID!==change.アイテムID)return row;
          return {...row,...change,確認日:"2026-12-17",備考:"枠順を資料照合。確率は未確認。"};
        }
        if(table==="monsters"&&row.Lv下限!=="")return row;
        if(table==="recipes"&&row.生産種別!=="未確認")return row;
        return {...row,...change};
      });
    }
    if(additions.requirements){
      const levels=new Map(additions.requirements.map(r=>[r.レシピID,r.他必要Lv]));
      for(const r of additions.recipes){
        if(r.掲載分野&&(!Array.isArray(r.掲載分野)||!r.掲載分野.includes(r.生産分野)||r.掲載分野.some(f=>!fields.includes(f))))throw Error("掲載分野が不正です");
      }
      next.recipes=next.recipes.map(r=>levels.has(r.レシピID)&&r.他必要Lv==="{}"?{...r,他必要Lv:levels.get(r.レシピID)}:r);
    }
    if(additions.materialLinks){
      const names=new Map(next.items.map(item=>[item.アイテムID,item.名前]));
      next.materialLinks=new Map();
      for(const {name,material,drop} of additions.materialLinks){
        if(!name||normalize(name)!==normalize(names.get(material))||normalize(name)!==normalize(names.get(drop))||material===drop||next.materialLinks.has(material)||next.materialLinks.has(drop))throw Error("素材名の関連付けが不正です");
        next.materialLinks.set(material,drop);
        next.materialLinks.set(drop,material);
      }
    }
    return validate(next);
  }
  const api = {mergeAdditions,fields,key,normalize,validate,mergeLocations,defaults,requiredLevels,canCraft,moveFavorite,relatedItemIds,groupDrops};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else window.IrunaCatalogModel = api;
})();
