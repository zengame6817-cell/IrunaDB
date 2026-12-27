"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const js = fs.readFileSync("data/spellbook-2026.js","utf8");
function data(){ const ctx={window:{IRUNA_FORGE:[]}}; vm.runInNewContext(js,ctx); return ctx.window; }
test("the five added Spell Book stages have unique ids and build effects",()=>{
 const w=data(), d=w.IRUNA_SPELLBOOK;
 assert.equal(d.items.length,5);
 assert.equal(new Set(d.items.map(x=>x["アイテムID"])).size,5);
 assert.equal(d.effects.length,22);
 for(const e of d.effects)assert.ok(d.items.some(i=>i["アイテムID"]===e["アイテムID"]));
 assert.equal(d.items.find(x=>x["アイテムID"]==="SPELLBOOK_V4")["説明文"].includes("無魔法威力+20%"),true);
 assert.equal(d.items.find(x=>x["アイテムID"]==="SPELLBOOK_V5")["説明文"].includes("無魔法威力+25%"),true);
});
test("historical forge recipe chain has 4 exact costs and full material counts",()=>{
 const w=data(), d=w.IRUNA_SPELLBOOK;
 assert.equal(w.IRUNA_FORGE.length,4);
 assert.deepEqual(Array.from(d.forge.map(x=>x.cost)),[25000,250000,1400000,2800000]);
 assert.equal(d.forge.every(r=>r.materials.length===4),true);
 assert.equal(d.forge[3].materials.find(m=>m[0]==="原紙")[1],99);
});
test("no unauthorized URLs, no unverified final volume forge recipe",()=>{
 const d=data().IRUNA_SPELLBOOK;
 assert.equal(js.includes("https:") || js.includes("http:") || js.includes("pepetaisa") || js.includes("stat.ameba"), false);
 assert.equal(d.forge.some(f=>f.to==="SPELLBOOK_FINAL"),false);
 assert.equal(d.effects.some(e=>e["アイテムID"]==="SPELLBOOK_FINAL"&&e["能力ID"]==="無魔法威力"),false);
});

test("unreleased final Spell Book is hidden and has no active build modifiers",()=>{
 const d=data().IRUNA_SPELLBOOK;
 const item=d.items.find(x=>x["アイテムID"]==="SPELLBOOK_FINAL");
 assert.equal(item["有効"],false);
 assert.equal(item["公開状態"],"未実装・非表示");
 assert.ok(d.items.filter(x=>x["アイテムID"]!=="SPELLBOOK_FINAL").every(x=>x["有効"]===true));
 assert.equal(d.effects.filter(x=>x["アイテムID"]==="SPELLBOOK_FINAL").length,4);
 assert.ok(d.effects.filter(x=>x["アイテムID"]==="SPELLBOOK_FINAL").every(x=>x["有効"]===false));
});
