"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const ctx={window:{}};
vm.runInNewContext(fs.readFileSync("data/synthesis-shops.js","utf8"),ctx);
const {recipes,items}=ctx.window.IRUNA_SYNTHESIS_SHOPS;
const module={exports:{}};
vm.runInNewContext(fs.readFileSync("js/synthesis-shop.js","utf8"),{window:ctx.window,module});
const {search,matchesForItem,valid}=module.exports;
test("116 archived synthesis rows from 16 towns retain required data",()=>{
 assert.equal(recipes.length,116);
 assert.equal(new Set(recipes.map(x=>x.id)).size,116);
 assert.equal(new Set(recipes.map(x=>x.place)).size,16);
 assert.ok(recipes.every(valid));
 assert.ok(recipes.every(r=>r.status.includes("現行仕様未確認")));
});
test("concentrated ReMagik large is made 5 at a time in Mioleita Castle",()=>{
 const match=search("濃縮リマジク(大)");
 assert.equal(match.length,1);
 const r=match[0];
 assert.equal(r.place,"ミオレイタ城");
 assert.equal(r.npc,"万事屋 マーメル");
 assert.equal(r.qty,5);
 assert.equal(r.cost,1000);
 assert.equal(JSON.stringify(r.materials),JSON.stringify([
  {name:"リマジク(特大)",count:1},
  {name:"バイナル(大)",count:1},
  {name:"薬草",count:1}
 ]));
});
test("reversed item search covers outputs and all ingredient locations",()=>{
 assert.equal(matchesForItem("濃縮リマジク(大)").length,1);
 const herbs=matchesForItem("薬草");
 assert.ok(herbs.length>=6);
 assert.ok(herbs.some(r=>r.result==="濃縮リマジク(大)"));
 assert.equal(search(" リマジク (大) ").length>0,true);
 assert.equal(search("濃縮リマジク(大)","リオクトブ").length,0);
 assert.equal(search("濃縮リマジク(大)","ミオレイタ城").length,1);
});
test("synthesis-only item IDs are distinct and do not claim numerical build effects",()=>{
 assert.equal(items.length,23);
 assert.equal(new Set(items.map(x=>x.アイテムID)).size,23);
 assert.ok(items.every(x=>x.計算対象===false));
 assert.ok(!JSON.stringify(ctx.window.IRUNA_SYNTHESIS_SHOPS).includes("https://"));
});
