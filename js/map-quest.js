"use strict";
(() => {
 const guide=window.IRUNA_MAP_GUIDE||{connections:[],quests:[],images:{}};
 const active=r=>r["有効"]!==false&&String(r["有効"]).toUpperCase()!=="FALSE";
 const norm=s=>String(s??"").normalize("NFKC").toLowerCase().replace(/\s+/g,"");
 // Minimize map-boundary transitions after one destination-specific ★ item. Time, floor travel and player unlock status are not measured.
 function findWarpRoutes(target,connections,warps){
  const incoming=new Map();
  const edge=(from,to,detail)=>{if(!incoming.has(to))incoming.set(to,[]);incoming.get(to).push({from,to,detail});};
  for(const [from,to,detail="",direction="both",reverseDetail=""] of connections){
   edge(from,to,detail);
   if(direction!=="oneway")edge(to,from,reverseDetail);
  }
  const next=new Map([[target,null]]),queue=[target];
  for(let i=0;i<queue.length;i++)for(const e of incoming.get(queue[i])||[]){
   if(next.has(e.from))continue;next.set(e.from,e);queue.push(e.from);
  }
  return warps.filter(([,map])=>next.has(map)).map(([item,map,note=""])=>{
   const steps=[];let pos=map;while(pos!==target){const e=next.get(pos);steps.push(e);pos=e.to;}
   return {item,map,note,steps};
  }).sort((a,b)=>a.steps.length-b.steps.length||a.item.localeCompare(b.item,"ja"));
 }
 // Use a spanning forest for display only, retaining every non-tree edge as a cross-link.
 function buildMapForest(mapNames,connections,warps=[]){
  const adj=new Map([...new Set(mapNames)].map(n=>[n,[]])),edges=[];
  const add=(n,e)=>{if(!adj.has(n))adj.set(n,[]);adj.get(n).push(e);};
  connections.forEach(([from,to,detail="",direction="both",reverseDetail=""],id)=>{
   if(!from||!to||from===to)return;const e={id,from,to,detail,reverseDetail,direction};edges.push(e);add(from,e);add(to,e);
  });
  const warpNames=new Set(warps.map(w=>w[1])),known=[...adj.keys()].filter(n=>adj.get(n).length);
  const cmp=(a,b)=>Number(b==="バイルーン陣地")-Number(a==="バイルーン陣地")||Number(warpNames.has(b))-Number(warpNames.has(a))||adj.get(b).length-adj.get(a).length||a.localeCompare(b,"ja");
  known.sort(cmp);
  const seen=new Set(),components=[];
  const orient=(e,n)=>({name:e.from===n?e.to:e.from,arrow:e.direction!=="oneway"?"↔":e.from===n?"→":"←",detail:e.from===n?e.detail:e.direction==="oneway"?e.detail:e.reverseDetail});
  for(const root of known){
   if(seen.has(root))continue;const rootNode={name:root,children:[],cross:[]},nodes=new Map([[root,rootNode]]),queue=[rootNode],treeEdges=new Set(),used=new Set();seen.add(root);
   for(let i=0;i<queue.length;i++){
    const node=queue[i];for(const e of adj.get(node.name)){
     const link=orient(e,node.name);if(seen.has(link.name))continue;
     const child={...link,children:[],cross:[]};node.children.push(child);treeEdges.add(e.id);seen.add(child.name);nodes.set(child.name,child);queue.push(child);
    }
   }
   for(const node of queue)for(const e of adj.get(node.name)){
    if(treeEdges.has(e.id)||used.has(e.id))continue;used.add(e.id);node.cross.push(orient(e,node.name));
   }
   components.push({root:rootNode,names:[...nodes.keys()],edgeCount:treeEdges.size+used.size});
  }
  components.sort((a,b)=>Number(b.root.name==="バイルーン陣地")-Number(a.root.name==="バイルーン陣地")||b.names.length-a.names.length||a.root.name.localeCompare(b.root.name,"ja"));
  return {components,unconnected:[...adj.keys()].filter(n=>!seen.has(n)).sort((a,b)=>a.localeCompare(b,"ja")),edgeCount:edges.length,connectedCount:seen.size};
 }
 function create(data,locations){
  const $=id=>document.getElementById(id),esc=window.IrunaUtils.escapeHtml;
  const el=$("mapAtlas"),questEl=$("questAtlas");if(!el||!questEl)return;
  const groups=new Map(),maps=new Map(),monsters=new Map(data.monsters.filter(active).map(r=>[r["モンスターID"],r])),items=new Map(data.items.map(r=>[r["アイテムID"],r]));
  function group(name){if(!groups.has(name))groups.set(name,{name,maps:[],mobs:new Set(),quests:new Set(),npcs:new Set(),connections:[]});return groups.get(name);}
  for(const m of data.maps.filter(active)){maps.set(m["マップID"],m);group(m["マップ名"]).maps.push(m);}
  for(const [from,to,detail="",direction="both",reverseDetail=""] of guide.connections){
   group(from).connections.push({name:to,detail,direction:direction==="oneway"?"片方向（行き）":"接続"});
   group(to).connections.push({name:from,detail:direction==="oneway"?"":reverseDetail,direction:direction==="oneway"?"片方向（来る側）":"接続"});
  }
  for(const [,map] of guide.warps||[])group(map);for(const row of guide.quests)group(row[0]);for(const name of Object.keys(guide.images||{}))group(name);
  const spawns=new Map(),drops=new Map();
  for(const s of data.spawns.filter(active)){const id=s["モンスターID"],m=maps.get(s["マップID"]);if(!m||!monsters.has(id))continue;group(m["マップ名"]).mobs.add(id);if(!spawns.has(s["マップID"]))spawns.set(s["マップID"],new Set());spawns.get(s["マップID"]).add(id);}
  for(const d of data.drops.filter(active)){if(!monsters.has(d["モンスターID"]))continue;if(!drops.has(d["モンスターID"]))drops.set(d["モンスターID"],[]);drops.get(d["モンスターID"]).push(d);}
  const names=[...groups.keys()].sort((a,b)=>b.length-a.length);
  const findMaps=text=>{let remaining=String(text||"").normalize("NFKC"),found=[];for(const name of names){const key=name.normalize("NFKC");if(remaining.includes(key)){found.push(name);remaining=remaining.split(key).join(" ");}}return found;};
  const quests=new Map(),kinds={normal:"一般クエスト",skill:"スキルクエスト",mission:"ミッション",event:"イベント"};
  function add(q){quests.set(q.id,q);for(const name of q.maps){const g=group(name);g.quests.add(q.id);if(q.npcs?.[name])g.npcs.add(q.npcs[name]);}}
  guide.quests.forEach(([map,npc,title,condition,requirement,reward],i)=>add({id:"general-"+(i+1),kind:"normal",title,maps:[map],npcs:{[map]:npc},location:map,condition,steps:[requirement],reward,note:"資料掲載の一般クエスト。現行ゲーム内では未検証。"}));
  const npcFromLoc=(name,loc)=>{
   const rest=String(loc||"").slice(name.length).replace(/^[・･\s、／/]+/,"").trim();
   // Avoid treating area/floor labels or coordinates as NPC names.
   return rest&&!/^(?:\d|[Ff]\d|[Bb]\d|エリア|Area|階|中央|付近|奥|入口|出口|全域|転職|会話なし)/.test(rest)&&!/[×→／/、。]/.test(rest)&&rest.length<=32?rest:"";
  };
  for(const q of window.IRUNA_SKILL_QUEST_DATA?.quests||[]){
   if((q.acquisitionType||"quest")!=="quest")continue;
   const found=findMaps(q.location),npcs={};for(const n of found){if(String(q.location).startsWith(n)){const npc=npcFromLoc(n,q.location);if(npc)npcs[n]=npc;}}
   add({id:"skill-"+q.id,kind:"skill",title:q.quest||q.skill,maps:found,npcs,location:q.location,condition:q.job+" / Lv"+q.level,steps:q.requirements||[],reward:q.skill,note:q.note});
  }
  for(const m of window.IRUNA_MISSION_DATA?.missions||[]){
   const found=[...new Set((m.steps||[]).flatMap(findMaps))],npcs={};
   for(const step of m.steps||[]){for(const n of findMaps(step)){const i=step.indexOf(n);const match=step.slice(i+n.length).match(/^[・･]\s*([^、､。･・]{1,24}?)と会話/);if(match&&!npcs[n])npcs[n]=match[1];}}
   add({id:"mission-"+m.id,kind:"mission",title:m.title,maps:found,npcs,location:m.region,condition:m.ep,steps:m.steps||[],reward:[m.rewards,m.exp===null||m.exp===undefined?"":"経験値 "+m.exp].filter(Boolean).join(" / "),note:"関連する進行地点を表示"});
  }
  for(const e of window.IRUNA_EVENT_GUIDES?.guides||[]){
   const found=[...new Set([e.entry,...(e.steps||[])].flatMap(findMaps))];
   add({id:"event-"+e.id,kind:"event",title:e.title,maps:found,npcs:{},location:e.entry,condition:e.requirement||e.family,steps:[...(e.steps||[]),...(e.items||[]).map(i=>i.name+" ×"+i.qty+" · "+i.obtain)],reward:e.unlock,note:e.note});
  }
  const btn=(attr,id,label,cls="catalog-link")=>`<button type="button" class="${cls}" ${attr}="${esc(id)}">${esc(label)}</button>`;
  const mapBtn=name=>btn("data-map-page",name,name),questBtn=q=>btn("data-quest-page",q.id,q.title);
  const mobName=m=>m["名前"]+(m["Lv下限"]===""?"":` Lv${m["Lv下限"]}${m["Lv上限"]!==m["Lv下限"]?"～"+m["Lv上限"]:""}`);
  const locationLabel=m=>[m["エリア"],m["階層"],m["エピソード"]].filter(Boolean).join(" / ")||"全域";
  let selected="",area="",source=null,mapLimit=48,qLimit=50,questSource=null,selectedQuest="",mapMode="list";
  function view(){return document.querySelector(".app-view.is-active")?.id.slice(5);}
  function origin(button){return {view:view(),scroll:window.scrollY,button,modalItem:button?.dataset.sourceItem,modalScroll:button?.closest(".modal-sheet")?.scrollTop||0};}
  function restore(o){if(!o?.view)return;window.IrunaCatalogBridge.show(o.view);requestAnimationFrame(()=>{window.scrollTo({top:o.scroll,behavior:"instant"});if(o.modalItem&&window.IrunaCatalogBridge.openItem(o.modalItem)){document.querySelector("#detailModal .modal-sheet").scrollTop=o.modalScroll;}else if(o.button?.isConnected)o.button.focus({preventScroll:true});});}
  function openMap(id,button=null){
   const m=maps.get(id),key=m?.["マップ名"]||id;if(!groups.has(key))return false;
   if(view()!=="maps")source=origin(button);
   selected=key;area=m?id:"";window.IrunaModal?.close();renderMaps();window.IrunaCatalogBridge.show("maps");$("mapDetail").focus({preventScroll:true});return true;
  }
  function mapList(){const q=norm($("mapSearch").value),ep=$("mapEpisode").value;
   return [...groups.values()].filter(g=>(!ep||g.maps.some(m=>m["エピソード"]===ep)||(!g.maps.some(m=>m["エピソード"])&&guide.mapEpisodes?.[g.name]===ep))&&(!q||norm([g.name,...g.maps.flatMap(m=>[m["エリア"],m["階層"],m["エピソード"]]),...g.npcs].join(" ")).includes(q))).sort((a,b)=>a.name.localeCompare(b.name,"ja",{numeric:true}));}
  $("mapEpisode").innerHTML='<option value="">すべて</option>'+[...new Set([...maps.values()].map(m=>m["エピソード"]).concat(Object.values(guide.mapEpisodes||{})).filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b),"ja",{numeric:true})).map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join("");
 function warpRouteHtml(target){
   const routes=findWarpRoutes(target,guide.connections,guide.warps||[]);
   const warpItemByName=new Map([...items.values()].filter(active).map(i=>[i["名前"],i["アイテムID"]]));
   const routeHtml=(r,primary)=>{const id=warpItemByName.get(r.item);return '<article class="atlas-warp-route"><p><strong>'+ (primary?'最短候補':'別の候補')+'：★使用1回・その後のマップ移動'+r.steps.length+'回</strong></p><ol><li>'+(id?btn("data-item",id,r.item):esc(r.item))+' を使用 → '+mapBtn(r.map)+(r.note?' <small>'+esc(r.note)+'</small>':'')+'</li>'+r.steps.map(s=>'<li>'+mapBtn(s.to)+(s.detail?' <small>（'+esc(s.detail)+'）</small>':'')+'</li>').join("")+'</ol></article>';};
   return '<section class="atlas-section atlas-warp"><h4>★ワープからの行き方</h4>'+(routes.length?routeHtml(routes[0],true)+(routes.length>1?'<details><summary>ほかのワープ候補（'+Math.min(routes.length-1,5)+'件）</summary>'+routes.slice(1,6).map(r=>routeHtml(r,false)).join("")+'</details>':''):'<p>登録済みの接続情報では★ワープからの経路が未確認です。</p>')+'<p class="catalog-note">登録済みのマップ接続に基づく移動回数の最少候補です。移動時間・階層内の距離・ミッション解放状況・ワープ所持数は考慮していません。現行ゲーム内での移動は未検証です。</p></section>';
  }
  const forest=buildMapForest([...groups.keys()],guide.connections,guide.warps||[]),warpMaps=new Set((guide.warps||[]).map(r=>r[1]));
  function renderConnectionTree(rows){
   const tree=$("mapTree"),matches=new Set(rows.map(g=>g.name)),filtered=!!(norm($("mapSearch").value)||$("mapEpisode").value);
   const parts=forest.components.filter(c=>c.names.some(n=>matches.has(n))),unknown=forest.unconnected.filter(n=>matches.has(n));
   const nodeButton=n=>mapBtn(n)+(warpMaps.has(n)?'<span class="atlas-tree-warp" title="★ワープで直接移動可能" aria-label="★ワープで直接移動可能">★</span>':"");
   const edge=(n,extra=false)=>'<span class="atlas-tree-arrow" title="'+esc(n.arrow==="↔"?"相互接続":n.arrow==="→"?(extra?"この枝のマップからリンク先へ移動可能":"上のマップから移動可能"):(extra?"リンク先からこの枝のマップへ移動可能":"このマップから上のマップへ移動可能"))+'">'+esc(n.arrow)+'</span>'+nodeButton(n.name)+(n.detail?'<small class="atlas-tree-note">'+esc((n.arrow==="←"?"逆方向：":"")+n.detail)+'</small>':"");
   const nodeHtml=(n,root=false)=>'<li><div class="atlas-tree-node'+(filtered&&matches.has(n.name)?" atlas-tree-match":"")+'">'+(root?nodeButton(n.name):edge(n))+'</div>'+(n.cross.length?'<div class="atlas-tree-cross">'+n.cross.map(x=>'<div>別経路 '+edge(x,true)+'</div>').join("")+'</div>':"")+(n.children.length?'<ul>'+n.children.map(x=>nodeHtml(x)).join("")+'</ul>':"")+'</li>';
   tree.innerHTML='<div class="atlas-tree-overview"><strong>接続登録：'+forest.connectedCount+'マップ / '+forest.edgeCount+'経路</strong><span>接続未登録：'+forest.unconnected.length+'マップ</span></div><p class="catalog-note">↔ 相互接続　→ 上から下へ　← 下から上へ　★ 直接ワープ　「別経路」は他の枝への接続です。地理的な位置や縮尺は表していません。'+(filtered?' 検索・絞り込みに該当するマップを強調し、経路を途切れさせないよう同じ接続グループも表示します。':'')+'</p>'+
    '<div class="atlas-tree-grid">'+parts.map((c,i)=>'<details open class="atlas-section atlas-tree-component"><summary>'+esc(c.root.name)+'周辺 <small>（'+c.names.length+'マップ・'+c.edgeCount+'経路）</small></summary><div class="atlas-tree-scroll"><ul class="atlas-tree-root">'+nodeHtml(c.root,true)+'</ul></div></details>').join("")+'</div>'+
    (unknown.length?'<details class="atlas-section atlas-tree-unconnected" '+(filtered?'open':'')+'><summary>接続情報未登録（'+unknown.length+'マップ）</summary><div class="atlas-tree-unconnected-list">'+unknown.map(n=>'<div>'+nodeButton(n)+'</div>').join("")+'</div></details>':'')+
    (!parts.length&&!unknown.length?'<p>該当するマップがありません。</p>':'');
  }
  function setMapMode(mode){mapMode=mode;selected="";area="";source=null;mapLimit=48;renderMaps();}
  function renderMaps(){
   const list=$("mapList"),detail=$("mapDetail"),rows=mapList();$("mapCount").textContent=selected?"マップ詳細":`該当${rows.length}件 / 登録${groups.size}マップ`;
   list.hidden=!!selected||mapMode==="tree";detail.hidden=!selected;$("mapTree").hidden=!!selected||mapMode!=="tree";$("mapModeList").setAttribute("aria-pressed",String(mapMode==="list"));$("mapModeTree").setAttribute("aria-pressed",String(mapMode==="tree"));
   if(!selected){detail.replaceChildren();if(mapMode==="tree"){renderConnectionTree(rows);return;}list.innerHTML=rows.slice(0,mapLimit).map(g=>`<article class="atlas-card"><h3>${mapBtn(g.name)}</h3><p>${g.maps.length}エリア · モンスター${g.mobs.size}件 · 関連クエスト${g.quests.size}件</p></article>`).join("")||"<p>該当するマップがありません。</p>";if(rows.length>mapLimit)list.insertAdjacentHTML("beforeend",'<button class="button button-secondary" type="button" data-map-more>さらに表示</button>');return;}
   const g=groups.get(selected),image=guide.images?.[selected],mobs=area?(spawns.get(area)||new Set()):g.mobs;
   const mobRows=[...mobs].map(id=>monsters.get(id)).sort((a,b)=>a["名前"].localeCompare(b["名前"],"ja")||Number(a["Lv下限"])-Number(b["Lv下限"]));
   const qr=[...g.quests].map(id=>quests.get(id));
   detail.innerHTML=`<div class="atlas-actions">${source?.view&&source.view!=="maps"?btn("data-map-return","","← 前の画面に戻る","button button-secondary"):""}${btn("data-map-list","",mapMode==="tree"?"← 接続ツリー":"← マップ一覧","button button-secondary")}</div><h3>${esc(g.name)}</h3>
   <section class="atlas-hero">${image?'<div class="atlas-map-figure"><img src="'+esc(image)+'" alt="'+esc(g.name)+'のゲーム内マップ（スクリーンショット）" loading="lazy">'+(guide.imageMarkers?.[selected]||[]).map(p=>'<span class="atlas-map-marker '+(p.x>52?'atlas-map-marker-left':'atlas-map-marker-right')+'" style="left:'+Number(p.x)+'%;top:clamp(13px,'+Number(p.y)+'%,calc(100% - 13px))">'+(p.target?'<button type="button" data-map-page="'+esc(p.target)+'" aria-label="'+esc(p.target+(p.note?'（'+p.note+'）':''))+'">'+esc(p.target)+(p.note?'<small>'+esc(p.note)+'</small>':'')+'</button>':'<span>'+esc(p.note)+'</span>')+'</span>').join("")+'</div><p>ゲーム内スクリーンショット（プレイヤー撮影） · 行き先ラベルをタップでマップ詳細へ。未照合の赤点にはラベルを付けていません。<br> (C) ASOBIMO,INC. All rights reserved.</p>':'<div class="atlas-no-image">マップ画像未登録</div>'}</section>
   ${warpRouteHtml(g.name)}
   <section class="atlas-section"><h4>接続マップ</h4>${g.connections.length?'<div class="atlas-connections"><strong>'+esc(g.name)+'</strong><div>'+g.connections.map(c=>'<div class="atlas-edge"><span>'+esc(c.direction==='片方向（来る側）'?'←':c.direction==='片方向（行き）'?'→':'↔')+'</span>'+mapBtn(c.name)+'<small>'+esc([c.direction,c.detail].filter(Boolean).join(" · "))+'</small></div>').join("")+'</div></div><p class="catalog-note">接続関係の模式図（位置・縮尺・方角は記載確認分のみ）</p>':'<p>接続情報は未登録です。</p>'}</section>
   <section class="atlas-section"><h4>エリア・階層</h4>${g.maps.length?'<select id="atlasArea" aria-label="エリア・階層"><option value="">全エリア</option>'+g.maps.map(m=>'<option value="'+esc(m["マップID"])+'" '+(area===m["マップID"]?'selected':'')+'>'+esc(locationLabel(m))+'</option>').join("")+'</select>':'<p>エリア・階層情報は未登録です。</p>'}</section>
   <section class="atlas-section"><h4>NPC・関連クエスト</h4><p class="catalog-note">一般クエスト、スキルクエスト、ミッション・イベントの登録情報から表示。</p>${g.npcs.size?'<ul class="atlas-npcs">'+[...g.npcs].sort().map(n=>'<li>'+esc(n)+'</li>').join("")+'</ul>':'<p>NPC情報は未登録です。</p>'}${qr.length?'<ul class="atlas-quests">'+qr.map(q=>'<li>'+questBtn(q)+' <small>'+esc(kinds[q.kind])+(q.npcs?.[g.name]?' · '+esc(q.npcs[g.name]):'')+'</small></li>').join("")+'</ul>':'<p>関連クエストは未登録です。</p>'}${btn("data-quest-map",g.name,"このマップのクエストを検索","button button-secondary")}</section>
   <section class="atlas-section"><h4>出現モンスター・ドロップ（${mobRows.length}件）</h4>${mobRows.map(m=>{const id=m["モンスターID"],rows=window.IrunaCatalogModel.groupDrops(data,drops.get(id)||[]);return '<article class="atlas-mob"><h5>'+btn("data-monster",id,mobName(m))+'</h5><p>属性：'+esc(m["属性"]||"未確認")+' · '+esc(m["種別"]||"種別未確認")+'</p><ul>'+rows.map(r=>'<li>'+btn("data-item",r[0]["アイテムID"],items.get(r[0]["アイテムID"])?.["名前"]||r[0]["アイテムID"])+(r[0]["ドロップ枠"]?' <small>第'+esc(r[0]["ドロップ枠"])+'枠</small>':'')+'</li>').join("")+(rows.length?'':"<li>ドロップ未登録</li>")+'</ul></article>';}).join("")||"<p>出現モンスターは未登録です。</p>"}${(area||g.maps.length===1)?btn("data-map-drops",area||g.maps[0]["マップID"],"ドロップ情報を開く","button button-secondary"):""}</section>`;
   const select=$("atlasArea");if(select){select.value=area;select.addEventListener("change",()=>{area=select.value;renderMaps();$("atlasArea")?.focus();});}
  }
  function queryList(){const q=norm($("questSearch").value),kind=$("questKind").value,map=$("questMap").value;
   return [...quests.values()].filter(r=>(!kind||r.kind===kind)&&(!map||r.maps.includes(map))&&(!q||norm([r.title,r.condition,r.location,...r.maps,...Object.values(r.npcs),...r.steps,r.reward].join(" ")).includes(q)));}
  $("questMap").innerHTML='<option value="">すべてのマップ</option>'+[...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,"ja")).map(g=>`<option value="${esc(g.name)}">${esc(g.name)}</option>`).join("");
  const refs=(value,kinds)=>window.IrunaReferences?.html(value,kinds)||esc(value);
  function questDetail(q){return `<article class="atlas-card atlas-quest-detail"><h3>${esc(q.title)}</h3><p>${esc(kinds[q.kind])} · ${esc(q.condition||"条件未登録")}</p><dl><dt>関連マップ</dt><dd>${q.maps.map(mapBtn).join(" / ")||"未照合"}</dd><dt>場所・NPC</dt><dd>${esc(q.location||"未登録")}${Object.keys(q.npcs).length?" · "+esc([...new Set(Object.values(q.npcs))].join("、")):""}</dd><dt>内容</dt><dd>${q.steps.length?"<ul>"+q.steps.map(s=>"<li>"+refs(s,["item","monster","map"])+"</li>").join("")+"</ul>":"未登録"}</dd><dt>報酬・習得</dt><dd>${refs(q.reward||"未登録",["item"])}</dd></dl>${q.note?"<p class='catalog-note'>"+esc(q.note)+"</p>":""}</article>`;}
  function renderQuests(){const rows=queryList(),counts=[...quests.values()].reduce((a,q)=>(a[q.kind]=(a[q.kind]||0)+1,a),{});$("questCount").textContent=selectedQuest?"クエスト詳細":`該当${rows.length}件 / 登録${quests.size}件（一般${counts.normal||0}・スキル${counts.skill||0}・ミッション${counts.mission||0}・イベント${counts.event||0}）`;
   const header=questSource?.view&&questSource.view!=="quests"?btn("data-quest-return","","← 前の画面に戻る","button button-secondary"):"";
   if(selectedQuest){$("questList").innerHTML=header+btn("data-quest-list","","← クエスト一覧","button button-secondary")+questDetail(quests.get(selectedQuest));return;}
   $("questList").innerHTML=header+rows.slice(0,qLimit).map(r=>`<article class="atlas-card"><h3>${questBtn(r)}</h3><p>${esc(kinds[r.kind])} · ${esc(r.condition||"条件未登録")}</p><p>${r.maps.map(mapBtn).join(" / ")||esc(r.location||"場所未登録")}${Object.keys(r.npcs).length?" · "+esc([...new Set(Object.values(r.npcs))].join("、")):""}</p></article>`).join("")+(!rows.length?"<p>該当するクエストがありません。</p>":"")+(rows.length>qLimit?'<button type="button" class="button button-secondary" data-quest-more>さらに表示</button>':"")||"<p>該当するクエストがありません。</p>";
  }
  function openQuest(id,button){if(!quests.has(id))return;if(view()!=="quests")questSource=origin(button);selectedQuest=id;renderQuests();window.IrunaCatalogBridge.show("quests");$("questList").focus({preventScroll:true});}
  $("mapModeList").addEventListener("click",()=>setMapMode("list"));$("mapModeTree").addEventListener("click",()=>setMapMode("tree"));
  $("mapSearch").addEventListener("input",()=>{selected="";mapLimit=48;renderMaps();});$("mapEpisode").addEventListener("change",()=>{selected="";mapLimit=48;renderMaps();});
  $("mapClear").addEventListener("click",()=>{$("mapSearch").value=$("mapEpisode").value="";selected="";source=null;mapLimit=48;renderMaps();});
  ["questSearch","questKind","questMap"].forEach(id=>$(id).addEventListener(id==="questSearch"?"input":"change",()=>{selectedQuest="";qLimit=50;renderQuests();}));
  $("questClear").addEventListener("click",()=>{$("questSearch").value=$("questKind").value=$("questMap").value="";selectedQuest="";questSource=null;qLimit=50;renderQuests();});
  document.addEventListener("click",e=>{const b=e.target.closest("[data-map-page],[data-map-return],[data-map-list],[data-map-more],[data-map-drops],[data-quest-page],[data-quest-list],[data-quest-return],[data-quest-map],[data-quest-more]");if(!b)return;
   if(b.hasAttribute("data-map-page"))openMap(b.dataset.mapPage,b);
   else if(b.hasAttribute("data-map-return")){const o=source;source=null;restore(o);}
   else if(b.hasAttribute("data-map-list")){selected="";area="";source=null;renderMaps();}
   else if(b.hasAttribute("data-map-more")){mapLimit+=48;renderMaps();}
   else if(b.hasAttribute("data-map-drops"))locations.navigate("map",b.dataset.mapDrops);
   else if(b.hasAttribute("data-quest-page"))openQuest(b.dataset.questPage,b);
   else if(b.hasAttribute("data-quest-return")){const o=questSource;questSource=null;restore(o);}
   else if(b.hasAttribute("data-quest-list")){selectedQuest="";renderQuests();}
   else if(b.hasAttribute("data-quest-map")){if(view()!=="quests")questSource=origin(b);$("questMap").value=b.dataset.questMap;$("questSearch").value=$("questKind").value="";selectedQuest="";qLimit=50;renderQuests();window.IrunaCatalogBridge.show("quests");}
   else if(b.hasAttribute("data-quest-more")){qLimit+=50;renderQuests();}
  });
  renderMaps();renderQuests();return {openMap,setMapMode,stats:{maps:groups.size,quests:quests.size,normal:[...quests.values()].filter(q=>q.kind==="normal").length}};
 }
 window.IrunaMapQuest={create,findWarpRoutes,buildMapForest};
})();
