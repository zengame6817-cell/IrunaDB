"use strict";
(() => {
  const active=r=>r['有効']!==false&&String(r['有効']).toUpperCase()!=='FALSE';
  function filter(rows,filters,spawns,elements){
    const q=String(filters.query||'').normalize('NFKC').toLowerCase().replace(/\s+/g,'');
    return rows.filter(active).filter(m=>(!q||String(m['名前']).normalize('NFKC').toLowerCase().replace(/\s+/g,'').includes(q))&&
      (!filters.element||(filters.element==='unknown'?!elements.values(m['属性']).length:elements.values(m['属性']).includes(filters.element)))&&
      (!filters.type||(filters.type==='unknown'?['','未確認'].includes(String(m['種別']||'').trim()):m['種別']===filters.type))&&
      (!filters.map||(spawns.get(m['モンスターID'])||[]).some(s=>s['マップID']===filters.map)))
      .sort((a,b)=>{const av=a['Lv下限']===''?null:Number(a['Lv下限']),bv=b['Lv下限']===''?null:Number(b['Lv下限']);
        if(filters.sort!=='name'){if(av===null&&bv!==null)return 1;if(bv===null&&av!==null)return -1;const diff=(av??0)-(bv??0);if(diff)return filters.sort==='levelDesc'?-diff:diff;}
        return a['名前'].localeCompare(b['名前'],'ja',{numeric:true})||(av??0)-(bv??0)||a['モンスターID'].localeCompare(b['モンスターID']);});
  }
  function create(data){
    const $=id=>document.getElementById(id),esc=window.IrunaUtils.escapeHtml,elements=window.IrunaLocationElements;
    const maps=new Map(data.maps.filter(active).map(m=>[m['マップID'],m])),items=new Map(data.items.map(i=>[i['アイテムID'],i]));
    const monsters=data.monsters.filter(active),byId=new Map(monsters.map(m=>[m['モンスターID'],m])),spawns=new Map(),drops=new Map();
    for(const s of data.spawns.filter(active)){if(!maps.has(s['マップID']))continue;if(!spawns.has(s['モンスターID']))spawns.set(s['モンスターID'],[]);spawns.get(s['モンスターID']).push(s);}
    for(const d of data.drops.filter(active)){if(!drops.has(d['モンスターID']))drops.set(d['モンスターID'],[]);drops.get(d['モンスターID']).push(d);}
    const forgeRows = [...(window.IRUNA_FORGE || []), ...(window.IRUNA_ADDITIONS_109?.forge || []), ...(window.IRUNA_ADDITIONS_110?.forge || []), ...(window.IRUNA_DEC26_FORGE_AUDIT?.forge || [])];
    const materialUses = window.IrunaMaterialUses?.create(data, forgeRows, window.IrunaItemSources);
    function materialUsagePanel(groups) {
      if (!materialUses) return "";
      const rows = groups.map(g => {
        const id = g[0]["アイテムID"], usages = materialUses.get(id);
        return {id, usages};
      }).filter(x => x.usages.length);
      if (!rows.length) return '<section class="monster-material-uses"><h4>生産・鍛冶屋での使い道</h4><p class="catalog-note">このモンスターの登録済みドロップに、生産・鍛冶屋の素材用途はまだ見つかっていません。</p></section>';
      const entry = usage => usage.kind === "production"
        ? `<li><button type="button" class="catalog-link" data-recipe="${esc(usage.id)}">${esc(usage.name)}</button> <small>${esc(usage.field)} Lv${esc(usage.level)}・必要×${esc(usage.count)}</small></li>`
        : `<li><button type="button" class="catalog-link" data-forge-item="${esc(usage.targetId)}">${esc(usage.name)}</button> <small>鍛冶屋・${esc(usage.place)}・必要×${esc(usage.count)}</small></li>`;
      const itemRows = rows.map(({id, usages}) => {
        const first = usages.slice(0, 5), rest = usages.slice(5);
        const production = usages.filter(x => x.kind === "production").length;
        const blacksmith = usages.length - production;
        return `<div class="monster-material-row"><div><button type="button" class="catalog-link" data-item="${esc(id)}">${esc(items.get(id)?.["名前"] || id)}</button> <small>生産${production}件 / 鍛冶屋${blacksmith}件</small></div><ul>${first.map(entry).join("")}</ul>${rest.length ? `<details><summary>ほか${rest.length}件の使い道</summary><ul>${rest.map(entry).join("")}</ul></details>` : ""}</div>`;
      }).join("");
      return `<section class="monster-material-uses"><h4>生産・鍛冶屋での使い道</h4><p class="catalog-note">ドロップ素材 → 必要な生産レシピ・鍛冶屋の強化先（必要個数）。名前だけの未確認候補は含めていません。</p>${itemRows}</section>`;
    }
    const option=(v,t)=>`<option value="${esc(v)}">${esc(t)}</option>`;
    $('monsterElement').innerHTML=option('','すべて')+elements.labels.map(v=>option(v,v)).join('')+option('unknown','未確認');
    $('monsterMap').innerHTML=option('','すべてのマップ')+[...maps.values()].sort((a,b)=>a['マップ名'].localeCompare(b['マップ名'],'ja',{numeric:true})).map(m=>option(m['マップID'],[m['マップ名'],m['エリア'],m['階層']].filter(Boolean).join(' / '))).join('');
    const level=m=>m['Lv下限']===''?'Lv未確認':`Lv${m['Lv下限']}${m['Lv上限']!==m['Lv下限']?'～'+m['Lv上限']:''}`;
    const type=m=>m['種別']==='ミニボス'?'レアモブ（ミニボス）':m['種別']||'種別未確認';
    const places=id=>[...new Set((spawns.get(id)||[]).map(s=>s['マップID']))].map(id=>{const m=maps.get(id);return `<button type="button" class="catalog-link" data-map="${esc(id)}">${esc([m['マップ名'],m['エリア'],m['階層']].filter(Boolean).join(' / '))}</button>`;}).join(' / ')||'出現場所は未登録です。';
    let visible=50,selected='',savedScroll=0,origin=null;
    const filters=()=>({query:$('monsterSearch').value,element:$('monsterElement').value,type:$('monsterType').value,map:$('monsterMap').value,sort:$('monsterSort').value});
    function render(){
      const rows=filter(monsters,filters(),spawns,elements),panel=$('monsterDetail');panel.hidden=!selected;$('monsterList').hidden=Boolean(selected);
      $('monsterCount').textContent=selected?'モンスター詳細':`該当${rows.length}件 / 登録${monsters.length}件（名前${new Set(monsters.map(m=>m['名前'])).size}種類） · ${Math.min(visible,rows.length)}件を表示`;
      if(selected){const m=byId.get(selected),groups=window.IrunaCatalogModel.groupDrops(data,drops.get(selected)||[]);
        panel.innerHTML=`<div class="catalog-actions">${origin?`<button type="button" class="button button-secondary" data-monster-origin>← ${origin.modalItem?'アイテム詳細に戻る':origin.view==='drops'?'ドロップ情報に戻る':origin.view==='lookup'?'逆引き・周回リストに戻る':'前の画面に戻る'}</button>`:''}<button type="button" class="button button-secondary" data-monster-back>← モンスター一覧へ戻る</button></div><h3>${esc(m['名前'])} ${esc(level(m))}</h3><p>属性：${esc(m['属性']||'未確認')} · ${esc(type(m))}</p>${materialUsagePanel(groups)}<h4>出現場所</h4><p>${places(selected)}</p><h4>ドロップ</h4>${origin?.view==='drops'?'':`<button type="button" class="button button-secondary" data-monster-drops="${esc(selected)}">ドロップ情報を開く</button>`}<ul>${groups.map(g=>{const id=g[0]['アイテムID'];return `<li><button type="button" class="catalog-link" data-item="${esc(id)}">${esc(items.get(id)?.['名前']||id)}</button></li>`;}).join('')||`<li>${m['確認状態']==='ドロップなし確認'?'ドロップなし':'ドロップ情報は未登録です。'}</li>`}</ul>`;return;}
      panel.replaceChildren();$('monsterList').innerHTML=rows.slice(0,visible).map(m=>`<article class="catalog-card" data-monster-card="${esc(m['モンスターID'])}"><h3><button type="button" class="catalog-link" data-monster-open="${esc(m['モンスターID'])}">${esc(m['名前'])} ${esc(level(m))}</button></h3><p>属性：${esc(m['属性']||'未確認')} · ${esc(type(m))}</p><p>${places(m['モンスターID'])}</p><p>ドロップ：${(drops.get(m['モンスターID'])||[]).length?'登録あり':m['確認状態']==='ドロップなし確認'?'なし確認':'未登録'}</p></article>`).join('')||'<p class="catalog-empty">条件に合うモンスターがありません。</p>';
      if(rows.length>visible){const more=document.createElement('button');more.type='button';more.className='button button-secondary';more.dataset.moreMonsters='';more.textContent=`次の${Math.min(50,rows.length-visible)}件を表示`;more.addEventListener('click',()=>{const old=visible;visible+=50;render();const card=$('monsterList').querySelectorAll('[data-monster-card]')[old];card.tabIndex=-1;card.focus();});$('monsterList').append(more);}
    }
    const reset=()=>{visible=50;selected='';origin=null;render();};
    ['monsterSearch','monsterElement','monsterType','monsterMap','monsterSort'].forEach(id=>$(id).addEventListener(id==='monsterSearch'?'input':'change',reset));
    $('monsterClear').addEventListener('click',()=>{['monsterSearch','monsterElement','monsterType','monsterMap'].forEach(id=>$(id).value='');$('monsterSort').value='name';reset();});
    function open(id,source=null){
      if(!byId.has(id))return false;
      if(!source){savedScroll=window.scrollY;origin=null;}
      else {
        savedScroll=0;
        const view=document.querySelector('.app-view.is-active')?.id.slice(5);
        if(view&&(view!=='monsters'||source.dataset.sourceItem))origin={view,scroll:window.scrollY,focus:source,modalItem:source.dataset.sourceItem,previousSelected:selected,modalScroll:source.closest('.modal-sheet')?.scrollTop||0};
      }
      selected=id;window.IrunaModal?.close();render();
      if(source)window.IrunaCatalogBridge.show('monsters');
      $('monsterDetail').focus({preventScroll:false});return true;
    }
    $('view-monsters').addEventListener('click',event=>{
      const button=event.target.closest('[data-monster-open],[data-monster-back],[data-monster-origin]');if(!button)return;
      if(button.hasAttribute('data-monster-origin')&&origin){
        const previous=origin;origin=null;if(previous.view==='monsters')selected=previous.previousSelected;render();window.IrunaCatalogBridge.show(previous.view);
        requestAnimationFrame(()=>{window.scrollTo({top:previous.scroll,behavior:'instant'});if(previous.modalItem&&window.IrunaCatalogBridge.openItem(previous.modalItem)){document.querySelector('#detailModal .modal-sheet').scrollTop=previous.modalScroll;}else if(previous.focus?.isConnected)previous.focus.focus({preventScroll:true});});
      }else if(button.hasAttribute('data-monster-back')){
        selected='';origin=null;render();window.scrollTo({top:savedScroll,behavior:'instant'});$('monsterSearch').focus({preventScroll:true});
      }else open(button.dataset.monsterOpen);
    });
    document.addEventListener('click',event=>{
      const button=event.target.closest('[data-monster]');if(button)open(button.dataset.monster,button);
    });
    render();return {render};
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={filter};else window.IrunaMonsterBrowser={create};
})();
