'use strict';
window.IrunaLookup=(()=>{
 const $=id=>document.getElementById(id),root=$('lookup'),esc=IrunaUtils.escapeHtml,S=IrunaItemSources,C=S.canonical,
 norm=v=>IrunaCatalogModel.normalize(S.stage(v)),active=x=>String(x.有効).toLowerCase()!=='false',
 by=(rows,k)=>new Map(rows.filter(active).map(x=>[x[k],x])),
 group=(rows,key)=>{const m=new Map; for(const x of rows.filter(active)){let id=key(x);if(!m.has(id))m.set(id,[]);m.get(id).push(x)}return m},
 load=(k,d)=>{try{return JSON.parse(localStorage.getItem('irunadb.lookup.v1.'+k))??d}catch{return d}},
 save=(k,d)=>{try{localStorage.setItem('irunadb.lookup.v1.'+k,JSON.stringify(d))}catch{alert('端末に保存できませんでした。空き容量を確認してください。')}};
 let items,recipes,uses,outputs,drops,spawns,mobs,maps,forge,parents,children,forgeUses,materialUses,index,choices,linked;
 let mode='find',focus='',query='',limit=16,plan=load('plan',{}),pin=load('pin',null),left=pin?'pin':'live',right='live',changes=true;
 const name=id=>{const i=items.get(C(id));return i?(i.分類==='レリック'?'□'+i.名前.replace(/^□/,''):IrunaWikiData.itemName(i)):id},
 btn=(action,id,label,cls='')=>'<button type="button" data-lookup="'+action+'" data-key="'+esc(id||'')+'" class="'+cls+'">'+esc(label)+'</button>',
 link=id=>btn('find',C(id),name(id),'link'),tag=x=>'<span class="tag">'+esc(x)+'</span>',sub=t=>'<p class="sub">'+esc(t)+'</p>',
 box=(title,body)=>'<section><h3>'+esc(title)+'</h3>'+body+'</section>',
 line=t=>'<div class="rule">'+t+'</div>',flex=t=>'<div class="flex">'+t+'</div>',
 add=(id,n=1)=>btn('add',C(id),'＋ 周回に追加 ×'+n).replace('type="button"','type="button" data-qty="'+n+'"'),
 related=id=>parents.has(id)||children.has(id),
 info=id=>[items.get(id)?.分類,items.get(id)?.武器種].filter(Boolean).join(' / '),
 mapLabel=m=>[m.マップ名,m.階層].filter(Boolean).join(' '),
 monsterLabel=m=>m.名前+(m.Lv下限?' Lv'+m.Lv下限:''),
 ref=(kind,id,label)=>'<button class="link" data-'+kind+'="'+esc(id)+'">'+esc(label)+'</button>';
 function init(data,rows,all){
   linked=data.materialLinks;items=by(rows,'アイテムID');recipes=by(data.recipes,'レシピID');
   uses=group(data.materials,r=>C(r.素材アイテムID));outputs=group(data.results,r=>C(r.完成アイテムID));
   drops=group(data.drops,r=>C(r.アイテムID));spawns=group(data.spawns,r=>r.モンスターID);
   mobs=by(data.monsters,'モンスターID');maps=by(data.maps,'マップID');
   forge=all.map((f,k)=>({...f,k,from:C(f.from),to:C(f.to),materials:(f.materials||[]).map(([n,v,i])=>[n,v,C(i)])}));
   parents=group(forge,f=>f.to);children=group(forge.filter(f=>f.from),f=>f.from);
   forgeUses=group(forge.flatMap(f=>f.materials.map(([n,v,i])=>({f,i,v}))),x=>x.i);
   materialUses=window.IrunaMaterialUses?.create(data,all,S);
   index=[...items.keys()].filter(i=>S.visible(items.get(i))).map(id=>({id,key:norm(name(id)),hint:norm(info(id)+' '+id)}));
   choices=index.filter(x=>related(x.id)).sort((a,b)=>Number(isChain(b.id))-Number(isChain(a.id)));
   if(!plan||typeof plan!=='object'||Array.isArray(plan))plan={};
   for(const [id,v] of Object.entries(plan))if(!items.has(id)||!v||!Number.isInteger(v.need)||!Number.isInteger(v.have))delete plan[id];
   if(pin&&(!Array.isArray(pin.rows)||!Array.isArray(pin.items)||!Array.isArray(pin.flags)))pin=null;
   counts();
   if($('view-lookup').classList.contains('is-active'))render();
 }
 function isChain(id){return (parents.get(id)||[]).some(f=>f.from&&parents.has(f.from))}
 function counts(){
   const n=Object.values(plan).filter(v=>v.have<v.need).length;
   document.querySelectorAll('[data-hunt-count]').forEach(el=>el.textContent=n);
 }
 function update(){ counts();save('plan',plan) }
 function decorate(item){
   const id=C(item.アイテムID),el=document.createElement('div');el.className='lookup-actions';
   el.innerHTML=btn('find',id,'逆引き・使い道')+(related(id)?btn('tree',id,'強化ツリー'):'')+(window.IrunaSynthesisShop?.matchesForItem(item.名前).length?'<button type="button" data-synth-query="'+esc(item.名前)+'">合成屋での使い道</button>':'')+add(id);
   $('modalEffectArea').prepend(el);
 }
 function search(){
   const pool=mode==='tree'?choices:index,q=norm(query),hits=pool.filter(x=>x.key.includes(q)||x.hint.includes(q));
   if(q)hits.sort((a,b)=>Number(b.key===q)-Number(a.key===q)||Number(b.key.startsWith(q))-Number(a.key.startsWith(q)));
   $('labHits').innerHTML=sub(hits.length+'件'+(mode==='tree'?' ・ 鍛冶屋の登録経路がある装備':''))+'<div class="hits">'+hits.slice(0,limit).map(({id})=>'<button class="hit" data-lookup="'+(mode==='hunt'?'add':mode)+'" data-key="'+esc(id)+'"><b>'+esc(name(id))+'</b><small>'+esc(mode==='hunt'?'＋ 追加':info(id))+'</small></button>').join('')+'</div>'+(hits.length>limit?btn('more','','さらに表示'):'');
 }
 function find(id){
   const i=items.get(id);if(!i)return '';
   const recipeList=(rows,mat)=>rows.map(r=>{
     const rec=recipes.get(r.レシピID);if(!rec)return '';
     return line(ref('recipe',r.レシピID,S.stage(rec.レシピ名))+' ×'+esc((mat?r.必要個数:r.完成個数)??'未確認')+' '+tag(mat?'素材':r.結果区分)+(rec.確認状態?.startsWith('要確認')?' 要確認':''));
   }).join('');
   const synthesisRows=window.IrunaSynthesisShop?.matchesForItem(i.名前)||[];
   const synthesisInfo=synthesisRows.length?box('合成屋での入手・素材用途',
     sub('町・NPC・必要数は合成屋タブで確認できます。')+
     synthesisRows.slice(0,12).map(r=>line(
       '<button type="button" data-synth-query="'+esc(i.名前)+'" class="link">'+esc(r.result)+'</button>'+
       ' ×'+esc(r.qty)+' '+tag(r.place+' / '+r.npc)+
       (r.materials.some(m=>norm(m.name)===norm(i.名前))?' '+tag('合成素材'):' '+tag('合成品'))
     )).join('')+(synthesisRows.length>12?sub('ほか'+(synthesisRows.length-12)+'件は合成屋タブで表示'):'')
   ):'';
   const out=outputs.get(id)||[];
   const materialRows=materialUses?.get(id)||[];
   const materialSection=materialRows.length?box('生産・鍛冶屋の素材としての使い道',
     sub('必要なレシピ・強化先と個数。選択すると材料や費用の詳細へ移動します。')+
     materialRows.map(r=>line(r.kind==='production'
       ? ref('recipe',r.id,r.name)+' ×'+esc(r.count)+' '+tag('生産・'+r.field+' Lv'+r.level)
       : ref('forge-item',r.targetId,r.name)+' ×'+esc(r.count)+' '+tag('鍛冶屋・'+r.place))).join('')):'';
   const used=(children.get(id)||[]).map(f=>line(btn('tree',f.to,name(f.to),'link')+tag('強化先'))).join('');
   const missions=(window.IRUNA_MISSION_DATA?.items||[]).filter(r=>norm(r.name)===norm(name(id))).map(r=>line(btn('mission',r.ep,r.ep+' '+r.region,'link')+tag('×'+r.qty)+sub(r.usedIn))).join('');
   const obtained=[...new Set([i.入手先,...S.list(id)].filter(t=>t&&!/ ほか\d+件$/.test(t)))].map(t=>line(esc(t.replace(/https?:\/\/\S+/g,'')))).join('');
   return box(name(id),tag(info(id))+sub(i.説明文||i.特殊性能||'性能未登録')+flex(ref('item',id,'詳細')+ref('drop-item',id,'入手先を開く')+(related(id)?btn('tree',id,'強化ツリー','go'):'')+add(id)))+
    materialSection+synthesisInfo+
    box('入手方法',obtained||sub('入手経路は照合中です。'))+
    (out.length?box('完成品・品質強化',recipeList(out,false)):'')+
    (linked?.has(id)?box('同名の関連登録',flex(link(linked.get(id))+tag(info(linked.get(id))))):'')+
    (missions?box('ミッションでの使用候補（名称一致）',missions):'')+
    (used?box('強化先',used):'')+'<div id="labEvents"></div>'+box('ドロップと出現場所',targets([id]));
 }
 function paths(id,seen=new Set){
   if(seen.has(id))return [];
   const prev=parents.get(id)||[];
   if(!prev.length)return [[]];
   return prev.flatMap(f=>f.from?paths(f.from,new Set([...seen,id])).map(p=>[...p,f]):[[f]]);
 }
 const sums=rows=>{
   const needed=new Map;
   for(const f of rows)for(const [,n,id]of f.materials)needed.set(id,(needed.get(id)||0)+n);
   return needed;
 };
 let routes=[],base=[];
 function tree(id){
   routes=paths(id).filter(p=>p.length);base=routes.map(()=>0);
   const seen=new Set;
   function next(x){
     if(seen.has(x))return '';seen.add(x);
     return (children.get(x)||[]).map(f=>'<div class="step">'+btn('tree',f.to,name(f.to),'link')+tag(f.place)+next(f.to)+'</div>').join('');
   }
   const stats=x=>{const i=items.get(x);return i?sub([i.基礎ATK?'ATK '+i.基礎ATK:'',i.基礎DEF?'DEF '+i.基礎DEF:'',i.説明文||i.特殊性能||'性能未登録'].filter(Boolean).join(' ・ ')):''};
   const stage=x=>link(x)+stats(x);
   return box('目標　'+name(id),flex(ref('item',id,'装備詳細')+btn('find',id,'入手先・使い道'))+sub('登録された鍛冶経路を表示。各段階の名前から入手方法を確認できます。'))+
   routes.map((path,k)=>{
     const start=path[0].from;
     return box('強化経路'+(routes.length>1?' '+(k+1):''),
       (start?'<div class="step">'+tag('起点')+stage(start)+'</div>':'')+
       path.map((f,j)=>'<div class="step">'+tag(f.from?'強化':'作成')+stage(f.to)+
       '<b>'+esc([f.place,f.npc].filter(Boolean).join(' ・ '))+'</b>　'+(f.cost==null?'費用未確認':f.cost.toLocaleString()+' スピナ')+(f.legacy?'（旧資料）':'')+
       flex(f.materials.map(([,n,i])=>link(i)+' ×'+n).join(' '))+'</div>').join('')+
       '<label>開始位置<select class="grow" data-start="'+k+'">'+path.map((f,j)=>'<option value="'+j+'">'+esc(f.from?name(f.from)+' を所持':'作成から')+'</option>').join('')+'</select></label><div id="sum'+k+'">'+total(k)+'</div>');
   }).join('')+(routes.length?'':sub('ここまでの鍛冶経路は未登録です。'))+
   box('次の強化・分岐',next(id)||sub('この先の強化は登録されていません。'));
 }
 function total(k){
   const segment=routes[k].slice(base[k]),m=sums(segment);
   return line('<b>必要素材 '+m.size+'種　／　'+(segment.some(f=>f.cost==null)?'費用に未確認あり':segment.reduce((a,f)=>a+f.cost,0).toLocaleString()+' スピナ')+'</b>')+
   [...m].map(([i,n])=>flex(link(i)+' ×'+n+add(i,n))).join('')+btn('bulk',String(k),'この区間の素材を周回に追加','go');
 }
 let grouping='map';
 function targets(ids){
   const results=new Map,unknown=[];
   for(const id of ids){
     let found=false;
     for(const d of drops.get(id)||[]){
       const mid=d.モンスターID,m=mobs.get(mid);if(!m)continue;
       found=true;
       const locations=spawns.get(mid)||[{}];
       for(const s of locations){
         const a=s.マップID,place=maps.get(a),key=grouping==='map'?a:mid;
         if(!results.has(key))results.set(key,{label:grouping==='map'?(place?ref('map',a,mapLabel(place)):'場所未登録'):ref('monster',mid,monsterLabel(m)),ids:new Set,rows:new Map});
         const g=results.get(key);g.ids.add(id);
         const who=ref('monster',mid,monsterLabel(m))+' '+tag(m.属性||'属性未確認')+' '+esc(m.種別||'')+(m.弱点?' 弱点 '+esc(m.弱点):'');
         const rowKey=mid+'|'+(grouping==='map'?'':a);
         if(!g.rows.has(rowKey))g.rows.set(rowKey,{header:who+(grouping==='monster'&&place?' ・ '+ref('map',a,mapLabel(place)):''),lines:new Set});
         g.rows.get(rowKey).lines.add(link(id)+' '+tag(d.ドロップ枠?'第'+d.ドロップ枠+'枠':'枠未確認')+' '+esc([d.難易度,d.条件,s.出現条件==='通常出現'?'':s.出現条件,place?.期間限定===true||s.イベントID||d.イベントID?'期間限定':''].filter(Boolean).join(' / ')));
       }
     }
     if(!found)unknown.push(id);
   }
   return (unknown.length?'<div class="lab-note">ドロップ未登録 ・ ほかの入手先を確認'+flex(unknown.map(link).join(''))+'</div>':'')+
   [...results.values()].sort((a,b)=>b.ids.size-a.ids.size).map(g=>'<section>'+tag(g.ids.size+'種')+' '+g.label+
   [...g.rows.values()].map(r=>line(r.header+[...r.lines].map(t=>'<div>'+t+'</div>').join(''))).join('')+'</section>').join('');
 }
 function plus(id,n){
   if(!items.has(id))return;
   plan[id]??={need:0,have:0};plan[id].need+=n;
 }
 function hunt(){
   const all=Object.keys(plan),missing=all.filter(i=>plan[i].need>plan[i].have);
   return box('収集リスト　'+(all.length-missing.length)+' / '+all.length+' 種',
    '<progress max="'+(all.length||1)+'" value="'+(all.length-missing.length)+'"></progress>'+
    all.map(id=>{
      const {need,have}=plan[id],done=have>=need;
      return line(flex('<input aria-label="収集済み" type="checkbox" data-done="'+esc(id)+'" '+(done?'checked':'')+'>'+link(id)+tag(done?'完了':'あと '+(need-have))+btn('remove',id,'外す'))+
      flex(['need','have'].map((k,j)=>'<label>'+(j?'所持':'必要')+'<input class="qty" type="number" min="'+(j?0:1)+'" data-count="'+k+'" data-key="'+esc(id)+'" value="'+plan[id][k]+'"></label>').join('')+btn('inc',id,'＋1')+ref('drop-item',id,'入手先')));
    }).join('')+(all.length?sub('チェックで必要数まで所持数を更新します。リストはこの端末に保存されます。'):sub('上の検索欄から素材を追加するか、強化ツリーから必要素材をまとめて追加できます。')))+
    (missing.length?box('周回候補',flex(['map','monster'].map((v,j)=>btn('group',v,j?'モンスター別':'マップ別',grouping===v?'go':'')).join(''))+
    sub('不足素材の種類が多い順。出現条件や階層も確認してください。ドロップ率と弱点は推測しません。')+targets(missing)):all.length?box('収集完了','必要数がそろいました。'):'');
 }
 function fixed(){
   pin=IrunaComparison.capture();save('pin',pin);left='pin';right='live';
   $('pinned').textContent='比較元を固定しました。装備変更後に「ビルド比較」を選択してください。';
 }
 const signed=v=>(v>0?'+':'')+Number(v.toFixed(4)).toLocaleString('ja-JP',{maximumFractionDigits:4});
 function compare(){
   const saved=IrunaComparison.saved(),opts=[['live','編集中'],...(pin?[['pin','固定した構成']]:[]),...saved.flatMap((n,i)=>n?[[String(i),(i+1)+' ・ '+n]]:[])];
   const capture=k=>k==='pin'?pin:IrunaComparison.capture(k==='live'?null:Number(k));
   if(!opts.some(o=>o[0]===left))left='live';
   if(!opts.some(o=>o[0]===right))right='live';
   const A=capture(left),B=capture(right);
   const col=(k,t,d,l)=>'<div><b>'+l+'</b><select aria-label="'+l+'" id="'+k+'">'+opts.map(([v,n])=>'<option value="'+v+'" '+(t===v?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select>'+sub([d.job,'Lv'+d.lv,d.mode,'スキル'+d.count+'件',...d.flags,'未計算メモ'+d.notes+'件'].join(' ・ '))+'</div>';
   const map=new Map;
   for(const [key,d]of [['a',A],['b',B]])for(const r of d.rows){
     const id=JSON.stringify([r.label,r.u]);
     if(!map.has(id))map.set(id,{label:r.label,u:r.u});
     map.get(id)[key]=r;
   }
   const rows=[...map.values()].map(r=>({...r,d:Number(((r.b?.v||0)-(r.a?.v||0)).toFixed(5))})).filter(r=>!changes||r.d);
   const cells=(...v)=>'<div class="row">'+v.map(t=>'<span>'+t+'</span>').join('')+'</div>';
   const equipment=d=>d.items.map(([l,i])=>'<div>'+esc(l)+' '+link(i)+'</div>').join('')||'未装備';
   return box('構成を選択','<div class="pair">'+col('left',left,A,'A　比較元')+col('right',right,B,'B　比較先')+'</div>'+
     flex(btn('pin','','編集中をAに固定','go')+btn('build','','ビルドを編集')+btn('swap','','A ⇄ B'))+
     sub('固定時の集計条件を保持します。保存枠は現在のスキル集計範囲・イグナイト設定で再計算します。')+
     '<details><summary>装備・クリスタを確認</summary><div class="pair"><div>'+equipment(A)+'</div><div>'+equipment(B)+'</div></div></details>')+
    box('合計能力　'+rows.length+'項目','<label><input type="checkbox" id="deltaOnly" '+(changes?'checked':'')+'>変化した項目だけ</label>'+
    sub('差はB − A。増加と減少を色分けしています。未計算分は除外し、片方にない補正は0として比較します。')+
    cells('能力','A','B','差')+rows.map(r=>{
     const value=x=>x?esc(signed(x.v)+x.u):'—';
     return '<details><summary>'+cells(esc(r.label),value(r.a),value(r.b),'<b class="'+(r.d>0?'pos':'neg')+'">'+esc(signed(r.d)+r.u)+'</b>')+'</summary>'+['a','b'].map(k=>sub(k.toUpperCase()+' ・ '+(r[k]?.details.join(' / ')||'なし'))).join('')+'</details>';
    }).join('')+(rows.length?'':sub('比較元を固定し、装備やスキルを変更してからもう一度開いてください。'))+
    (rows.length?btn('png','','比較画像を保存'):''));
 }
 function image(){
   const data=[...root.querySelectorAll('.row')].map(r=>[...r.children].map(c=>c.innerText||c.textContent));
   const canvas=document.createElement('canvas'),g=canvas.getContext('2d');
   canvas.width=1160;canvas.height=140+48*data.length;g.fillStyle='#f3f7fc';g.fillRect(0,0,1160,canvas.height);g.fillStyle='#163056';g.font='bold 30px sans-serif';
   g.fillText('IrunaDB   /   ビルド比較　',32,46);
   g.font='22px sans-serif';g.fillText(['left','right'].map(k=>$(k).selectedOptions[0].text).join('　→　'),32,88,1080);
   data.forEach((r,i)=>{g.fillStyle=i===0?'#1556b4':i%2?'#fff':'#e7f0fb';g.fillRect(20,110+i*48,1120,48);g.fillStyle=i?'#173253':'white';r.forEach((v,j)=>{g.textAlign=j?'right':'left';g.fillText(v,[36,680,890,1120][j],142+i*48,j?200:420)})});
   const a=document.createElement('a');a.download='IrunaDB-compare.png';a.href=canvas.toDataURL();a.click();
 }
 const titles={tree:'装備の強化ツリー',find:'アイテム逆引き',hunt:'素材集め・周回',compare:'ビルド比較'};
 const help={tree:'目標の装備を選ぶと、強化の順番と必要素材を確認できます。',find:'アイテム名から入手方法と使い道をまとめて確認できます。',hunt:'素材を追加すると、同じ場所で集められるものが分かります。',compare:'編集中の構成、比較用に固定した構成、保存枠を比べられます。'};
 function render(){

   root.innerHTML=flex((previous.length?btn('previous','','← '+titles[previous.at(-1).mode]+'に戻る'):'')+(origin?btn('return','',(previous.length?'':'← ')+origin.title+'に戻る'):''))+'<section class="hero">'+'<h2>'+titles[mode]+'</h2>'+sub(help[mode])+
     (mode==='compare'?'':flex('<input type="search" class="grow" id="labQuery" aria-label="アイテム検索" placeholder="名前・分類・IDで検索" value="'+esc(query)+'">'+btn('reset','','クリア'))+'<div id="labHits"></div>')+'</section><div id="labBody"></div>';
   if(mode==='find')$('labBody').before(Object.assign(document.createElement('div'),{className:'flex',innerHTML:btn('hunt','','周回リストを開く')}));
   if(mode!=='compare'&&!focus&&(query||mode!=='hunt'))search();
   body();
 }
 function body(){
   $('labBody').innerHTML=mode==='hunt'?hunt():mode==='compare'?compare():!focus?'':mode==='find'?find(focus):tree(focus);
   if($('labEvents'))window.IrunaEventLinks?.decorate(items.get(focus),$('labEvents'));
 }
 let origin=null;
 const previous=[];
 function restoreLookup(){
   const p=previous.pop();
   if(!p)return;
   mode=p.mode;focus=p.focus;query=p.query;limit=p.limit;
   render();
   if(mode==='tree'&&focus){
     root.querySelectorAll('[data-start]').forEach((select,k)=>{
       if(p.starts[k]===undefined)return;
       select.value=p.starts[k];
       base[k]=p.starts[k];
       $('sum'+k).innerHTML=total(k);
     });
   }
   requestAnimationFrame(()=>window.scrollTo({top:p.scroll,behavior:'instant'}));
 }
 function enter(){if(items&&!$('labBody'))render()}
 document.querySelector('[data-view="lookup"]').addEventListener('click',()=>{
   previous.length=0;origin=null;mode='find';focus='';limit=16;query='';
   if(items)render();
 },true);
 function open(t,id){
   const from=document.querySelector('.app-view.is-active')?.id.slice(5);
   if(from==='lookup'&&(mode!==t||focus!==(id||''))){
     previous.push({mode,focus,query,limit,starts:[...base],scroll:window.scrollY});
     if(previous.length>24)previous.shift();
   }
   if(from&&from!=='lookup'){
     previous.length=0;
     const tab=[...document.querySelectorAll('.main-tab')].find(b=>b.dataset.view===from);
     origin={view:from,y:scrollY,title:tab?.lastChild?.textContent?.trim()||'前の画面'};
   }
   IrunaModal.close();mode=t;focus=id||'';limit=16;query=id?name(id):'';
   render();IrunaCatalogBridge.show('lookup');
 }
 root.addEventListener('input',e=>{
   if(e.target.id!=='labQuery')return;
   focus='';query=e.target.value;limit=16;
   if(mode!=='hunt')$('labBody').innerHTML='';
   if(mode==='hunt'&&!query)$('labHits').innerHTML='';else search();
 });
 root.addEventListener('change',e=>{
   const t=e.target,d=t.dataset;
   if(d.start!=null){base[d.start]=Number(t.value);$('sum'+d.start).innerHTML=total(d.start);return}
   if(d.done){const row=plan[d.done];if(t.checked){row.before=row.have;row.have=row.need}else row.have=Math.min(row.before||0,row.need-1)}
   else if(d.count){const row=plan[d.key];row[d.count]=Math.max(d.count==='need'?1:0,Math.min(9999999,Math.floor(Number(t.value)||0)))}
   else if(t.id==='left')left=t.value;
   else if(t.id==='right')right=t.value;
   else if(t.id==='deltaOnly')changes=t.checked;
   else return;
   if(d.done||d.count)update();body();
 });
 document.addEventListener('click',e=>{
   const b=e.target.closest('[data-lookup]');if(!b||!items)return;
   const {lookup:a,key:id,qty}=b.dataset;
   if(a==='previous')return restoreLookup();
   if(a==='return'&&origin){
     const {view,y}=origin;origin=null;
     IrunaCatalogBridge.show(view);requestAnimationFrame(()=>scrollTo({top:y,behavior:'instant'}));return;
   }
   if(titles[a])return open(a,id);
   if(a==='pin'){fixed();if($('view-lookup').classList.contains('is-active')&&mode==='compare')body();return}
   if(a==='mission'){IrunaCatalogBridge.show('mission');[...document.querySelectorAll('#missionEpTabs [data-ep]')].find(x=>x.dataset.ep===id)?.click();return}
   if(a==='build'){IrunaCatalogBridge.show('build');return}
   if(a==='more'){limit+=32;search();return}
   if(a==='reset'){focus='';query='';limit=16;render();$('labQuery').focus();return}
   if(a==='png')return image();
   if(a==='swap')[left,right]=[right,left];
   if(a==='add'||a==='bulk'){
     if(a==='bulk')for(const [i,n]of sums(routes[id].slice(base[id])))plus(i,n);
     else plus(id,Number(qty||1));
     update();return open('hunt');
   }
   if(a==='remove')delete plan[id];
   if(a==='inc')plan[id].have++;
   if(a==='group')grouping=id;
   if(a==='remove'||a==='inc')update();body();
 });
 return {init,decorate,enter};
})();
