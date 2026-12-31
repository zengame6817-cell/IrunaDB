"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const load=(context,path)=>vm.runInNewContext(fs.readFileSync(path,"utf8"),context,{filename:path});
const ctx={window:{IRUNA_FORGE:[]}};
for(const file of ["data/catalog.js","data/catalog-additions-109.js","data/catalog-additions-110.js","data/spellbook-2026.js","data/forge-2026-12-23.js"])load(ctx,file);
const w=ctx.window,patch=w.IRUNA_DEC26_FORGE_AUDIT;
const ids=new Set([...w.IRUNA_CATALOG_DATA.items,...w.IRUNA_ADDITIONS_109.items,...w.IRUNA_ADDITIONS_110.items,...w.IRUNA_SPELLBOOK.items,...patch.items].map(item=>item["アイテムID"]));
test("all 15 new official smithing outputs are present without duplicated transitions",()=>{
 assert.equal(patch.forge.length,15);
 assert.equal(patch.forge.filter(row=>row.from==="").length,7);
 assert.equal(patch.forge.filter(row=>row.from).length,8);
 assert.equal(new Set(patch.forge.map(row=>row.from+":"+row.to)).size,15);
 assert.ok(patch.forge.every(row=>row.place==="バイルーン陣地"&&row.npc==="ディロン"));
});
test("all required new equipment and material IDs are resolvable, quantity and price are concrete",()=>{
 for(const recipe of patch.forge){
  assert.ok(ids.has(recipe.to),"missing result "+recipe.to);
  if(recipe.from)assert.ok(ids.has(recipe.from),"missing upgrade source "+recipe.from);
  assert.ok(Number.isInteger(recipe.cost)&&recipe.cost>=1500000);
  assert.ok(recipe.materials.length>=3);
  for(const [name,num,id] of recipe.materials){
   assert.ok(name);
   assert.ok(Number.isInteger(num)&&num>0);
   assert.ok(ids.has(id),"unknown material "+name+" "+id);
  }
 }
});
test("new records have no unverified build calculations or pasted article URLs",()=>{
 assert.equal(patch.items.length,20);
 assert.ok(patch.items.every(item=>item["計算対象"]===false));
 assert.ok(!JSON.stringify(patch).includes("https://"));
 assert.ok(!JSON.stringify(patch).includes("ameblo.jp"));
});
test("smith costs and required rare materials match researched 2026-12-23 details",()=>{
 const byTo=new Map(patch.forge.map(row=>[row.to,row]));
 const weapon=byTo.get("SW000066");
 assert.equal(weapon.cost,3000000);
 assert.equal(weapon.materials.find(row=>row[0]==="闇の気力片")[1],20);
 const armor=patch.forge.find(row=>row.from==="BD000058");
 assert.equal(armor.cost,8000000);
 assert.equal(armor.materials.find(row=>row[0]==="無明の結晶")[1],4);
 assert.equal(armor.materials.find(row=>row[0]==="メモリーズティアー")[1],2);
 const head=patch.forge.filter(row=>["AD000303","AD000302"].includes(row.from));
 assert.equal(head.length,2);
 assert.ok(head.every(row=>row.cost===2500000&&row.materials.find(m=>m[0]==="無明の結晶")[1]===2));
});
