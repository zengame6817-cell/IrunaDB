"use strict";
(() => {
  const source = window.IRUNA_SYNTHESIS_SHOPS || {recipes:[]};
  const recipes = source.recipes || [];
  const normalize = value => String(value ?? "").normalize("NFKC").replace(/[\s()（）]/g,"").toLowerCase().replace(/^濃リマ/,"濃縮リマジク");
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const amount = number => Number(number).toLocaleString("ja-JP");
  const valid = row => typeof row.id==="string" && row.id && row.place && row.npc && row.result &&
    Number.isInteger(row.qty) && row.qty>=1 && Number.isInteger(row.cost) && row.cost>=0 &&
    row.materials.length>0 && row.materials.every(m=>m.name&&Number.isInteger(m.count)&&m.count>=1);
  const searchable = row => normalize([row.result,row.place,row.npc,row.category,...row.materials.map(m=>m.name)].join(" "));
  const search = (query="",town="",category="") => recipes.filter(r=>
    (!town||r.place===town)&&(!category||r.category===category)&&searchable(r).includes(normalize(query)));
  const matchesForItem = name => {
    const key=normalize(name);
    return recipes.filter(r=>normalize(r.result)===key || r.materials.some(m=>normalize(m.name)===key));
  };
  function create(catalog) {
    const $=id=>document.getElementById(id), root=$("view-synthesis");
    if(!root) return null;
    const byName=new Map();
    for(const item of catalog.items || []) {
      if(item["有効"]===false)continue;
      const key=normalize(item["名前"]);
      if(!byName.has(key))byName.set(key,[]);
      byName.get(key).push(item);
    }
    const itemId=name=>{
      const found=byName.get(normalize(name)) || [];
      return found.length===1 ? found[0]["アイテムID"] : "";
    };
    const itemLink=(name,drop=false)=>{
      const id=itemId(name);
      if(!id)return esc(name);
      return `<button type="button" class="catalog-link" data-${drop?"drop-item":"item"}="${esc(id)}">${esc(name)}</button>`;
    };
    const towns=[...new Set(recipes.map(x=>x.place))].sort((a,b)=>a.localeCompare(b,"ja"));
    const categories=[...new Set(recipes.map(x=>x.category))];
    for(const t of towns)$("synthTown").add(new Option(t,t));
    for(const c of categories)$("synthCategory").add(new Option(c,c));
    let limit=40;
    function render() {
      const q=$("synthSearch").value,town=$("synthTown").value,cat=$("synthCategory").value;
      const batches=Math.max(1,Math.min(9999,Math.trunc(Number($("synthBatches").value)||1)));
      const rows=search(q,town,cat);
      $("synthCount").textContent=`該当${rows.length}件 / 登録${recipes.length}件 · ${Math.min(rows.length,limit)}件を表示`;
      $("synthList").innerHTML=rows.slice(0,limit).map(r=>`
        <article class="catalog-card synthesis-card" data-synth-row="${esc(r.id)}">
          <div class="synthesis-card-head"><span>${esc(r.category)}</span><strong>${esc(r.place)} · ${esc(r.npc)}</strong></div>
          <h3>${itemLink(r.result)} ×${amount(r.qty)} <small>（${batches}回で×${amount(r.qty*batches)}）</small></h3>
          <p>合成費用：<strong>${amount(r.cost)}スピナ/回</strong> ・ ${batches}回で${amount(r.cost*batches)}スピナ</p>
          <h4>必要素材（${batches}回分）</h4>
          <ul>${r.materials.map(m=>`<li>${itemLink(m.name,true)} ×${amount(m.count*batches)}</li>`).join("")}</ul>
          <p class="catalog-note">${esc(r.status)}</p>
        </article>`).join("")||'<p class="catalog-empty">条件に合う合成レシピはありません。</p>';
      $("synthMore").hidden=rows.length<=limit;
    }
    const reset=()=>{limit=40;render()};
    ["synthSearch","synthTown","synthCategory","synthBatches"].forEach(id=>$(id).addEventListener("input",reset));
    $("synthClear").addEventListener("click",()=>{$("synthSearch").value=$("synthTown").value=$("synthCategory").value="";$("synthBatches").value="1";reset()});
    $("synthMore").addEventListener("click",()=>{limit+=40;render()});
    const openForItem=(name)=>{
      $("synthSearch").value=name;$("synthTown").value=$("synthCategory").value="";reset();
      window.IrunaCatalogBridge?.show("synthesis");
      $("synthSearch").focus({preventScroll:true});
    };
    document.addEventListener("click",event=>{
      const b=event.target.closest("[data-synth-query]");
      if(b)openForItem(b.dataset.synthQuery);
    });
    render();
    return {openForItem,hasItem:name=>matchesForItem(name).length>0,matchesForItem};
  }
  if(typeof module!=="undefined"&&module.exports)module.exports={search,matchesForItem,valid};
  else window.IrunaSynthesisShop={create,search,matchesForItem,valid};
})();
