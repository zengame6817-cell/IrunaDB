"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const vm = require("node:vm"), fs = require("node:fs");
const read = name => fs.readFileSync(name,"utf8");
const ctx = {window:{IRUNA_LOCATION_DATA:{items:[],maps:[],monsters:[],spawns:[],drops:[]}}};
for(const name of ["data/event-guides.js","data/event-loot.js","data/christmas-2026.js"]){
 vm.runInNewContext(read(name),ctx,{filename:name});
}
const guides=ctx.window.IRUNA_EVENT_GUIDES.guides;
const loot=ctx.window.IRUNA_EVENT_LOOT;
const christmas=guides.filter(g=>g.family==="クリスマス");
const find=id=>guides.find(g=>g.id===id);
const rewards=id=>loot.filter(r=>r.family==="クリスマス"&&r.guideIds.includes(id)&&r.method!=="ドロップ");
test("existing guide IDs and saved completion keys remain stable",()=>{
 assert.equal(christmas.length,18);
 for(const id of ["xm-2010","xm-2014","xm-2016","xm-2019","xm-2020","xm-2021","xm-2023","xm-2024","xm-2025","xm-2026"]) assert.ok(find(id));
 assert.equal(ctx.window.IRUNA_EVENT_GUIDES.version,"3.0.135");
 assert.ok(christmas.every(g=>g.steps.length>=2));
});
test("new 2026 Christmas steps, side quests and exchange costs are accessible",()=>{
 const g=find("xm-2026");
 assert.ok(g.steps.length>=6);
 assert.ok(g.requirement.includes("2021"));
 assert.ok(g.steps.join(" ").includes("ココシカ"));
 assert.ok(g.steps.join(" ").includes("イマシカ"));
 const r=rewards(g.id);
 for(const [name,qty] of [["ジンジャーブレッド",5],["キョップの卵",70],["リースバリの卵",70],["工房の香り袋",70],["エモチケット13",99]]){
  assert.ok(r.some(x=>x.name===name && x.method==="交換" && x.condition.includes("工房のチケット×"+qty)),name);
 }
 assert.ok(r.some(x=>x.method==="クエスト報酬"&&x.name==="工房のチケット"&&x.condition.includes("×30")));
});
test("historical exchanges link to matching yearly stories",()=>{
 assert.ok(rewards("xm-2025").some(x=>x.name==="フローズの卵"&&x.condition.includes("氷嵐の欠片×30")));
 assert.ok(rewards("xm-2025").some(x=>x.name==="スリジ"&&x.condition.includes("雷嵐の欠片×30")));
 assert.ok(rewards("xm-2016").some(x=>x.name==="フリージアソード"&&x.condition.includes("銀雪の結晶×60")));
 assert.ok(rewards("xm-2019").some(x=>x.name==="PARIPI★砲"&&x.condition.includes("キャンディケイン×3")));
 assert.ok(rewards("xm-2020").some(x=>x.name==="きつねボディ"&&x.condition.includes("各20個")));
});
test("uncertain Ginger Man rare-drop slot ordering is not treated as verified",()=>{
 const g=loot.filter(x=>x.guideIds.includes("xm-2026")&&["▲ジンジャーマン","ジンジャーロッド"].includes(x.name));
 assert.equal(g.length,2);
 assert.ok(g.every(x=>x.slots.length===0&&x.slotEvidence.includes("順序")));
 const boss=ctx.window.IRUNA_LOCATION_DATA.drops.filter(d=>d.モンスターID==="MON_XM26_G");
 assert.equal(boss.length,4);
 assert.equal(boss[0].ドロップ枠,1);
 assert.equal(boss[1].ドロップ枠,2);
 assert.equal(boss[2].ドロップ枠,"");
 assert.equal(boss[3].ドロップ枠,"");
});
test("new public loot records do not republish third-party text or source URLs",()=>{
 const newRows=loot.filter(x=>x.id.startsWith("xm2026-research-"));
 assert.equal(newRows.length,52);
 assert.ok(newRows.every(x=>!JSON.stringify(x).includes("https://")));
});
