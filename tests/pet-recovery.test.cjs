'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const app=fs.readFileSync('js/app-v3.0.55.js','utf8');
const c=vm.createContext({window:{},state:{selectedSkills:new Set(),status:{jobId:'test'},build:{equipmentSettings:{}}},
 context:{skillsByJob:new Map(),skillEffectsBySkill:new Map()},skillEffectConditionsPass:()=>true,calculateEffectiveStatus:()=>({status:{lv:500,int:160,vit:100}})});
vm.runInContext(fs.readFileSync('data/skills.js','utf8'),c);
for(const f of ['groupPetSkills','petCountFor','collectSelectedSkillEffects','normalizeAbilityName','evaluateSimpleStatusExpression','evaluateSkillFormula']){
 const start=app.indexOf('function '+f+'(');
 assert(start>=0,f);vm.runInContext(app.slice(start,app.indexOf('\n  }',start)+4),c);
}
const data=c.window.IRUNA_SKILL_DATA, pets=data.skills.filter(s=>s.カテゴリ==='ペットスキル');
const {groups,aliases}=c.groupPetSkills(pets);Object.assign(c.context,{petGroups:groups,petAliases:aliases});
for(const e of data.effects){
 const map=c.context.skillEffectsBySkill;
 if(!map.has(e.スキルID))map.set(e.スキルID,[]);
 map.get(e.スキルID).push(e);
}
function choose(name,option){return groups.get(name).find(s=>s.選択肢名===option).スキルID}
function select(...ids){c.state.selectedSkills=new Set(ids);return c.collectSelectedSkillEffects()}
test('star pharmacy and full/half width recovery names agree for all levels',()=>{
 const db=require('../data/db.json').data;
 for(let lv=1;lv<=5;lv++){
  const star=db.items.find(i=>i.名前==='☆薬学Lv'+lv),effect=db.effects.find(e=>e.アイテムID===star.アイテムID);
  assert.equal(c.normalizeAbilityName(effect.能力ID),c.normalizeAbilityName('ｱｲﾃﾑ回復'));
  assert.equal(effect.単位,'%');assert.equal(effect.値,lv*2);
 }
 assert.notEqual(c.normalizeAbilityName('HP自然回復'),'アイテム回復');
});
test('pet totals use exactly one already-scaled record for every count and status',()=>{
 let tested=0;
 for(const choices of groups.values())for(const s of choices){
  if(s.特殊効果!=='ステータス重複加算')continue;
  const rows=select(s.スキルID).rows;
  const base=c.context.skillEffectsBySkill.get(choices[0].スキルID);
  assert.equal(rows.length,base.length,s.スキル名);
  rows.forEach((r,i)=>assert.equal(r.value,base[i].値*parseInt(s.選択肢名),s.スキル名));
  tested++;
 }
 assert.equal(tested,35*18);
});
test('saved job copies never stack and mode filtering preserves passive pet bonuses',()=>{
 const id=choose('アイテム回復+5%','2匹'),other=pets.find(s=>s.スキルID!==id&&aliases.get(s.スキルID)===id);
 assert.equal(select(other.スキルID).rows[0].value,10);
 assert.equal(select(id,other.スキルID).rows.length,1);
 assert.equal(c.collectSelectedSkillEffects('equipment').rows.length,0);
 assert.equal(c.collectSelectedSkillEffects('passive').rows[0].value,10);
 assert.equal(select(id,choose('STR+2','17匹')).rows.length,0);
});
test('pet buffs, formulas, unverified levels and unregistered effects',()=>{
 assert.equal(select(choose('イベーション','Lv1')).rows[0].value,16);
 assert.equal(c.collectSelectedSkillEffects('passive').rows.length,0);
 assert.equal(select(choose('スペルブースト','Lv1')).rows.find(r=>r.statId==='MATK'&&!r.unit).value,500);
 for(const id of [choose('イベーション','Lv2'),choose('エイド','Lv1')]){
   const result=select(id);assert.equal(result.rows.length,0);assert.match(result.text[0],/^未計算/);
 }
});
