'use strict';
const fs=require('node:fs'),vm=require('node:vm'),test=require('node:test'),assert=require('node:assert/strict');
const read=file=>fs.readFileSync(file,'utf8'), w={},ctx=vm.createContext({window:w});
for (const file of ['data/catalog','data/production-2026-12-09','data/locations','data/christmas-2026','data/wiki','js/catalog-model','data/equipment-v3.0.87','data/event-items-v3.0.88','data/latest-items-v3.0.94','data/november-locations','data/forge','data/update-2026-11-25','data/catalog-additions-109','js/wiki-data'])vm.runInContext(read(file+'.js'),ctx);
const a=w.IRUNA_ADDITIONS_109, m=w.IrunaCatalogModel;
const original=w.IrunaWikiData.mergeCatalog(m.mergeLocations(w.IRUNA_CATALOG_DATA,w.IRUNA_LOCATION_DATA));
const data=m.mergeAdditions(original,a);
const byId=new Map([...data.items,...require('../data/db.json').data.items].map(i=>[i.アイテムID,i.名前]));
test('catalog additions have valid references and no public source links',()=>{
 m.validate(data);
 assert.equal(a.recipes.length,101);
 assert.equal(new Set(a.recipes.map(r=>r.レシピ名)).size,101);
 assert.doesNotMatch(JSON.stringify(a),/https?:|ameblo/i);
 for (const f of ['index.html','service-worker.js'])assert(read(f).includes('data/catalog-additions-109.js'));
 for(const r of a.recipes){
   assert(a.materials.some(x=>x.レシピID===r.レシピID));
   assert(a.results.some(x=>x.レシピID===r.レシピID&&x.結果区分==='通常'));
 }
});
test('new forge links include cost and resolve all material quantities',()=>{
 const keys=new Set(w.IRUNA_FORGE.map(f=>[f.place,f.from,f.to].join()));
 assert.equal(a.forge.length,32);assert.equal(a.forge.filter(f=>f.from).length,26);
 for(const f of a.forge){
   const key=[f.place,f.from,f.to].join();assert(!keys.has(key));keys.add(key);
   assert(f.npc&&f.cost>0&&byId.has(f.to)&&(!f.from||byId.has(f.from)));
   for(const [name,n,id] of f.materials){
     assert(Number.isInteger(n)&&n>0);
     assert.equal(byId.get(id).normalize('NFKC').replace(/\s/g,''),name.normalize('NFKC').replace(/^◇|\s/g,''));
   }
 }
});
test('quality upgrades, combined requirements and tempura levels remain distinct',()=>{
 const recipe=n=>data.recipes.find(r=>r.レシピ名.startsWith(n+'（'));
 const s=m.defaults();Object.keys(s.levels).forEach(f=>s.levels[f]=285);
 for(const [n,lv] of [['天ぷら(海鮮)',285],['天ぷら(野菜)',284]]){
  const r=recipe(n);assert.equal(r.レシピLv,lv);
  assert.deepEqual(Array.from(data.results.filter(x=>x.レシピID===r.レシピID),x=>x.完成個数),[3,6,9]);
 }
 for(const id of ['DEC26REC603','DEC26REC106','DEC26REC301','DEC26REC204'])assert.equal(m.canCraft(data.recipes.find(r=>r.レシピID===id),s),false);
 const r=recipe('種神の首飾り');s.levels.彫金=176;assert(!m.canCraft(r,s));s.levels.彫金=177;assert(m.canCraft(r,s));
});
test('2025 Christmas drop records include separate repeat slots and keep rates unknown',()=>{
 assert.equal(a.drops.filter(d=>d.イベントID==="xm-2025").length,12);assert(a.drops.every(d=>d['ドロップ率(%)']===''));
 for(const boss of ['フローズ','スリジ']){
   const drops=a.drops.filter(d=>d.モンスターID.endsWith(boss)).sort((x,y)=>x.ドロップ枠-y.ドロップ枠);
   assert.equal(drops.length,4);assert.equal(drops[0].アイテムID,drops[1].アイテムID);
   assert.equal(byId.get(drops[2].アイテムID),boss);
 }
});
test('repairs fill only matched empty slots, preserving rates and source data',()=>{
 assert.equal(a.slotUpdates.length,97);
 for(const update of a.slotUpdates){
   const old=original.drops.find(d=>d.ドロップID===update.ドロップID);
   const row=data.drops.find(d=>d.ドロップID===update.ドロップID);
   assert.equal(old.ドロップ枠,'');
   assert.equal(row.ドロップ枠,update.ドロップ枠);
   assert.equal(row['ドロップ率(%)'],old['ドロップ率(%)']);
 }
 assert.equal(data.monsters.find(x=>x.モンスターID==='MONNOV25_PRIVATE').Lv下限,421);
 assert.deepEqual(data.results.filter(r=>r.レシピID==='REC003569').map(r=>r.完成個数).join(), '1,2,3');
 for(const f of w.IRUNA_FORGE) {
   assert(f.npc&&f.cost!==null&&f.materials?.length,f.to);
   for(const [name,n,id] of f.materials)assert(byId.has(id)&&n>0,name);
 }
});
test('every event acquisition, related item and checklist entry has an item detail target',()=>{
 for(const path of ['data/event-loot.js','data/event-guides.js'])vm.runInContext(read(path),ctx);
 const items=[...data.items,...w.IRUNA_ADDITIONS_110.items,...require('../data/db.json').data.items].filter(x=>x.有効!==false);
 const names=new Set(items.map(i=>m.normalize(i.分類==='レリック'?'□'+i.名前.replace(/^□/,''):w.IrunaWikiData.itemName(i))));
 const links=[...w.IRUNA_EVENT_LOOT.map(x=>x.name),...w.IRUNA_EVENT_GUIDES.guides.flatMap(g=>[...(g.relatedItems||[]),...g.items.filter(x=>!x.archived).map(x=>x.name)])];
 assert.deepEqual(links.filter(n=>!names.has(m.normalize(n))),[]);
});
vm.runInContext(read('data/catalog-additions-110.js'),ctx);
const patched=m.mergeAdditions(data,w.IRUNA_ADDITIONS_110);
const b=w.IRUNA_ADDITIONS_110;
test('110 recipes, forge stages and material references are unique and consistent',()=>{
 const ids=new Map([...patched.items,...require('../data/db.json').data.items].map(i=>[i.アイテムID,i]));
 assert.doesNotMatch(JSON.stringify(b),/https?:|ameblo/i);
 const keys=new Set([...w.IRUNA_FORGE,...a.forge].map(r=>[r.place,r.from,r.to].join()));
 assert.equal(b.forge.length,12);
 for(const r of b.forge){
  assert(r.npc&&r.cost>0&&ids.has(r.to)&&(!r.from||ids.has(r.from)),r.to);
  const key=[r.place,r.from,r.to].join();assert(!keys.has(key));keys.add(key);
  for(const [n,q,id] of r.materials)assert(q>0&&m.normalize(n.replace(/^◇/,''))===m.normalize(ids.get(id)?.名前.replace(/^◇/,'')),n);
 }
 assert.equal(patched.materialLinks.size,108);
 for(const [id,linked] of patched.materialLinks)assert.equal(patched.materialLinks.get(linked),id);
 assert.equal(patched.materialLinks.get('MAT000089'),'IW00000148');
 assert.equal(b.recipes.length,18);
 for(const r of b.recipes){
  const s=m.defaults();for(const f of m.fields)s.levels[f]=285;
  if(r.掲載分野){assert.equal(r.掲載分野.length,3);assert(!m.canCraft(r,s));continue;}
  assert(m.canCraft(r,s));
  if(r.生産種別==='強化'){
    const others=Object.keys(m.requiredLevels(r));assert.equal(others.length,2);
    s.levels[others[0]]=254;assert(!m.canCraft(r,s));
  }else assert.equal(b.results.filter(x=>x.レシピID===r.レシピID).map(x=>x.完成個数).join(),'1,2,3');
 }
 assert.equal(patched.recipes.find(r=>r.レシピID==='REC000959').他必要Lv,'{"彫金":255,"錬金術":255}');
});
test('EP7 encounters preserve unknown slots, existing item IDs and unknown rates',()=>{
 assert.equal(b.drops.length,40);
 for(const r of b.monsters){
   const d=patched.drops.filter(x=>x.モンスターID===r.モンスターID);
   assert.equal(d.length,4);assert(d.every(x=>x['ドロップ率(%)']===''));
   const known=d.map(x=>x.ドロップ枠).filter(Boolean);assert.equal(new Set(known).size,known.length);
 }
 assert.equal(patched.drops.filter(d=>d.モンスターID==='MONNOV25_PRIVATE'&&!d.ドロップ枠).length,2);
 assert.equal(b.effects[0].値,30);
 assert.equal(b.effects[0].能力ID,'STR');
 assert(w.IrunaWikiData.isCatalogOnly(b.items.find(i=>i.名前==='ディアランサイス')));
});

test('鍛冶283の陰陽の第3素材と調理282の暫定素材を区別する',()=>{
 const materials=id=>Array.from(data.materials.filter(r=>r.レシピID==='DEC26REC'+id).sort((a,b)=>a.表示順-b.表示順),r=>byId.get(r.素材アイテムID)+'×'+r.必要個数);
 assert.deepEqual(materials(106),['輝甲の欠片×6','神鉄の火造り槌×1','業物の刃×1','雷銀砥石×2']);
 assert.deepEqual(materials(107),['輝甲の欠片×6','神鉄の火造り槌×1','魔鋼石×2','雷銀砥石×2']);
 assert.deepEqual(materials(603),['バスマティ米×3','カレー粉×3','緑の鱗粉×3','激辛スパイス×3']);
});
