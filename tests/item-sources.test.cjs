const test=require('node:test'),assert=require('node:assert/strict');
global.window={};
require('../data/item-sources-112');
require('../js/item-sources');
const S=window.IrunaItemSources, data=window.IRUNA_SOURCES_112;
test('数字段階、全角、旧名と別種の強化を区別',()=>{
 for(const [name,n] of [['強化版',1],['強化',1],['再強化版',2],['再々強化',3],['再々々強化版',4],['強化３',3]])
   assert.equal(S.stage('装備 （'+name+'）'),'装備(強化'+n+')');
 for(const name of ['装備(能力強化版)','感圧式強化AI','装備(強強化版)'])assert.equal(S.stage(name),name);
});
test('統合は一段のみ。保留データを除外し旧IDを保持',()=>{
 assert.equal(Object.keys(data.aliases).length,79);
 for(const [id,target] of Object.entries(data.aliases)){
   assert.equal(S.canonical(target),target);
   assert(!data.pending.includes(id)&&!data.pending.includes(target));
   assert(S.same(id,target));
 }
 const old={アイテムID:'AD000927',名前:'アバンドン(強化1)'}, main={アイテムID:'AD000002',名前:'アバンドン(強化版)'};
 const rows=S.prepare([old,main]);
 assert.equal(rows[0].アイテムID,old.アイテムID);
 assert.deepEqual(rows.filter(S.visible).map(i=>i.名前),[old.名前]);
 assert.equal(main.名前,'アバンドン(強化版)');
});
test('入手経路と期間、既存値の維持、公開URLなし',()=>{
 assert.equal(new Set(S.manual.map(r=>r.id)).size,164);
 assert(!/https?:|ameblo/i.test(JSON.stringify(data)));
 const id=S.manual[0].id;
 assert(S.list(id).some(l=>l.includes('巨木の洞窟')));
 assert(S.manual.some(r=>r.place.includes('冒険用引換券')&&r.method.includes('過去')));
 assert.equal(S.prepare([{アイテムID:id,入手先:'既存',名前:'石ころ'}])[0].入手先,'既存');
});
test('強化レシピと無効行は入手先にしない。旧IDの鍛冶を継承',()=>{
 const catalog={monsters:[],drops:[],recipes:[{レシピID:'r',レシピ名:'通常品'}],results:[{レシピID:'r',結果区分:'強化',完成アイテムID:'t'},{レシピID:'r',有効:false,完成アイテムID:'t'}]};
 const forge=[{from:'base',to:'AD000927',place:'試験工房'}];
 S.index(catalog,forge);S.index(catalog,forge);
 assert.deepEqual(S.list('t'),[]);
 assert.deepEqual(S.list('AD000002'),['鍛冶強化 · 試験工房']);
});
