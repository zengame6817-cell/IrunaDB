"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {create}=require("../js/material-uses.js");
const items=[{アイテムID:"MAT1",名前:"鉄粉"},{アイテムID:"IW1",名前:"鉄粉"},{アイテムID:"DONE",名前:"完成品"},{アイテムID:"UPGRADE",名前:"強化先"}];
const data={
 items,materialLinks:new Map([["MAT1","IW1"],["IW1","MAT1"]]),
 recipes:[{レシピID:"R1",レシピ名:"鋳造",生産分野:"鍛冶",レシピLv:20,有効:true},{レシピID:"R2",レシピ名:"廃止レシピ",生産分野:"木工",レシピLv:10,有効:false}],
 materials:[{レシピID:"R1",素材アイテムID:"MAT1",必要個数:30,有効:true},{レシピID:"R2",素材アイテムID:"MAT1",必要個数:12,有効:true}],results:[]
};
const forge=[{to:"UPGRADE",place:"首都サテリカ",materials:[["鉄粉",5,"IW1"],["鉄粉",7,""]]}];
test("drop item links to verified production and blacksmith material IDs",()=>{
 const index=create(data,forge,{canonical:id=>id});
 for(const id of ["MAT1","IW1"]){
  const rows=index.get(id);
  assert.equal(rows.length,2);
  assert.equal(rows[0].kind,"production");
  assert.equal(rows[0].name,"鋳造");
  assert.equal(rows[0].count,30);
  assert.equal(rows[1].kind,"forge");
  assert.equal(rows[1].name,"強化先");
  assert.equal(rows[1].count,5);
 }
});
test("disabled recipes and name-only forge matches are excluded",()=>{
 const rows=create(data,forge,{canonical:id=>id}).get("MAT1");
 assert.ok(!rows.some(r=>r.name==="廃止レシピ"||r.count===7));
 assert.deepEqual(create(data,forge,{canonical:id=>id}).get("NO_ITEM"),[]);
});
test("canonical aliases remain linked without duplicating recipe usage",()=>{
 const cloned={...data,materialLinks:new Map()};
 const index=create(cloned,[{to:"UPGRADE",place:"サテリカ",materials:[["鉄粉",2,"IW1"]]}],
  {canonical:id=>id==="IW1"?"MAT1":id});
 const rows=index.get("IW1");
 assert.equal(rows.length,2);
 assert.equal(rows.filter(r=>r.kind==="production").length,1);
 assert.equal(rows.filter(r=>r.kind==="forge").length,1);
});
