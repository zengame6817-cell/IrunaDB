"use strict";
// Cross-links monster drops to production and blacksmith material requirements.
// Join only through catalog IDs, canonical aliases and explicitly verified materialLinks.
(() => {
  const active = row => row?.["有効"] !== false && String(row?.["有効"] ?? "TRUE").toUpperCase() !== "FALSE";
  function create(data, forgeRows = [], sources) {
    const links = data.materialLinks instanceof Map ? data.materialLinks : new Map();
    const canonical = id => sources?.canonical ? sources.canonical(id) : id;
    const grouped = new Map();
    const recipeById = new Map((data.recipes || []).filter(active).map(r => [r["レシピID"], r]));
    const itemById = new Map((data.items || []).filter(active).map(r => [r["アイテムID"], r]));
    function keys(id) {
      if (!id) return [];
      const a = canonical(id), b = links.get(id) || links.get(a);
      return [...new Set([a, b && canonical(b)].filter(Boolean))];
    }
    function add(id, row) {
      for (const k of keys(id)) {
        if (!grouped.has(k)) grouped.set(k, new Map());
        grouped.get(k).set(row.kind + ":" + row.id, row);
      }
    }
    for (const line of (data.materials || []).filter(active)) {
      const recipe = recipeById.get(line["レシピID"]);
      if (!recipe) continue;
      add(line["素材アイテムID"], {
        kind:"production", id:line["レシピID"], name:recipe["レシピ名"],
        field:recipe["生産分野"], level:recipe["レシピLv"], count:line["必要個数"]
      });
    }
    for (const [i, f] of forgeRows.entries()) {
      if (!f || f.to && !itemById.has(f.to)) continue;
      for (const [name, count, id] of f.materials || []) {
        // A name-only association is ambiguous and must not be guessed.
        if (!id || !itemById.has(id)) continue;
        add(id, {
          kind:"forge", id:String(i), targetId:f.to, name:itemById.get(f.to)?.["名前"] || f.to,
          place:f.place || "", npc:f.npc || "", count, materialName:name
        });
      }
    }
    function get(id) {
      const out = new Map();
      for (const k of keys(id)) for (const [key, row] of grouped.get(k) || []) out.set(key, row);
      return [...out.values()].sort((a,b)=>a.kind===b.kind
        ? (a.kind==="production" ? (a.field||"").localeCompare(b.field||"","ja") || (a.level||0)-(b.level||0) : (a.place||"").localeCompare(b.place||"","ja"))
        : a.kind==="production" ? -1 : 1);
    }
    return {get};
  }
  if (typeof module !== "undefined" && module.exports) module.exports = {create};
  else window.IrunaMaterialUses = {create};
})();
