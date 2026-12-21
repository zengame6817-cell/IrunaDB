"use strict";
window.IrunaLocationsBrowser = (() => {
  function create(data) {
    const $=id=>document.getElementById(id),esc=window.IrunaUtils.escapeHtml,normalize=value=>window.IrunaCatalogModel.normalize(value).replace(/^[◇◆▲△□■]/,'');
    const active=r=>r['有効']!==false&&String(r['有効']).toUpperCase()!=='FALSE';
    const items=new Map(data.items.map(r=>[r['アイテムID'],r])),monsters=new Map(data.monsters.filter(active).map(r=>[r['モンスターID'],r])),maps=new Map(data.maps.filter(active).map(r=>[r['マップID'],r]));
    const spawns=data.spawns.filter(active).filter(s=>monsters.has(s['モンスターID'])&&maps.has(s['マップID'])),drops=data.drops.filter(active).filter(d=>monsters.has(d['モンスターID']));
    const forgeIds=new Set([...(window.IRUNA_FORGE||[]),...(window.IRUNA_ADDITIONS_109?.forge||[]), ...(window.IRUNA_ADDITIONS_110?.forge||[])].flatMap(row=>[row.from,row.to,...(row.materials||[]).map(m=>m[2])]).filter(Boolean));
    const forgeLink=id=>forgeIds.has(id)?' '+button('data-forge-item',id,'鍛冶屋の作成・強化'):'';
    const name=id=>{const item=items.get(id);if(item?.分類==='レリック')return '□'+item.名前.replace(/^□/,'');return item?(window.IrunaWikiData?.itemName(item)||item['名前']):id;};
    const button=(attr,id,text)=>`<button type="button" class="catalog-link" ${attr}="${esc(id)}">${esc(text)}</button>`;
    const lv=mob=>mob['Lv下限']===''?'Lv未確認':`Lv${mob['Lv下限']}${mob['Lv上限']!==mob['Lv下限']?'～'+mob['Lv上限']:''}`;
    const mapName=m=>m['マップ名']+(m['階層']?`【${m['階層']}】`:'');
    const note=v=>esc(String(v||'').replace(/https?:\/\/\S+/g,'').trim());
    const spawnsByMonster=new Map();for(const row of spawns){const id=row['モンスターID'];if(!spawnsByMonster.has(id))spawnsByMonster.set(id,[]);spawnsByMonster.get(id).push(row);}
    const spawnRows=id=>spawnsByMonster.get(id)||[];
    const mapLinks=id=>spawnRows(id).map(s=>button('data-map',s['マップID'],mapName(maps.get(s['マップID'])))).join(' / ')||'出現場所は未登録です';
    const searchText=new Map(drops.map(r=>[r['ドロップID'],normalize([name(r['アイテムID']),monsters.get(r['モンスターID'])['名前'],...spawnRows(r['モンスターID']).map(s=>mapName(maps.get(s['マップID'])))].join(' '))]));
    const elements=window.IrunaLocationElements;
    let equipmentElements=elements.equipmentIndex(data.items,[]);
    const toolbar=$('dropSearch').closest('.catalog-toolbar');
    toolbar.insertAdjacentHTML('beforeend','<label>マップ<select id="dropMap"><option value="">マップを選択</option></select></label><label>エリア・階層<select id="dropArea" disabled><option value="">エリアを選択</option></select></label>');
    const mapGroups=new Map();for(const map of maps.values()){const key=map['マップ名'];if(!mapGroups.has(key))mapGroups.set(key,[]);mapGroups.get(key).push(map);}
    const option=(value,label)=>`<option value="${esc(value)}">${esc(label)}</option>`;
    $('dropMap').insertAdjacentHTML('beforeend',[...mapGroups.keys()].sort((a,b)=>a.localeCompare(b,'ja',{numeric:true})).map(n=>option(n,n)).join(''));
    function syncMapSelection(id,name=''){
      const map=maps.get(id);$('dropMap').value=map?.['マップ名']||name;
      const rows=mapGroups.get($('dropMap').value)||[];
      $('dropArea').innerHTML=option('','エリアを選択')+rows.map(m=>option(m['マップID'],[m['エリア'],m['階層'],m['エピソード']].filter(Boolean).join(' / ')||'全域')).join('');
      $('dropArea').disabled=!rows.length;$('dropArea').value=id||'';
    }
    $('dropMap').addEventListener('change',()=>{syncMapSelection('', $('dropMap').value);search();});
    $('dropArea').addEventListener('change',()=>search());
    toolbar.insertAdjacentHTML('beforeend','<label>モンスター種別<select id="dropMonsterType"><option value="">すべて</option><option>ボス</option><option>ミニボス</option><option>通常</option><option value="unknown">種別未確認</option></select></label><label>ドロップ区分<select id="dropItemType"><option value="">すべて</option><option>クリスタ</option><option>アルクリスタ</option><option>レリック</option><option value="equipment">装備</option><option value="material">素材・収集品</option><option>消費</option></select></label>');
    toolbar.insertAdjacentHTML('beforeend','<label>属性<select id="dropElement"><option value="">すべて</option><option>無</option><option>火</option><option>水</option><option>風</option><option>地</option><option>光</option><option>闇</option><option>炎</option><option>氷</option><option>雷</option><option>岩</option><option>四元</option><option>万能</option><option value="unknown">未確認</option></select></label><label>属性対象<select id="dropElementScope"><option value="both">モンスター・装備</option><option value="monster">モンスターのみ</option><option value="equipment">装備のみ</option></select></label>');
    const filterIds=['dropMonsterType','dropItemType','dropElement','dropElementScope'];
    const attribute=value=>elements.values(value).join('・');
    function clearFilters(){filterIds.forEach(id=>$(id).value=id==='dropElementScope'?'both':'');syncMapSelection('');}
    filterIds.forEach(id=>$(id).addEventListener('change',()=>search()));
    const nav=document.createElement('nav');nav.className='location-navigation';nav.setAttribute('aria-label','入手先の移動');
    const panel=document.createElement('section');panel.id='locationDetail';panel.className='location-detail';panel.tabIndex=-1;panel.hidden=true;
    $('dropSearch').closest('.catalog-toolbar').before(nav);$('dropCount').before(panel);
    let route={kind:'list'},visible=50;const history=[];
    let trail=0;
    if(window.history && 'scrollRestoration' in window.history)window.history.scrollRestoration='manual';
    window.addEventListener?.('popstate',event=>{
      if(!document.querySelector('#view-drops.is-active')||event.state?.irunaTrail!==trail)return;
      while(history.length && history.length>event.state.step)back(true);
    });
    function snapshot(){return {route:{...route},query:$('dropSearch').value,filters:filterIds.map(id=>$(id).value),map:$('dropMap').value,area:$('dropArea').value,visible,scroll:window.scrollY};}
    function valid(kind,id){return kind==='item'?items.has(id):kind==='monster'?monsters.has(id):kind==='map'?maps.has(id):false;}
    function navigate(kind,id,origin=null){
      if(!valid(kind,id))return false;
      const view=document.querySelector?.('.app-view.is-active')?.id.slice(5);
      if(view&&view!=='drops'){
        origin=origin||{view,scroll:window.scrollY,focus:document.activeElement};
        history.length=0;
      }
      if(origin||route.kind!==kind||route.id!==id){
        if(!history.length){
          trail=Date.now();
          window.history?.replaceState({irunaTrail:trail,step:0},'');
        }
        history.push({...snapshot(),origin});
        window.history?.pushState({irunaTrail:trail,step:history.length},'');
      }
      window.IrunaModal.close();route={kind,id};visible=50;
      clearFilters();
      $('dropSearch').value=kind==='item'?name(id):kind==='monster'?monsters.get(id)['名前']:mapName(maps.get(id));
      render();window.IrunaCatalogBridge.show('drops');panel.focus({preventScroll:true});return true;
    }
    function back(viaBrowser=false){
      if(!viaBrowser&&history.length&&window.history?.state?.irunaTrail===trail&&window.history?.state?.step===history.length){window.history.back();return;}
      const prev=history.pop();if(!prev){search(true);return;}route=prev.route;visible=prev.visible;$('dropSearch').value=prev.query;filterIds.forEach((id,i)=>$(id).value=prev.filters[i]);syncMapSelection(prev.area,prev.map);render();if(prev.origin){window.IrunaCatalogBridge.show(prev.origin.view);requestAnimationFrame(()=>{window.scrollTo({top:prev.origin.scroll,behavior:'instant'});if(prev.origin.modalItem&&window.IrunaCatalogBridge.openItem(prev.origin.modalItem)){document.querySelector('#detailModal .modal-sheet').scrollTop=prev.origin.modalScroll;}else if(prev.origin.focus?.isConnected)prev.origin.focus.focus({preventScroll:true});});return;}window.scrollTo({top:prev.scroll,behavior:"instant"});$('dropSearch').focus({preventScroll:true});}
    function search(clear=false){route={kind:'list'};visible=50;history.length=0;if(clear){$('dropSearch').value='';clearFilters();}render();}
    function detail(){
      nav.innerHTML=route.kind==='list'?'':`<button type="button" class="button button-secondary" data-location-back>← ${history.at(-1)?.origin?.view==="craft"?"生産に戻る":"戻る"}</button><button type="button" class="button button-secondary" data-location-list>一覧・全体検索へ</button>`;
      panel.hidden=route.kind==='list';panel.dataset.kind=route.kind;panel.dataset.id=route.id||'';
      if(route.kind==='monster'){
        const mob=monsters.get(route.id);
        panel.innerHTML=`<p class="catalog-note">モンスター詳細</p><h3>${esc(mob['名前'])} <span>${esc(lv(mob))}</span></h3>
          <dl class="location-facts"><dt>属性</dt><dd>${esc(mob['属性']||'未確認')}</dd><dt>種別</dt><dd>${esc(mob['種別']||'未確認')}</dd></dl>
          <button type="button" class="button button-secondary" data-monster="${esc(route.id)}">モンスター詳細を開く</button><h4>出現場所</h4><p>${mapLinks(route.id)}</p>${monsterDrops(route.id)}`;
      } else if(route.kind==='map'){
        const map=maps.get(route.id),ids=[...new Set(spawns.filter(s=>s['マップID']===route.id).map(s=>s['モンスターID']))];
        ids.sort((a,b)=>(monsters.get(a)['Lv下限']||0)-(monsters.get(b)['Lv下限']||0)||monsters.get(a)['名前'].localeCompare(monsters.get(b)['名前'],'ja'));
        panel.innerHTML=`<p class="catalog-note">マップ詳細</p><h3>${esc(mapName(map))}</h3>
          <h4>出現モンスター ${ids.length}件</h4><div class="location-monster-cards">${ids.map(id=>`<article class="catalog-card"><h3>${button('data-monster',id,monsters.get(id)['名前']+' '+lv(monsters.get(id)))}</h3><p>属性：${esc(monsters.get(id)['属性']||'未確認')}</p>${monsterDrops(id)}</article>`).join('')||'<p>出現モンスターは未登録です。</p>'}</div>`;
      } else if(route.kind==='item'){
        panel.innerHTML=`<p class="catalog-note">アイテムの入手先</p><h3>${button('data-item',route.id,name(route.id))}</h3>${forgeLink(route.id)}<p>登録済みのドロップ・採掘・交換・購入先・生産レシピを表示しています。</p>`;
        window.IrunaEventLinks?.decorate(items.get(route.id),panel);
        const linked=data.materialLinks?.get(route.id);
        if(linked){
          const row=document.createElement('p');
          row.innerHTML='同名の登録 · '+button('data-item',linked,name(linked)+'（'+items.get(linked).分類+'）')+' '+button('data-drop-item',linked,'入手先を表示');
          panel.appendChild(row);
        }
      } else panel.replaceChildren();
    }
    function monsterDrops(id){
      const rows=window.IrunaCatalogModel.groupDrops(data,drops.filter(d=>d['モンスターID']===id));
      const rank=g=>{
        const kind=items.get(g[0]['アイテムID'])?.['分類'];
        return ['クリスタ','アルクリスタ','レリック'].includes(kind)?2:['武器','防具','体','追加','特殊','装飾'].includes(kind)?1:0;
      };
      rows.sort((a,b)=>rank(a)-rank(b));
      const empty=monsters.get(id)['確認状態']==='ドロップなし確認'?'ドロップなし':'ドロップ情報は未登録です。';
      return `<ul class="location-drops">${rows.map(g=>`<li>${g[0].ドロップ枠?'第'+esc(g[0].ドロップ枠)+'枠 · ':''}${button('data-item',g[0]['アイテムID'],name(g[0]['アイテムID']))}${forgeLink(g[0]['アイテムID'])}</li>`).join('')||`<li>${empty}</li>`}</ul>`;
    }
    function render(){
      if(route.kind==='map')syncMapSelection(route.id);
      filterIds.forEach(id=>{$(id).closest('label').hidden=['map','monster'].includes(route.kind);});
      detail();const q=normalize($('dropSearch').value),symbol=$('dropSearch').value.trim().match(/^[◇◆▲]/)?.[0],related=route.kind==='item'?window.IrunaCatalogModel.relatedItemIds(data,route.id):null,mapMobs=new Set(route.kind==='map'?spawns.filter(s=>s['マップID']===route.id).map(s=>s['モンスターID']):[]);
      const matching=drops.filter(r=>{
        const type=$('dropMonsterType').value,kind=$('dropItemType').value,mob=monsters.get(r['モンスターID']),category=items.get(r['アイテムID'])?.['分類'];
        const el=$('dropElement').value,scope=$('dropElementScope').value,item=items.get(r['アイテムID']);
        if(!elements.matchesDrop(mob,String(r['アイテムID']),el,scope,equipmentElements))return false;
        if(route.kind==='list'&&$('dropMap').value&&!spawnRows(r['モンスターID']).some(s=>$('dropArea').value?s['マップID']===$('dropArea').value:maps.get(s['マップID'])['マップ名']===$('dropMap').value))return false;
        if(type&&(type==='unknown'?!['','未確認'].includes(String(mob['種別']||'').trim()):mob['種別']!==type))return false;
        if(kind&&(kind==='equipment'?!['武器','防具','体','追加','特殊'].includes(category):kind==='material'?!['素材','収集品'].includes(category):category!==kind))return false;
        if(route.kind==='item')return related.has(r['アイテムID']);
        if(route.kind==='monster')return r['モンスターID']===route.id;
        if(route.kind==='map')return mapMobs.has(r['モンスターID']);
        return (!symbol||name(r['アイテムID']).startsWith(symbol))&&searchText.get(r['ドロップID']).includes(q);
      });
      const grouped=window.IrunaCatalogModel.groupDrops(data,matching);
      if(route.kind==='map'||route.kind==='monster'){$('dropCount').textContent=`ドロップ${grouped.length}件`;$('dropList').replaceChildren();return;}
      const entries=grouped.map(rows=>({kind:'drop',row:rows[0],rows}));
      if(route.kind==='item'||(route.kind==='list'&&q&&!$('dropMonsterType').value&&!$('dropItemType').value&&!$('dropElement').value&&!$('dropMap').value)){
        if(!symbol)for(const row of window.IrunaItemSources.manual){
          if(items.has(row.id)&&(route.kind==='item'?related.has(row.id):normalize([name(row.id),row.method,row.place].join(' ')).includes(q)))
            entries.push({kind:'source',row});
        }
        const purchases=data.items.filter(r=>r['入手区分']==='購入'&&(route.kind==='item'?r['アイテムID']===route.id:normalize([r['名前'],r['入手先'],r['マップ']].join(' ')).includes(q)));
        entries.push(...purchases.map(row=>({kind:'purchase',row})));
        const recipeIds=new Set(data.results.filter(active).filter(r=>route.kind==='item'?related.has(r['完成アイテムID']):normalize(name(r['完成アイテムID'])).includes(q)).map(r=>r['レシピID']));
        entries.push(...data.recipes.filter(active).filter(r=>recipeIds.has(r['レシピID'])).map(row=>({kind:'recipe',row})));
      }
      $('dropCount').textContent=`ドロップ${grouped.length}件 / 登録${drops.length}件${matching.length!==grouped.length?'（照合済みの同一入手先をまとめて表示）':''} · 入手先情報${entries.length}件中 ${Math.min(entries.length,visible)}件を表示`;
      $('dropList').innerHTML=entries.slice(0,visible).map(({kind,row:r,rows})=>{
        if(kind==='source')return '<article class="catalog-card" data-location-card><h3>'+button('data-item',r.id,name(r.id))+'</h3><p>'+esc(r.method)+' · '+esc(r.place)+'</p></article>';
        if(kind==='purchase'){
          const map=data.maps.find(m=>m['マップ名']===r['マップ']&&active(m));
          return `<article class="catalog-card" data-location-card><h3>${button('data-item',r['アイテムID'],r['名前'])}</h3><p>購入：${esc(r['入手先'])} / ${map?button('data-map',map['マップID'],mapName(map)):esc(r['マップ']||'場所未登録')}</p><p class="catalog-note">価格・販売条件は未確認です。</p></article>`;
        }
        if(kind==='recipe')return `<article class="catalog-card" data-location-card><h3>生産で入手</h3>${button('data-recipe',r['レシピID'],r['レシピ名'])}</article>`;
        const mob=monsters.get(r['モンスターID']);
        return `<article class="catalog-card" data-location-card><h3>${button('data-item',r['アイテムID'],name(r['アイテムID']))}</h3>${forgeLink(r['アイテムID'])}<p>${button('data-monster',r['モンスターID'],mob['名前'])} ${esc(lv(mob))} · 属性：${esc(attribute(mob['属性'])||'未確認')}</p><p>${mapLinks(r['モンスターID'])}</p>
          <p>ドロップ枠：${esc(r['ドロップ枠']||'未確認')} · 確率：${r['ドロップ率(%)']===''?'未確認':esc(r['ドロップ率(%)'])+'%'}</p>
          ${rows.length>1?`<p class="catalog-note">${rows.length}件の資料を照合。同じ入手先として表示しています。</p>`:''}
          ${r['条件']?`<p class="catalog-note">${note(r['条件'])}</p>`:''}</article>`;
      }).join('')||(route.kind==='item'&&panel.querySelector('[data-open-event-guide], [data-drop-item]')?'<p>上記の関連情報をご確認ください。</p>':'<p class="catalog-empty">この条件に一致する入手先情報は未登録です。情報がないことは、ドロップしないことを意味しません。</p>');
      if(entries.length>visible){
        const pager=document.createElement('div');pager.className='catalog-pagination';
        const more=document.createElement('button');more.type='button';more.className='button button-secondary';more.dataset.moreLocations='';more.textContent=`次の${Math.min(50,entries.length-visible)}件を表示（残り ${entries.length-visible}件）`;
        more.addEventListener('click',()=>{const previous=visible;visible+=50;render();const card=$('dropList').querySelectorAll('[data-location-card]')[previous];if(card){card.tabIndex=-1;card.focus({preventScroll:true});card.scrollIntoView({block:'start'});}});
        pager.append(more);$('dropList').append(pager);
      }
    }
    document.addEventListener('click',event=>{
      const b=event.target.closest('[data-monster-drops],[data-map],[data-location-back],[data-location-list]');if(!b)return;
      if(b.hasAttribute('data-location-back'))back();else if(b.hasAttribute('data-location-list')){search(true);$('dropSearch').focus();}else if(b.dataset.monsterDrops)navigate('monster',b.dataset.monsterDrops);else {
        const view=document.querySelector('.app-view.is-active')?.id.slice(5);
        const origin=b.dataset.sourceItem&&view?{view,scroll:window.scrollY,focus:b,modalItem:b.dataset.sourceItem,modalScroll:b.closest('.modal-sheet')?.scrollTop||0}:b.closest('#view-monsters')?{view:'monsters',scroll:window.scrollY,focus:b}:null;
        if(!window.IrunaMapAtlas?.openMap(b.dataset.map,b))navigate('map',b.dataset.map,origin);
      }
    });
    return {render,navigate,search,setEquipmentData(rows,attributes){for(const item of rows)items.set(item.アイテムID,item);equipmentElements=elements.equipmentIndex(rows,attributes);render();}};
  }
  return {create};
})();
