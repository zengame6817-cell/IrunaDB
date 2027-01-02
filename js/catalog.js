"use strict";
(() => {
  const model = window.IrunaCatalogModel, env = window.IrunaEnvironment;
  const $ = id => document.getElementById(id), esc = window.IrunaUtils.escapeHtml;
  const message = text => { $("craftMessage").textContent = text; };
  let data, settings = model.defaults();
  try {
    data = model.validate(model.mergeLocations(window.IRUNA_CATALOG_DATA,window.IRUNA_LOCATION_DATA));
    if(window.IrunaWikiData)data=window.IrunaWikiData.mergeCatalog(data);
    // Resolve references after merging the base and supplemental item tables.
    const additions=window.IRUNA_ADDITIONS_109;
    if (additions) data=model.mergeAdditions(data,additions);
    if(window.IRUNA_ADDITIONS_110)data=model.mergeAdditions(data,window.IRUNA_ADDITIONS_110);
    if(window.IRUNA_DEC26_FORGE_AUDIT){
      const ids=new Set(data.items.map(row=>row['アイテムID']));
      data=model.validate({...data,items:[...data.items,...window.IRUNA_DEC26_FORGE_AUDIT.items.filter(row=>!ids.has(row['アイテムID']))]});
    }
    if(window.IRUNA_SYNTHESIS_SHOPS?.items){
      const known=new Set(data.items.map(row=>row['アイテムID']));
      data=model.validate({...data,items:[...data.items,...window.IRUNA_SYNTHESIS_SHOPS.items.filter(row=>!known.has(row['アイテムID']))]});
    }
    data=window.IrunaMonsterAttributes.apply(data);
    const saved = localStorage.getItem(model.key);
    if (saved !== null) { env.validateValue(model.key,saved); settings = JSON.parse(saved); }
  } catch (e) {
    if (!data) { $("craftList").textContent = $("dropList").textContent = `データを読み込めませんでした：${e.message}`; return; }
    message(`保存設定を読み込めませんでした。元データは保持しています：${e.message}`);
  }
  const synthesisShop=window.IrunaSynthesisShop?.create(data);
  const sources=window.IrunaItemSources;
  data.items=data.items.map(sources.display);
  data.itemAliases=[...(data.itemAliases||[])];
  for(const [aliasId,canonicalId] of Object.entries(sources.aliases)) {
    if(!data.itemAliases.some(a=>a.aliasId===aliasId))data.itemAliases.push({aliasId,canonicalId});
  }
  const items = new Map(data.items.map(r => [r["アイテムID"],r]));
  const monsters = new Map(data.monsters.map(r => [r["モンスターID"],r]));
  const maps = new Map(data.maps.map(r => [r["マップID"],r]));
  const name = id => items.get(id)?.["名前"] || id;
  const active = row => row["有効"] !== false && String(row["有効"]).toUpperCase() !== "FALSE";
  const group = rows => {
    const map = new Map();
    for (const r of rows.filter(active)) {
      const id = r["レシピID"];
      if (!map.has(id)) map.set(id,[]);
      map.get(id).push(r);
    }
    return map;
  };
  const materialsByRecipe = group(data.materials), resultsByRecipe = group(data.results);
  for (const rows of materialsByRecipe.values()) rows.sort((a,b) => a["表示順"]-b["表示順"]);
  const materialRows = id => materialsByRecipe.get(id) || [];
  const resultRows = id => resultsByRecipe.get(id) || [];
  const recipeSearch = new Map(data.recipes.map(r => [r["レシピID"],model.normalize([r["レシピ名"],r["生産分野"],...(r.掲載分野||[]),...materialRows(r["レシピID"]).map(m => name(m["素材アイテムID"])),...resultRows(r["レシピID"]).map(m => name(m["完成アイテムID"]))].join(" "))]));
  const itemFilters = window.IrunaItemFilters;
  itemFilters.populate($("craftEffect"));
  const outputItems = id => resultRows(id).map(r=>items.get(r["完成アイテムID"])).filter(Boolean);
  let visibleRecipes = 50;
  const button = (attr,id,text) => `<button type="button" class="catalog-link" ${attr}="${esc(id)}">${esc(text)}</button>`;
  const publicNote = value => esc(String(value || "").replace(/https?:\/\/\S+/g, "").replace(/対象装備の品質強化。別アイテムへの進化ではありません。個別ATK・DEF上限は未登録。|大?成功の未記載区分は未登録。ゲーム内の最新仕様は未検証。/g, "").trim());
  function save(next) {
    try { env.validateValue(model.key,JSON.stringify(next)); localStorage.setItem(model.key,JSON.stringify(next)); settings = next; renderCraft(false); message("生産設定を保存しました。"); return true; }
    catch (e) { message(`保存できませんでした：${e.message}`); return false; }
  }
  function renderCraft(reset = true) {
    if (reset) visibleRecipes = 50;
    const q = model.normalize($("craftSearch").value), field = $("craftField").value;
    const itemType = $("craftItemType").value, kind = $("craftKind").value, effect = $("craftEffect").value, effectQuery = $("craftEffectSearch").value;
    const min = $("craftMinLevel").value === "" ? 0 : Number($("craftMinLevel").value), max = $("craftMaxLevel").value === "" ? 999 : Number($("craftMaxLevel").value);
    const validRange = Number.isInteger(min) && Number.isInteger(max) && min >= 0 && max <= 999 && min <= max;
    $("craftSort").disabled = $("craftOnlyFavorite").checked;
    $("craftFilterHint").textContent = !validRange ? "Lv範囲は0～999の整数で、下限≦上限にしてください。" : $("craftOnlyFavorite").checked ? "お気に入りだけ表示中は、自分で並べた順番を優先します。" : "完成品の区分・効能は大成功の完成品も対象です。効能の記載がないものは推測せず区別しています。";
    let rows = data.recipes.filter(active).filter(r => (!field || r["生産分野"] === field || r.掲載分野?.includes(field)) &&
      validRange && r["レシピLv"] >= min && r["レシピLv"] <= max && (!kind || r["生産種別"] === kind) &&
      (!$("craftHideAtOrBelow").checked || r["レシピLv"] > (Number(settings.levels[r["生産分野"]]) || 0)) &&
      ((!itemType && !effect && !effectQuery.trim()) || outputItems(r["レシピID"]).some(item => (!itemType || itemFilters.kind(item) === itemType) && itemFilters.matches(item,effect,effectQuery))) &&
      (!$("craftOnlyPossible").checked || model.canCraft(r,settings)) &&
      (!$("craftOnlyFavorite").checked || settings.favorites.includes(r["レシピID"])) &&
      recipeSearch.get(r["レシピID"]).includes(q));
    if ($("craftOnlyFavorite").checked) rows.sort((a,b) => settings.favorites.indexOf(a["レシピID"])-settings.favorites.indexOf(b["レシピID"]));
    else {
      const sort = $("craftSort").value;
      rows.sort((a,b) => {
        const byLevel = a["レシピLv"]-b["レシピLv"], byField = model.fields.indexOf(a["生産分野"])-model.fields.indexOf(b["生産分野"]), byName = a["レシピ名"].localeCompare(b["レシピ名"],"ja",{numeric:true});
        if(sort === "name") return byName || byLevel;
        if(sort === "field") return byField || byLevel || byName;
        return (sort === "levelDesc" ? -byLevel : byLevel) || byField || byName;
      });
    }
    const shown = Math.min(rows.length,visibleRecipes);
    $("craftCount").textContent = `該当${rows.length}件 / 登録${data.recipes.filter(active).length}件 · ${shown}件を表示中（検索・絞り込みは全件が対象です）`;
    $("craftList").innerHTML = rows.slice(0,visibleRecipes).map(r => {
      const id = r["レシピID"], favorite = settings.favorites.includes(id), index = settings.favorites.indexOf(id);
      return `<article class="catalog-card" data-recipe-card="${esc(id)}"><h3>${esc(r["レシピ名"])}</h3>
      <p>${esc(r.掲載分野?.join(" / ")||r["生産分野"])} Lv${r["レシピLv"]} · ${String(r["確認状態"]||"").startsWith("要確認")?"詳細未確認":model.canCraft(r,settings)?"Lv条件を満たしています":"Lv不足"}</p>
      <p class="catalog-note">${esc(r["生産種別"] || "作成")}${Object.keys(model.requiredLevels(r)).length ? " · 他必要Lv：" + Object.entries(model.requiredLevels(r)).map(([f,n]) => `${esc(f)} Lv${n}`).join(" / ") : ""}</p>
      <div class="catalog-actions"><button type="button" class="button button-secondary" data-favorite="${esc(id)}" aria-pressed="${favorite}">${favorite?"★ お気に入り解除":"☆ お気に入り登録"}</button>
      <button type="button" class="button button-secondary" data-recipe-memo="${esc(id)}">レシピ・素材をメモに追加</button>
      ${favorite && $("craftOnlyFavorite").checked?`<button type="button" class="button button-secondary" data-move="${esc(id)}" data-offset="-1" ${index===0?"disabled":""}>↑ 上へ</button><button type="button" class="button button-secondary" data-move="${esc(id)}" data-offset="1" ${index===settings.favorites.length-1?"disabled":""}>↓ 下へ</button>`:""}</div>
      <h4>${r["生産種別"]==="強化"?"強化対象":"必要素材"}</h4><ul>${materialRows(id).map(m => `<li>${button("data-item",m["素材アイテムID"],name(m["素材アイテムID"]))} ×${m["必要個数"]} · ${button("data-drop-item",m["素材アイテムID"],"入手先")} · ${button("data-memo-add",name(m["素材アイテムID"]),"メモに追加")}</li>`).join("") || "<li>未確認</li>"}</ul>
      <h4>完成品</h4><ul>${resultRows(id).map(m => `<li>${esc(m["結果区分"])}：${button("data-item",m["完成アイテムID"],name(m["完成アイテムID"]))}${m["完成個数"] === null ? "（完成個数未確認）" : ` ×${m["完成個数"]}`}</li>`).join("") || "<li>未確認</li>"}</ul>
      ${[...new Map(outputItems(id).filter(i=>i["分類"]==="消費").map(i=>[i["アイテムID"],i])).values()].map(i=>`<p class="catalog-effect-summary">${esc(i["名前"])}：${esc(itemFilters.textFor(i)||"効能の記載なし")}</p>`).join("")}
      ${publicNote(r["備考"])?`<p class="catalog-note">${publicNote(r["備考"])}</p>`:""}
      </article>`;
    }).join("") || '<p class="catalog-empty">条件に合うレシピがありません。検索・絞り込みを変更してください。</p>';
    if (rows.length > visibleRecipes) {
      const pager = document.createElement("div"); pager.className = "catalog-pagination";
      const summary = document.createElement("p"); summary.textContent = `${rows.length}件中 ${shown}件を表示中`;
      const more = document.createElement("button");
      more.type = "button"; more.className = "button button-secondary";
      more.textContent = `次の${Math.min(50,rows.length-shown)}件を表示（残り ${rows.length-shown}件）`;
      more.dataset.moreRecipes = "";
      more.addEventListener("click",() => {
        const previous = shown; visibleRecipes += 50; renderCraft(false);
        const firstNew = $("craftList").querySelectorAll("[data-recipe-card]")[previous];
        if (firstNew) { firstNew.tabIndex = -1; firstNew.focus({preventScroll:true}); firstNew.scrollIntoView({block:"start"}); }
      });
      pager.append(summary,more); $("craftList").appendChild(pager);
    }
  }
  const locations = window.IrunaLocationsBrowser.create(data);
  window.IrunaReferences?.init(data,locations);
  window.IrunaMonsterBrowser.create(data);
  window.IrunaMapAtlas=window.IrunaMapQuest?.create(data,locations);
  function renderDrops() { locations.render(); }
  const show = view => window.IrunaCatalogBridge.show(view);
  function navigateDrop(id) { locations.navigate("item",id); }
  // Store the original list before following a second recipe from a material.
  const craftReturn=$("craftReturn");
  const controls=["craftSearch","craftField","craftItemType","craftKind","craftMinLevel","craftMaxLevel","craftSort","craftEffect","craftEffectSearch","craftOnlyPossible","craftOnlyFavorite","craftHideAtOrBelow"];
  let lastList=null;
  const remember=()=>({
    y:scrollY,limit:visibleRecipes,
    fields:controls.map(id=>[$(id).type==="checkbox"?"checked":"value",$(id).type==="checkbox"?$(id).checked:$(id).value])
  });
  document.addEventListener("click",e=>{
    if($("view-craft").classList.contains("is-active")&&e.target.closest("[data-drop-item],[data-item],[data-recipe],[data-lookup]")&&craftReturn.hidden)lastList=remember();
  },true);
  function restoreList(){
    if(!lastList)return;
    lastList.fields.forEach(([key,v],i)=>{$(controls[i])[key]=v;});
    visibleRecipes=lastList.limit;
    const y=lastList.y;
    lastList=null;craftReturn.hidden=true;
    renderCraft(false);show("craft");
    requestAnimationFrame(()=>scrollTo({top:y,behavior:"instant"}));
  }
  craftReturn.addEventListener("click",restoreList);
  function navigateRecipe(id) {
    const r = data.recipes.find(x => x["レシピID"]===id); if (!r) return;
    craftReturn.hidden=!lastList; window.IrunaModal.close(); $("craftSearch").value=r["レシピ名"]; $("craftField").value="";
    ["craftItemType","craftKind","craftMinLevel","craftMaxLevel","craftEffect","craftEffectSearch"].forEach(id=>{$(id).value="";});
    $("craftOnlyPossible").checked=$("craftOnlyFavorite").checked=$("craftHideAtOrBelow").checked=false; renderCraft(); show("craft");
  }
  document.addEventListener("click", event => {
    const b = event.target.closest("[data-favorite],[data-move],[data-item],[data-drop-item],[data-recipe]");
    if (!b) return;
    if (b.dataset.favorite) {
      const favorites = settings.favorites.includes(b.dataset.favorite)?settings.favorites.filter(x => x!==b.dataset.favorite):[...settings.favorites,b.dataset.favorite];
      save({...settings,favorites});
    } else if (b.dataset.move) save({...settings,favorites:model.moveFavorite(settings.favorites,b.dataset.move,Number(b.dataset.offset))});
    else if (b.dataset.item) {
      if (!window.IrunaCatalogBridge?.openItem(b.dataset.item)) message("DBの読み込み完了後に詳細を開いてください。");
    } else if (b.dataset.dropItem) navigateDrop(b.dataset.dropItem);
    else navigateRecipe(b.dataset.recipe);
  });
  $("craftList").addEventListener("click",event => {
    const b=event.target.closest("[data-recipe-memo]"); if(!b)return;
    const id=b.dataset.recipeMemo, recipe=data.recipes.find(r=>r["レシピID"]===id);
    if(!recipe)return;
    const names=[recipe["レシピ名"],...materialRows(id).map(m=>name(m["素材アイテムID"]))];
    const memo=window.IrunaItemMemo;
    if(!memo){message("アイテムメモを読み込めませんでした。");return;}
    const ok=memo.addMany(names);
    b.textContent=ok?"メモ登録済み":"保存できません";
    memo.open();
  });
  $("craftLevels").innerHTML=model.fields.map(f => `<label>${esc(f)} Lv<input type="number" min="0" max="999" step="1" data-craft-level="${esc(f)}" value="${settings.levels[f]}"></label>`).join("");
  $("craftLevels").addEventListener("change",event => {
    const field=event.target.dataset.craftLevel; if (!field) return;
    const n=Number(event.target.value);
    if(event.target.value==="" || !Number.isInteger(n) || n<0 || n>999) {event.target.value=settings.levels[field];message("生産Lvは0～999の整数で入力してください。");return;}
    if(!save({...settings,levels:{...settings.levels,[field]:n}}))event.target.value=settings.levels[field];
  });
  ["craftSearch","craftField","craftOnlyPossible","craftOnlyFavorite","craftHideAtOrBelow","craftItemType","craftKind","craftMinLevel","craftMaxLevel","craftSort","craftEffect","craftEffectSearch"].forEach(id => $(id).addEventListener("input",renderCraft));
  document.addEventListener("iruna-item-effects-ready",()=>renderCraft(false));
  $("craftClearFilters").addEventListener("click",()=>{
    ["craftSearch","craftField","craftItemType","craftKind","craftMinLevel","craftMaxLevel","craftEffect","craftEffectSearch"].forEach(id=>{$(id).value="";});
    $("craftOnlyPossible").checked=$("craftOnlyFavorite").checked=$("craftHideAtOrBelow").checked=false;$("craftSort").value="levelAsc";renderCraft();
  });
  $("dropSearch").addEventListener("input",()=>locations.search());
  const forgeRows=[...(window.IRUNA_FORGE||[]),...(window.IRUNA_ADDITIONS_109?.forge||[]), ...(window.IRUNA_ADDITIONS_110?.forge||[]),...(window.IRUNA_DEC26_FORGE_AUDIT?.forge||[])];
  sources.index(data,forgeRows);
  let forgeItems=items, forgeTarget="", forgeLimit=30;
  const forgeRelated=(row,id)=>sources.same(row.from,id)||sources.same(row.to,id)||(row.materials||[]).some(m=>sources.same(m[2],id));
  $("forgeTown").append(...[...new Set(forgeRows.map(row=>row.place))].map(place=>new Option(place,place)));
  const forgeName=id=>forgeItems.get(id)?.["名前"]||id;
  const forgeItem=id=>button("data-item",id,forgeName(id));
  const forgeCard=row=>{
    const upgrade=Boolean(row.from),out=forgeItem(row.to);
    const transition=upgrade
      ? `<div class="forge-transition"><div><small>強化元</small><strong>${forgeItem(row.from)}</strong></div><span class="forge-arrow" aria-label="強化後へ">→</span><div><small>強化後</small><strong>${out}</strong></div></div>`
      : `<div class="forge-transition"><div><small>鍛冶屋で作成</small><strong>${out}</strong></div></div>`;
    const materials=row.materials?.length
      ?`<ul class="forge-materials">${row.materials.map(([name,count,id])=>`<li>${id&&forgeItems.has(id)?button("data-drop-item",id,name):esc(name)} <strong>×${esc(count)}</strong></li>`).join("")}</ul>`
      :"<p>必要素材：未確認</p>";
    return `<article class="catalog-card forge-card">
      <div class="forge-card-head"><span class="forge-kind">${upgrade?"装備強化":"装備作成"}</span><span>${esc(row.place)}</span></div>
      ${transition}
      <button type="button" class="button button-secondary" data-lookup="tree" data-key="${esc(row.to)}">強化ツリー</button><p>鍛冶屋：${esc(row.npc||"名前未確認")}　／　費用：<strong>${row.cost===null?"未確認":Number(row.cost).toLocaleString("ja")+"スピナ"}</strong></p>
      ${row.legacy?'<p class="catalog-note">旧資料の記載（現行スマホ版は未確認）</p>':""}
      <details class="forge-material-detail"><summary>必要素材を確認（${row.materials?.length??"未確認"}種類）</summary>${materials}</details>
    </article>`;
  };
  function renderForge(){
    const q=model.normalize($("forgeSearch").value),kind=$("forgeKind").value;
    const rows=forgeRows.filter(row=>(!forgeTarget||forgeRelated(row,forgeTarget)) &&
      (!kind||(kind==="upgrade"?Boolean(row.from):!row.from)) &&
      (!$("forgeTown").value||row.place===$("forgeTown").value) &&
      forgeItems.has(row.to)&&(!row.from||forgeItems.has(row.from)))
      .filter(row=>model.normalize([forgeName(row.from),forgeName(row.to),row.place,row.npc,...(row.materials||[]).map(m=>m[0])].join(" ")).includes(forgeTarget?"":q));
    $("forgeCount").textContent=`該当${rows.length}件 / 登録${forgeRows.length}件（強化${rows.filter(row=>row.from).length}件・作成${rows.filter(row=>!row.from).length}件）`;
    $("forgeList").innerHTML=rows.slice(0,forgeLimit).map(forgeCard).join("")||"<p>条件に合う登録はありません。</p>";
    $("forgeMore").hidden=rows.length<=forgeLimit;
  }
  $("forgeSearch").addEventListener("input",()=>{forgeTarget="";forgeLimit=30;renderForge();});
  ["forgeTown","forgeKind"].forEach(id=>$(id).addEventListener("change",()=>{forgeLimit=30;renderForge();}));
  $("forgeClear").addEventListener("click",()=>{forgeTarget="";forgeLimit=30;$("forgeSearch").value="";$("forgeTown").value="";$("forgeKind").value="";renderForge();});
  $("forgeMore").addEventListener("click",()=>{forgeLimit+=30;renderForge();});
  document.addEventListener("click",event=>{
    const link=event.target.closest("[data-forge-item]");if(!link)return;
    forgeTarget=link.dataset.forgeItem;forgeLimit=30;
    $("forgeTown").value="";$("forgeKind").value="";
    $("forgeSearch").value=forgeName(forgeTarget);
    window.IrunaModal.close();show("forge");renderForge();$("forgeSearch").focus({preventScroll:true});
  });
  renderForge();
  // Resolve acquisition links from registered drop and spawn IDs, never from name alone.
  function modalSourceLinks(item,lines){
    const id=item["アイテムID"], related=model.relatedItemIds(data,id);
    const drops=data.drops.filter(d=>active(d)&&(related.has(d["アイテムID"])||sources.same(d["アイテムID"],id))&&monsters.has(d["モンスターID"])&&active(monsters.get(d["モンスターID"])));
    const candidates=[...new Set(drops.map(d=>d["モンスターID"]))].map(mid=>{
      const mob=monsters.get(mid), places=[...new Set(data.spawns.filter(s=>active(s)&&s["モンスターID"]===mid&&maps.has(s["マップID"])&&active(maps.get(s["マップID"]))).map(s=>s["マップID"]))].map(mid=>maps.get(mid));
      const lv=mob["Lv下限"]===""?"":` Lv${mob["Lv下限"]}${mob["Lv上限"]!==mob["Lv下限"]?"～"+mob["Lv上限"]:""}`;
      return {mid,mob,places,lv};
    });
    const norm=s=>String(s??"").normalize("NFKC").replace(/\s+/g,"").replace(/lv\./gi,"lv").toLowerCase();
    const mapLabel=m=>[m["マップ名"],m["エリア"],m["階層"]].filter(Boolean).join(" / ");
    const sourceButton=(attr,value,label)=>`<button type="button" class="catalog-link" ${attr}="${esc(value)}" data-source-item="${esc(id)}">${esc(label)}</button>`;
    const mobLink=(c,label)=>sourceButton("data-monster",c.mid,label||c.mob["名前"]+c.lv+(candidates.filter(x=>x.mob["名前"]===c.mob["名前"]).length>1&&c.places.length?"（"+c.places.map(mapLabel).join("、")+"）":""));
    const lineCandidates=l=>{
      const mids=new Set(drops.filter(d=>["ドロップ",monsters.get(d["モンスターID"])["名前"],d["難易度"],d["条件"]].filter(Boolean).join(" · ")===l).map(d=>d["モンスターID"]));
      return candidates.filter(c=>mids.has(c.mid));
    };
    const row=label=>[...$("modalDetails").querySelectorAll("dt")].find(el=>el.textContent===label)?.nextElementSibling;
    const acquisition=row("入手先");
    if(acquisition&&candidates.length){
      const value=String(item["入手先"]||"");
      const raw=norm(value.replace(/^ドロップ\s*[·・：:]\s*/,""));
      let matches=candidates.filter(c=>raw===norm(c.mob["名前"])||raw===norm(c.mob["名前"]+c.lv));
      // When a source already specifies a map, use that to distinguish same-name monsters.
      if(matches.length>1&&item["マップ"]){
        const narrowed=matches.filter(c=>c.places.some(m=>norm(m["マップ名"])===norm(item["マップ"])));
        if(narrowed.length)matches=narrowed;
      }
      if(matches.length===1)acquisition.innerHTML=mobLink(matches[0],value);
      else if(matches.length>1)acquisition.innerHTML=matches.map(c=>mobLink(c)).join(" / ");
    }
    const mapRow=row("マップ");
    if(mapRow&&candidates.length){
      const value=String(item["マップ"]||""), found=[...new Map(candidates.flatMap(c=>c.places).filter(m=>norm(m["マップ名"])===norm(value)||norm(mapLabel(m))===norm(value)).map(m=>[m["マップID"],m])).values()];
      if(found.length)mapRow.innerHTML=found.map(m=>sourceButton("data-map",m["マップID"],found.length===1?value:mapLabel(m))).join(" / ");
    }
    const linkedIds=new Set();
    const entries=lines.map(l=>{
      const matches=lineCandidates(l);if(!matches.length)return publicNote(l);
      matches.forEach(c=>linkedIds.add(c.mid));
      return "ドロップ · "+matches.map(c=>mobLink(c)).join(" / ")+publicNote(l.split(" · ").slice(2).join(" · ")).replace(/^(.+)$/," · $1");
    });
    // Also show registered rows which were not included in the text summary.
    for(const c of candidates)if(!linkedIds.has(c.mid))entries.push("ドロップ · "+mobLink(c)+(drops.filter(d=>d["モンスターID"]===c.mid).every(d=>/未確認|要確認/.test(d["確認状態"]||""))?"（入手先未確認）":""));
    return entries;
  }
  window.IrunaCatalog = {setEquipmentData(rows,attributes){locations.setEquipmentData(rows,attributes);window.IrunaLookup.init(data,rows,forgeRows);window.IrunaReferences?.setEquipmentData(rows);forgeItems=new Map([...items,...rows.map(row=>[row["アイテムID"],row])]);renderForge();},decorateModal(item) {
    window.IrunaLookup.decorate(item);
    window.IrunaEventLinks?.decorate(item,$("modalEffectArea"));
    const id=item["アイテムID"], linked=data.materialLinks?.get(id);
    const uses=data.materials.filter(m => active(m) && sources.same(m["素材アイテムID"],id));
    const outputs=data.results.filter(m => active(m) && sources.same(m["完成アイテムID"],id));
    const wiki=window.IrunaWikiData?.evidence.get(id);
    const forge=forgeRows.filter(row=>forgeRelated(row,id));
    const lines=sources.list(id),linkedSources=modalSourceLinks(item,lines);
    if(item.reviewId){
      const note=document.createElement("p");
      note.textContent="強化段階・性能を照合中（"+item.reviewId+"）。未確認のため統合を保留しています。";
      $("modalEffectArea").appendChild(note);
    }
    if(!linkedSources.length&&!items.has(id)&&!uses.length&&!outputs.length&&!wiki&&!forge.length&&!/強化/.test(item["名前"]))return;
    const panel=document.createElement("section");panel.className="catalog-modal-links";
    panel.innerHTML=`<h3>入手先・生産</h3>${linkedSources.length?"<ul>"+linkedSources.map(l=>"<li>"+l+"</li>").join("")+"</ul>":""}${items.has(id)||sources.manual.some(r=>sources.same(r.id,id))?button("data-drop-item",id,"入手先を調べる"):""}<ul>${[...new Set([...uses,...outputs].map(m=>m["レシピID"]))].map(r => `<li>${button("data-recipe",r,data.recipes.find(x=>x["レシピID"]===r)["レシピ名"])}</li>`).join("")}</ul>`;
    if(linked){
      const relation=document.createElement("p");
      relation.innerHTML="同名の登録を参照 · "+button("data-item",linked,name(linked)+"（"+items.get(linked).分類+"）")+" "+button("data-drop-item",linked,"入手先");
      panel.appendChild(relation);
    }
    $("modalEffectArea").appendChild(panel);
    if(forge.length||(/強化/.test(item["名前"])&&["武器","体","追加","特殊","防具"].includes(item["分類"]))){const section=document.createElement("section");section.className="catalog-modal-links";section.innerHTML="<h3>鍛冶屋の作成・強化</h3>"+(forge.map(forgeCard).join("")||"<p>強化元・鍛冶屋・素材・費用は未照合です。</p>");$("modalEffectArea").appendChild(section);}
    if(window.IrunaWikiData?.isCatalogOnly(item)){
      const note=document.createElement('p');note.className='catalog-note';
      note.textContent='能力説明のみ登録しています。装備計算への選択は未対応です。';panel.prepend(note);
    }
    if(wiki){
      const audit=document.createElement('details');audit.className='catalog-wiki-audit';
      const differences=Object.entries(wiki.baseDifferences||{});
      audit.innerHTML=`<summary>資料の照合（日本語）</summary><p>日本語資料 · ${esc(wiki.checkedAt||data.updatedAt)} · ${esc(wiki.status)}</p>
        ${wiki.description?`<p>${esc(wiki.description)}</p>`:'<p>資料には日本語の説明文がありません。</p>'}
        ${differences.length?`<p>基礎値の資料差：${differences.map(([key,v])=>`${esc(key)} 登録値 ${esc(v.registered)} / 資料値 ${esc(v.reference)}`).join('、')}</p>`:''}
        <p class="catalog-note">${wiki.status==='説明表記に差分あり'||differences.length?'数値・条件・強化段階の違いは個別確認が必要です。計算には既存の能力データを使用します。':'日本語表記を照合しています。'} 日本版の実装・現行仕様はゲーム内未検証です。</p>`;
      panel.appendChild(audit);
    }
  }};
  $("catalogUpdated").textContent=`登録データ確認日：${data.updatedAt}（自動更新ではありません）`;
  renderCraft(); renderDrops();
})();
