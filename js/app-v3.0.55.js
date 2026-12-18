const APP_VERSION = window.IRUNA_CONFIG.APP_VERSION;
document.title = `IrunaDB v${APP_VERSION}`;

function formatDisplayNumber(value, maxDecimals = 2) {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value ?? "");
  const factor = 10 ** maxDecimals;
  let rounded = Math.round((n + Number.EPSILON * Math.sign(n || 1)) * factor) / factor;
  if (Object.is(rounded, -0) || Math.abs(rounded) < 0.005) rounded = 0;
  return rounded.toFixed(maxDecimals).replace(/\.?0+$/, "");
}

"use strict";
(() => {
  const SLOT_DEFS = [
    { key: "weapon", label: "武器", category: "武器", aliases: ["武器"], icon: "⚔" },
    { key: "body", label: "体", category: "体", aliases: ["体", "体装備"], icon: "🛡" },
    { key: "additional", label: "追加", category: "追加", aliases: ["追加", "追加装備"], icon: "✦" },
    { key: "special", label: "特殊", category: "特殊", aliases: ["特殊", "特殊装備"], icon: "◆" },
    { key: "decoration", label: "装飾", category: "装飾", aliases: ["装飾", "装飾品", "装飾装備"], icon: "◇" }
  ];
  const EQUIPMENT_KEYS = SLOT_DEFS.map(slot => slot.key);
  const createEmptyBuild = () => ({
    weapon: null,
    body: null,
    additional: null,
    special: null,
    decoration: null,
    crystals: Object.fromEntries(EQUIPMENT_KEYS.map(key => [key, [null, null]])),
    stars: Object.fromEntries(EQUIPMENT_KEYS.map(key => [key, null])),
    equipmentSettings: Object.fromEntries(EQUIPMENT_KEYS.map(key => [
      key, { refinement: key === "special" ? 0 : 9, slots: 0 }
    ])),
    alCrystas: Array(5).fill(null),
    buildRelics: [],
    relicPlacements: [],
    relicBoard: { mode:"none", red:0, yellow:0, white:0, blue:0, green:0, black:0, blocked:Array(49).fill(false) },
    relicBoardBonus: { mode:"none", red:0, yellow:0, white:0, blue:0, green:0, black:0 }
  });
  // v3.0.36: 旧バージョンのローカル保存を保護。元キーは変更せず、初回だけ退避コピーを作る。
  function backupPersistentStorageV3036() {
    const keys = [
      "irunadb.savedBuilds.v21",
      "irunadb.savedRgSlots.v1",
      "irunadb.rg.workspace.v1",
      "irunadb.favorites"
    ];
    keys.forEach(key => {
      try {
        const value = localStorage.getItem(key);
        if (value == null) return;
        const backupKey = `irunadb.backup.v3.0.36.${key}`;
        if (localStorage.getItem(backupKey) == null) localStorage.setItem(backupKey, value);
      } catch (error) {
        console.warn("保存データのバックアップを作成できませんでした", key, error);
      }
    });
  }
  backupPersistentStorageV3036();

  function loadStoredFavorites() {
    try {
      const saved = JSON.parse(localStorage.getItem("irunadb.favorites") || "[]");
      return new Set(Array.isArray(saved) ? saved.map(String) : []);
    } catch (error) {
      console.warn("お気に入り保存データを初期化しました", error);
      localStorage.removeItem("irunadb.favorites");
      return new Set();
    }
  }

  const state = {
    items: [], effects: [], conditions: [], stats: [], attributes: [], jobs: [], relicPatterns: [],
    activeCategory: "すべて", searchQuery: "", activeView: "build",
    databaseFilters: { weaponType: "", attribute: "", sort: "name", favoriteOnly: false },
    favorites: loadStoredFavorites(),
    build: createEmptyBuild(),
    pickerSlot: null, pickerQuery: "", pickerVisibleCount: 80, selectedRelicUid: null,
    pickerFilters: { weaponType: "", ability: "", attribute: "", quickTag: "", sort: "name" },
    status: { jobId: "", lv: 1, str: 1, int: 1, vit: 1, agi: 1, dex: 1, crt: 1, rlb: 0, glb: 0, blb: 0, lineRed: 0, lineGreen: 0, lineBlue: 0, lineYellow: 0, lineAqua: 0, linePurple: 0 },
    selectedSkills: new Set()
  };
  const context = {
    itemsById: new Map(), effectsByItem: new Map(), conditionMap: new Map(),
    statMap: new Map(), attributeMap: new Map(), jobMap: new Map(), searchIndex: new Map(),
    relicPatternByItemId: new Map(), relicPatternByName: new Map(), relicPatternSharedByName: new Map(), relicPatternLocalByItemId: new Map(), relicPatternChoicesByItemId: new Map(), relicPatternChoicesByName: new Map(), relicPatternSharedChoicesByName: new Map(),
    skillsByJob: new Map(), petSkills: [], skillEffectsBySkill: new Map(), skillConditionMap: new Map()
  };
  const ui = window.IrunaUi, api = window.IrunaApi, modal = window.IrunaModal;
  const { normalizeSearchText, escapeHtml, encodeBuild, decodeBuild, isBlank } = window.IrunaUtils;

  const equipmentSlots = document.getElementById("equipmentSlots");
  const equipmentOptions = document.getElementById("equipmentOptions");
  const alSlots = document.getElementById("alSlots");
  const relicPlacementList = document.getElementById("relicPlacementList");
  const relicMessage = document.getElementById("relicMessage");
  const addRelicButton = document.getElementById("addRelicButton");
  const rotateRelicButton = document.getElementById("rotateRelicButton");
  const removeRelicButton = document.getElementById("removeRelicButton");
  const relicBoardMode = document.getElementById("relicBoardMode");
  const relicBoardPhysical = document.getElementById("relicBoardPhysical");
  const relicBoardMagic = document.getElementById("relicBoardMagic");
  const relicBoardSummary = document.getElementById("relicBoardSummary");
  const relicRgTotalBonus = document.getElementById("relicRgTotalBonus");
  const relicRgEffectTotal = document.getElementById("relicRgEffectTotal");
  const relicAbilityTab = document.getElementById("relicAbilityTab");
  const relicBoardTab = document.getElementById("relicBoardTab");
  const relicBoardWorkspace = document.getElementById("relicBoardWorkspace");
  const relicV3Board = document.getElementById("relicV3Board");
  const relicManualMode = document.getElementById("relicManualMode");
  const relicRotateManual = document.getElementById("relicRotateManual");
  const relicManualConfirm = document.getElementById("relicManualConfirm");
  const relicManualCancel = document.getElementById("relicManualCancel");
  const relicManualDeselect = document.getElementById("relicManualDeselect");
  const relicBlockEditMode = document.getElementById("relicBlockEditMode");
  const relicManualHint = document.getElementById("relicManualHint");
  const buildOpenRelic = document.getElementById("buildOpenRelic");
  const buildRelicAppliedList = document.getElementById("buildRelicAppliedList");
  const relicV3SelectedSummary = document.getElementById("relicV3SelectedSummary");
  const relicV3Solve = document.getElementById("relicV3Solve");
  const relicV3ResetResult = document.getElementById("relicV3ResetResult");
  const relicV3SolveStatus = document.getElementById("relicV3SolveStatus");
  const relicV3Prev = document.getElementById("relicV3Prev");
  const relicV3Next = document.getElementById("relicV3Next");
  const relicV3Counter = document.getElementById("relicV3Counter");
  const relicCandidateSearch = document.getElementById("relicCandidateSearch");
  const relicCandidateTag = document.getElementById("relicCandidateTag");
  const relicCandidateKinds = document.getElementById("relicCandidateKinds");
  const relicCandidateCount = document.getElementById("relicCandidateCount");
  const relicCandidateCells = document.getElementById("relicCandidateCells");
  const buildRelicList = document.getElementById("buildRelicList");
  const buildRelicCount = document.getElementById("buildRelicCount");
  const buildRelicMessage = document.getElementById("buildRelicMessage");
  const buildAddRelicButton = document.getElementById("buildAddRelicButton");
  const buildTransferFromRg = document.getElementById("buildTransferFromRg");
  const rgApplyToBuild = document.getElementById("rgApplyToBuild");
  const buildRelicBoardMode = document.getElementById("buildRelicBoardMode");
  const buildRelicBoardPhysical = document.getElementById("buildRelicBoardPhysical");
  const buildRelicBoardMagic = document.getElementById("buildRelicBoardMagic");
  const buildRelicBoardSummary = document.getElementById("buildRelicBoardSummary");
  const buildRelicBoardSelects = {
    red:document.getElementById("buildRelicBoardRed"),
    yellow:document.getElementById("buildRelicBoardYellow"),
    white:document.getElementById("buildRelicBoardWhite"),
    blue:document.getElementById("buildRelicBoardBlue"),
    green:document.getElementById("buildRelicBoardGreen"),
    black:document.getElementById("buildRelicBoardBlack")
  };
  const relicCustomTarget = document.getElementById("relicCustomTarget");
  const relicCustomSource = document.getElementById("relicCustomSource");
  const relicCustomShapeGrid = document.getElementById("relicCustomShapeGrid");
  const relicCustomPatternSelect = document.getElementById("relicCustomPatternSelect");
  const relicCustomLoad = document.getElementById("relicCustomLoad");
  const relicCustomClear = document.getElementById("relicCustomClear");
  const relicCustomSave = document.getElementById("relicCustomSave");
  const relicCustomStatus = document.getElementById("relicCustomStatus");
  const relicAdminShapeBox = document.getElementById("relicAdminShapeBox");
  const relicAdminKey = document.getElementById("relicAdminKey");
  const relicAdminPublish = document.getElementById("relicAdminPublish");
  const relicAdminStatus = document.getElementById("relicAdminStatus");
  const relicV3AutoCountEls = Object.fromEntries(
    ["red","yellow","white","blue","green","black"].map(k=>[
      k,document.getElementById("relicBoard"+k[0].toUpperCase()+k.slice(1)+"Auto")
    ])
  );
  const alCount = document.getElementById("alCount");
  const relicCount = document.getElementById("relicCount");
  const totalEffects = document.getElementById("totalEffects");
  const selectedCount = document.getElementById("selectedCount");
  const screenshotSummaryPanel = document.getElementById("screenshotSummaryPanel");
  const screenshotSummaryBody = document.getElementById("screenshotSummaryBody");
  const toggleScreenshotSummary = document.getElementById("toggleScreenshotSummary");
  const screenshotModeButton = document.getElementById("screenshotModeButton");
  const skillSelections = document.getElementById("skillSelections");
  const petSkillSelections = document.getElementById("petSkillSelections");
  const petSkillCount = document.getElementById("petSkillCount");
  const petSkillEditButton = document.getElementById("petSkillEditButton");
  const petSkillModal = document.getElementById("petSkillModal");
  const petSkillModalList = document.getElementById("petSkillModalList");
  const petSkillModalCount = document.getElementById("petSkillModalCount");
  const petSkillModalClose = document.getElementById("petSkillModalClose");
  const pickerModal = document.getElementById("pickerModal"), pickerTitle = document.getElementById("pickerTitle"), pickerList = document.getElementById("pickerList"), pickerSearchInput = document.getElementById("pickerSearchInput");

  // v2.9.19: スマホで入力のたびに全件検索・全再描画しないための軽量デバウンス。
  function debounce(fn, wait = 120) {
    let timer = 0;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), wait);
    };
  }

  const JOB_MASTER_V12 = [
    "冒険者", "グラディエーター", "パラディン", "スナイパー", "アサシン", "サマナー",
    "ハイウィザード", "ビショップ", "エンチャンター", "モンク", "ビーストナイト",
    "サーヴァント", "ミンストレル", "サムライ", "ニンジャ", "ネクロマンサー", "アルケミスト"
  ];

  const V12_QUICK_TAGS = [
    { label: "物理", query: "ATK 物理 クリティカル" },
    { label: "魔法", query: "MATK 魔法 魔法剣" },
    { label: "耐久", query: "MaxHP 耐性 軽減" },
    { label: "貫通", query: "貫通" },
    { label: "クリティカル", query: "クリティカル" },
    { label: "ディレイ", query: "ディレイ" },
    { label: "属性", query: "属性に物理 魔法威力 耐性" }
  ];

  function injectV12Styles() {
    if (document.getElementById("iruna-v12-style")) return;
    const style = document.createElement("style");
    style.id = "iruna-v12-style";
    style.textContent = `
      .v12-picker-filter{display:grid;gap:8px;margin:10px 0;padding:10px;border:1px solid rgba(210,174,91,.38);border-radius:10px;background:rgba(20,16,13,.78)}
      .v12-filter-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}
      .v12-filter-grid label{display:grid;gap:4px;font-size:11px;color:#d8bd7a}
      .v12-filter-grid select{width:100%;min-width:0;height:36px;padding:5px 7px;border-radius:7px}
      .v12-tag-row{display:flex;gap:6px;overflow-x:auto;padding-bottom:2px}
      .v12-tag-button{flex:0 0 auto;padding:6px 10px;border-radius:999px;border:1px solid rgba(210,174,91,.38);font-size:12px}
      .v12-tag-button.is-active{outline:2px solid rgba(72,206,220,.65);color:#8ff3ff}
      .v12-filter-meta{display:flex;justify-content:space-between;gap:8px;font-size:12px;color:#aaa}
      .v12-collapse-toggle{width:100%;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;margin:4px 0;border:1px solid rgba(210,174,91,.38);border-radius:9px;background:rgba(33,24,18,.9);color:#f1d684;font-weight:700;text-align:left}
      .v12-collapse-toggle .v12-arrow{transition:transform .18s ease}
      .v12-collapsible.is-collapsed .v12-collapse-content{display:none!important}
      .v12-collapsible.is-collapsed .v12-arrow{transform:rotate(-90deg)}
      .v12-collapse-content{min-width:0}
      @media(max-width:860px){.v12-filter-grid{grid-template-columns:1fr 1fr}}
      @media(max-width:520px){.v12-filter-grid{grid-template-columns:1fr}}
    `;
    document.head.appendChild(style);
  }

  function updateVersionLabel() {
    document.querySelectorAll("body *").forEach(element => {
      if (element.children.length) return;
      const value = String(element.textContent || "");
      if (/v1\.[0-9]+(?:\.\d+)?/i.test(value)) {
        element.textContent = value.replace(/v1\.[0-9]+(?:\.\d+)?/ig, `v${APP_VERSION}`);
      }
    });
  }

  function createPickerFilterUi() {
    if (document.getElementById("v12PickerFilter")) return;
    const panel = document.createElement("div");
    panel.id = "v12PickerFilter";
    panel.className = "v12-picker-filter";
    panel.innerHTML = `
      <div class="v12-filter-grid">
        <label id="v12TypeFilterWrap"><span id="v12TypeFilterLabel">種類</span><select id="v12WeaponType"><option value="">すべて</option></select></label>
        <label id="v12AbilityFilterWrap">能力<select id="v12Ability"><option value="">すべて</option></select></label>
        <label id="v12AttributeFilterWrap">属性<select id="v12Attribute"><option value="">すべて</option></select></label>
        <label>並び順<select id="v12PickerSort"><option value="name">名前順</option></select></label>
      </div>
      <div class="v12-tag-row" id="v12QuickTags">
        ${V12_QUICK_TAGS.map(tag => `<button type="button" class="v12-tag-button" data-v12-tag="${escapeHtml(tag.query)}">${escapeHtml(tag.label)}</button>`).join("")}
      </div>
      <div class="v12-filter-meta"><span>検索欄は名前・タグ・説明文・能力を横断検索</span><strong id="v12PickerCount">0件</strong></div>
    `;
    pickerList.parentElement.insertBefore(panel, pickerList);

    panel.querySelector("#v12WeaponType").addEventListener("change", event => {
      state.pickerFilters.weaponType = event.target.value;
      renderPicker();
    });
    panel.querySelector("#v12Ability").addEventListener("change", event => {
      state.pickerFilters.ability = event.target.value;
      renderPicker();
    });
    panel.querySelector("#v12Attribute").addEventListener("change", event => {
      state.pickerFilters.attribute = event.target.value;
      renderPicker();
    });
    panel.querySelector("#v12PickerSort").addEventListener("change", event => {
      state.pickerFilters.sort = event.target.value;
      renderPicker();
    });
    panel.querySelectorAll("[data-v12-tag]").forEach(button => button.addEventListener("click", () => {
      const query = button.dataset.v12Tag || "";
      state.pickerFilters.quickTag = state.pickerFilters.quickTag === query ? "" : query;
      renderPicker();
    }));
  }

  function getPickerTypeValue(item, isWeaponCategory) {
    if (isWeaponCategory) {
      if (item.サブ分類==="刀") return "刀";
      return String(item["武器種"] || item["サブ分類"] || item["表示分類"] || item["分類"] || "").trim();
    }
    return String(item["サブ分類"] || item["表示分類"] || item["分類"] || "").trim();
  }

  const PICKER_ABILITY_CATEGORIES = new Set(["武器", "体", "体装備", "追加", "追加装備", "特殊", "特殊装備", "クリスタ", "アルクリスタ", "レリック"]);

  function getPickerAbilities(baseItems) {
    const abilities = new Set();
    baseItems.forEach(item => {
      const effects = context.effectsByItem.get(String(item?.["アイテムID"] || "")) || [];
      effects.forEach(effect => {
        const ability = String(effect?.["能力ID"] || "").trim();
        if (ability) abilities.add(ability);
      });
    });
    const primary = DATABASE_PRIMARY_ABILITIES.filter(ability => abilities.has(ability));
    const primarySet = new Set(primary);
    const others = [...abilities].filter(ability => !primarySet.has(ability)).sort((a,b)=>a.localeCompare(b,"ja"));
    return [...primary, ...others];
  }

  function detectPickerAbilityFromSearch(baseItems) {
    const query = normalizeSearchText(state.pickerQuery || "");
    if (!query) return "";
    return getPickerAbilities(baseItems)
      .filter(ability => query.includes(normalizeSearchText(ability)))
      .sort((a,b)=>b.length-a.length)[0] || "";
  }

  function populatePickerFilterOptions(baseItems, descriptor) {
    const weaponSelect = document.getElementById("v12WeaponType");
    const abilitySelect = document.getElementById("v12Ability");
    const attributeSelect = document.getElementById("v12Attribute");
    const sortSelect = document.getElementById("v12PickerSort");
    if (!weaponSelect || !abilitySelect || !attributeSelect || !sortSelect) return;

    const isWeaponCategory = descriptor.category === "武器";
    const isStarCategory = descriptor.category === "☆能力";
    const supportsAbility = PICKER_ABILITY_CATEGORIES.has(descriptor.category);
    const showType = isWeaponCategory || isStarCategory;

    const weaponTypes = showType
      ? [...new Set(baseItems.map(item => getPickerTypeValue(item, isWeaponCategory)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ja"))
      : [];
    const abilities = supportsAbility ? getPickerAbilities(baseItems) : [];
    const attributes = isWeaponCategory ? [...new Set(baseItems.map(item => {
      const id = String(item["属性ID"] || "").trim();
      return context.attributeMap.get(id)?.["属性名"] || id;
    }).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ja")) : [];

    const currentWeapon = state.pickerFilters.weaponType;
    const currentAbility = state.pickerFilters.ability;
    const currentAttribute = state.pickerFilters.attribute;

    weaponSelect.innerHTML = `<option value="">すべて</option>${weaponTypes.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("")}`;
    abilitySelect.innerHTML = `<option value="">すべて</option>${abilities.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("")}`;
    attributeSelect.innerHTML = `<option value="">すべて</option>${attributes.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("")}`;

    weaponSelect.value = weaponTypes.includes(currentWeapon) ? currentWeapon : "";
    abilitySelect.value = abilities.includes(currentAbility) ? currentAbility : "";
    attributeSelect.value = attributes.includes(currentAttribute) ? currentAttribute : "";
    state.pickerFilters.weaponType = weaponSelect.value;
    state.pickerFilters.ability = abilitySelect.value;
    state.pickerFilters.attribute = attributeSelect.value;

    const sortOptions = [`<option value="name">名前順</option>`];
    if (isWeaponCategory) sortOptions.push(`<option value="atkDesc">ATK 高い順</option>`, `<option value="atkAsc">ATK 低い順</option>`);
    if (supportsAbility) sortOptions.push(`<option value="abilityDesc">能力値 高い順</option>`, `<option value="abilityAsc">能力値 低い順</option>`);
    const wantedSort = state.pickerFilters.sort || "name";
    sortSelect.innerHTML = sortOptions.join("");
    sortSelect.value = [...sortSelect.options].some(option => option.value === wantedSort) ? wantedSort : "name";
    state.pickerFilters.sort = sortSelect.value;
  }

  function makeCollapsible(targets, key, label, initiallyOpen = true) {
    const nodes = (Array.isArray(targets) ? targets : [targets]).filter(Boolean);
    const target = nodes[0];
    if (!target || target.closest(`[data-v12-collapse="${key}"]`)) return;
    const storageKey = `irunadb.v12.collapse.${key}`;
    const wrapper = document.createElement("div");
    wrapper.className = "v12-collapsible";
    wrapper.dataset.v12Collapse = key;
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "v12-collapse-toggle";
    toggle.innerHTML = `<span>${escapeHtml(label)}</span><span class="v12-arrow">▼</span>`;
    const content = document.createElement("div");
    content.className = "v12-collapse-content";
    target.parentElement.insertBefore(wrapper, target);
    wrapper.append(toggle, content);
    nodes.forEach(node => content.appendChild(node));

    const saved = localStorage.getItem(storageKey);
    const open = saved === null ? initiallyOpen : saved === "open";
    wrapper.classList.toggle("is-collapsed", !open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.addEventListener("click", () => {
      const collapsed = wrapper.classList.toggle("is-collapsed");
      toggle.setAttribute("aria-expanded", String(!collapsed));
      localStorage.setItem(storageKey, collapsed ? "closed" : "open");
    });
  }

  function setupPanelCollapsibles() {
    document.querySelectorAll(".sim-panel").forEach((panel, index) => {
      const header = panel.querySelector(":scope > .sim-panel-header");
      if (!header || header.querySelector(".panel-collapse-button")) return;
      const title = header.querySelector("h3")?.textContent?.trim() || `panel-${index}`;
      const key = title.replace(/\s+/g, "-");
      const storageKey = `irunadb.panel.${key}.collapsed`;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "panel-collapse-button";
      button.setAttribute("aria-label", `${title}を折りたたむ`);
      const collapsed = localStorage.getItem(storageKey) === "true";
      panel.classList.toggle("is-panel-collapsed", collapsed);
      button.textContent = collapsed ? "⌄" : "⌃";
      button.setAttribute("aria-expanded", String(!collapsed));
      header.appendChild(button);
      button.addEventListener("click", event => {
        event.stopPropagation();
        const nowCollapsed = panel.classList.toggle("is-panel-collapsed");
        button.textContent = nowCollapsed ? "⌄" : "⌃";
        button.setAttribute("aria-expanded", String(!nowCollapsed));
        localStorage.setItem(storageKey, String(nowCollapsed));
      });
    });
  }

  function setupV12Ui() {
    injectV12Styles();
    createPickerFilterUi();
    updateVersionLabel();
  }

  function buildIndexes() {
    Object.values(context).forEach(value => value instanceof Map && value.clear());
    state.items.forEach(item => context.itemsById.set(String(item["アイテムID"]), item));
    state.conditions.forEach(condition => { const id = String(condition["条件グループID"]); if (!context.conditionMap.has(id)) context.conditionMap.set(id, []); context.conditionMap.get(id).push(condition); });
    // 有効=falseはスプシ/API/静的DBのどの経路でも合計に含めない。
    // 同じ意味の条件を別IDで後追い登録したStudio差分だけは、
    // 元データを優先して重複を除く（別条件・別効果は保持）。
    const conditionSignature = groupId => {
      if (!groupId) return "";
      const rows = context.conditionMap.get(String(groupId)) || [];
      if (!rows.length) return "unknown:" + groupId;
      return JSON.stringify(rows.map(row => [
        row["条件項目"] ?? "", row["演算子"] ?? "", row["比較値"] ?? "",
        row["比較値ID"] ?? "", row["論理結合"] ?? ""
      ]).sort((a,b) => JSON.stringify(a).localeCompare(JSON.stringify(b))));
    };
    const abilitySignature = value => {
      const v = String(value || "").normalize("NFKC").replace(/[\s　]+/g, "").replace(/^更に/, "");
      return ["オートスキル発動", "オートスキル発"].includes(v) ? "オートスキル発動率" : v;
    };
    const effectSignature = effect => JSON.stringify([
      String(effect["アイテムID"]), abilitySignature(effect["能力ID"]),
      String(effect["値"] ?? ""), String(effect["単位"] ?? ""),
      String(effect["効果種類"] ?? ""), String(effect["数式"] ?? ""),
      conditionSignature(effect["条件グループID"])
    ]);
    const enabled = effect => String(effect["有効"] ?? "TRUE").toUpperCase() !== "FALSE";
    const originals = new Set(state.effects.filter(effect => enabled(effect) &&
      !String(effect["備考"] || "").includes("Studio能力差分修正")).map(effectSignature));
    state.effects.forEach(effect => {
      if (!enabled(effect)) return;
      if (String(effect["備考"] || "").includes("Studio能力差分修正") && originals.has(effectSignature(effect))) return;
      const id = String(effect["アイテムID"]);
      if (!context.effectsByItem.has(id)) context.effectsByItem.set(id, []);
      context.effectsByItem.get(id).push(effect);
    });
    state.stats.forEach(stat => context.statMap.set(String(stat["能力ID"]), stat));
    state.attributes.forEach(attribute => context.attributeMap.set(String(attribute["属性ID"]), attribute));
    state.jobs.forEach(job => context.jobMap.set(String(job["職業ID"]), job));
    let relicPatternLoadedCount = 0;
    let relicPatternSkippedCount = 0;
    state.relicPatterns.forEach(row => {
      const enabledRaw = String(relicPatternField(row, ["有効", "enabled"]) || "TRUE").normalize("NFKC").trim().toUpperCase();
      if (["FALSE", "0", "NO", "OFF"].includes(enabledRaw)) return;
      const itemId = String(relicPatternField(row, ["アイテムID", "レリックID", "ID"]) || "").normalize("NFKC").trim();
      const name = String(relicPatternField(row, ["名前", "レリック名"]) || "").trim();
      const pattern = parseRelicPattern(row);
      if (!pattern.length) { relicPatternSkippedCount += 1; return; }
      relicPatternLoadedCount += 1;
      if (itemId) {
        context.relicPatternByItemId.set(itemId, pattern);
        if (!context.relicPatternChoicesByItemId.has(itemId)) context.relicPatternChoicesByItemId.set(itemId, []);
        context.relicPatternChoicesByItemId.get(itemId).push(pattern);
      }
      if (name) {
        const nameKey=normalizeSearchText(name);
        context.relicPatternByName.set(nameKey, pattern);
        if (!context.relicPatternChoicesByName.has(nameKey)) context.relicPatternChoicesByName.set(nameKey, []);
        context.relicPatternChoicesByName.get(nameKey).push(pattern);
      }
    });
    console.info(`[IrunaDB] RELIC_PATTERN_MASTER: ${relicPatternLoadedCount}形状を読込 / 座標なし等 ${relicPatternSkippedCount}件`);
    state.items.forEach(item => {
      const effectTexts = (context.effectsByItem.get(String(item["アイテムID"])) || []).map(effect => [context.statMap.get(String(effect["能力ID"]))?.["表示名"], effect["表示文"]].join(" ")).join(" ");
      const attributeName = context.attributeMap.get(String(item["属性ID"]))?.["属性名"] || "";
      context.searchIndex.set(String(item["アイテムID"]), [item["名前"], item["分類"], item["表示分類"], item["サブ分類"], item["武器種"], attributeName, item["タグ概要"], item["説明文"], item["特殊性能"], item.reviewId, item.入手先, ...window.IrunaItemSources.list(item.アイテムID), effectTexts].map(normalizeSearchText).join(" ") + " " + item.oldName.toLowerCase().replace(/\s/g,""));
    });
  }

  function mergeJobMaster() {
    const names = new Set(state.jobs.map(job => String(job["職業名"] || "").trim()).filter(Boolean));
    JOB_MASTER_V12.forEach((name, index) => {
      if (!names.has(name)) state.jobs.push({ "職業ID": `V12_${String(index + 1).padStart(2, "0")}`, "職業名": name, "表示順": 9000 + index });
    });
  }

  // v3.0.39: DBの「種類」は通常の武器種ではなく、効果（能力）を中心に絞り込む。
  // 盾・刀・特殊○○は装備そのものの特殊性を示すため例外として残す。
  const DATABASE_SPECIAL_TYPES = ["盾", "刀", "特殊剣", "特殊弓", "特殊爪", "特殊投擲"];
  const DATABASE_PRIMARY_ABILITIES = [
    "物理耐性", "魔法耐性", "割合軽減", "範囲軽減", "回避", "魔法回避", "絶対回避", "絶対命中",
    "ATK", "MATK", "物理貫通", "魔法貫通", "クリティカル率", "クリティカルダメージ", "スペルバースト率",
    "MaxHP", "MaxMP", "STR", "INT", "VIT", "AGI", "DEX", "CRT",
    "スキルディレイ", "アイテムディレイ", "詠唱時間", "ASPD", "オートスキル発動", "ヘイト増加", "MP消費",
    "命中", "命中率", "ヒール回復", "ヒール受け", "異常耐性", "ダメージ反射", "回避時反撃率"
  ];
  const DATABASE_COMBINED_ABILITY_FALLBACKS = {
    "物理耐性": ["物理・魔法耐性"],
    "魔法耐性": ["物理・魔法耐性"],
    "絶対回避": ["絶対・魔法回避"],
    "魔法回避": ["絶対・魔法回避"],
    "ATK": ["ATK・MATK"],
    "MATK": ["ATK・MATK"]
  };

  function databaseItemSpecialText(item) {
    const itemId = String(item?.["アイテムID"] || "");
    const effectText = (context.effectsByItem.get(itemId) || []).map(effect => `${effect["能力ID"] || ""} ${effect["表示文"] || ""}`).join(" ");
    return [item?.["サブ分類"], item?.["武器種"], item?.["タグ概要"], item?.["説明文"], item?.["特殊性能"], effectText].filter(Boolean).join(" ");
  }

  function databaseItemHasSpecialType(item, type) {
    const sub = String(item?.["サブ分類"] || "").trim();
    const weapon = String(item?.["武器種"] || "").trim();
    if (type === "盾") return sub === "盾" || weapon === "盾";
    if (type === "刀") return sub === "刀" || weapon === "刀";
    return databaseItemSpecialText(item).includes(type);
  }

  function databaseEffectMatchesAbility(effect, ability, allowCombinedFallback = true) {
    const effectAbility = String(effect?.["能力ID"] || "").trim();
    if (!effectAbility || !ability) return false;
    if (effectAbility === ability) return true;
    if (!allowCombinedFallback) return false;
    return (DATABASE_COMBINED_ABILITY_FALLBACKS[ability] || []).includes(effectAbility);
  }

  function databaseItemHasAbility(item, ability) {
    const effects = context.effectsByItem.get(String(item?.["アイテムID"] || "")) || [];
    return effects.some(effect => databaseEffectMatchesAbility(effect, ability, true));
  }

  function getDatabaseAbilitySortValue(item, ability) {
    if (!ability) return NaN;
    const effects = context.effectsByItem.get(String(item?.["アイテムID"] || "")) || [];
    // Studio差分由来の「ATK・MATK」「物理・魔法耐性」等は個別能力と重複することがある。
    // まず個別能力を優先し、存在しない場合だけ複合能力をランキング値として利用する。
    let rows = effects.filter(effect => databaseEffectMatchesAbility(effect, ability, false));
    if (!rows.length) rows = effects.filter(effect => databaseEffectMatchesAbility(effect, ability, true));
    const unconditional = rows.filter(effect => !String(effect?.["条件グループID"] || "").trim());
    const source = unconditional.length ? unconditional : rows;
    const values = source.map(effect => Number(effect?.["値"])).filter(Number.isFinite);
    if (!values.length) return NaN;
    // 同一能力が複数行ある場合は加算。条件付き差分は上記で原則除外している。
    return values.reduce((sum, value) => sum + value, 0);
  }

  function getDatabaseSelectedAbility() {
    const selected = String(state.databaseFilters.weaponType || "");
    if (selected.startsWith("ability:")) return selected.slice(8);
    return "";
  }

  function detectDatabaseAbilityFromSearch() {
    const query = normalizeSearchText(state.searchQuery || "");
    if (!query) return "";
    const abilities = new Set();
    for (const effects of context.effectsByItem.values()) {
      effects.forEach(effect => { const ability = String(effect?.["能力ID"] || "").trim(); if (ability) abilities.add(ability); });
    }
    return [...abilities]
      .filter(ability => query.includes(normalizeSearchText(ability)))
      .sort((a,b) => b.length - a.length)[0] || "";
  }

  function getDatabaseRankingAbility() {
    return getDatabaseSelectedAbility() || detectDatabaseAbilityFromSearch();
  }

  function initializeSkillData() {
    const master = window.IRUNA_SKILL_DATA || { jobs:[], skills:[], effects:[], conditions:[] };
    const verified = window.IRUNA_BUILD_VERIFIED_EFFECTS;
    const data = verified ? {...master, effects: [...master.effects, ...verified.skillEffects], conditions: [...master.conditions, ...verified.skillConditions]} : master;
    if (Array.isArray(data.jobs) && data.jobs.length) state.jobs = data.jobs.map(job => ({ ...job }));
    context.skillsByJob.clear(); context.petSkills = []; context.skillEffectsBySkill.clear(); context.skillConditionMap.clear();
    const buildReflectSkillIds = new Set(
      (Array.isArray(data.effects) ? data.effects : [])
        .filter(effect => String(effect["ビルド反映"] || "").toUpperCase() === "TRUE" && String(effect["有効"] || "TRUE").toUpperCase() !== "FALSE")
        .map(effect => String(effect["スキルID"] || ""))
        .filter(Boolean)
    );
    data.skills.forEach(skill => {
      // v2.9.18: 未分類でも「ビルド反映=TRUE」の効果を持つスキルは表示・反映対象にする。
      // 効果未登録の未分類スキルは従来どおり除外し、未確定値を合計能力へ混ぜない。
      const skillId = String(skill["スキルID"] || "");
      const isUncategorized = String(skill["カテゴリ"] || "").trim() === "未分類";
      const isMonkSkill = String(skill["職業ID"] || "") === "JOB010";
      // v3.0.46: モンクは効果未登録/ビルド反映FALSEでもスキル一覧には表示する。
      // 表示可否と合計能力への反映可否を分離し、他JOBの従来挙動は維持する。
      if (isUncategorized && !buildReflectSkillIds.has(skillId) && !isMonkSkill) return;
      const isPet = String(skill["カテゴリ"] || "").includes("ペットスキル");
      if (isPet) {
        context.petSkills.push(skill);
      } else {
        const jid=String(skill["職業ID"]||""); if(!context.skillsByJob.has(jid)) context.skillsByJob.set(jid,[]); context.skillsByJob.get(jid).push(skill);
      }
      if(String(skill["選択方式"]||"")==="AUTO") state.selectedSkills.add(skillId);
    });
    const pets=groupPetSkills(context.petSkills);
    context.petGroups=pets.groups;
    context.petAliases=pets.aliases;
    data.effects.forEach(effect => { const sid=String(effect["スキルID"]||""); if(!context.skillEffectsBySkill.has(sid)) context.skillEffectsBySkill.set(sid,[]); context.skillEffectsBySkill.get(sid).push(effect); });
    data.conditions.forEach(cond => { const gid=String(cond["条件グループID"]||""); if(!context.skillConditionMap.has(gid)) context.skillConditionMap.set(gid,[]); context.skillConditionMap.get(gid).push(cond); });
  }

  function renderSkills() {
    if (!skillSelections) return;
    const jobId = String(state.status.jobId || "");
    const list = [...(context.skillsByJob.get(jobId) || [])]
      .sort((x, y) => Number(x["表示順"] || 999) - Number(y["表示順"] || 999));
    if (!jobId) {
      skillSelections.innerHTML = '<div class="state-card">職業を選択してください。</div>';
      return;
    }
    if (!list.length) {
      const jobName = context.jobMap.get(jobId)?.["職業名"] || "この職業";
      skillSelections.innerHTML = `<div class="state-card">${escapeHtml(jobName)}は、現在ビルドへ数値反映できる確定スキルがありません。</div>`;
      return;
    }

    // 同名スキルのLv・状態候補を1枚のカードへまとめる。
    const categories = new Map();
    list.forEach(skill => {
      const category = String(skill["カテゴリ"] || "その他");
      const skillName = String(skill["スキル名"] || skill["選択肢名"] || skill["スキルID"] || "スキル");
      if (!categories.has(category)) categories.set(category, new Map());
      const names = categories.get(category);
      if (!names.has(skillName)) names.set(skillName, []);
      names.get(skillName).push(skill);
    });

    const selectedRow = rows => rows.find(row => state.selectedSkills.has(String(row["スキルID"] || "")));
    const defaultRow = rows => rows.find(row => String(row["初期選択"] || "").toUpperCase() === "TRUE") || rows[rows.length - 1] || rows[0];

    const cardFor = (skillName, rows) => {
      const active = selectedRow(rows);
      const chosen = active || defaultRow(rows);
      const mode = String(chosen?.["選択方式"] || rows[0]?.["選択方式"] || "CHECK");
      const isAuto = rows.some(row => String(row["選択方式"] || "") === "AUTO");
      const isOn = isAuto || Boolean(active);
      const hasChoices = rows.length > 1 || mode === "LEVEL" || mode === "RADIO";
      const description = String(chosen?.["説明文"] || chosen?.["特殊効果"] || rows[0]?.["説明文"] || rows[0]?.["特殊効果"] || "");
      const safeName = encodeURIComponent(skillName);
      const options = rows.map(row => {
        const id = String(row["スキルID"] || "");
        const label = String(row["選択肢名"] || row["適用Lv"] || row["最大Lv"] || skillName);
        return `<option value="${escapeHtml(id)}" ${String(chosen?.["スキルID"] || "") === id ? "selected" : ""}>${escapeHtml(label)}</option>`;
      }).join("");

      return `<article class="skill-card ${isOn ? "is-active" : ""} ${isAuto ? "skill-auto" : ""}">
        <div class="skill-card-main">
          <label class="skill-toggle-row">
            <input type="checkbox" data-skill-toggle="${escapeHtml(safeName)}" ${isOn ? "checked" : ""} ${isAuto ? "disabled" : ""}>
            <span class="skill-card-copy"><b>${escapeHtml(skillName)}</b>${description ? `<small>${escapeHtml(description)}</small>` : ""}</span>
          </label>
          ${isAuto ? '<em class="skill-badge">自動</em>' : ""}
        </div>
        ${hasChoices ? `<label class="skill-level-control"><span>Lv・状態</span><select data-skill-choice="${escapeHtml(safeName)}" ${isOn ? "" : "disabled"}>${options}</select></label>` : ""}
      </article>`;
    };

    skillSelections.innerHTML = [...categories].map(([category, names]) =>
      `<section class="skill-group"><h4>${escapeHtml(category)}</h4><div class="skill-card-list">${[...names].map(([name, rows]) => cardFor(name, rows)).join("")}</div></section>`
    ).join("");

    const rowsForName = encoded => {
      const name = decodeURIComponent(String(encoded || ""));
      return list.filter(row => String(row["スキル名"] || row["選択肢名"] || row["スキルID"] || "") === name);
    };
    const clearRows = rows => rows.forEach(row => state.selectedSkills.delete(String(row["スキルID"] || "")));
    const finishSkillChange = () => {
      renderSkills();
      renderTotals();
      renderScreenshotSummary();
      syncUrl(false);
    };

    skillSelections.querySelectorAll('[data-skill-toggle]').forEach(input => input.addEventListener('change', () => {
      const rows = rowsForName(input.dataset.skillToggle);
      clearRows(rows);
      if (input.checked) {
        const select = skillSelections.querySelector(`[data-skill-choice="${CSS.escape(String(input.dataset.skillToggle || ""))}"]`);
        const id = String(select?.value || defaultRow(rows)?.["スキルID"] || "");
        if (id) state.selectedSkills.add(id);
      }
      finishSkillChange();
    }));

    skillSelections.querySelectorAll('[data-skill-choice]').forEach(select => select.addEventListener('change', () => {
      const rows = rowsForName(select.dataset.skillChoice);
      const previous = selectedRow(rows);
      clearRows(rows);
      const toggle = skillSelections.querySelector(`[data-skill-toggle="${CSS.escape(String(select.dataset.skillChoice || ""))}"]`);
      if (toggle?.checked || rows.some(row => String(row["選択方式"] || "") === "AUTO")) {
        const id = String(select.value || "");
        if (id) state.selectedSkills.add(id);
      }
      finishSkillChange();
    }));
  }


  // Each job carries a copy of the same pet choices. Keep the original IDs for saved builds.
  function groupPetSkills(skills) {
    const choices = new Map(), groups = new Map(), aliases = new Map();
    for(const row of [...skills].sort((a,b)=>Number(a.表示順)-Number(b.表示順))){
      const name = row.スキル名, key = JSON.stringify([name,row.選択肢名,row.カテゴリ,row.選択方式]);
      if(!choices.has(key)){
        choices.set(key,row);
        if(!groups.has(name)) groups.set(name,[]);
        groups.get(name).push(row);
      }
      aliases.set(String(row.スキルID),String(choices.get(key).スキルID));
    }
    return {groups,aliases};
  }

  function petCountFor(row) {
      if (!row) return 0;
      const label = String(row["選択肢名"] || "");
      const m = label.match(/(\d+)\s*匹/);
      if (m) return Math.max(1, Math.min(18, Number(m[1]) || 1));
      const lv = Number(row["適用Lv"] || label.match(/Lv\s*(\d+)/i)?.[1] || 1);
      const noBenefit = /エスケープ|ハイドアタック|ハイサイクル|バトンタッチ|撒き餌|銭投げ/.test(String(row["スキル名"] || ""));
      return noBenefit ? 1 : Math.max(1, Math.min(3, lv || 1));
    }

  function renderPetSkills() {
    if (!petSkillSelections) return;
    const allRows = context.petSkills || [];
    if (!allRows.length) {
      petSkillSelections.innerHTML = '<div class="state-card">ペットスキルDBがまだ公開データへ反映されていません。</div>';
      if (petSkillModalList) petSkillModalList.innerHTML = '<div class="state-card">ペットスキルDBがまだ公開データへ反映されていません。</div>';
      if (petSkillCount) petSkillCount.textContent = '0 / 18匹';
      if (petSkillModalCount) petSkillModalCount.textContent = '0 / 18匹';
      return;
    }
    const byName = context.petGroups;
    const selectedRow = rows => rows.find(row => [...state.selectedSkills].some(id=>(context.petAliases.get(id)||id)===row.スキルID));
    const defaultRow = rows => rows.find(row => String(row["初期選択"] || "").toUpperCase() === "TRUE") || rows[0];
    const currentCount = () => [...byName.values()].reduce((sum,rows)=>sum+petCountFor(selectedRow(rows)),0);
    const total = currentCount();
    if (petSkillCount) petSkillCount.textContent = `${total} / 18匹`;
    if (petSkillModalCount) petSkillModalCount.textContent = `${total} / 18匹`;
    const selectedEntries = [...byName].map(([name, rows]) => [name, selectedRow(rows)]).filter(([, row]) => row);
    petSkillSelections.innerHTML = selectedEntries.length
      ? `<div class="pet-skill-selected-chips">${selectedEntries.map(([name,row]) => { const label = String(row["選択肢名"] || row["適用Lv"] || "").trim(); return `<span class="pet-skill-chip"><b>${escapeHtml(name)}</b>${label && label !== name ? `<small>${escapeHtml(label)}</small>` : ""}</span>`; }).join("")}</div>`
      : '<div class="pet-skill-empty-summary">未選択です。［編集］からペットスキルを設定できます。</div>';
    const cardFor = (name, rows) => {
      const active = selectedRow(rows), chosen = active || defaultRow(rows), isOn = Boolean(active);
      const desc = String(chosen?.["説明文"] || chosen?.["特殊効果"] || ""), safe = encodeURIComponent(name);
      const options = rows.map(row => { const id=String(row["スキルID"]||""); const label=String(row["選択肢名"]||row["適用Lv"]||name); return `<option value="${escapeHtml(id)}" ${String(chosen?.["スキルID"]||"")===id?"selected":""}>${escapeHtml(label)}</option>`; }).join("");
      return `<article class="pet-skill-edit-card ${isOn ? "is-active" : ""}"><label class="pet-skill-edit-main"><input type="checkbox" data-pet-toggle="${escapeHtml(safe)}" ${isOn?"checked":""}><span><b>${escapeHtml(name)}</b>${desc?`<small title="${escapeHtml(desc)}">${escapeHtml(desc)}</small>`:""}</span></label><select data-pet-choice="${escapeHtml(safe)}" ${isOn?"":"disabled"}>${options}</select></article>`;
    };
    if (petSkillModalList) {
      petSkillModalList.innerHTML = [...byName].map(([name, rows]) => cardFor(name, rows)).join("");
      const rowsFor = encoded => byName.get(decodeURIComponent(String(encoded || ""))) || [];
      const clearRows = rows => {
        const ids=new Set(rows.map(row=>row.スキルID));
        for(const id of state.selectedSkills)if(ids.has(context.petAliases.get(id)||id))state.selectedSkills.delete(id);
      };
      const finish = () => { renderPetSkills(); renderTotals(); syncUrl(false); };
      petSkillModalList.querySelectorAll('[data-pet-toggle]').forEach(input => input.addEventListener('change', () => {
        const rows = rowsFor(input.dataset.petToggle); clearRows(rows);
        if (input.checked) { const select = petSkillModalList.querySelector(`[data-pet-choice="${CSS.escape(String(input.dataset.petToggle || ""))}"]`); const id = String(select?.value || defaultRow(rows)?.["スキルID"] || ""); if (id) state.selectedSkills.add(id); if (currentCount() > 18) { state.selectedSkills.delete(id); alert("ペットは最大18匹までです。"); } }
        finish();
      }));
      petSkillModalList.querySelectorAll('[data-pet-choice]').forEach(select => select.addEventListener('change', () => {
        const rows=rowsFor(select.dataset.petChoice), previous=selectedRow(rows); clearRows(rows);
        const toggle=petSkillModalList.querySelector(`[data-pet-toggle="${CSS.escape(String(select.dataset.petChoice || ""))}"]`);
        if (toggle?.checked) { const id=String(select.value||""); if(id) state.selectedSkills.add(id); if(currentCount()>18){ state.selectedSkills.delete(id); if(previous) state.selectedSkills.add(String(previous["スキルID"]||"")); alert("ペットは最大18匹までです。合計18匹以内にしてください。"); } }
        finish();
      }));
    }
  }

  function openPetSkillModal() { if (!petSkillModal) return; renderPetSkills(); petSkillModal.classList.add("is-open"); petSkillModal.setAttribute("aria-hidden","false"); document.body.classList.add("modal-open"); }
  function closePetSkillModal() { if (!petSkillModal) return; petSkillModal.classList.remove("is-open"); petSkillModal.setAttribute("aria-hidden","true"); document.body.classList.remove("modal-open"); }

  // Weapon subtypes satisfy their base weapon conditions, but not vice versa.
  // Keep the original subtype for display and exact subtype-specific checks.
  const BASE_WEAPON_TYPES = Object.freeze({
    "刀": "剣", "特殊剣": "剣", "魔法剣": "剣",
    "特殊弓": "弓", "魔法弓": "弓",
    "特殊爪": "爪", "魔法爪": "爪",
    "特殊投擲": "投擲", "魔法投擲": "投擲",
    "魔法杖": "杖"
  });

  function weaponTypeMatches(actual, expected) {
    const a = String(actual ?? "").trim();
    const e = String(expected ?? "").trim();
    return a === e || (BASE_WEAPON_TYPES[a] === e);
  }

  function getEquippedWeaponType() {
    const weapon = state.build.weapon ? context.itemsById.get(String(state.build.weapon)) : null;
    return String(weapon?.["武器種"] || weapon?.["サブ分類"] || "").trim();
  }

  function skillEffectConditionsPass(effect) {
    const groupId = String(effect["条件グループID"] || "").trim();
    if (!groupId) return true;
    const rows = context.skillConditionMap.get(groupId) || [];
    if (!rows.length) {
      // v3.0.49: 条件グループ未登録を無条件成立として扱わない。
      // モンク既存データの文字列条件だけは明示判定する。
      if (groupId === "爪装備") return weaponTypeMatches(getEquippedWeaponType(), "爪");
      if (groupId === "マーシャルアーツ発動中") {
        const jobSkills = context.skillsByJob.get(String(state.status.jobId)) || [];
        return jobSkills.some(row => String(row["スキル名"] || "") === "マーシャルアーツ" && state.selectedSkills.has(String(row["スキルID"] || "")));
      }
      return false;
    }
    return rows.every(condition => {
      const item = String(condition["条件項目"] || "");
      const op = String(condition["演算子"] || "EQ").toUpperCase();
      const expected = String(condition["比較値ID"] || condition["比較値"] || "").trim();
      if (item === "武器種") {
        const actual = getEquippedWeaponType();
        if (op === "IN") return expected.split(",").some(v => weaponTypeMatches(actual, v));
        return weaponTypeMatches(actual, expected);
      }
      // 戦闘中だけ確定する条件は、ビルド画面では効果を加算せず説明のみとする。
      if (["敵ターゲット", "敵状態異常", "騎士の心", "暴撃力", "獣性"].includes(item)) return false;
      return evaluateCondition(condition);
    });
  }

  function evaluateSkillFormula(formula, skill) {
    if(!formula) return NaN;
    const effective = calculateEffectiveStatus().status;
    const refinement = Number(state.build.equipmentSettings.weapon?.refinement || 0);
    const selectedLevel = /Lv\s*(\d+)/i.exec(String(skill["選択肢名"] || ""));
    const vars = {
      Lv: Number(effective.lv || 1), STR: effective.str, INT: effective.int,
      VIT: effective.vit, AGI: effective.agi, DEX: effective.dex, CRT: effective.crt,
      SLv: Number(selectedLevel?.[1] || skill["最大Lv"] || 1),
      DEX_BEFORE: state.status.dex, 武器精錬値: refinement, REFINEMENT: refinement, REFINE: refinement
    };
    if(skill.カテゴリ==="ペットスキル")vars.LV=vars.Lv;
    return evaluateSimpleStatusExpression(formula, vars);
  }

  function collectSelectedSkillEffects(mode = "selected") {
    const selected=[]; const jobSkills=context.skillsByJob.get(String(state.status.jobId))||[];
    jobSkills.forEach(skill=>{const sid=String(skill["スキルID"]); const mode=String(skill["選択方式"]||""); if (mode==="AUTO"||state.selectedSkills.has(sid)) selected.push(skill)});
    if (mode === "equipment") selected.length = 0;
    if (mode === "passive") {
      for (let i = selected.length - 1; i >= 0; i--) if (selected[i]["カテゴリ"] !== "パッシブ") selected.splice(i, 1);
    }
    const rows=[]; const text=[];
    if(mode!=="equipment" && context.petGroups){
      const ids=new Set([...state.selectedSkills].map(id=>context.petAliases.get(id)||id));
      const pets=[];
      for(const choices of context.petGroups.values()){
        const pet=choices.find(row=>ids.has(String(row.スキルID)));
        if(pet)pets.push(pet);
      }
      if(pets.reduce((n,row)=>n+petCountFor(row),0)>18)text.push("未計算：ペットの合計が18匹を超えています。");
      else selected.push(...pets.filter(row=>mode!=="passive"||["ステータス重複加算","パッシブ"].includes(row.特殊効果)));
    }
    selected.forEach(skill=>{
      const pet=skill.カテゴリ==="ペットスキル";
      const effects=context.skillEffectsBySkill.get(String(skill.スキルID))||[];
      if(pet && (!effects.length || skill.検証状態==="未検証" || effects.some(e=>e.検証状態==="未検証") || !effects.some(e=>String(e.ビルド反映).toUpperCase()==="TRUE"))){
        text.push("未計算：ペット "+skill.スキル名+" "+skill.選択肢名+"（数値効果未登録・未検証）");
        return;
      }
      effects.forEach(effect=>{
        if(String(effect["ビルド反映"]??"TRUE").toUpperCase()==="FALSE")return;
        // v3.0.49: 1つのスキルIDにLv別効果が複数ある場合、選択Lvだけを反映。
        const choiceText = String(skill["選択肢名"] || "");
        const choiceMatch = choiceText.match(/Lv\s*(\d+)/i) || (pet && choiceText.match(/(\d+)匹/));
        const selectedLv = choiceMatch ? Number(choiceMatch[1]) : Number(skill["最大Lv"] || 0);
        const effectLv = Number(effect["適用Lv"] || 0);
        if (effectLv > 0 && selectedLv > 0 && effectLv !== selectedLv) return;
        if(!skillEffectConditionsPass(effect)) { if(effect["表示文"]) text.push(`条件付き：${String(effect["表示文"])}`); return; }
        const statId=String(effect["能力ID"]||""); const unit=String(effect["単位"]||"");
        // v2.9.15: 空欄/null を Number() に通すと 0 になり、計算式が実行されない不具合を修正。
        // 「値」が実際に入力されている場合だけ固定値として扱い、空欄なら数式を評価する。
        const rawValue = effect["値"];
        const hasFixedValue = rawValue !== null && rawValue !== undefined && String(rawValue).trim() !== "";
        let value = hasFixedValue ? Number(rawValue) : NaN;
        if(!Number.isFinite(value)&&effect["数式"]) {
          value=evaluateSkillFormula(effect["数式"],skill);
          // v3.0.49: 計算式の結果は原則小数点以下切り捨て。
          // ディレイ・詠唱・時間系は小数を保持する。
          const keepDecimal = String(unit).trim() === "秒" || /ディレイ|詠唱時間|時間/.test(String(statId));
          if (Number.isFinite(value) && !keepDecimal) value = Math.floor(value + 1e-9);
        }
        if(statId&&Number.isFinite(value)) rows.push({
          statId, unit, value, source: pet?'pet':'skill',
          sourceName: String(skill["スキル名"] || skill["選択肢名"] || "スキル"),
          sourceLabel: (() => {
            if(pet)return "ペット："+choiceText;
            if (String(skill["スキル名"] || "") === "シェルブレイク" && statId === "シェルブレイク率") {
              const group = String(effect["条件グループID"] || "");
              if (group === "爪装備") return "爪装備時";
              if (group === "マーシャルアーツ発動中") return "マーシャルアーツ中";
              return "基礎効果";
            }
            return `スキル：${String(skill["選択肢名"] || skill["スキル名"] || "スキル")}`;
          })(),
          conditionText: (context.skillConditionMap?.get(String(effect["条件グループID"] || "")) || []).map(row => row["表示文"]).filter(Boolean).join(" ＆ "),
          effectText: String(effect["表示文"] || "")
        }); else if(effect["表示文"]) text.push((pet?"未計算：ペット "+skill.スキル名+" ":"")+String(effect["表示文"]));
      });
    });
    selected.forEach(skill=>{if(skill.カテゴリ!=="ペットスキル" && skill["特殊効果"])text.push(`${skill["選択肢名"]||skill["スキル名"]}: ${skill["特殊効果"]}`)});
    return {selected,rows,text};
  }

  function populateDatabaseFilters() {
    const weapon = document.getElementById("databaseWeaponType");
    const attribute = document.getElementById("databaseAttribute");
    if (!weapon || !attribute) return;

    const abilitySet = new Set();
    for (const effects of context.effectsByItem.values()) {
      effects.forEach(effect => {
        const ability = String(effect?.["能力ID"] || "").trim();
        if (ability) abilitySet.add(ability);
      });
    }
    const primaryAbilities = DATABASE_PRIMARY_ABILITIES.filter(ability => abilitySet.has(ability));
    const primarySet = new Set(primaryAbilities);
    const otherAbilities = [...abilitySet].filter(ability => !primarySet.has(ability)).sort((a,b)=>a.localeCompare(b,"ja"));
    const availableSpecialTypes = DATABASE_SPECIAL_TYPES.filter(type => state.items.some(item => databaseItemHasSpecialType(item, type)));

    weapon.innerHTML = [
      `<option value="">すべて</option>`,
      availableSpecialTypes.length ? `<optgroup label="特殊な装備">${availableSpecialTypes.map(v=>`<option value="special:${escapeHtml(v)}">${escapeHtml(v)}</option>`).join("")}</optgroup>` : "",
      primaryAbilities.length ? `<optgroup label="主要な能力">${primaryAbilities.map(v=>`<option value="ability:${escapeHtml(v)}">${escapeHtml(v)}</option>`).join("")}</optgroup>` : "",
      otherAbilities.length ? `<optgroup label="その他の能力">${otherAbilities.map(v=>`<option value="ability:${escapeHtml(v)}">${escapeHtml(v)}</option>`).join("")}</optgroup>` : ""
    ].join("");

    const attributes = [...new Set(state.items.map(item => { const id=String(item["属性ID"]||""); return context.attributeMap.get(id)?.["属性名"] || id; }).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ja"));
    attribute.innerHTML = `<option value="">すべて</option>${attributes.map(v=>`<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join("")}`;
    weapon.value = state.databaseFilters.weaponType; attribute.value = state.databaseFilters.attribute;
  }

  function toggleFavorite(itemId) {
    const id = String(itemId || "");
    if (!id) return;
    if (state.favorites.has(id)) state.favorites.delete(id); else state.favorites.add(id);
    localStorage.setItem("irunadb.favorites", JSON.stringify([...state.favorites]));
    renderDatabase();
  }

  const RG_ONBOARDING_KEY = "irunadb.rg.onboardingSeen.v1";

  function markRgOnboardingSeen(){
    localStorage.setItem(RG_ONBOARDING_KEY,"1");
    const box=document.getElementById("rgOnboarding");
    const navNew=document.getElementById("rgNavNew");
    if(box) box.hidden=true;
    if(navNew) navNew.hidden=true;
  }

  function updateRgOnboarding(){
    const seen=localStorage.getItem(RG_ONBOARDING_KEY)==="1";
    const box=document.getElementById("rgOnboarding");
    const navNew=document.getElementById("rgNavNew");
    if(box) box.hidden=seen;
    if(navNew) navNew.hidden=seen;
  }

  function setView(view) {
    if(view==="relic") markRgOnboardingSeen();
    state.activeView = view;
    if(view==="lookup")window.IrunaLookup?.enter();
    document.querySelectorAll(".main-tab").forEach(tab => {
      const active = tab.dataset.view === view;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".app-view").forEach(section =>
      section.classList.toggle("is-active", section.id === `view-${view}`)
    );

    const mainTabs = document.getElementById("mainTabs");
    const mobileToggle = document.getElementById("mobileTabToggle");
    if (mainTabs && mobileToggle && window.matchMedia("(max-width: 720px)").matches) {
      mainTabs.classList.remove("is-open");
      mobileToggle.setAttribute("aria-expanded", "false");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function itemMatchesSlot(item, slot) {
    if (window.IrunaWikiData?.isCatalogOnly(item)) return false;
    if (String(item["アイテムID"] || "").startsWith("REF") && !window.IrunaWikiData?.isVerifiedReference(item)) return false;
    if (item["表示分類"] === "生産参照専用") return false;
    const candidates = [item["分類"], item["表示分類"], item["サブ分類"]]
      .map(value => String(value || "").trim())
      .filter(Boolean);
    const aliases = slot.aliases?.length ? slot.aliases : [slot.category];
    return candidates.some(value => aliases.includes(value));
  }


  function getSlotDescriptor(token) {
    const equipment = SLOT_DEFS.find(slot => slot.key === token);
    if (equipment) {
      return {
        token,
        label: equipment.label,
        category: equipment.category,
        aliases: equipment.aliases,
        icon: equipment.icon,
        get: () => state.build[equipment.key],
        set: value => { state.build[equipment.key] = value; }
      };
    }

    let match = /^crystal_(.+)_(0|1)$/.exec(token);
    if (match) {
      const [, equipmentKey, indexText] = match;
      const equipmentDef = SLOT_DEFS.find(slot => slot.key === equipmentKey);
      const index = Number(indexText);
      return {
        token,
        label: `${equipmentDef?.label || equipmentKey}・クリスタ${index + 1}`,
        category: "クリスタ",
        icon: "◇",
        get: () => state.build.crystals[equipmentKey][index],
        set: value => { state.build.crystals[equipmentKey][index] = value; }
      };
    }

    match = /^star_(.+)$/.exec(token);
    if (match) {
      const equipmentKey = match[1];
      const equipmentDef = SLOT_DEFS.find(slot => slot.key === equipmentKey);
      return {
        token,
        label: `${equipmentDef?.label || equipmentKey}・☆能力`,
        category: "☆能力",
        icon: "☆",
        get: () => state.build.stars[equipmentKey],
        set: value => { state.build.stars[equipmentKey] = value; }
      };
    }

    match = /^al_(\d+)$/.exec(token);
    if (match) {
      const index = Number(match[1]);
      return {
        token,
        label: `アルクリスタ ${index + 1}`,
        category: "アルクリスタ",
        icon: "A",
        get: () => state.build.alCrystas[index],
        set: value => { state.build.alCrystas[index] = value; }
      };
    }

    if (token === "build_relic_new") {
      return {
        token,
        label: "ビルド用レリックを追加",
        category: "レリック",
        icon: "R",
        get: () => null,
        set: value => { if (value) addBuildRelicByItemId(value); }
      };
    }
    if (token === "relic_new") {
      return {
        token,
        label: "RG配置候補へレリックを追加",
        category: "レリック",
        icon: "R",
        get: () => null,
        set: value => { if (value) addRelicByItemId(value); }
      };
    }
    return null;
  }

  function isRelicApplied(entry) {
    if (!entry || entry.enabled===false || !relicPatternForPlacement(entry).length) return false;
    const b = normalizeRelicBoardState();
    const cells = absoluteRelicCells(entry);
    if (!cells.length) return false;
    return cells.every(([x,y]) =>
      x >= 0 && x < RELIC_BOARD_SIZE &&
      y >= 0 && y < RELIC_BOARD_SIZE &&
      !b.blocked[y * RELIC_BOARD_SIZE + x]
    );
  }

  function appliedRelicPlacements() {
    return state.build.relicPlacements.filter(isRelicApplied);
  }

  function allSelectedSourceEntries() {
    const entries = [];
    const pushEntry = (id, label, kind, equipmentSlot = "") => {
      if (!id) return;
      const item = context.itemsById.get(String(id));
      entries.push({
        id: String(id),
        equipmentSlot,
        label: String(label || kind || "選択項目"),
        kind: String(kind || "アイテム"),
        name: String(item?.["名前"] || id)
      });
    };

    SLOT_DEFS.forEach(slot => {
      if (slot.key === "decoration") return;
      pushEntry(state.build[slot.key], slot.label, "装備", slot.label);
    });

    SLOT_DEFS.forEach(slot => {
      if (slot.key === "decoration") {
        pushEntry(state.build.stars[slot.key], `${slot.label}・☆能力`, "☆能力", slot.label);
        return;
      }
      const slotCount = Number(state.build.equipmentSettings[slot.key]?.slots || 0);
      (state.build.crystals[slot.key] || []).slice(0, slotCount).forEach((id, index) =>
        pushEntry(id, `${slot.label}・クリスタ${index + 1}`, "クリスタ", slot.label)
      );
      pushEntry(state.build.stars[slot.key], `${slot.label}・☆能力`, "☆能力", slot.label);
    });

    state.build.alCrystas.forEach((id, index) =>
      pushEntry(id, `アルクリスタ${index + 1}`, "アルクリスタ")
    );
    (state.build.buildRelics || []).forEach((itemId, index) =>
      pushEntry(itemId, `レリック${index + 1}`, "レリック")
    );
    // Same-name ☆能力: each repeated level steps down to the next available lower level.
    // At Lv1 the effects (including penalties) continue to stack. Never rewrite saved selections.
    const starIndex = new Map();
    for (const item of context.itemsById.values()) {
      if (item["分類"] !== "☆能力") continue;
      const match = /^(.+?)\s*Lv\s*([1-5])$/i.exec(String(item["名前"] || "").normalize("NFKC").trim());
      if (!match) continue;
      const key = match[1].replace(/\s+/g, "");
      if (!starIndex.has(key)) starIndex.set(key, new Map());
      starIndex.get(key).set(Number(match[2]), item);
    }
    const groups = new Map();
    entries.forEach((entry, index) => {
      if (entry.kind !== "☆能力") return;
      const match = /^(.+?)\s*Lv\s*([1-5])$/i.exec(entry.name.normalize("NFKC").trim());
      if (!match) return;
      const key = match[1].replace(/\s+/g, "");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ index, level: Number(match[2]) });
    });
    for (const [key, group] of groups) {
      group.sort((a,b) => b.level-a.level || a.index-b.index);
      let previous = 6;
      for (const row of group) {
        const effective = Math.max(1, Math.min(row.level, previous-1));
        previous = effective;
        if (effective === row.level) continue;
        const item = starIndex.get(key)?.get(effective);
        if (!item) { console.warn("☆能力の低下後Lvが未登録:", key, effective); continue; }
        const entry = entries[row.index];
        entry.originalId = entry.id;
        entry.id = String(item["アイテムID"]);
        entry.name = String(item["名前"]);
        entry.label += `（実効Lv${effective}）`;
      }
    }
    return entries;
  }

  function allSelectedIds() {
    return allSelectedSourceEntries().map(entry => entry.originalId || entry.id);
  }

  function renderMiniSlot(token, label, disabled = false) {
    const descriptor = getSlotDescriptor(token);
    const id = descriptor?.get();
    const item = id ? context.itemsById.get(String(id)) : null;
    return `<button class="mini-slot ${item ? "is-selected" : ""} ${disabled ? "is-disabled" : ""}"
      type="button" data-slot-pick="${token}" ${disabled ? "disabled" : ""}>
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(disabled ? "スロットなし" : (item?.["名前"] || "未選択"))}</strong>
    </button>`;
  }

  function renderEquipmentOptions() {
    equipmentOptions.innerHTML = SLOT_DEFS.map(slot => {
      if (slot.key === "decoration") {
        return `
          <section class="equipment-option-group decoration-star-only">
            <h3>${escapeHtml(slot.label)}</h3>
            <div class="equipment-option-content">
              <p class="decoration-note">装飾は装備・クリスタを選択せず、☆能力のみ設定します。</p>
              <div class="equipment-option-slots star-only-slot">
                ${renderMiniSlot(`star_${slot.key}`, "☆能力")}
              </div>
            </div>
          </section>
        `;
      }
      const setting = state.build.equipmentSettings[slot.key];
      const slotCount = Number(setting?.slots || 0);
      return `
        <section class="equipment-option-group">
          <h3>${escapeHtml(slot.label)}</h3>
          <div class="equipment-option-content">
            <div class="equipment-tuning-row equipment-tuning-row-slots-only">
              <label>
                <span>スロット</span>
                <select data-slot-count-key="${slot.key}">
                  ${[0, 1, 2].map(value =>
                    `<option value="${value}" ${slotCount === value ? "selected" : ""}>${value}</option>`
                  ).join("")}
                </select>
              </label>
              ${slot.key === "special" ? `<span class="fixed-refinement-note is-none">精錬なし</span>` : `<span class="fixed-refinement-note">精錬 +9 固定</span>`}
            </div>
            <div class="equipment-option-slots">
              ${renderMiniSlot(`crystal_${slot.key}_0`, "クリスタ1", slotCount < 1)}
              ${renderMiniSlot(`crystal_${slot.key}_1`, "クリスタ2", slotCount < 2)}
              ${renderMiniSlot(`star_${slot.key}`, "☆能力")}
            </div>
          </div>
        </section>
      `;
    }).join("");

    alSlots.innerHTML = state.build.alCrystas
      .map((_, index) => renderMiniSlot(`al_${index}`, `${index + 1}`))
      .join("");

    alCount.textContent = `${state.build.alCrystas.filter(Boolean).length} / 5`;

    document.querySelectorAll("#equipmentOptions [data-slot-pick]:not(:disabled), #alSlots [data-slot-pick]")
      .forEach(button => button.addEventListener("click", () => {
        const token = button.dataset.slotPick;
        const descriptor = getSlotDescriptor(token);
        const itemId = descriptor?.get();
        const item = itemId ? context.itemsById.get(String(itemId)) : null;
        if (item) {
          modal.open(item, context, { changeLabel: "この枠を変更", onChange: () => openPicker(token) });
        } else {
          openPicker(token);
        }
      }));

    equipmentOptions.querySelectorAll("[data-slot-count-key]").forEach(select => {
      select.addEventListener("change", event => {
        const key = event.target.dataset.slotCountKey;
        const count = Number(event.target.value);
        state.build.equipmentSettings[key].slots = count;
        state.build.equipmentSettings[key].refinement = key === "special" ? 0 : 9;
        for (let index = count; index < 2; index += 1) {
          state.build.crystals[key][index] = null;
        }
        syncUrl(false);
        renderBuild();
      });
    });

    renderRelicBoard();
  }



  function formatFormulaText(value) {
    const source = String(value ?? "").trim();
    if (!source) return "";

    let text = source
      .replace(/If \[([A-Za-z]+)\s*>\s*(\d+)\] then\s*/gi, "$1が$2より大きい場合、")
      .replace(/If \[([A-Za-z]+)\s*<\s*(\d+)\] then\s*/gi, "$1が$2未満の場合、")
      .replace(/When equip \[([^\]]+)\] then\s*/gi, "「$1」を装備している場合、")
      .replace(/If \[Mage\] then\s*/gi, "魔法職の場合、")
      .replace(/If \[Sniper\] then\s*/gi, "スナイパーの場合、")
      .replace(/If \[Enchanter\] then\s*/gi, "エンチャンターの場合、")
      .replace(/\[Mage\]/gi, "魔法職の場合")
      .replace(/\[Sniper\]/gi, "スナイパーの場合")
      .replace(/\[Enchanter\]/gi, "エンチャンターの場合")
      .replace(/\[Unknown\]/gi, "特定条件時");

    const blocks = [...text.matchAll(/\[([^\]]+)\]/g)].map(match => match[1].trim());
    if (!blocks.length) return text;

    const variables = new Map();
    const descriptions = [];
    const normalizeExpression = expression => String(expression)
      .replace(/\bLv\b/g, "レベル")
      .replace(/\s*[·*]\s*/g, "×")
      .replace(/\s*\/\s*/g, "÷")
      .replace(/\s*\+\s*/g, "＋")
      .replace(/\s*-\s*/g, "－");

    blocks.forEach(block => {
      const assignment = block.match(/^([XY])\s*=\s*(.+)$/i);
      if (assignment) {
        const variable = assignment[1].toUpperCase();
        let expression = normalizeExpression(assignment[2]);
        variables.forEach((saved, key) => {
          expression = expression.replace(new RegExp(`\\b${key}\\b`, "g"), `（${saved}）`);
        });
        variables.set(variable, expression);
        return;
      }

      const increase = block.match(/^(.+?)\s+up by\s+(.+)$/i);
      if (increase) {
        const target = increase[1].trim() || "能力";
        let amount = normalizeExpression(increase[2]);
        variables.forEach((saved, key) => {
          amount = amount.replace(new RegExp(`\\b${key}\\b`, "g"), `（${saved}）`);
        });
        descriptions.push(`${target}が${amount}に応じて増加`);
        return;
      }

      descriptions.push(normalizeExpression(block));
    });

    let replaced = text.replace(/(?:\[[^\]]+\]\s*)+/g, () => descriptions.length ? descriptions.join("、") : "");
    return replaced.replace(/\s+/g, " ").trim();
  }

  function isFormulaEffect(effect) {
    const effectType = String(effect?.["効果種類"] || "").trim();
    const formula = String(effect?.["数式"] || "").trim();
    return effectType === "数式" || formula !== "";
  }

  function effectDisplayText(effect) {
    const stat = context.statMap.get(String(effect["能力ID"]));
    const statName = stat?.["表示名"] || effect["能力ID"] || "効果";
    const value = effect["値"];
    const unit = effect["単位"] || "";
    const display = String(effect["表示文"] || "").trim();
    const hasNumericDisplay = /[-+]?\d/.test(display);
    if (display && (hasNumericDisplay || isBlank(value))) return formatFormulaText(display);
    if (!isBlank(value)) {
      const number = Number(value);
      const prefix = Number.isFinite(number) && number > 0 ? "+" : "";
      return `${statName}${prefix}${value}${unit}`;
    }
    if (effect["数式"]) return `${formatFormulaText(display || statName)}（${formatFormulaText(effect["数式"])}）`;
    return formatFormulaText(display || statName);
  }

  function conditionDisplayText(groupId) {
    if (isBlank(groupId)) return "";
    return (context.conditionMap.get(String(groupId)) || [])
      .map(condition => condition["表示文"] || `${condition["条件項目"]}${condition["演算子"]}${condition["比較値"]}`)
      .filter(Boolean).join(" ＆ ");
  }

  function fullEffectSummary(item, options = {}) {
    if (!item) return "";
    const { includeConditions = true, separator = " / " } = options;
    return (context.effectsByItem.get(String(item["アイテムID"])) || [])
      .filter(effect => !isFormulaEffect(effect))
      .map(effect => {
        const text = effectDisplayText(effect);
        const condition = includeConditions ? conditionDisplayText(effect["条件グループID"]) : "";
        return condition ? `${condition}：${text}` : text;
      })
      .filter(Boolean).join(separator);
  }

  const RELIC_BOARD_WIDTH = 5;
  const RELIC_BOARD_HEIGHT = 3;

  function relicPatternField(row, aliases) {
    for (const key of aliases) {
      if (row?.[key] !== undefined && row?.[key] !== null && String(row[key]).trim() !== "") return row[key];
    }
    // GAS / JSON生成時に見出しへ余分な空白が混じっても拾えるようにする。
    const normalizedAliases = new Set(aliases.map(key => String(key).normalize("NFKC").trim().toLowerCase()));
    for (const [key, value] of Object.entries(row || {})) {
      const normalizedKey = String(key).normalize("NFKC").trim().toLowerCase();
      if (normalizedAliases.has(normalizedKey) && value !== undefined && value !== null && String(value).trim() !== "") return value;
    }
    return "";
  }

  function parseRelicPattern(row) {
    // RELIC_PATTERN_MASTER 正式列「座標JSON」を最優先で読む。
    const raw = relicPatternField(row, [
      "座標JSON", "座標Json", "座標json", "配置", "形状", "座標", "パターン",
      "cells", "pattern", "座標データ"
    ]);
    if (Array.isArray(raw)) return normalizeRelicCells(raw);
    if (!String(raw).trim()) return [];
    try {
      return normalizeRelicCells(JSON.parse(String(raw)));
    } catch (_) {
      const matches = [...String(raw).matchAll(/(-?\d+)\s*,\s*(-?\d+)/g)];
      return normalizeRelicCells(matches.map(match => [Number(match[1]), Number(match[2])]));
    }
  }

  function normalizeRelicCells(cells) {
    const valid = (cells || [])
      .map(cell => Array.isArray(cell) ? [Number(cell[0]), Number(cell[1])] : [Number(cell.x), Number(cell.y)])
      .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
    if (!valid.length) return [];
    const minX = Math.min(...valid.map(([x]) => x));
    const minY = Math.min(...valid.map(([, y]) => y));
    return valid.map(([x, y]) => [x - minX, y - minY]);
  }

  function relicPatternChoices(itemId) {
    const id=String(itemId);
    const direct=context.relicPatternChoicesByItemId.get(id);
    if(direct?.length) return direct;
    const item=context.itemsById.get(id);
    const key=normalizeSearchText(item?.["名前"]||"");
    const byName=context.relicPatternChoicesByName.get(key);
    if(byName?.length) return byName;
    const local=context.relicPatternLocalByItemId.get(id);
    if(local?.length) return [local];
    const shared=context.relicPatternSharedChoicesByName.get(key);
    if(shared?.length) return shared;
    const one=context.relicPatternSharedByName.get(key);
    return one?.length?[one]:[];
  }

  function relicPatternForItem(itemId, patternIndex=0) {
    const choices=relicPatternChoices(itemId);
    if(!choices.length) return [];
    const i=Math.max(0,Math.min(choices.length-1,Number(patternIndex)||0));
    return choices[i]||choices[0]||[];
  }

  function relicPatternForPlacement(placement){
    return relicPatternForItem(placement?.itemId, placement?.patternIndex||0);
  }

  function loadLocalRelicPatterns(){
    context.relicPatternLocalByItemId.clear();
    try{
      const saved=JSON.parse(localStorage.getItem(RELIC_CUSTOM_PATTERN_KEY)||"{}");
      Object.entries(saved||{}).forEach(([id,cells])=>{
        const shape=normalizeRelicCells(cells);
        if(shape.length) context.relicPatternLocalByItemId.set(String(id),shape);
      });
    }catch(error){ console.warn("ローカルレリック形状の読込に失敗",error); }
  }

  function saveLocalRelicPattern(itemId,cells){
    const id=String(itemId||"");
    const shape=normalizeRelicCells(cells);
    if(!id||!shape.length) return false;
    let saved={};
    try{ saved=JSON.parse(localStorage.getItem(RELIC_CUSTOM_PATTERN_KEY)||"{}")||{}; }catch(_){}
    saved[id]=shape;
    localStorage.setItem(RELIC_CUSTOM_PATTERN_KEY,JSON.stringify(saved));
    context.relicPatternLocalByItemId.set(id,shape);
    return true;
  }

  function relicPatternSource(itemId){
    const id=String(itemId||"");
    if(context.relicPatternByItemId.has(id)) return "DB";
    const item=context.itemsById.get(id);
    const key=normalizeSearchText(item?.["名前"]||"");
    if(context.relicPatternByName.has(key)) return "DB";
    if(context.relicPatternLocalByItemId.has(id)) return "この端末";
    if(context.relicPatternSharedByName.has(key)) return "共有プリセット";
    return "未登録";
  }

  async function loadSharedRelicPatternFallback() {
    const url = "https://script.google.com/macros/s/AKfycbzoXspTqabwPDNKLBjkZvT7pGuw2gjEaNQJzWmyGSHRMCsFCZGzNlbG0pme6_2ysleA/exec";
    try {
      const response = await fetch(url + "?t=" + Date.now(), { cache:"no-store" });
      if (!response.ok) return;
      const data = await response.json();
      const rows = Array.isArray(data?.presets) ? data.presets : [];
      rows.forEach(row => {
        const name = normalizeSearchText(row?.name || "");
        const shape = Array.isArray(row?.shape)
          ? normalizeRelicCells(row.shape.map(([x,y]) => [Number(x),Number(y)]))
          : [];
        if (name && shape.length) {
          if (!context.relicPatternSharedByName.has(name)) context.relicPatternSharedByName.set(name, shape);
          if (!context.relicPatternSharedChoicesByName.has(name)) context.relicPatternSharedChoicesByName.set(name, []);
          const list=context.relicPatternSharedChoicesByName.get(name);
          const sig=shape.map(([x,y])=>`${x},${y}`).sort().join(";");
          if(!list.some(c=>c.map(([x,y])=>`${x},${y}`).sort().join(";")===sig)) list.push(shape);
        }
      });
      if (rows.length) renderBuild();
    } catch (error) {
      console.warn("レリック共通プリセットの形状補完を取得できませんでした", error);
    }
  }

  function rotateCells(cells, rotation) {
    let result = normalizeRelicCells(cells);
    const turns = ((Number(rotation) || 0) % 4 + 4) % 4;
    for (let i = 0; i < turns; i += 1) {
      result = normalizeRelicCells(result.map(([x, y]) => [-y, x]));
    }
    return result;
  }

  function absoluteRelicCells(placement, overrideRotation = placement.rotation) {
    return rotateCells(relicPatternForPlacement(placement), overrideRotation)
      .map(([x, y]) => [x + placement.x, y + placement.y]);
  }

  function canPlaceRelic(candidate, ignoreUid = null) {
    const cells = absoluteRelicCells(candidate);
    if (!cells.length) return false;
    if (cells.some(([x, y]) => x < 0 || x >= RELIC_BOARD_WIDTH || y < 0 || y >= RELIC_BOARD_HEIGHT)) {
      return false;
    }
    const board=normalizeRelicBoardState();
    if(cells.some(([x,y])=>board.blocked[y*RELIC_BOARD_WIDTH+x])) return false;
    const occupied = new Set();
    state.build.relicPlacements.forEach(entry => {
      if (entry.uid === ignoreUid || entry.enabled===false) return;
      absoluteRelicCells(entry).forEach(([x, y]) => occupied.add(`${x},${y}`));
    });
    return cells.every(([x, y]) => !occupied.has(`${x},${y}`));
  }

  function relicPlacementCheck(candidate, ignoreUid=null){
    const cells=absoluteRelicCells(candidate);
    if(!cells.length) return {valid:false,reason:"形状未登録"};
    if(cells.some(([x,y])=>x<0||x>=RELIC_BOARD_WIDTH||y<0||y>=RELIC_BOARD_HEIGHT)){
      return {valid:false,reason:"盤面外"};
    }
    const board=normalizeRelicBoardState();
    if(cells.some(([x,y])=>board.blocked[y*RELIC_BOARD_WIDTH+x])){
      return {valid:false,reason:"使用不可マス"};
    }
    const occupied=new Set();
    state.build.relicPlacements.forEach(entry=>{
      if(entry.uid===ignoreUid || entry.enabled===false) return;
      absoluteRelicCells(entry).forEach(([x,y])=>{
        if(x>=0&&x<RELIC_BOARD_WIDTH&&y>=0&&y<RELIC_BOARD_HEIGHT) occupied.add(`${x},${y}`);
      });
    });
    if(cells.some(([x,y])=>occupied.has(`${x},${y}`))){
      return {valid:false,reason:"他レリックと重複"};
    }
    return {valid:true,reason:"配置可能"};
  }

  function findRelicPosition(itemId) {
    for (let rotation = 0; rotation < 4; rotation += 1) {
      for (let y = 0; y < RELIC_BOARD_HEIGHT; y += 1) {
        for (let x = 0; x < RELIC_BOARD_WIDTH; x += 1) {
          const candidate = { itemId: String(itemId), x, y, rotation };
          if (canPlaceRelic(candidate)) return candidate;
        }
      }
    }
    return null;
  }

  function addRelicByItemId(itemId) {
    const item = context.itemsById.get(String(itemId));
    if (state.build.relicPlacements.length >= 15) {
      relicMessage.textContent = "レリックは最大15個まで選択できます。";
      return;
    }
    const placement = {
      uid: `r${Date.now()}${Math.random().toString(36).slice(2, 7)}`,
      itemId: String(itemId),
      x: -20,
      y: -20,
      rotation: 0,
      color: "",
      enabled: true,
      patternIndex: 0
    };
    state.build.relicPlacements.push(placement);
    relicV3Candidates=[]; relicV3CandidateIndex=0;
    state.selectedRelicUid = placement.uid;
    relicMessage.textContent = `${item?.["名前"] || "レリック"}を追加しました。7×7盤面タブで自動配置できます。`;
    syncUrl(false);
    renderBuild();
  }

  function rotateSelectedRelic() {
    const placement = state.build.relicPlacements.find(entry => entry.uid === state.selectedRelicUid);
    if (!placement) {
      relicMessage.textContent="回転するレリックが選択されていません。盤面上の配置済みレリックをタップするか、右側の「手動配置」を押してください。";
      return;
    }
    const nextRotation = (placement.rotation + 1) % 4;
    const candidate = { ...placement, rotation: nextRotation };
    const isUnplaced=Number(placement.x)<0 || Number(placement.y)<0;
    if (!isUnplaced && !canPlaceRelic(candidate, placement.uid)) {
      relicMessage.textContent = "その位置では回転できません。盤面外または別のレリックと重なります。";
      return;
    }
    placement.rotation = nextRotation;
    relicManualPreviewIndex=null;
    relicMessage.textContent = "90°回転しました。反転は行いません。";
    syncUrl(false);
    renderBuild();
  }

  function removeSelectedRelic() {
    const index = state.build.relicPlacements.findIndex(entry => entry.uid === state.selectedRelicUid);
    if (index < 0) return;
    const [removed] = state.build.relicPlacements.splice(index, 1);
    const item = context.itemsById.get(String(removed.itemId));
    state.selectedRelicUid = null;
    relicV3Candidates=[]; relicV3CandidateIndex=0;
    relicMessage.textContent = `${item?.["名前"] || "レリック"}を削除しました。`;
    syncUrl(false);
    renderBuild();
  }

  const RELIC_BOARD_SIZE = 7;
  const RELIC_BOARD_PRESETS = {
    physical:{
      cells:{
        "0,0":"red","1,1":"red","2,2":"red","2,6":"yellow",
        "3,3":"red","3,4":"white","3,5":"yellow",
        "4,3":"white","4,4":"yellow","4,5":"white",
        "5,3":"yellow","5,4":"white","5,5":"red",
        "6,2":"yellow","6,6":"red"
      }
    },
    magic:{
      cells:{
        "0,4":"green","0,5":"green","0,6":"blue",
        "1,4":"green","1,6":"green",
        "2,3":"black","2,4":"blue","2,5":"green","2,6":"green",
        "3,2":"black","3,3":"blue","3,4":"black",
        "4,2":"green","4,3":"black","5,1":"blue","6,0":"blue"
      }
    },
    none:{cells:{}}
  };
  const RELIC_BONUS_STYLE = {
    red:["赤","#fee2e2","#dc2626"],yellow:["黄","#fef3c7","#a16207"],white:["白","#fff","#475569"],
    blue:["青","#dbeafe","#1d4ed8"],green:["緑","#dcfce7","#15803d"],black:["黒","#1f2937","#fff"]
  };
  let relicV3Candidates=[];
  let relicV3CandidateIndex=0;
  let relicV3BoardOpen=true;
  let relicCandidateQuery="";
  let relicCandidateTagValue="";
  const RELIC_CUSTOM_PATTERN_KEY="irunadb.relic.customPatterns.v1";
  const RELIC_ADMIN_KEY_STORAGE="relic-glass-admin-key";
  const RELIC_PRESET_API_URL="https://script.google.com/macros/s/AKfycbzoXspTqabwPDNKLBjkZvT7pGuw2gjEaNQJzWmyGSHRMCsFCZGzNlbG0pme6_2ysleA/exec";
  const RELIC_IS_ADMIN=new URLSearchParams(location.search).get("admin")==="1";
  const RELIC_COLORS=["red","yellow","white","blue","green","black"];
  const RELIC_COLOR_LABEL={red:"赤",yellow:"黄",white:"白",blue:"青",green:"緑",black:"黒"};
  let relicCustomEditor=Array(49).fill(false);
  let relicManualPlacementMode=false;
  let relicManualPreviewIndex=null;
  let relicManualDraftRotation=null;
  let relicManualDraftCandidate=null;
  let relicManualPreviewFrozen=false;
  let relicBlockEditModeEnabled=false;

  function normalizeRelicBoardState(){
    const b=state.build.relicBoard || {};
    const blocked=Array.isArray(b.blocked)&&b.blocked.length===49 ? b.blocked.map(Boolean) : Array(49).fill(false);
    state.build.relicBoard={
      mode:["physical","magic"].includes(b.mode)?b.mode:"none",
      red:Number(b.red)||0,yellow:Number(b.yellow)||0,white:Number(b.white)||0,
      blue:Number(b.blue)||0,green:Number(b.green)||0,black:Number(b.black)||0,
      blocked
    };
    return state.build.relicBoard;
  }

  function migrateLegacyRelicBlockedCellsV3016(){
    const key="irunadb.relic.blockedMigration.v3.0.26";
    if(localStorage.getItem(key)) return;
    const b=normalizeRelicBoardState();
    if(b.blocked.some(Boolean)) b.blocked=Array(49).fill(false);
    try{localStorage.setItem(key,"1");}catch(_){}
  }

  function relicPlacementOccupiedSet(){
    const set=new Set();
    state.build.relicPlacements.forEach(pl=>absoluteRelicCells(pl).forEach(([x,y])=>{
      if(x>=0&&x<7&&y>=0&&y<7) set.add(`${y},${x}`);
    }));
    return set;
  }

  function updateRelicBoardAutoCounts(){
    const b=normalizeRelicBoardState();
    const counts={red:0,yellow:0,white:0,blue:0,green:0,black:0};
    if(b.mode!=="none"){
      const preset=RELIC_BOARD_PRESETS[b.mode]||RELIC_BOARD_PRESETS.none;
      appliedRelicPlacements().forEach(pl=>{
        const color=RELIC_COLORS.includes(String(pl.color||"")) ? String(pl.color) : "";
        if(!color) return;
        absoluteRelicCells(pl).forEach(([x,y])=>{
          const bonusColor=preset.cells[`${y},${x}`];
          if(bonusColor && bonusColor===color) counts[bonusColor]+=1;
        });
      });
    }
    Object.assign(b,counts);
    return counts;
  }

  const RELIC_BOARD_MAX = { red:6, yellow:5, white:4, blue:5, green:7, black:4 };

  function clampBuildRelicBoardCount(key,value){
    return Math.min(RELIC_BOARD_MAX[key] || 0, Math.max(0, Math.floor(Number(value || 0))));
  }

  function normalizeBuildRelicBoardBonus(){
    const b=state.build.relicBoardBonus || {};
    const normalized={
      mode:["physical","magic"].includes(String(b.mode||""))?String(b.mode):"none",
      red:clampBuildRelicBoardCount("red",b.red),
      yellow:clampBuildRelicBoardCount("yellow",b.yellow),
      white:clampBuildRelicBoardCount("white",b.white),
      blue:clampBuildRelicBoardCount("blue",b.blue),
      green:clampBuildRelicBoardCount("green",b.green),
      black:clampBuildRelicBoardCount("black",b.black)
    };
    state.build.relicBoardBonus=normalized;
    return normalized;
  }

  function collectRelicBoardBonuses(){
    const b=normalizeBuildRelicBoardBonus();
    const rows=[];
    const push=(statId,unit,value,label)=>{ if(value) rows.push({statId,unit,value,label,effectText:`${label} / レリック盤面`}); };
    if(b.mode==="physical"){
      push("ATK","",b.red*20,`赤 ${b.red}マス`);
      push("ASPD","%",b.yellow*2,`黄 ${b.yellow}マス`);
      push("VIT","",b.white,`白 ${b.white}マス`);
    }else if(b.mode==="magic"){
      push("MATK","",b.blue*20,`青 ${b.blue}マス`);
      push("詠唱時間","%",b.green*-2,`緑 ${b.green}マス`);
      push("INT","",b.black,`黒 ${b.black}マス`);
    }
    return {mode:b.mode,rows};
  }

  function relicV3BonusAt(index){
    const b=normalizeRelicBoardState();
    const preset=RELIC_BOARD_PRESETS[b.mode]||RELIC_BOARD_PRESETS.none;
    const r=Math.floor(index/7),c=index%7;
    return preset.cells[`${r},${c}`]||"";
  }

  function placementAtBoardIndex(index){
    const x=index%7,y=Math.floor(index/7);
    return state.build.relicPlacements.find(pl=>absoluteRelicCells(pl).some(([cx,cy])=>cx===x&&cy===y))||null;
  }

  function relicManualAnchorCell(placement, rotationOverride=null){
    const rotation=rotationOverride===null
      ? (relicManualDraftRotation===null ? Number(placement?.rotation)||0 : relicManualDraftRotation)
      : Number(rotationOverride)||0;
    const cells=rotateCells(relicPatternForPlacement(placement),rotation);
    if(!cells.length) return [0,0];

    // ピース内の「中心に最も近い実マス」を支点にする。
    // これにより◎がピース外へ出ることはない。
    const cx=cells.reduce((s,[x])=>s+x,0)/cells.length;
    const cy=cells.reduce((s,[,y])=>s+y,0)/cells.length;
    return cells.slice().sort((a,b)=>{
      const da=(a[0]-cx)**2+(a[1]-cy)**2;
      const db=(b[0]-cx)**2+(b[1]-cy)**2;
      return da-db || a[1]-b[1] || a[0]-b[0];
    })[0];
  }

  function relicManualCandidateAt(index, placement=null, rotationOverride=null){
    const pl=placement || state.build.relicPlacements.find(entry=>entry.uid===state.selectedRelicUid);
    if(!pl || pl.enabled===false) return null;

    const shape=relicPatternForPlacement(pl);
    if(!shape.length) return {
      candidate:null, valid:false, reason:"形状未登録", cells:[], anchor:[index%7,Math.floor(index/7)]
    };

    const rotation=rotationOverride===null
      ? (relicManualDraftRotation===null ? Number(pl.rotation)||0 : relicManualDraftRotation)
      : Number(rotationOverride)||0;

    const boardX=index%7;
    const boardY=Math.floor(index/7);
    const [anchorX,anchorY]=relicManualAnchorCell(pl,rotation);

    // カーソル/タップ位置を「ピース内の支点マス」に一致させる。
    const candidate={
      ...pl,
      x:boardX-anchorX,
      y:boardY-anchorY,
      rotation
    };

    const cells=absoluteRelicCells(candidate);
    const board=normalizeRelicBoardState();

    // 配置条件はこの3つだけ。
    // 1) 全マスが7x7内
    // 2) 使用不可マスに重ならない
    // 3) 他レリックに重ならない
    if(cells.some(([x,y])=>x<0||x>=7||y<0||y>=7)){
      return {candidate,valid:false,reason:"盤面外",cells,anchor:[boardX,boardY]};
    }

    if(cells.some(([x,y])=>board.blocked[y*7+x])){
      return {candidate,valid:false,reason:"使用不可マス",cells,anchor:[boardX,boardY]};
    }

    const occupied=new Set();
    state.build.relicPlacements.forEach(entry=>{
      if(entry.uid===pl.uid || entry.enabled===false) return;
      absoluteRelicCells(entry).forEach(([x,y])=>{
        if(x>=0&&x<7&&y>=0&&y<7) occupied.add(`${x},${y}`);
      });
    });

    if(cells.some(([x,y])=>occupied.has(`${x},${y}`))){
      return {candidate,valid:false,reason:"他レリックと重複",cells,anchor:[boardX,boardY]};
    }

    return {candidate,valid:true,reason:"配置可能",cells,anchor:[boardX,boardY]};
  }

  function selectedRelicActualAnchorIndex(){
    const pl=state.build.relicPlacements.find(entry=>entry.uid===state.selectedRelicUid);
    if(!pl || Number(pl.x)<0 || Number(pl.y)<0) return -1;
    const [ax,ay]=relicManualAnchorCell(pl,Number(pl.rotation)||0);
    const x=Number(pl.x)+ax;
    const y=Number(pl.y)+ay;
    return x>=0&&x<7&&y>=0&&y<7 ? y*7+x : -1;
  }

  function setManualDraftAt(index,pl=null){
    const placement=pl || state.build.relicPlacements.find(entry=>entry.uid===state.selectedRelicUid);
    relicManualPreviewIndex=index;
    relicManualDraftCandidate=relicManualCandidateAt(index,placement,relicManualDraftRotation);
    return relicManualDraftCandidate;
  }

  function beginManualDraft(pl, freezeAtCurrent=false){
    if(!pl) return;
    relicManualPlacementMode=true;
    relicBlockEditModeEnabled=false;
    relicManualDraftRotation=Number(pl.rotation)||0;
    const actual=selectedRelicActualAnchorIndex();
    relicManualPreviewIndex=actual>=0?actual:null;
    relicManualDraftCandidate=actual>=0?relicManualCandidateAt(actual,pl,relicManualDraftRotation):null;
    relicManualPreviewFrozen=Boolean(freezeAtCurrent && actual>=0);
    updateManualPlacementUi();
  }

  function confirmManualPlacement(){
    const pl=state.build.relicPlacements.find(entry=>entry.uid===state.selectedRelicUid);
    if(!pl){ relicMessage.textContent="変更するレリックを選択してください。"; return false; }
    if(!relicManualDraftCandidate){ relicMessage.textContent="盤面をタップして配置位置を選んでください。"; return false; }
    if(!relicManualDraftCandidate.valid){
      relicMessage.textContent=`変更できません：${relicManualDraftCandidate.reason||"配置不可"}。赤いプレビューを確認してください。`;
      return false;
    }
    const candidate=relicManualDraftCandidate.candidate;
    pl.x=candidate.x;pl.y=candidate.y;pl.rotation=candidate.rotation;
    relicV3Candidates=[];relicV3CandidateIndex=0;
    updateRelicBoardAutoCounts();syncUrl(false);
    const item=context.itemsById.get(String(pl.itemId));
    relicMessage.textContent=`${item?.["名前"]||"レリック"}の位置・向きを変更しました。`;
    relicManualDraftRotation=Number(pl.rotation)||0;
    relicManualPreviewIndex=null;
    relicManualDraftCandidate=null;
    relicManualPreviewFrozen=false;
    relicManualPlacementMode=false;
    renderBuild();
    return true;
  }

  function cancelManualDraft(){
    const pl=state.build.relicPlacements.find(entry=>entry.uid===state.selectedRelicUid);
    relicManualDraftRotation=pl?Number(pl.rotation)||0:null;
    relicManualPreviewIndex=null;
    relicManualDraftCandidate=null;
    relicManualPreviewFrozen=false;
    relicMessage.textContent="変更プレビューを取り消しました。";
    updateManualPlacementUi();renderRelicV3Board();
  }

  function deselectManualRelic(){
    state.selectedRelicUid=null;
    relicManualPlacementMode=false;
    relicManualPreviewIndex=null;
    relicManualDraftRotation=null;
    relicManualDraftCandidate=null;
    relicManualPreviewFrozen=false;
    updateManualPlacementUi();renderRelicV3Board();
    relicMessage.textContent="レリックの選択を解除しました。";
  }

  function updateManualPlacementUi(){
    if(relicManualMode){
      relicManualMode.textContent=relicManualPlacementMode?"手動配置 ON":"手動配置 OFF";
      relicManualMode.classList.toggle("is-active",relicManualPlacementMode);
    }
    if(relicBlockEditMode){
      relicBlockEditMode.textContent=relicBlockEditModeEnabled?"使用不可マス編集 ON":"使用不可マス編集 OFF";
      relicBlockEditMode.classList.toggle("is-active",relicBlockEditModeEnabled);
    }
    if(relicManualConfirm) relicManualConfirm.disabled=!relicManualPlacementMode || !relicManualDraftCandidate?.valid;
    if(relicManualCancel) relicManualCancel.disabled=!relicManualPlacementMode || !relicManualDraftCandidate;
    if(relicManualDeselect) relicManualDeselect.disabled=!state.selectedRelicUid;
    if(relicManualHint){
      relicManualHint.textContent=relicManualPlacementMode
        ?(relicManualPreviewFrozen
          ?"位置を一時固定中：同じマスをもう一度クリックすると固定解除してカーソル追従に戻ります。別マスクリックで位置変更、90°回転 → 「変更確定」。"
          :"手動配置ON：◎はピース内の中心支点。PCはカーソルに追従し、1回クリックするとその位置に一時固定します。")
        : relicBlockEditModeEnabled
          ?"使用不可マス編集ON：盤面をタップすると使用不可マスを切り替えます。"
          :"手動配置OFF：配置済みレリックをタップすると選択できます。";
    }
  }

  function renderRelicV3Board(){
    if(!relicV3Board) return;
    migrateLegacyRelicBlockedCellsV3016();
    const b=normalizeRelicBoardState();
    if(!relicV3Board.children.length){
      relicV3Board.innerHTML=Array.from({length:49},(_,i)=>`<button type="button" class="relic-v3-cell" data-index="${i}"></button>`).join("");
      relicV3Board.querySelectorAll("[data-index]").forEach(cell=>{
        cell.addEventListener("pointerenter",event=>{
          if(!relicManualPlacementMode || relicManualPreviewFrozen || event.pointerType==="touch") return;
          const i=Number(cell.dataset.index);
          const preview=setManualDraftAt(i);
          updateManualPlacementUi();
          renderRelicV3Board();
          relicMessage.textContent=preview?.valid
            ?"配置可能です。7×7内・使用不可マスなし・他レリック重複なしなら必ず確定できます。必要なら90°回転 → 「変更確定」。"
            :`配置不可：${preview?.reason||"不明"}`;
        });
        cell.addEventListener("click",()=>{
          const i=Number(cell.dataset.index);
          if(relicManualPlacementMode){
            const occupiedHit=placementAtBoardIndex(i);

            // スマホ/PC共通：
            // 編集中でも、別の配置済みレリックをタップしたらそのレリックへ編集対象を切り替える。
            if(occupiedHit && occupiedHit.uid!==state.selectedRelicUid){
              state.selectedRelicUid=occupiedHit.uid;
              beginManualDraft(occupiedHit,true);
              const item=context.itemsById.get(String(occupiedHit.itemId));
              relicMessage.textContent=`${item?.["名前"]||"レリック"}へ編集対象を切り替えました。現在位置から移動・90°回転・変更確定できます。`;
              renderRelicV3Board();
              return;
            }

            // 選択中レリック自身を再タップした場合も、そのレリックの現在位置を編集状態として維持。
            // スマホではカーソル追従が無いので、再タップで編集対象を確実に掴める。
            if(occupiedHit && occupiedHit.uid===state.selectedRelicUid && !relicManualPreviewFrozen){
              beginManualDraft(occupiedHit,true);
              const item=context.itemsById.get(String(occupiedHit.itemId));
              relicMessage.textContent=`${item?.["名前"]||"レリック"}を再選択しました。別のマスをタップして移動 → 「変更確定」で保存できます。`;
              renderRelicV3Board();
              return;
            }

            // PC: 同じ支点をもう一度クリックすると固定解除し、カーソル追従へ戻る。
            // Touch: 固定解除しても次のタップで新しい位置を選べる。
            if(relicManualPreviewFrozen && relicManualPreviewIndex===i){
              relicManualPreviewFrozen=false;
              updateManualPlacementUi();renderRelicV3Board();
              relicMessage.textContent="一時固定を解除しました。PCはカーソル追従、スマホは次に置きたいマスをタップしてください。";
              return;
            }

            const preview=setManualDraftAt(i);
            relicManualPreviewFrozen=true;
            updateManualPlacementUi();renderRelicV3Board();
            relicMessage.textContent=preview?.valid
              ?"この位置に一時固定しました。別のマスをタップすると位置変更できます。必要なら90°回転 → 「変更確定」。"
              :`この位置では配置不可：${preview?.reason||"不明"}。別のマスをタップしてください。`;
            return;
          }
          const occupiedHit=placementAtBoardIndex(i);
          if(occupiedHit && !relicBlockEditModeEnabled){
            state.selectedRelicUid=occupiedHit.uid;
            beginManualDraft(occupiedHit,true);
            const item=context.itemsById.get(String(occupiedHit.itemId));
            relicMessage.textContent=`${item?.["名前"]||"レリック"}を直接編集します。現在位置で一時固定中。PCは別マスをクリック、スマホは別マスをタップして移動できます。90°回転 → 変更確定も可能です。`;
            renderRelicV3Board();
            return;
          }
          if(relicBlockEditModeEnabled){
            b.blocked[i]=!b.blocked[i];
            relicV3Candidates=[];relicV3CandidateIndex=0;
            syncUrl(false);renderBuild();
          }
        });
      });
    }
    updateManualPlacementUi();
    const occupied=new Map();
    state.build.relicPlacements.forEach((pl,pi)=>{
      absoluteRelicCells(pl).forEach(([x,y])=>{
        if(x>=0&&x<7&&y>=0&&y<7) occupied.set(y*7+x,{number:pi+1,color:String(pl.color||"")});
      });
    });
    const manualPreview=(relicManualPlacementMode && relicManualDraftCandidate)
      ? relicManualDraftCandidate : null;
    const previewIndexes=new Set((manualPreview?.cells||[])
      .filter(([x,y])=>x>=0&&x<7&&y>=0&&y<7)
      .map(([x,y])=>y*7+x));
    const previewAnchorIndex=manualPreview ? (manualPreview.anchor[1]*7+manualPreview.anchor[0]) : -1;
    const actualAnchorIndex=selectedRelicActualAnchorIndex();

    [...relicV3Board.children].forEach((cell,i)=>{
      cell.className="relic-v3-cell";
      cell.innerHTML="";
      if(previewIndexes.has(i)){
        cell.classList.add(manualPreview?.valid?"is-manual-preview-valid":"is-manual-preview-invalid");
      }
      if(i===previewAnchorIndex || (previewAnchorIndex<0 && i===actualAnchorIndex)){
        cell.classList.add("is-manual-anchor");
      }
      if(b.blocked[i]){
        cell.classList.add("is-blocked");
        cell.setAttribute("data-blocked-mark","×");
      }else{
        cell.removeAttribute("data-blocked-mark");
      }
      const bonus=relicV3BonusAt(i);
      if(bonus){
        const [label,bg,fg]=RELIC_BONUS_STYLE[bonus];
        cell.innerHTML+=`<span class="relic-v3-bonus" style="background:${bg};color:${fg}">${label}</span>`;
      }
      if(occupied.has(i)){
        const info=occupied.get(i);
        cell.classList.add("is-occupied");
        const selectedPl=state.build.relicPlacements.find(entry=>entry.uid===state.selectedRelicUid);
        if(selectedPl && absoluteRelicCells(selectedPl).some(([x,y])=>y*7+x===i)) cell.classList.add("is-selected-relic-cell");
        if(RELIC_COLORS.includes(info.color)) cell.classList.add(`relic-color-${info.color}`);
        cell.innerHTML+=`<strong>${info.number}</strong>`;
      }
    });
  }

  function collectRgPlacedRelicEffectTotals(){
    const placements=appliedRelicPlacements();
    const totals=new Map();
    const texts=[];

    const normalizeUnit=unit=>{
      const raw=String(unit??"").normalize("NFKC").trim();
      const lower=raw.toLowerCase();
      if(["percent","pct"].includes(lower)) return "%";
      if(["s","sec","second","seconds"].includes(lower)) return "秒";
      return raw;
    };

    const add=(name,unit,value)=>{
      const n=Number(value);
      if(!name || !Number.isFinite(n)) return;
      const u=normalizeUnit(unit);
      const key=`${name}__${u}`;
      totals.set(key,{name,unit:u,value:(totals.get(key)?.value||0)+n});
    };

    placements.forEach(pl=>{
      const itemId=String(pl.itemId||"");
      const seen=new Set();
      (context.effectsByItem.get(itemId)||[]).forEach(effect=>{
        if(String(effect["有効"]??"TRUE").toUpperCase()==="FALSE") return;

        // 数式能力は現在ステータスに依存するため、ここでは固定値合計に混ぜず注記として表示。
        if(isFormulaEffect(effect)){
          const text=effectDisplayText(effect);
          if(text) texts.push(text);
          return;
        }

        const statId=String(effect["能力ID"]||"");
        const name=displayStatName(statId);
        const unit=normalizeUnit(effect["単位"]||"");
        const numeric=Number(effect["値"]);
        const signature=`${statId}__${unit}__${effect["値"]}__${effect["表示文"]||""}`;
        if(seen.has(signature)) return;
        seen.add(signature);

        if(Number.isFinite(numeric)){
          const normalizedName=String(name||"").replace(/[\s　]+/g,"");
          // ビルド合計と同じ代表的な複合能力を分解。
          if(normalizedName==="絶対・魔法回避"){
            add("絶対回避",unit,numeric);
            add("魔法回避",unit,numeric);
          }else if(normalizedName==="物理・魔法耐性"){
            add("物理耐性",unit,numeric);
            add("魔法耐性",unit,numeric);
          }else if(normalizedName==="ディレイ"){
            add("スキルディレイ",unit,numeric);
            add("アイテムディレイ",unit,numeric);
          }else{
            add(name||statId,unit,numeric);
          }
        }else{
          const text=effectDisplayText(effect);
          if(text) texts.push(text);
        }
      });
    });

    const rows=[...totals.values()]
      .filter(row=>Math.abs(row.value)>1e-9)
      .sort((a,b)=>String(a.name).localeCompare(String(b.name),"ja"));

    return {
      placements,
      rows,
      texts:[...new Set(texts)].filter(Boolean)
    };
  }

  function renderRelicBoardBonus(){
    const b=normalizeRelicBoardState();
    const counts=updateRelicBoardAutoCounts();
    relicBoardMode.value=b.mode;
    relicBoardPhysical.hidden=b.mode!=="physical";
    relicBoardMagic.hidden=b.mode!=="magic";
    Object.entries(relicV3AutoCountEls).forEach(([key,el])=>{if(el)el.textContent=`${counts[key]}マス`;});
    relicBoardSummary.textContent=b.mode==="none"
      ? "RG盤面：ボーナスマスなし"
      : "RGで発動中の盤面ボーナスを自動計算しています。「ビルドに反映」でビルド側へ上書きできます。";
    if(relicRgTotalBonus){
      const parts=[];
      if(b.mode==="physical"){
        if(counts.red) parts.push(`ATK +${counts.red*20}（赤${counts.red}）`);
        if(counts.yellow) parts.push(`ASPD +${counts.yellow*2}%（黄${counts.yellow}）`);
        if(counts.white) parts.push(`VIT +${counts.white}（白${counts.white}）`);
      }else if(b.mode==="magic"){
        if(counts.blue) parts.push(`MATK +${counts.blue*20}（青${counts.blue}）`);
        if(counts.green) parts.push(`詠唱時間 -${counts.green*2}%（緑${counts.green}）`);
        if(counts.black) parts.push(`INT +${counts.black}（黒${counts.black}）`);
      }
      relicRgTotalBonus.innerHTML=`<strong>現在の盤面ボーナス</strong><span>${parts.length?parts.join(" / "):"ボーナスなし"}</span>`;
    }

    if(relicRgEffectTotal){
      const effectData=collectRgPlacedRelicEffectTotals();
      const numericParts=effectData.rows.map(row=>{
        const sign=row.value>0?"+":"";
        return `${escapeHtml(row.name)} ${sign}${formatDisplayNumber(row.value)}${escapeHtml(row.unit)}`;
      });
      const formulaParts=effectData.texts.slice(0,8).map(text=>escapeHtml(text));
      const more=effectData.texts.length>8?` / ほか${effectData.texts.length-8}件`:"";
      let body="";
      if(!effectData.placements.length){
        body="配置中のレリックなし";
      }else if(numericParts.length || formulaParts.length){
        body=[
          numericParts.length?numericParts.join(" / "):"",
          formulaParts.length?`<small>数式・特殊：${formulaParts.join(" / ")}${more}</small>`:""
        ].filter(Boolean).join("<br>");
      }else{
        body="数値効果なし";
      }
      relicRgEffectTotal.innerHTML=`<strong>配置中レリックの効果合計（${effectData.placements.length}個）</strong><span>${body}</span>`;
    }

    relicBoardWorkspace.hidden=!relicV3BoardOpen;
    relicAbilityTab.classList.toggle("is-active",!relicV3BoardOpen);
    relicBoardTab.classList.toggle("is-active",relicV3BoardOpen);
    renderRelicV3Board();
    const missing=state.build.relicPlacements.filter(pl=>pl.enabled!==false&&!relicPatternForPlacement(pl).length);
    relicV3SelectedSummary.innerHTML=state.build.relicPlacements.length
      ? `<strong>${state.build.relicPlacements.length}個候補 / ${appliedRelicPlacements().length}個配置済み</strong>${missing.length?`<small> / 形状未登録 ${missing.length}個</small>`:""}`
      : "レリック未選択";
    relicV3Counter.textContent=`候補 ${relicV3Candidates.length?relicV3CandidateIndex+1:0} / ${relicV3Candidates.length}`;
    relicV3Prev.disabled=relicV3Candidates.length<=1;
    relicV3Next.disabled=relicV3Candidates.length<=1;
  }

  function relicV3Variants(placement){
    const base=relicPatternForPlacement(placement);
    const list=[],seen=new Set();
    for(let rotation=0;rotation<4;rotation++){
      const cells=rotateCells(base,rotation);
      const key=cells.map(([x,y])=>`${x},${y}`).sort().join(";");
      if(cells.length&&!seen.has(key)){seen.add(key);list.push({rotation,cells});}
    }
    return list;
  }

  function solveRelicV3(){
    const b=normalizeRelicBoardState();
    const pieces=state.build.relicPlacements.filter(pl=>pl.enabled!==false).map(pl=>({
      uid:pl.uid,itemId:pl.itemId,name:context.itemsById.get(String(pl.itemId))?.["名前"]||"レリック",
      variants:relicV3Variants(pl),area:relicPatternForPlacement(pl).length
    }));
    const missing=pieces.filter(p=>!p.area);
    if(!pieces.length){relicV3SolveStatus.textContent="レリックが選択されていません。";return;}
    if(missing.length){relicV3SolveStatus.textContent=`形状未登録のレリックが${missing.length}個あります。RELIC_PATTERN_MASTERを確認してください。`;return;}
    const free=49-b.blocked.filter(Boolean).length;
    const need=pieces.reduce((s,p)=>s+p.area,0);
    if(need>free){relicV3SolveStatus.textContent=`空き${free}マスに対して、レリックは${need}マス必要です。`;return;}

    relicV3Solve.disabled=true;
    relicV3SolveStatus.textContent="配置候補を探索しています…";
    setTimeout(()=>{
      const occ=b.blocked.slice();
      const found=[],placements=[];
      let nodes=0;
      const NODE_LIMIT=1200000, MAX=100;
      const possible=p=>{
        const arr=[];
        p.variants.forEach(v=>{
          const maxX=Math.max(...v.cells.map(c=>c[0])),maxY=Math.max(...v.cells.map(c=>c[1]));
          for(let y=0;y<=6-maxY;y++)for(let x=0;x<=6-maxX;x++){
            const cells=v.cells.map(([cx,cy])=>[x+cx,y+cy]);
            if(cells.every(([cx,cy])=>!occ[cy*7+cx])) arr.push({x,y,rotation:v.rotation,cells});
          }
        });
        return arr;
      };
      const work=[...pieces].sort((a,b)=>b.area-a.area);
      function bt(rem){
        if(++nodes>NODE_LIMIT||found.length>=MAX)return;
        if(!rem.length){found.push(placements.map(p=>({...p})));return;}
        let bi=-1,opts=null;
        for(let i=0;i<rem.length;i++){
          const o=possible(rem[i]); if(!o.length)return;
          if(opts===null||o.length<opts.length){opts=o;bi=i;if(o.length===1)break;}
        }
        const piece=rem[bi],next=rem.slice(0,bi).concat(rem.slice(bi+1));
        for(const o of opts){
          o.cells.forEach(([x,y])=>occ[y*7+x]=true);
          placements.push({uid:piece.uid,itemId:piece.itemId,x:o.x,y:o.y,rotation:o.rotation});
          bt(next);
          placements.pop();o.cells.forEach(([x,y])=>occ[y*7+x]=false);
          if(nodes>NODE_LIMIT||found.length>=MAX)return;
        }
      }
      bt(work);
      relicV3Candidates=found;relicV3CandidateIndex=0;
      relicV3Solve.disabled=false;
      if(found.length){
        applyRelicV3Candidate(0,false);
        relicV3SolveStatus.textContent=`${found.length}通り見つかりました${found.length>=MAX?"（最大100件）":""}。候補1を反映中。`;
      }else{
        relicV3SolveStatus.textContent=nodes>NODE_LIMIT?"探索上限に達しました。使用不可マスかレリック数を見直してください。":"この条件では配置できませんでした。";
        renderBuild();
      }
    },30);
  }

  function applyRelicV3Candidate(index,announce=true){
    if(!relicV3Candidates.length)return;
    relicV3CandidateIndex=(index+relicV3Candidates.length)%relicV3Candidates.length;
    const cand=relicV3Candidates[relicV3CandidateIndex];
    const byUid=new Map(cand.map(x=>[x.uid,x]));
    state.build.relicPlacements.forEach(pl=>{
      const v=byUid.get(pl.uid);if(v){pl.x=v.x;pl.y=v.y;pl.rotation=v.rotation;}
    });
    const firstPlaced=state.build.relicPlacements.find(pl=>byUid.has(pl.uid));
    if(firstPlaced){state.selectedRelicUid=firstPlaced.uid;relicManualDraftRotation=Number(firstPlaced.rotation)||0;}
    relicManualPreviewIndex=null;
    relicManualDraftCandidate=null;
    updateRelicBoardAutoCounts();
    syncUrl(false);renderBuild();
    if(announce) relicV3SolveStatus.textContent=`候補 ${relicV3CandidateIndex+1} / ${relicV3Candidates.length} を配置しました。配置済みレリックの能力だけビルドへ反映中です。`;
  }

  function relicMiniShapeHtml(itemId, patternIndex=0){
    const shape=relicPatternForItem(itemId,patternIndex);
    if(!shape.length) return '<div class="relic-mini-missing">形状未登録</div>';
    const maxX=Math.max(...shape.map(v=>v[0])),maxY=Math.max(...shape.map(v=>v[1]));
    const set=new Set(shape.map(([x,y])=>`${x},${y}`));
    let html=`<div class="relic-mini-shape" style="grid-template-columns:repeat(${maxX+1},10px)">`;
    for(let y=0;y<=maxY;y++) for(let x=0;x<=maxX;x++) html+=`<i class="${set.has(`${x},${y}`)?"on":""}"></i>`;
    return html+"</div>";
  }

  function relicShapePreviewHtml(itemId, patternIndex=0){
    const shape=relicPatternForItem(itemId,patternIndex);
    if(!shape.length) return '<div class="relic-shape-preview is-empty">形状未登録</div>';
    const set=new Set(shape.map(([x,y])=>`${x},${y}`));
    const cells=Array.from({length:49},(_,i)=>{
      const x=i%7,y=Math.floor(i/7);
      return `<i class="${set.has(`${x},${y}`)?"is-on":""}"></i>`;
    }).join("");
    return `<div class="relic-shape-preview-wrap"><div class="relic-shape-preview">${cells}</div><small>${shape.length}マス</small></div>`;
  }

  function relicCandidateTags(item){
    const raw=[item?.["タグ概要"],item?.["タグ"],item?.["説明文"]].filter(Boolean).join(",");
    const tags=raw.split(/[,、\/]/).map(v=>String(v).trim()).filter(v=>v && v.length<=18);
    return [...new Set(tags)].slice(0,8);
  }

  function customEditorCells(){
    const cells=[];
    relicCustomEditor.forEach((on,i)=>{ if(on) cells.push([i%7,Math.floor(i/7)]); });
    return normalizeRelicCells(cells);
  }

  function renderRelicCustomEditor(){
    if(!relicCustomShapeGrid) return;
    if(!relicCustomShapeGrid.children.length){
      relicCustomShapeGrid.innerHTML=Array.from({length:49},(_,i)=>`<button type="button" data-custom-cell="${i}" class="relic-custom-cell"></button>`).join("");
      relicCustomShapeGrid.querySelectorAll("[data-custom-cell]").forEach(btn=>{
        btn.addEventListener("click",()=>{
          const i=Number(btn.dataset.customCell);
          relicCustomEditor[i]=!relicCustomEditor[i];
          renderRelicCustomEditor();
        });
      });
    }
    [...relicCustomShapeGrid.children].forEach((cell,i)=>cell.classList.toggle("is-on",!!relicCustomEditor[i]));
    const pl=state.build.relicPlacements.find(entry=>entry.uid===state.selectedRelicUid);
    const item=pl?context.itemsById.get(String(pl.itemId)):null;
    if(relicCustomTarget) relicCustomTarget.textContent=item?.["名前"]||"レリック未選択";
    if(relicCustomSource) relicCustomSource.textContent=pl?`現在: ${relicPatternSource(pl.itemId)}`:"—";
    if(relicCustomPatternSelect){
      const choices=pl?relicPatternChoices(pl.itemId):[];
      const current=Math.max(0,Math.min(choices.length-1,Number(relicCustomPatternSelect.value)||Number(pl?.patternIndex)||0));
      relicCustomPatternSelect.innerHTML=choices.length
        ? choices.map((_,i)=>`<option value="${i}" ${i===current?"selected":""}>形状 ${i+1} / ${choices.length}</option>`).join("")
        : '<option value="0">形状未登録</option>';
      relicCustomPatternSelect.disabled=!choices.length;
    }
    if(relicAdminShapeBox) relicAdminShapeBox.hidden=!RELIC_IS_ADMIN;
  }

  function loadSelectedRelicShapeIntoEditor(){
    relicCustomEditor.fill(false);
    const pl=state.build.relicPlacements.find(entry=>entry.uid===state.selectedRelicUid);
    if(!pl){
      relicCustomStatus.textContent="候補レリックを1つ選択してください。";
      renderRelicCustomEditor(); return;
    }
    const patternIndex=Number(relicCustomPatternSelect?.value)||0;
    const shape=relicPatternForItem(pl.itemId,patternIndex);
    shape.forEach(([x,y])=>{ if(x>=0&&x<7&&y>=0&&y<7) relicCustomEditor[y*7+x]=true; });
    relicCustomStatus.textContent=shape.length
      ? `現在の形状（${relicPatternSource(pl.itemId)}）を読み込みました。`
      : "形状未登録です。マスをタップして形を作ってください。";
    renderRelicCustomEditor();
  }

  async function publishSelectedRelicShape(){
    const pl=state.build.relicPlacements.find(entry=>entry.uid===state.selectedRelicUid);
    const item=pl?context.itemsById.get(String(pl.itemId)):null;
    const shape=customEditorCells();
    const key=String(relicAdminKey?.value||"").trim();
    if(!pl||!item){relicAdminStatus.textContent="レリックを選択してください。";return;}
    if(!shape.length){relicAdminStatus.textContent="形状を1マス以上入力してください。";return;}
    if(!key){relicAdminStatus.textContent="管理者キーを入力してください。";return;}
    try{
      relicAdminPublish.disabled=true;
      const params=new URLSearchParams({
        action:"add",
        name:String(item["名前"]||""),
        tags:String(item["タグ概要"]||""),
        shape:JSON.stringify(shape),
        key
      });
      const response=await fetch(RELIC_PRESET_API_URL,{
        method:"POST",
        headers:{"Content-Type":"application/x-www-form-urlencoded;charset=UTF-8"},
        body:params.toString()
      });
      const data=await response.json();
      if(!response.ok||!data.success) throw new Error(data.message||`通信エラー ${response.status}`);
      localStorage.setItem(RELIC_ADMIN_KEY_STORAGE,key);
      relicAdminStatus.textContent="共有プリセットへ公開しました。";
      await loadSharedRelicPatternFallback();
    }catch(error){
      console.error(error);
      relicAdminStatus.textContent=`公開に失敗: ${error.message||error}`;
    }finally{
      relicAdminPublish.disabled=false;
    }
  }

  function renderRelicBoard() {
    const all = state.build.relicPlacements.map((placement,index)=>({
      placement,index,item:context.itemsById.get(String(placement.itemId))
    }));
    const allTags=[...new Set(all.flatMap(x=>relicCandidateTags(x.item)))].sort((a,b)=>a.localeCompare(b,"ja"));
    if(relicCandidateTag){
      relicCandidateTag.innerHTML='<option value="">すべて</option>'+allTags.map(tag=>`<option value="${escapeHtml(tag)}">${escapeHtml(tag)}</option>`).join("");
      relicCandidateTag.value=allTags.includes(relicCandidateTagValue)?relicCandidateTagValue:"";
      if(!relicCandidateTag.value) relicCandidateTagValue="";
    }
    const q=normalizeSearchText(relicCandidateQuery);
    const filtered=all.filter(x=>{
      const tags=relicCandidateTags(x.item);
      const name=normalizeSearchText(x.item?.["名前"]||"");
      return (!q||name.includes(q)) && (!relicCandidateTagValue||tags.includes(relicCandidateTagValue));
    });

    relicPlacementList.innerHTML = filtered.length
      ? filtered.map(({placement,index,item}) => {
          const selected = placement.uid === state.selectedRelicUid;
          const applied = isRelicApplied(placement);
          const effectSummary = fullEffectSummary(item, { includeConditions: true, separator: " / " });
          const tags=relicCandidateTags(item);
          return `<article class="relic-tool-piece ${selected ? "is-selected" : ""} ${applied ? "is-applied" : "is-candidate"}" data-placement-uid="${placement.uid}">
            <button class="relic-tool-piece-check" type="button" data-relic-select="${placement.uid}" aria-label="選択">
              <span class="relic-tool-checkmark">${placement.enabled!==false?"✓":""}</span>
            </button>
            <div class="relic-tool-piece-body">
              <div class="relic-tool-piece-title">
                <strong>${escapeHtml(item?.["名前"] || "不明なレリック")}</strong>
                <em class="relic-apply-state">${applied ? "配置済み・反映中" : (placement.enabled===false?"チェックOFF":"候補・未反映")}</em>
              </div>
              <small>${escapeHtml(effectSummary || item?.["説明文"] || "能力情報なし")}</small>
              ${tags.length?`<div class="relic-tool-tags">${tags.map(t=>`<span>${escapeHtml(t)}</span>`).join("")}</div>`:""}
              <div class="relic-piece-settings">
                <label>レリック色
                  <select data-relic-color="${placement.uid}">
                    <option value="">色未設定</option>
                    ${RELIC_COLORS.map(c=>`<option value="${c}" ${String(placement.color||"")===c?"selected":""}>${RELIC_COLOR_LABEL[c]}</option>`).join("")}
                  </select>
                </label>
                <span class="relic-pattern-source">形状：${escapeHtml(relicPatternSource(placement.itemId))}</span>
                ${relicPatternChoices(placement.itemId).length>1?`<label>形状候補
                  <select data-relic-pattern="${placement.uid}">${relicPatternChoices(placement.itemId).map((_,i)=>`<option value="${i}" ${Number(placement.patternIndex||0)===i?"selected":""}>形状 ${i+1} / ${relicPatternChoices(placement.itemId).length}</option>`).join("")}</select>
                </label>`:""}
              </div>
              ${relicShapePreviewHtml(placement.itemId,placement.patternIndex||0)}
            </div>
            <div class="relic-tool-piece-actions">
              <button class="button button-secondary compact-button" type="button" data-relic-manual="${placement.uid}">手動配置</button>
              <button class="button button-secondary compact-button" type="button" data-relic-detail="${placement.uid}">詳細</button>
              <button class="button button-danger compact-button" type="button" data-relic-delete="${placement.uid}">削除</button>
            </div>
          </article>`;
        }).join("")
      : `<p class="empty-relic-list">${state.build.relicPlacements.length?"検索条件に一致するレリックがありません。":"まだレリックは追加されていません。"}</p>`;

    relicPlacementList.querySelectorAll("[data-relic-select]").forEach(button => {
      button.addEventListener("click", () => {
        const placement=state.build.relicPlacements.find(entry=>entry.uid===button.dataset.relicSelect);
        if(!placement) return;
        placement.enabled=placement.enabled===false;
        state.selectedRelicUid=placement.uid;
        if(placement.enabled===false){ placement.x=-20;placement.y=-20;placement.rotation=0; }
        relicV3Candidates=[];relicV3CandidateIndex=0;
        const item=context.itemsById.get(String(placement.itemId));
        relicMessage.textContent=`${item?.["名前"]||"レリック"}を${placement.enabled!==false?"配置候補に追加":"配置候補から外し"}ました。`;
        updateRelicBoardAutoCounts();syncUrl(false);renderBuild();
      });
    });
    relicPlacementList.querySelectorAll("[data-placement-uid]").forEach(card=>{
      card.addEventListener("click",event=>{
        if(event.target.closest("button,select,input,label")) return;
        const pl=state.build.relicPlacements.find(entry=>entry.uid===card.dataset.placementUid);
        if(!pl) return;
        state.selectedRelicUid=pl.uid;
        const item=context.itemsById.get(String(pl.itemId));
        relicMessage.textContent=`${item?.["名前"]||"レリック"}を選択しました。${relicManualPlacementMode?"盤面をタップして配置できます。":""}`;
        renderRelicBoard();
      });
    });
    relicPlacementList.querySelectorAll("[data-relic-pattern]").forEach(select=>{
      select.addEventListener("change",event=>{
        event.stopPropagation();
        const pl=state.build.relicPlacements.find(entry=>entry.uid===select.dataset.relicPattern);
        if(!pl)return;
        pl.patternIndex=Number(select.value)||0;pl.x=-20;pl.y=-20;pl.rotation=0;
        state.selectedRelicUid=pl.uid;relicV3Candidates=[];relicV3CandidateIndex=0;
        syncUrl(false);renderBuild();
      });
    });
    relicPlacementList.querySelectorAll("[data-relic-color]").forEach(select=>{
      select.addEventListener("change",event=>{
        event.stopPropagation();
        const pl=state.build.relicPlacements.find(entry=>entry.uid===select.dataset.relicColor);
        if(!pl) return;
        pl.color=RELIC_COLORS.includes(select.value)?select.value:"";
        updateRelicBoardAutoCounts();
        syncUrl(false);
        renderBuild();
      });
    });
    relicPlacementList.querySelectorAll("[data-relic-manual]").forEach(button=>{
      button.addEventListener("click",event=>{
        event.stopPropagation();
        const pl=state.build.relicPlacements.find(entry=>entry.uid===button.dataset.relicManual);
        if(!pl) return;
        state.selectedRelicUid=pl.uid;
        if(pl.enabled===false) pl.enabled=true;
        beginManualDraft(pl,false);
        const item=context.itemsById.get(String(pl.itemId));
        relicMessage.textContent=`${item?.["名前"]||"レリック"}を手動配置対象にしました。ピース内の中心支点◎を置きたい盤面マスに合わせてください。PCはカーソル追従、スマホはタップでプレビューし、「変更確定」で保存します。`;
        renderRelicBoard();
      });
    });
    relicPlacementList.querySelectorAll("[data-relic-detail]").forEach(button => {
      button.addEventListener("click", event => {
        event.stopPropagation();
        const placement = state.build.relicPlacements.find(entry => entry.uid === button.dataset.relicDetail);
        const item = placement ? context.itemsById.get(String(placement.itemId)) : null;
        if (item) modal.open(item, context);
      });
    });
    relicPlacementList.querySelectorAll("[data-relic-delete]").forEach(button => {
      button.addEventListener("click", event => {
        event.stopPropagation();
        const uid=button.dataset.relicDelete;
        const i=state.build.relicPlacements.findIndex(entry=>entry.uid===uid);
        if(i<0) return;
        state.build.relicPlacements.splice(i,1);
        if(state.selectedRelicUid===uid) state.selectedRelicUid=null;
        relicV3Candidates=[];relicV3CandidateIndex=0;
        updateRelicBoardAutoCounts();syncUrl(false);renderBuild();
      });
    });

    const appliedRelics = appliedRelicPlacements();
    relicCount.textContent = `${state.build.relicPlacements.length}候補 / ${appliedRelics.length}配置`;
    const relicAppliedBadge = document.getElementById("relicAppliedBadge");
    if (relicAppliedBadge) relicAppliedBadge.textContent = `配置 ${appliedRelics.length}個`;
    if(relicCandidateKinds) relicCandidateKinds.textContent=new Set(state.build.relicPlacements.map(x=>String(x.itemId))).size;
    if(relicCandidateCount) relicCandidateCount.textContent=state.build.relicPlacements.length;
    if(relicCandidateCells) relicCandidateCells.textContent=state.build.relicPlacements.filter(x=>x.enabled!==false).reduce((s,x)=>s+relicPatternForPlacement(x).length,0);

    const selectedExists = state.build.relicPlacements.some(entry => entry.uid === state.selectedRelicUid);
    rotateRelicButton.disabled = true;
    removeRelicButton.disabled = !selectedExists;
    renderRelicBoardBonus();
    renderRelicCustomEditor();
  }

  function addBuildRelicByItemId(itemId){
    const id=String(itemId||"");
    if(!id || !context.itemsById.has(id)) return;
    if(!Array.isArray(state.build.buildRelics)) state.build.buildRelics=[];
    if(state.build.buildRelics.length>=15){
      if(buildRelicMessage) buildRelicMessage.textContent="レリックは最大15個までです。";
      return;
    }
    state.build.buildRelics.push(id);
    const item=context.itemsById.get(id);
    if(buildRelicMessage) buildRelicMessage.textContent=`${item?.["名前"]||"レリック"}をビルドへ追加しました。`;
    syncUrl(false);
    renderBuild();
  }

  function removeBuildRelicAt(index){
    if(!Array.isArray(state.build.buildRelics)) return;
    const [id]=state.build.buildRelics.splice(index,1);
    const item=context.itemsById.get(String(id||""));
    if(buildRelicMessage) buildRelicMessage.textContent=`${item?.["名前"]||"レリック"}をビルドから外しました。`;
    syncUrl(false);
    renderBuild();
  }

  function transferRgRelicsToBuild(){
    const ids=state.build.relicPlacements
      .filter(pl=>pl.enabled!==false)
      .map(pl=>String(pl.itemId))
      .filter(id=>context.itemsById.has(id))
      .slice(0,15);

    // RG側のレリックをビルド側へ丸ごと上書き。
    state.build.buildRelics=ids;

    // RG盤面で実際に発動している同色ボーナスマス数も計算し、
    // ビルド側の手動プルダウン値へ上書きする。
    // 反映後は通常のプルダウンなので、ユーザーが自由に変更可能。
    const rgBoard=normalizeRelicBoardState();
    const counts=updateRelicBoardAutoCounts();
    state.build.relicBoardBonus={
      mode:["physical","magic"].includes(rgBoard.mode)?rgBoard.mode:"none",
      red:clampBuildRelicBoardCount("red",counts.red),
      yellow:clampBuildRelicBoardCount("yellow",counts.yellow),
      white:clampBuildRelicBoardCount("white",counts.white),
      blue:clampBuildRelicBoardCount("blue",counts.blue),
      green:clampBuildRelicBoardCount("green",counts.green),
      black:clampBuildRelicBoardCount("black",counts.black)
    };

    if(buildRelicMessage){
      const bonusText=state.build.relicBoardBonus.mode==="physical"
        ? `盤面：赤${state.build.relicBoardBonus.red} / 黄${state.build.relicBoardBonus.yellow} / 白${state.build.relicBoardBonus.white}`
        : state.build.relicBoardBonus.mode==="magic"
          ? `盤面：青${state.build.relicBoardBonus.blue} / 緑${state.build.relicBoardBonus.green} / 黒${state.build.relicBoardBonus.black}`
          : "盤面ボーナスなし";
      buildRelicMessage.textContent=ids.length
        ? `RGのチェックON ${ids.length}個と${bonusText}で、ビルド側を上書きしました。プルダウンから後で変更できます。`
        : `RGにチェックONのレリックがないため、ビルド側レリックを空にしました。${bonusText}。`;
    }

    syncUrl(false);
    renderBuild();
    setView("build");
  }

  function renderBuildRelicBoardBonus(){
    const b=normalizeBuildRelicBoardBonus();
    if(buildRelicBoardMode) buildRelicBoardMode.value=b.mode;
    if(buildRelicBoardPhysical) buildRelicBoardPhysical.hidden=b.mode!=="physical";
    if(buildRelicBoardMagic) buildRelicBoardMagic.hidden=b.mode!=="magic";
    Object.entries(buildRelicBoardSelects).forEach(([key,select])=>{
      if(!select) return;
      const max=RELIC_BOARD_MAX[key];
      if(!select.options.length){
        select.innerHTML=Array.from({length:max+1},(_,i)=>`<option value="${i}">${i}マス</option>`).join("");
      }
      select.value=String(clampBuildRelicBoardCount(key,b[key]));
    });
    const data=collectRelicBoardBonuses();
    if(buildRelicBoardSummary){
      buildRelicBoardSummary.textContent=data.rows.length
        ? data.rows.map(row=>`${displayStatName(row.statId)} ${row.value>=0?"+":""}${formatDisplayNumber(row.value)}${row.unit}`).join(" / ")
        : "盤面ボーナスなし";
    }
  }

  function renderBuildRelics(){
    if(!Array.isArray(state.build.buildRelics)) state.build.buildRelics=[];
    if(buildRelicCount) buildRelicCount.textContent=`${state.build.buildRelics.length} / 15`;
    if(buildRelicList){
      buildRelicList.innerHTML=state.build.buildRelics.length
        ? state.build.buildRelics.map((id,index)=>{
            const item=context.itemsById.get(String(id));
            const effectSummary=fullEffectSummary(item,{includeConditions:true,separator:" / "});
            return `<article class="relic-row build-relic-row">
              <button class="relic-row-main" type="button" data-build-relic-detail="${index}">
                <span class="relic-row-number">${index+1}</span>
                <span class="relic-row-content">
                  <strong>${escapeHtml(item?.["名前"]||"不明なレリック")}</strong>
                  <small>${escapeHtml(effectSummary||item?.["説明文"]||"能力情報なし")}</small>
                </span>
              </button>
              <button class="relic-row-detail danger-icon" type="button" data-build-relic-remove="${index}">×</button>
            </article>`;
          }).join("")
        : '<p class="empty-relic-list">まだビルド用レリックは選択されていません。</p>';
      buildRelicList.querySelectorAll("[data-build-relic-detail]").forEach(button=>{
        button.addEventListener("click",()=>{
          const id=state.build.buildRelics[Number(button.dataset.buildRelicDetail)];
          const item=context.itemsById.get(String(id||""));
          if(item) modal.open(item,context);
        });
      });
      buildRelicList.querySelectorAll("[data-build-relic-remove]").forEach(button=>{
        button.addEventListener("click",event=>{
          event.stopPropagation();
          removeBuildRelicAt(Number(button.dataset.buildRelicRemove));
        });
      });
    }
    renderBuildRelicBoardBonus();
  }

  function renderBuild() {
    renderPetSkills();
    renderSkills();
    renderBuildRelics();
    equipmentSlots.innerHTML = SLOT_DEFS.map(slot => {
      if (slot.key === "decoration") {
        const starId = state.build.stars.decoration;
        const star = starId ? context.itemsById.get(String(starId)) : null;
        return `<article class="equipment-slot equipment-card decoration-card ${star ? "is-selected" : "is-empty"}">
          <div class="equipment-card-header">
            <div class="equipment-card-type">
              <span class="slot-icon" aria-hidden="true">${slot.icon}</span>
              <span><span class="slot-label">${slot.label}</span><small>☆能力専用</small></span>
            </div>
            <button class="equipment-card-collapse" type="button" data-card-collapse="${slot.key}" aria-label="${slot.label}を折りたたむ">⌃</button>
          </div>
          <div class="equipment-card-collapsible">
            <div class="equipment-card-body">
              <button class="slot-item-info slot-detail-button ${star ? "" : "is-empty"}" type="button" data-slot-pick="star_decoration">
                <strong>${escapeHtml(star?.["名前"] || "＋ ☆能力を選ぶ")}</strong>
                <small>${star ? "タップして☆能力を変更" : "装飾は☆能力のみ設定します"}</small>
              </button>
            </div>
          </div>
        </article>`;
      }
      const item = state.build[slot.key] ? context.itemsById.get(String(state.build[slot.key])) : null;
      const slotCount = Number(state.build.equipmentSettings[slot.key]?.slots || 0);
      const refinement = Number(state.build.equipmentSettings[slot.key]?.refinement ?? 9);
      return `<article class="equipment-slot equipment-card ${item ? "is-selected" : "is-empty"}">
        <div class="equipment-card-header">
          <div class="equipment-card-type">
            <span class="slot-icon" aria-hidden="true">${slot.icon}</span>
            <span>
              <span class="slot-label">${slot.label}</span>
              <small>${item ? "選択済み" : "未選択"}</small>
            </span>
          </div>
          <div class="equipment-card-header-actions">
            ${item ? `<span class="slot-selected-badge">選択中</span>` : `<span class="slot-empty-badge">未設定</span>`}
            <button class="equipment-card-collapse" type="button" data-card-collapse="${slot.key}" aria-label="${slot.label}を折りたたむ">⌃</button>
          </div>
        </div>
        <div class="equipment-card-collapsible">
        <div class="equipment-card-body">
          ${item ? `<button class="slot-item-info slot-detail-button" type="button" data-slot-detail="${slot.key}">
              <strong>${escapeHtml(item["名前"] || "名称未設定")}</strong>
              <span class="equipment-meta-chips">
                ${slot.key === "special" ? "" : `<small>精錬 +${refinement}</small>`}
                <small>${slotCount}スロット</small>
                <small>詳細を見る</small>
              </span>
            </button>` : `<button class="slot-item-info slot-detail-button is-empty" type="button" data-slot-pick="${slot.key}">
              <strong>＋ ${slot.label}を選ぶ</strong>
              <small>名前・タグ・能力から検索できます</small>
            </button>`}
        </div>
        <div class="equipment-card-actions">
          <button class="slot-change" type="button" data-slot-pick="${slot.key}"><span aria-hidden="true">⌕</span>${item ? "装備を変更" : "装備を検索"}</button>
          ${item ? `<button class="slot-remove" type="button" data-slot-remove="${slot.key}" aria-label="${slot.label}を解除"><span aria-hidden="true">×</span>解除</button>` : ""}
        </div>
        </div>
      </article>`;
    }).join("");

    equipmentSlots.querySelectorAll("[data-slot-pick]").forEach(button =>
      button.addEventListener("click", () => openPicker(button.dataset.slotPick))
    );
    equipmentSlots.querySelectorAll("[data-slot-detail]").forEach(button => {
      button.addEventListener("click", () => {
        const itemId = state.build[button.dataset.slotDetail];
        const item = itemId ? context.itemsById.get(String(itemId)) : null;
        if (item) modal.open(item, context);
      });
    });
    equipmentSlots.querySelectorAll("[data-card-collapse]").forEach(button => {
      const key = button.dataset.cardCollapse;
      const card = button.closest(".equipment-card");
      const storageKey = `irunadb.equipment-card.${key}.collapsed`;
      const collapsed = localStorage.getItem(storageKey) === "true";
      card.classList.toggle("is-collapsed", collapsed);
      button.textContent = collapsed ? "⌄" : "⌃";
      button.setAttribute("aria-expanded", String(!collapsed));
      button.addEventListener("click", event => {
        event.stopPropagation();
        const nowCollapsed = card.classList.toggle("is-collapsed");
        button.textContent = nowCollapsed ? "⌄" : "⌃";
        button.setAttribute("aria-expanded", String(!nowCollapsed));
        localStorage.setItem(storageKey, String(nowCollapsed));
      });
    });

    equipmentSlots.querySelectorAll("[data-slot-remove]").forEach(button => button.addEventListener("click", event => {
      event.stopPropagation();
      const descriptor = getSlotDescriptor(button.dataset.slotRemove);
      descriptor?.set(null);
      syncUrl(false);
      renderBuild();
    }));
    renderEquipmentOptions();
    renderTotals();
    if (state.activeView === "database") renderDatabase();
  }

  function normalizeOperator(value) {
    const op = String(value || "=").trim().toUpperCase();
    if (op === "＝" || op === "==" || op === "EQ") return "=";
    if (op === "≧") return ">=";
    if (op === "≦") return "<=";
    if (op === "≠" || op === "<>") return "!=";
    return op;
  }

  function selectedItems() {
    return allSelectedIds()
      .map(id => context.itemsById.get(String(id)))
      .filter(Boolean);
  }

  let evaluatingStatusFormulaConditions = false;
  function conditionActualValue(condition, sourceEntry = null) {
    const itemName = String(condition["条件項目"] || "").trim();
    const weapon = state.build.weapon
      ? context.itemsById.get(String(state.build.weapon))
      : null;
    const equipped = selectedItems();

    const key = itemName.toUpperCase();
    if (["状態", "BUFF", "STATE"].includes(key)) return currentBattleStates();
    const effectiveStatus = () => evaluatingStatusFormulaConditions ? state.status : calculateEffectiveStatus().status;
    if (["ステータス合計", "STATUS_TOTAL"].includes(key)) return ["str","int","vit","agi","dex","crt"].reduce((sum, stat) => sum + Number(effectiveStatus()[stat] || 0), 0);
    if (["LV", "LEVEL", "レベル"].includes(key)) return effectiveStatus().lv;
    if (["STR", "INT", "VIT", "AGI", "DEX", "CRT"].includes(key)) {
      return effectiveStatus()[key.toLowerCase()];
    }

    if (["職業", "JOB"].includes(key)) {
      const job = context.jobMap.get(String(state.status.jobId));
      return {
        id: state.status.jobId,
        name: job?.["職業名"] || ""
      };
    }

    if (["武器種", "WEAPON_TYPE"].includes(key)) {
      return weapon?.["武器種"] || weapon?.["サブ分類"] || "";
    }

    if (["武器属性", "属性", "WEAPON_ATTRIBUTE"].includes(key)) {
      const attributeId = weapon?.["属性ID"] || "";
      return {
        id: attributeId,
        name: context.attributeMap.get(String(attributeId))?.["属性名"] || ""
      };
    }

    if (["装備箇所", "装備部位", "EQUIP_SLOT"].includes(key) && sourceEntry) return sourceEntry.equipmentSlot || "";

    if (["装備部位", "分類", "EQUIP_SLOT"].includes(key)) {
      return equipped.map(item => item["分類"]).filter(Boolean);
    }

    if (["サブ分類", "装備種別"].includes(key)) {
      return equipped.map(item => item["サブ分類"]).filter(Boolean);
    }

    if (["表示分類"].includes(key)) {
      return equipped.map(item => item["表示分類"] || item["サブ分類"] || item["分類"]).filter(Boolean);
    }

    if (["装備アイテム", "アイテム", "ITEM"].includes(key)) {
      return equipped.map(item => ({
        id: String(item["アイテムID"] || ""),
        name: String(item["名前"] || "")
      }));
    }

    if (["精錬値", "REFINEMENT", "REFINE"].includes(key)) {
      return EQUIPMENT_KEYS.map(equipmentKey =>
        Number(state.build.equipmentSettings[equipmentKey]?.refinement || 0)
      );
    }

    const refinementMatch = /^(武器|体|追加|特殊|装飾)(精錬|精錬値)$/.exec(itemName);
    if (refinementMatch) {
      const slot = SLOT_DEFS.find(entry => entry.label === refinementMatch[1]);
      return Number(state.build.equipmentSettings[slot?.key]?.refinement || 0);
    }

    if (["スロット数", "SLOT_COUNT"].includes(key)) {
      return EQUIPMENT_KEYS.map(equipmentKey =>
        Number(state.build.equipmentSettings[equipmentKey]?.slots || 0)
      );
    }

    if (["ダブルスロット", "DOUBLE_SLOT"].includes(key)) {
      return EQUIPMENT_KEYS.some(equipmentKey =>
        Number(state.build.equipmentSettings[equipmentKey]?.slots || 0) >= 2
      ) ? 1 : 0;
    }

    const slotMatch = /^(武器|体|追加|特殊|装飾)(スロット|スロット数)$/.exec(itemName);
    if (slotMatch) {
      const slot = SLOT_DEFS.find(entry => entry.label === slotMatch[1]);
      return Number(state.build.equipmentSettings[slot?.key]?.slots || 0);
    }

    if (["アルクリスタ数"].includes(key)) return state.build.alCrystas.filter(Boolean).length;
    if (["レリック数"].includes(key)) return state.build.relicPlacements.length;

    return undefined;
  }

  function comparableValues(actual) {
    if (Array.isArray(actual)) return actual.flatMap(comparableValues);
    if (actual && typeof actual === "object") {
      return [actual.id, actual.name].filter(value => value !== undefined && value !== null && value !== "");
    }
    return [actual];
  }

  function compareSingle(actual, expected, operator) {
    const op = normalizeOperator(operator);
    const actualNumber = Number(actual);
    const expectedNumber = Number(expected);
    const numeric = actual !== "" && expected !== "" &&
      Number.isFinite(actualNumber) && Number.isFinite(expectedNumber);

    if (op === ">") return numeric && actualNumber > expectedNumber;
    if (op === ">=") return numeric && actualNumber >= expectedNumber;
    if (op === "<") return numeric && actualNumber < expectedNumber;
    if (op === "<=") return numeric && actualNumber <= expectedNumber;

    const left = String(actual ?? "").trim().toLowerCase();
    const right = String(expected ?? "").trim().toLowerCase();

    if (op === "!=") return left !== right;
    if (op === "CONTAINS" || op === "含む") return left.includes(right);
    return left === right;
  }

  function evaluateCondition(condition, sourceEntry = null) {
    const actual = conditionActualValue(condition, sourceEntry);
    if (actual === undefined) return false;

    const expectedCandidates = [
      condition["比較値ID"],
      condition["比較値"]
    ].filter(value => value !== undefined && value !== null && String(value).trim() !== "");

    const op = normalizeOperator(condition["演算子"]);
    const actualValues = comparableValues(actual);
    // Only weapon-type conditions use base-type inheritance; all other comparisons
    // retain their original semantics, including subtype-specific conditions.
    if (["武器種", "WEAPON_TYPE"].includes(String(condition["条件項目"] || "").trim()) &&
        ["=", "!=", "IN", "NOT IN"].includes(op)) {
      const allowed = expectedCandidates.flatMap(v => String(v).split(",")).map(v => v.trim()).filter(Boolean);
      const matched = allowed.some(v => weaponTypeMatches(actual, v));
      return op === "!=" || op === "NOT IN" ? !matched : matched;
    }

    if (op === "IN") {
      const allowed = expectedCandidates
        .flatMap(value => String(value).split(","))
        .map(value => value.trim())
        .filter(Boolean);
      return actualValues.some(value => allowed.some(expected => compareSingle(value, expected, "=")));
    }

    if (op === "NOT IN") {
      const allowed = expectedCandidates
        .flatMap(value => String(value).split(","))
        .map(value => value.trim())
        .filter(Boolean);
      return actualValues.every(value => allowed.every(expected => !compareSingle(value, expected, "=")));
    }

    return actualValues.some(value =>
      expectedCandidates.some(expected => compareSingle(value, expected, op))
    );
  }

  function evaluateConditionGroup(groupId, sourceEntry = null) {
    if (isBlank(groupId)) return true;
    const conditions = (context.conditionMap.get(String(groupId)) || [])
      .filter(condition => String(condition["有効"] ?? "TRUE").toUpperCase() !== "FALSE")
      .sort((a, b) => Number(a["条件順"] || 0) - Number(b["条件順"] || 0));

    if (!conditions.length) return false;

    let result = evaluateCondition(conditions[0], sourceEntry);
    for (let i = 1; i < conditions.length; i += 1) {
      const join = String(conditions[i - 1]["論理結合"] || "AND").trim().toUpperCase();
      const next = evaluateCondition(conditions[i], sourceEntry);
      result = join === "OR" ? result || next : result && next;
    }
    return result;
  }

  function evaluateSimpleStatusExpression(expression, vars) {
    let expr = String(expression || "").trim();
    if (!expr) return NaN;
    expr = expr
      .replace(/FLOOR/gi, "Math.floor")
      .replace(/CEIL/gi, "Math.ceil")
      .replace(/ROUND/gi, "Math.round")
      .replace(/MIN/gi, "Math.min")
      .replace(/MAX/gi, "Math.max");

    expr = expr.replaceAll("武器精錬値", String(vars["武器精錬値"] ?? 0));
    const names = Object.keys(vars).sort((a, b) => b.length - a.length);
    names.forEach(name => {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      expr = expr.replace(new RegExp(`\\b${escaped}\\b`, "g"), String(Number(vars[name] || 0)));
    });

    if (!/^[0-9+\-*/().,\s]+$/.test(expr.replace(/Math\.(?:floor|ceil|round|min|max)(?=\()/g, ""))) return NaN;
    try {
      const value = Function(`"use strict"; return (${expr});`)();
      return Number(value);
    } catch (_) {
      return NaN;
    }
  }

  // v3.0.43: EFFECT_MASTER の数式を安全に数値化する。
  // 単純式（例: CRT*0.04）と「X=...; 能力 up by X」形式のみ対応し、
  // DEX依存など数値化できない式は推測せず未対応として残す。
  function evaluateFormulaEffectContributions(effect, statusValues) {
    const formula = String(effect?.["数式"] || "").trim();
    if (!formula) return [];
    const vars = {
      Lv: Number(statusValues.lv || 0), LEVEL: Number(statusValues.lv || 0),
      STR: Number(statusValues.str || 0), INT: Number(statusValues.int || 0),
      VIT: Number(statusValues.vit || 0), AGI: Number(statusValues.agi || 0),
      DEX: Number(statusValues.dex || 0), CRT: Number(statusValues.crt || 0),
      STATUS_TOTAL: ["str","int","vit","agi","dex","crt"].reduce((sum, key) => sum + Number(statusValues[key] || 0), 0),
      X: 0, Y: 0, Z: 0,
      武器精錬値: Number(state.build.equipmentSettings.weapon?.refinement || 0),
      REFINEMENT: Number(state.build.equipmentSettings.weapon?.refinement || 0),
      REFINE: Number(state.build.equipmentSettings.weapon?.refinement || 0)
    };
    const contributions = [];
    const statements = formula.split(/[;\n]+/).map(part => part.trim()).filter(Boolean);
    const hasStatements = statements.some(statement => /\bup\s+by\b/i.test(statement) || /^[A-Za-z_][A-Za-z0-9_]*\s*=/.test(statement));

    if (!hasStatements) {
      const value = evaluateSimpleStatusExpression(formula, vars);
      const statId = String(effect?.["能力ID"] || "").trim();
      if (statId && Number.isFinite(value)) contributions.push({ statId, value });
      return contributions;
    }

    statements.forEach(statement => {
      let match = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(statement);
      if (match) {
        const value = evaluateSimpleStatusExpression(match[2], vars);
        if (Number.isFinite(value)) vars[match[1]] = value;
        return;
      }
      match = /^(.+?)\s+up\s+by\s+(.+)$/i.exec(statement);
      if (!match) return;
      const target = String(match[1] || "").trim();
      const value = evaluateSimpleStatusExpression(match[2], vars);
      if (!target || !Number.isFinite(value)) return;
      contributions.push({ statId: target, value });
      const upper = target.toUpperCase();
      if (["STR","INT","VIT","AGI","DEX","CRT"].includes(upper)) vars[upper] += value;
    });
    return contributions;
  }

  function calculateEffectiveStatus() {
    const status = {
      lv: Number(state.status.lv || 1),
      str: Number(state.status.str || 0),
      int: Number(state.status.int || 0),
      vit: Number(state.status.vit || 0),
      agi: Number(state.status.agi || 0),
      dex: Number(state.status.dex || 0),
      crt: Number(state.status.crt || 0),
      rlb: Math.min(100, Math.max(0, Number(state.status.rlb || 0))),
      glb: Math.min(100, Math.max(0, Number(state.status.glb || 0))),
      blb: Math.min(100, Math.max(0, Number(state.status.blb || 0)))
    };
    const deltas = [];
    const input = {...status};
    const selectedEntries = allSelectedSourceEntries();

    const statusKeyMap = {
      LV: "lv", LEVEL: "lv", STR: "str", INT: "int", VIT: "vit",
      AGI: "agi", DEX: "dex", CRT: "crt"
    };

    selectedEntries.forEach(sourceEntry => {
      const seen = new Set();
      (context.effectsByItem.get(String(sourceEntry.id)) || []).forEach(effect => {
        if (!isFormulaEffect(effect)) return;
        const groupId = effect["条件グループID"];
        if (!isBlank(groupId)) {
          // Status formulas must respect equipment conditions. Use raw status during
          // condition evaluation to avoid recursive calculateEffectiveStatus calls.
          evaluatingStatusFormulaConditions = true;
          let applies = false;
          try { applies = evaluateConditionGroup(groupId, sourceEntry); }
          finally { evaluatingStatusFormulaConditions = false; }
          if (!applies) return;
        }
        const contributions = evaluateFormulaEffectContributions(effect, input);
        contributions.forEach(contribution => {
          const statName = String(contribution.statId || "").toUpperCase();
          const key = statusKeyMap[statName];
          if (!key || statName === "LV") return;
          const applied = Math.trunc(Number(contribution.value));
          if (!Number.isFinite(applied) || applied === 0) return;
          const signature = JSON.stringify([statName, applied, groupId || ""]);
          if (seen.has(signature)) return;
          seen.add(signature);
          status[key] += applied;
          deltas.push({
            statId: statName,
            unit: "",
            value: applied,
            sourceId: String(sourceEntry.id),
            sourceName: sourceEntry.name,
            sourceLabel: sourceEntry.label,
            effectText: String(effect["表示文"] || effect["数式"] || "")
          });
        });
      });
    });

    return { status, deltas };
  }

  const APOSTORIA_LINE_ALLOWED = {
    red:[0,1,2,3,4,5,8], green:[0,1,2,3,4,5,8], blue:[0,1,2,3,4,5,8],
    yellow:[0,1,2,3,4,5,6], aqua:[0,1,2,3,4,5,6], purple:[0,1,2,3,4,5,6]
  };

  // 各配列は [強化0%, 強化50%, 強化200%]。
  // 出典: wikiwiki『Android版・iOS版/アポストリア』ラインボーナス表。
  // 曜日ラインボーナス(+50%)はIrunaDBでは反映しない。
  // Wiki掲載値を基準点として使用し、途中の強化率は基準点間を線形補間して切り捨てる。
  const APOSTORIA_LINE_TABLES = {
    red:{
      1:{hp:[400,600,1200],def:[85,128,256],hpRegen:[10,16,32]},
      2:{hp:[750,1125,2250],def:[128,192,384],hpRegen:[20,30,60]},
      3:{hp:[1050,1575,3150],def:[149,224,448],hpRegen:[28,42,84]},
      4:{hp:[1300,1950,3900],def:[160,240,480],hpRegen:[34,52,104]},
      5:{hp:[1500,2250,4500],def:[165,248,496],hpRegen:[40,60,120]},
      8:{hp:[1800,2700,5400],def:[170,255,510],hpRegen:[48,72,147]}
    },
    green:{
      // 絶対回避・魔法回避の基礎値は検証記事より:
      // 1本=0, 2本=1, 3本=1, 4本=2, 5本=2, 8本=3.4以上。
      // 8本は記事記載の「3.4以上」を基準値3.4として扱い、最終表示は切り捨て。
      1:{avd:[20,30,60],absoluteEvasionBase:0,magicEvasionBase:0},
      2:{avd:[37,56,112],absoluteEvasionBase:1,magicEvasionBase:1},
      3:{avd:[52,78,157],absoluteEvasionBase:1,magicEvasionBase:1},
      4:{avd:[65,97,195],absoluteEvasionBase:2,magicEvasionBase:2},
      5:{avd:[75,112,225],absoluteEvasionBase:2,magicEvasionBase:2},
      8:{avd:[90,135,270],absoluteEvasionBase:3.4,magicEvasionBase:3.4}
    },
    blue:{
      1:{mp:[100,150,300],mdef:[128,192,384],mpRegen:[5,8,16]},
      2:{mp:[187,281,562],mdef:[192,288,576],mpRegen:[10,15,30]},
      3:{mp:[262,393,787],mdef:[224,336,672],mpRegen:[14,21,42]},
      4:{mp:[325,487,975],mdef:[240,360,720],mpRegen:[17,26,52]},
      5:{mp:[375,562,1125],mdef:[248,372,744],mpRegen:[20,30,60]},
      8:{mp:[450,675,1350],mdef:[255,382,765],mpRegen:[24,36,72]}
    },
    yellow:{
      1:{atk:[21,31,63],pierce:[0,0,1],power:[23,35,70]},
      2:{atk:[36,54,108],pierce:[0,1,2],power:[43,64,129]},
      3:{atk:[48,72,144],pierce:[1,1,3],power:[59,88,177]},
      4:{atk:[57,85,171],pierce:[1,2,4],power:[71,107,214]},
      5:{atk:[63,94,189],pierce:[1,2,5],power:[80,120,240]},
      6:{atk:[66,99,198],pierce:[2,3,6],power:[83,125,250]}
    },
    aqua:{
      1:{matk:[35,52,105],pierce:[0,0,1],power:[46,70,140]},
      2:{matk:[60,90,180],pierce:[0,1,2],power:[86,129,258]},
      3:{matk:[80,120,240],pierce:[1,1,3],power:[118,177,354]},
      4:{matk:[95,142,285],pierce:[1,2,4],power:[142,214,428]},
      5:{matk:[105,157,315],pierce:[1,2,5],power:[160,240,480]},
      6:{matk:[110,165,330],pierce:[2,3,6],power:[166,250,500]}
    },
    purple:{
      1:{auto:[0,0,1],aspd:[10,10,30]},2:{auto:[0,1,2],aspd:[10,20,50]},
      3:{auto:[1,1,3],aspd:[20,30,70]},4:{auto:[1,2,4],aspd:[20,40,80]},
      5:{auto:[1,2,5],aspd:[30,40,90]},6:{auto:[2,3,6],aspd:[30,50,100]}
    }
  };

  function normalizeApostoriaLineCount(color, value) {
    const n = Number(value || 0);
    return (APOSTORIA_LINE_ALLOWED[color] || [0]).includes(n) ? n : 0;
  }

  function getApostoriaLineBoostRates() {
    const rlb = Math.min(100, Math.max(0, Number(state.status.rlb || 0)));
    const glb = Math.min(100, Math.max(0, Number(state.status.glb || 0)));
    const blb = Math.min(100, Math.max(0, Number(state.status.blb || 0)));
    return {
      red:rlb*2, green:glb*2, blue:blb*2,
      yellow:rlb+glb, aqua:glb+blb, purple:rlb+blb
    };
  }

  function interpolateApostoriaValue(points, boostRate) {
    if (!Array.isArray(points) || points.length < 3) return 0;
    const b = Math.min(200, Math.max(0, Number(boostRate || 0)));
    const value = b <= 50
      ? Number(points[0]) + (Number(points[1])-Number(points[0]))*(b/50)
      : Number(points[1]) + (Number(points[2])-Number(points[1]))*((b-50)/150);
    return Math.floor(value + 1e-9);
  }

  function scaleApostoriaBaseValue(baseValue, boostRate) {
    const base = Number(baseValue || 0);
    const boost = Math.min(200, Math.max(0, Number(boostRate || 0)));
    return Math.floor(base * (1 + boost / 100) + 1e-9);
  }

  function collectApostoriaLineBonuses() {
    const boosts=getApostoriaLineBoostRates();
    const selected={
      red:normalizeApostoriaLineCount("red",state.status.lineRed),
      green:normalizeApostoriaLineCount("green",state.status.lineGreen),
      blue:normalizeApostoriaLineCount("blue",state.status.lineBlue),
      yellow:normalizeApostoriaLineCount("yellow",state.status.lineYellow),
      aqua:normalizeApostoriaLineCount("aqua",state.status.lineAqua),
      purple:normalizeApostoriaLineCount("purple",state.status.linePurple)
    };
    const rows=[];
    const push=(color,count,statId,unit,points,label)=>{
      if(!count || !points) return;
      const value=interpolateApostoriaValue(points,boosts[color]);
      if(!value) return;
      rows.push({statId,unit,value,color,count,boost:boosts[color],label,
        effectText:`${label} ${count}本 / 強化+${formatDisplayNumber(boosts[color])}%`});
    };

    let row=APOSTORIA_LINE_TABLES.red[selected.red];
    if(row){push("red",selected.red,"MaxHP","",row.hp,"赤ライン");push("red",selected.red,"DEF","",row.def,"赤ライン");push("red",selected.red,"HP自然回復","",row.hpRegen,"赤ライン");}

    row=APOSTORIA_LINE_TABLES.green[selected.green];
    if(row){
      push("green",selected.green,"AVD","",row.avd,"緑ライン");

      const absoluteEvasion = scaleApostoriaBaseValue(row.absoluteEvasionBase, boosts.green);
      if (absoluteEvasion) {
        rows.push({
          statId:"絶対回避", unit:"%", value:absoluteEvasion, color:"green",
          count:selected.green, boost:boosts.green, label:"緑ライン",
          effectText:`緑ライン ${selected.green}本 / 強化+${formatDisplayNumber(boosts.green)}%`
        });
      }

      const magicEvasion = scaleApostoriaBaseValue(row.magicEvasionBase, boosts.green);
      if (magicEvasion) {
        rows.push({
          statId:"魔法回避", unit:"%", value:magicEvasion, color:"green",
          count:selected.green, boost:boosts.green, label:"緑ライン",
          effectText:`緑ライン ${selected.green}本 / 強化+${formatDisplayNumber(boosts.green)}%`
        });
      }
    }

    row=APOSTORIA_LINE_TABLES.blue[selected.blue];
    if(row){push("blue",selected.blue,"MaxMP","",row.mp,"青ライン");push("blue",selected.blue,"MDEF","",row.mdef,"青ライン");push("blue",selected.blue,"MP自然回復","",row.mpRegen,"青ライン");}

    row=APOSTORIA_LINE_TABLES.yellow[selected.yellow];
    if(row){push("yellow",selected.yellow,"ATK","",row.atk,"黄ライン");push("yellow",selected.yellow,"物理貫通","%",row.pierce,"黄ライン");push("yellow",selected.yellow,"物理威力","",row.power,"黄ライン");}

    row=APOSTORIA_LINE_TABLES.aqua[selected.aqua];
    if(row){push("aqua",selected.aqua,"MATK","",row.matk,"水ライン");push("aqua",selected.aqua,"魔法貫通","%",row.pierce,"水ライン");push("aqua",selected.aqua,"魔法威力","",row.power,"水ライン");}

    row=APOSTORIA_LINE_TABLES.purple[selected.purple];
    if(row){push("purple",selected.purple,"オートスキル発動率","%",row.auto,"紫ライン");push("purple",selected.purple,"ASPD","%",row.aspd,"紫ライン");}

    return {boosts,selected,rows};
  }

  const STATUS_POINT_BUDGET = 1850;
  const BASE_STATUS_KEYS = ["str","agi","vit","int","dex","crt"];
  const BONUS_STATUS_KEYS = ["rlb","glb","blb"];

  function normalizeAllocatedStatusValue(key, rawValue) {
    const minimum = BASE_STATUS_KEYS.includes(key) ? 1 : 0;
    let value = Math.max(minimum, Math.floor(Number(rawValue ?? minimum) || minimum));
    if (BONUS_STATUS_KEYS.includes(key)) value = Math.min(100, value);
    return value;
  }

  function getStatusPointUsage(excludeKey = null) {
    let used = 0;
    BASE_STATUS_KEYS.forEach(key => {
      if (key === excludeKey) return;
      used += Math.max(0, normalizeAllocatedStatusValue(key, state.status[key]) - 1);
    });
    BONUS_STATUS_KEYS.forEach(key => {
      if (key === excludeKey) return;
      used += Math.max(0, normalizeAllocatedStatusValue(key, state.status[key]));
    });
    return used;
  }

  function getRemainingStatusPoints() {
    return Math.max(0, STATUS_POINT_BUDGET - getStatusPointUsage());
  }

  function clampStatusValueToBudget(key, rawValue) {
    let value = normalizeAllocatedStatusValue(key, rawValue);
    const otherUsed = getStatusPointUsage(key);
    const available = Math.max(0, STATUS_POINT_BUDGET - otherUsed);
    if (BASE_STATUS_KEYS.includes(key)) value = Math.min(value, 1 + available);
    if (BONUS_STATUS_KEYS.includes(key)) value = Math.min(value, available);
    return value;
  }

  function renderStatus() {
    const jobSelect = document.getElementById("jobSelect");
    const sortedJobs = [...state.jobs].sort(
      (a, b) => Number(a["表示順"] || 9999) - Number(b["表示順"] || 9999)
    );

    jobSelect.innerHTML = `<option value="">未選択</option>` +
      sortedJobs.map(job => `<option value="${escapeHtml(job["職業ID"])}">${escapeHtml(job["職業名"])}</option>`).join("");
    jobSelect.value = state.status.jobId;

    document.querySelectorAll("[data-status-key]").forEach(input => {
      const key = input.dataset.statusKey;
      if (BASE_STATUS_KEYS.includes(key)) state.status[key] = normalizeAllocatedStatusValue(key, state.status[key]);
      input.value = state.status[key] ?? (BASE_STATUS_KEYS.includes(key) ? 1 : 0);
    });
    const statusPointRemaining = document.getElementById("statusPointRemaining");
    if (statusPointRemaining) statusPointRemaining.textContent = `${getRemainingStatusPoints()} / ${STATUS_POINT_BUDGET} pt`;
    const lineBoostSummary = document.getElementById("apostoriaLineBoostSummary");
    if (lineBoostSummary) {
      const b = getApostoriaLineBoostRates();
      lineBoostSummary.textContent =
        `強化率：赤+${formatDisplayNumber(b.red)}% / 緑+${formatDisplayNumber(b.green)}% / 青+${formatDisplayNumber(b.blue)}% / ` +
        `黄+${formatDisplayNumber(b.yellow)}% / 水+${formatDisplayNumber(b.aqua)}% / 紫+${formatDisplayNumber(b.purple)}%`;
    }
  }


  const STAT_NAME_ALIASES = {
    "詠唱":"詠唱時間",
    "ボス物理":"ボスに物理",
    "ボス魔法":"ボスに魔法",
    "スペルバースト":"スペルバースト率",
    "物理貫通率":"物理貫通",
    "魔法貫通率":"魔法貫通",
    "魔法威力増加":"魔法威力",
    "状態異常耐性":"異常耐性",
    "割合ダメージ軽減":"割合軽減",
    "範囲ダメージ軽減":"範囲軽減",
    "最大HP":"MaxHP",
    "最大MP":"MaxMP",
    "オートスキル発動":"オートスキル発動率",
    "更にオートスキル発動":"オートスキル発動率",
    "オートスキル発":"オートスキル発動率",
    "オートスキル発動率":"オートスキル発動率"
  };

  function normalizeAbilityName(name){
    const normalized = String(name ?? "")
      .normalize("NFKC")
      .replace(/[\s　]+/g, "")
      .replace(/－/g, "-");
    const aliases = {
      "回復アイテム": "アイテム回復",
      "オートスキル": "オートスキル発動率",
      "オートスキル発": "オートスキル発動率",
      "オートスキル発動": "オートスキル発動率",
      "更にオートスキル発動": "オートスキル発動率",
      "オートスキル発動率": "オートスキル発動率"
    };
    return aliases[normalized] || normalized;
  }

  function displayStatName(statId){
    const raw = context.statMap.get(statId)?.["表示名"] || statId;
    const normalized = String(raw ?? "").normalize("NFKC");
    const aliased = STAT_NAME_ALIASES[raw] || STAT_NAME_ALIASES[normalized] || normalized;
    return normalizeAbilityName(aliased);
  }

  const TOTAL_COMPOSITES = Object.freeze({
    "ATK・MATK":["ATK","MATK"],
    "MaxHP・MP":["MaxHP","MaxMP"],
    "ボスに物理・魔法":["ボスに物理","ボスに魔法"],
    "物理・魔法貫通":["物理貫通","魔法貫通"],
    "物理・魔法耐性":["物理耐性","魔法耐性"],
    "絶対・魔法回避":["絶対回避","魔法回避"],
    "ディレイ":["スキルディレイ","アイテムディレイ"]
  });

  function canonicalTotalName(raw) {
    const name = normalizeAbilityName(raw).replace(/^更(?:に|なる)/, "").replace(/[･､、,／/]/g, "・");
    return ({
      "ボス物理":"ボスに物理", "ボス魔法":"ボスに魔法", "ボス物理・魔法":"ボスに物理・魔法",
      "MaxHP・MaxMP":"MaxHP・MP", "クリーンヒット威力":"クリーンヒットダメージ"
    })[name] || name;
  }

  function splitLegacyCondition(name) {
    const match = /^(イグナイト中|残心中|月光中|循環中)[：:、]?(.+)$/.exec(name);
    return match ? {state: match[1], name: match[2]} : null;
  }

  function currentBattleStates() {
    const active = [];
    if (document.getElementById("totalIgnite")?.checked) active.push("イグナイト中");
    for (const skill of context.skillsByJob?.get(String(state.status.jobId)) || []) {
      if (!state.selectedSkills.has(String(skill["スキルID"]))) continue;
      if (skill["スキル名"] === "残心") active.push("残心中");
      if (skill["スキル名"] === "月光斬" && skill["選択肢名"] === "月光") active.push("月光中");
    }
    return active;
  }

  function collectTotalData(mode = "selected") {
    const selectedEntries = allSelectedSourceEntries();
    const selectedIds = selectedEntries.map(entry => entry.id);
    const totals = new Map(), textOnly = [];
    const activeConditional = [], inactiveConditional = [];

    // v2.9.20: ディレイ系で「秒」と単位空欄が別能力として分裂しないように正規化。
    const normalizeTotalUnit = (statId, unit) => {
      const displayName = String(displayStatName(String(statId)) || statId || "")
        .replace(/[\s　]+/g, "")
        .replace(/－/g, "-");
      const rawUnit = String(unit ?? "").normalize("NFKC").trim();
      const lowerUnit = rawUnit.toLowerCase();
      if (["%", "percent", "pct"].includes(lowerUnit)) return "%";
      if (["オートスキル発動率", "シェルブレイク率", "ダブルアタック発動率"].includes(displayName) && rawUnit === "") return "%";
      if (["スキルディレイ", "アイテムディレイ", "ディレイ"].includes(displayName)) {
        if (["", "s", "sec", "second", "seconds", "秒"].includes(lowerUnit || rawUnit)) return "秒";
      }
      return rawUnit;
    };

    const addNumericRaw = (statId, unit, numeric, sourceInfo) => {
      const normalizedUnit = normalizeTotalUnit(statId, unit);
      const key = `${statId}__${normalizedUnit}`;
      const current = totals.get(key) || { statId, unit: normalizedUnit, value: 0, sources: [] };
      current.value += numeric;
      current.sources.push({ ...sourceInfo, unit: normalizedUnit });
      totals.set(key, current);
    };

    const addNumeric = (statId, unit, numeric, sourceInfo) => {
      const name = canonicalTotalName(displayStatName(statId));
      for (const target of TOTAL_COMPOSITES[name] || [name]) {
        addNumericRaw(target, unit, numeric, {
          ...sourceInfo, sourceAbility: name, appliedAs: target
        });
      }
    };

    const statusResult = calculateEffectiveStatus();
    const effectiveForFormula = statusResult.status;
    const statusAbilityIds = new Set(["STR", "INT", "VIT", "AGI", "DEX", "CRT"]);
    for (const sourceEntry of selectedEntries) {
      const seen = new Set();
      for (const effect of context.effectsByItem.get(sourceEntry.id) || []) {
        if (sourceEntry.id === "CR000045" && ["CREFF001551","CREFF001552"].includes(String(effect["効果ID"]))) continue;
        const statId = String(effect["能力ID"] || "");
        const legacy = splitLegacyCondition(displayStatName(statId));
        const groupId = String(effect["条件グループID"] || "");
        const group = context.conditionMap.get(groupId) || [];
        const conditionText = group.map(row => row["表示文"]).filter(Boolean).join(" ＆ ") || legacy?.state || groupId;
        const conditionIdentity = group.map(row => [
          String(row["条件項目"] || "").replace(/装備部位|EQUIP_SLOT/i, "装備箇所"),
          normalizeOperator(row["演算子"]),
          row["比較値ID"] || row["比較値"], row["論理結合"] || "AND"
        ]);
        if (legacy && !groupId) conditionIdentity.push(["状態", "=", legacy.state, "AND"]);
        const conditionKey = JSON.stringify(conditionIdentity.length ? conditionIdentity : groupId);
        const applies = (!groupId || evaluateConditionGroup(groupId, sourceEntry)) && (!legacy || currentBattleStates().includes(legacy.state));
        const values = isFormulaEffect(effect)
          ? evaluateFormulaEffectContributions(effect, effectiveForFormula).filter(row => !statusAbilityIds.has(row.statId.toUpperCase()))
          : isBlank(effect["値"]) ? [] : [{statId: legacy?.name || statId, value: Number(effect["値"])}];
        if (!values.length && !isFormulaEffect(effect) && effect["表示文"] && !conditionText) textOnly.push(String(effect["表示文"]));
        if (isFormulaEffect(effect) && !values.length && !evaluateFormulaEffectContributions(effect, effectiveForFormula).length && applies) {
          const label = effectDisplayText(effect);
          if (label) textOnly.push("未計算：" + label);
        }
        if (conditionText && !values.length) (applies ? activeConditional : inactiveConditional).push({...effect, conditionText, sourceLabel: sourceEntry.label});
        for (const row of values) {
          if (!row.statId || !Number.isFinite(row.value)) continue;
          const name = canonicalTotalName(displayStatName(row.statId));
          if (name === "オートスキル発動率" && effect["効果種類"] === "特殊" && isBlank(effect["単位"])) {
            if (applies && effect["表示文"]) textOnly.push(String(effect["表示文"]));
            continue;
          }
          const unit = normalizeTotalUnit(name, effect["単位"]);
          const value = isFormulaEffect(effect) && unit !== "秒" && !/詠唱時間|時間/.test(name) ? Math.floor(row.value + 1e-9) : row.value;
          const targets = TOTAL_COMPOSITES[name] || [name];
          const pending = targets.filter(target => {
            const signature = JSON.stringify([target, unit, value, conditionKey]);
            if (seen.has(signature)) return false;
            seen.add(signature);
            return true;
          });
          if (!pending.length) continue;
          if (conditionText) (applies ? activeConditional : inactiveConditional).push({...effect, conditionText, sourceLabel: sourceEntry.label});
          if (!applies) continue;
          for (const target of pending) addNumericRaw(target, unit, value, {
            id: sourceEntry.id, name: sourceEntry.name, label: sourceEntry.label, kind: sourceEntry.kind,
            value, unit, conditionText, sourceAbility: name, appliedAs: target,
            effectText: String(effect["表示文"] || effect["数式"] || "")
          });
        }
      }
    }

    const transformedStatus = statusResult;
    transformedStatus.deltas.forEach(delta => {
      addNumeric(delta.statId, delta.unit, delta.value, {
        id: delta.sourceId,
        name: delta.sourceName,
        label: delta.sourceLabel,
        kind: "装備数式",
        value: delta.value,
        unit: delta.unit,
        conditionText: "",
        effectText: delta.effectText
      });
    });

    const skillData = collectSelectedSkillEffects(mode);
    skillData.rows.forEach(row => {
      addNumeric(row.statId, row.unit, row.value, {
        id: row.source,
        name: row.sourceName || "スキル",
        label: row.sourceLabel || `スキル：${row.sourceName || "スキル"}`,
        kind: row.source==="pet"?"ペット":"スキル",
        value: row.value,
        unit: row.unit,
        conditionText: row.conditionText || "",
        effectText: row.effectText || ""
      });
    });
    textOnly.push(...skillData.text);
    textOnly.push(...(window.IrunaNovemberCalculation?.uncalculatedNotes(selectedEntries)||[]));
    for (const entry of selectedEntries) {
      if (!/^(DEC26ITEM|XM26_)/.test(entry.id)) continue;
      const item = context.itemsById.get(entry.id);
      if (item?.["特殊性能"]) textOnly.push((String(entry.id).startsWith("XM26_") ? "未計算：" : "") + item["名前"] + "：" + item["特殊性能"]);
    }

    // 表示名と単位が同じ能力は、元の能力IDが異なっても1行へ統合する。
    const mergedByDisplay = new Map();
    [...totals.values()].forEach(row => {
      const rawDisplayName = normalizeAbilityName(displayStatName(String(row.statId)));
      const normalizedUnit = String(row.unit ?? "").normalize("NFKC").trim();
      // v2.9.23: percentage HIT aliases are one ability.
      // Fixed-value 命中 (no % unit) remains separate.
      const displayName = normalizedUnit === "%" && ["HIT", "HIT率", "命中", "命中率"].includes(rawDisplayName)
        ? "HIT"
        : rawDisplayName;
      const mergeKey = `${displayName}__${normalizedUnit}`;
      const current = mergedByDisplay.get(mergeKey) || {
        ...row,
        statId: displayName === "HIT" ? "HIT" : row.statId,
        unit: normalizedUnit,
        value: 0,
        sources: []
      };
      current.value += Number(row.value || 0);
      current.sources.push(...(row.sources || []));
      mergedByDisplay.set(mergeKey, current);
    });

    // v3.0.26: レリック盤面ボーナス。
    const relicBoardData=collectRelicBoardBonuses();
    relicBoardData.rows.forEach((bonus,index)=>{
      const displayName=normalizeAbilityName(displayStatName(String(bonus.statId)));
      const normalizedUnit=String(bonus.unit||"").normalize("NFKC").trim();
      const mergeKey=`${displayName}__${normalizedUnit}`;
      const current=mergedByDisplay.get(mergeKey)||{statId:bonus.statId,unit:normalizedUnit,value:0,sources:[]};
      current.value+=Number(bonus.value||0);
      current.sources.push({
        id:`relic-board-${index}`,name:bonus.label,label:"レリック盤面",kind:"盤面ボーナス",
        value:bonus.value,unit:normalizedUnit,conditionText:"",effectText:bonus.effectText
      });
      mergedByDisplay.set(mergeKey,current);
    });

    // v2.9.28: アポストリアのラインボーナスを派生計算より先に加算。
    // これにより紫ラインのオートスキル発動率もダブルアタック派生値へ反映される。
    const apostoriaLineData = collectApostoriaLineBonuses();
    apostoriaLineData.rows.forEach((bonus,index)=>{
      const displayName=normalizeAbilityName(displayStatName(String(bonus.statId)));
      const normalizedUnit=String(bonus.unit||"").normalize("NFKC").trim();
      const mergeKey=`${displayName}__${normalizedUnit}`;
      const current=mergedByDisplay.get(mergeKey)||{statId:bonus.statId,unit:normalizedUnit,value:0,sources:[]};
      current.value+=Number(bonus.value||0);
      current.sources.push({
        id:`apostoria-${bonus.color}-${index}`,name:`${bonus.label} ${bonus.count}本`,
        label:"アポストリア",kind:"ラインボーナス",value:bonus.value,unit:normalizedUnit,
        conditionText:`ライン強化 +${formatDisplayNumber(bonus.boost)}%`,effectText:bonus.effectText
      });
      mergedByDisplay.set(mergeKey,current);
    });

    // v2.9.24: ダブルアタック発動率（パッシブ）は、
    // 1) スナイパーでヒドゥンスナイパーがON、または
    // 2) 装備・特殊性能などで「ダブルアタックSL+1 / SLv+1」等を取得している
    // 場合だけ表示する。スナイパーを選んだだけでは表示しない。
    const mergedRows = [...mergedByDisplay.values()];
    const isSniper = mode !== "equipment" && String(state.status.jobId || "") === "JOB004";
    const hiddenOn = mode === "selected" && isSniper && state.selectedSkills.has("SNPSK000010");
    const doubleAttackGrantText = [
      ...textOnly.map(v => String(v || "")),
      ...mergedRows.flatMap(row => (row.sources || []).map(src =>
        [src.name, src.label, src.effectText, src.conditionText].filter(Boolean).join(" ")
      ))
    ].join(" ").normalize("NFKC");
    // 「ダブルアタック威力+○%」は取得判定に含めず、SL/SLv表記があるものだけ対象。
    const hasDoubleAttackSkillGrant = /ダブルアタック\s*S(?:KILL)?L(?:V)?\.?\s*(?:\+|＋)?\s*[1-9]\d*/i.test(doubleAttackGrantText);

    // v2.9.25: 装備等の「ダブルアタック発動率+○%」は単独行で表示せず、
    // パッシブが有効な時だけ派生値へ加算する。
    const doubleAttackRateRows = mergedRows.filter(row => {
      const name = normalizeAbilityName(displayStatName(String(row.statId)));
      return ["ダブルアタック発動率", "ダブルアタック率"].includes(name)
        && (String(row.unit || "") === "%" || String(row.unit || "") === "");
    });
    const doubleAttackRateBonus = doubleAttackRateRows
      .reduce((sum, row) => sum + Number(row.value || 0), 0);
    const doubleAttackRateSources = doubleAttackRateRows
      .flatMap(row => row.sources || []);
    // standalone のダブルアタック発動率は常に隠す。
    for (const [key, row] of [...mergedByDisplay.entries()]) {
      const name = normalizeAbilityName(displayStatName(String(row.statId)));
      if (["ダブルアタック発動率", "ダブルアタック率"].includes(name)) {
        mergedByDisplay.delete(key);
      }
    }

    if (hiddenOn || hasDoubleAttackSkillGrant) {
      const finalCrtBonus = mergedRows
        .filter(row => normalizeAbilityName(displayStatName(String(row.statId))) === "CRT")
        .reduce((sum, row) => sum + Number(row.value || 0), 0);
      const finalCrt = Number(state.status.crt || 0) + finalCrtBonus;
      const finalAutoSkillRate = mergedRows
        .filter(row => {
          const name = normalizeAbilityName(displayStatName(String(row.statId)));
          return name === "オートスキル発動率";
        })
        .filter(row => String(row.unit || "") === "%" || String(row.unit || "") === "")
        .reduce((sum, row) => sum + Number(row.value || 0), 0);
      // v2.9.22: 「現在のオートスキル発動率」とヒドゥンスナイパー低下分を分けて計算。
      // mergedRows の finalAutoSkillRate にはヒドゥンスナイパー -20% が既に含まれるため、
      // ON時だけ20%を戻して現在値を求め、式の最後で -20% を明示的に適用する。
      const currentAutoSkillRate = finalAutoSkillRate + (hiddenOn ? 20 : 0);
      const hiddenPenalty = hiddenOn ? 20 : 0;
      const doubleAttackRate = 10 + finalCrt / 8 + currentAutoSkillRate - hiddenPenalty + doubleAttackRateBonus;
      mergedByDisplay.set("ダブルアタック発動率（パッシブ）__%", {
        statId: "ダブルアタック発動率（パッシブ）",
        unit: "%",
        value: doubleAttackRate,
        sources: [
          { id:"derived-da-base", name:"基礎発動率", label:"ダブルアタック（パッシブ）", kind:"計算", value:10, unit:"%", conditionText:"", effectText:"基礎発動率 10%" },
          { id:"derived-da-crt", name:`最終CRT ${formatDisplayNumber(finalCrt)}`, label:"CRT補正", kind:"計算", value:finalCrt / 8, unit:"%", conditionText:"", effectText:`CRT ${formatDisplayNumber(finalCrt)} ÷ 8` },
          { id:"derived-da-auto", name:`現在オート ${formatDisplayNumber(currentAutoSkillRate)}%`, label:"現在のオートスキル発動率", kind:"計算", value:currentAutoSkillRate, unit:"%", conditionText:"", effectText:"装備・クリスタ・アルクリスタ・レリック・スキル等のオートスキル発動率を合算" },
          ...(hiddenOn ? [{ id:"derived-da-hidden", name:"ヒドゥンスナイパー -20%", label:"ヒドゥンスナイパー", kind:"計算", value:-20, unit:"%", conditionText:"ON", effectText:"ダブルアタック発動率から20%低下" }] : []),
          ...(doubleAttackRateBonus ? [{ id:"derived-da-equipment", name:`装備等の発動率 ${formatDisplayNumber(doubleAttackRateBonus)}%`, label:"ダブルアタック発動率補正", kind:"計算", value:doubleAttackRateBonus, unit:"%", conditionText:"", effectText:"装備・クリスタ等のダブルアタック発動率を合算", sources:doubleAttackRateSources }] : [])
        ]
      });
    }

    // v3.0.49: モンク専用・シェルブレイク率へオートスキル発動率の一部を加算。
    // 現行Android/iOS版Wikiの記載「オートスキル発動率+3%毎にシェルブレイク率+1%」に準拠。
    // モンクかつシェルブレイクLv3選択時のみ、最終オートスキル発動率 ÷ 3 の整数部を加算する。
    const isMonk = String(state.status.jobId || "") === "JOB010";
    const shellBreakOn = mode !== "equipment" && isMonk && state.selectedSkills.has("MONSK000022");
    if (shellBreakOn) {
      const autoSkillRateForShell = [...mergedByDisplay.values()]
        .filter(row => {
          const name = normalizeAbilityName(displayStatName(String(row.statId)));
          return name === "オートスキル発動率"
            && (String(row.unit || "") === "%" || String(row.unit || "") === "");
        })
        .reduce((sum, row) => sum + Number(row.value || 0), 0);
      // +3%ごとに+1%。端数は破棄（例: 94% → +31%）。
      const shellAutoBonus = Math.trunc(autoSkillRateForShell / 3);
      if (shellAutoBonus !== 0) {
        let shellKey = null;
        let shellRow = null;
        for (const [key, row] of mergedByDisplay.entries()) {
          const name = normalizeAbilityName(displayStatName(String(row.statId)));
          if (name === "シェルブレイク率" && (String(row.unit || "") === "%" || String(row.unit || "") === "")) {
            shellKey = key;
            shellRow = row;
            break;
          }
        }
        if (!shellRow) {
          shellKey = "シェルブレイク率__%";
          shellRow = { statId: "シェルブレイク率", unit: "%", value: 0, sources: [] };
        }
        shellRow.value = Number(shellRow.value || 0) + shellAutoBonus;
        shellRow.sources = [...(shellRow.sources || []), {
          id: "derived-shell-auto",
          name: `オートスキル発動率 ${formatDisplayNumber(autoSkillRateForShell)}%`,
          label: "オートスキル補正",
          kind: "計算",
          value: shellAutoBonus,
          unit: "%",
          conditionText: `モンクのみ / ${formatDisplayNumber(autoSkillRateForShell)}% ÷ 3（端数破棄）`,
          effectText: `オートスキル発動率 ${formatDisplayNumber(autoSkillRateForShell)}% ÷ 3 → シェルブレイク率 +${formatDisplayNumber(shellAutoBonus)}%（端数破棄）`
        }];
        mergedByDisplay.set(shellKey, shellRow);
      }
    }

    // v2.9.26: ハイウィザード専用・マルチキャスト減衰率。
    // マルチキャスト自身の「詠唱時間+100%」は減衰判定から除外するため、
    // 通常の装備・クリスタ・スキル等から集計された最終「詠唱時間%」のみを使用する。
    const isHighWizard = String(state.status.jobId || "") === "JOB007";
    const multiCastOn = mode === "selected" && isHighWizard && state.selectedSkills.has("HWSK000026");
    if (multiCastOn) {
      const castTimeRate = [...mergedByDisplay.values()]
        .filter(row => {
          const name = normalizeAbilityName(displayStatName(String(row.statId)));
          return name === "詠唱時間" && String(row.unit || "") === "%";
        })
        .reduce((sum, row) => sum + Number(row.value || 0), 0);

      let multicastDecay = 0;
      let decayBand = "～ -109%：減衰なし";
      let nextLine = "-110%で10%減衰";

      if (castTimeRate <= -221) {
        multicastDecay = 30;
        decayBand = "-221%以下：30%減衰";
        nextLine = "最大減衰";
      } else if (castTimeRate <= -180) {
        multicastDecay = 20;
        decayBand = "-180～-220%：20%減衰";
        nextLine = "-221%で30%減衰";
      } else if (castTimeRate <= -110) {
        multicastDecay = 10;
        decayBand = "-110～-179%：10%減衰";
        nextLine = "-180%で20%減衰";
      }

      mergedByDisplay.set("マルチキャスト減衰率__%", {
        statId: "マルチキャスト減衰率",
        unit: "%",
        value: multicastDecay,
        sources: [
          {
            id: "derived-multicast-cast",
            name: `判定用詠唱時間 ${formatDisplayNumber(castTimeRate)}%`,
            label: "マルチキャスト",
            kind: "計算",
            value: castTimeRate,
            unit: "%",
            conditionText: "ハイウィザード / マルチキャストON",
            effectText: "マルチキャスト自身の詠唱時間+100%は判定から除外"
          },
          {
            id: "derived-multicast-band",
            name: decayBand,
            label: "減衰判定",
            kind: "計算",
            value: multicastDecay,
            unit: "%",
            conditionText: nextLine,
            effectText: `判定用詠唱時間 ${formatDisplayNumber(castTimeRate)}% → 減衰 ${multicastDecay}%`
          }
        ]
      });
    }

    const rows = [...mergedByDisplay.values()].sort((x,y) => {
      if (x.statId === "ダブルアタック発動率（パッシブ）") return -1;
      if (y.statId === "ダブルアタック発動率（パッシブ）") return 1;
      if (x.statId === "マルチキャスト減衰率") return -1;
      if (y.statId === "マルチキャスト減衰率") return 1;
      return (context.statMap.get(x.statId)?.["表示順"] || 9999) -
        (context.statMap.get(y.statId)?.["表示順"] || 9999);
    });
    return { mode, selectedIds, selectedEntries, rows, textOnly: [...new Set(textOnly)], activeConditional, inactiveConditional, skillCount: skillData.selected.length };
  }

  function selectedItemName(id) {
    return id ? String(context.itemsById.get(String(id))?.["名前"] || "") : "";
  }

  function renderScreenshotSummary(totalData = collectTotalData(document.getElementById("totalMode").value)) {
    if (!screenshotSummaryBody) return;
    const jobName = state.status.jobId
      ? String(context.jobMap.get(String(state.status.jobId))?.["職業名"] || "未選択")
      : "未選択";
    const statusText = [
      `Lv ${state.status.lv}`,
      `STR ${state.status.str}`, `INT ${state.status.int}`, `VIT ${state.status.vit}`,
      `AGI ${state.status.agi}`, `DEX ${state.status.dex}`, `CRT ${state.status.crt}`,
      `Rlb ${state.status.rlb || 0}`, `Glb ${state.status.glb || 0}`, `Blb ${state.status.blb || 0}`,
      `ライン 赤${state.status.lineRed || 0} 緑${state.status.lineGreen || 0} 青${state.status.lineBlue || 0} 黄${state.status.lineYellow || 0} 水${state.status.lineAqua || 0} 紫${state.status.linePurple || 0}`
    ].join(" / ");

    const equipmentRows = SLOT_DEFS.map(slot => {
      const itemName = slot.key === "decoration" ? "" : selectedItemName(state.build[slot.key]);
      const setting = state.build.equipmentSettings[slot.key] || {};
      const suffix = itemName
        ? (slot.key === "special" ? `${Number(setting.slots || 0)}s` : `+${Number(setting.refinement || 0)} / ${Number(setting.slots || 0)}s`)
        : "";
      const crystals = slot.key === "decoration" ? [] : (state.build.crystals[slot.key] || [])
        .filter(Boolean).map(id => selectedItemName(id)).filter(Boolean);
      const starName = selectedItemName(state.build.stars[slot.key]);

      // 装飾は☆能力のみ。その他は装備・クリスタ・☆能力を同じ部位行にまとめる。
      if (!itemName && !crystals.length && !starName) return "";
      const itemHtml = itemName
        ? `<span class="screenshot-item-name">${escapeHtml(itemName)} <small>${escapeHtml(suffix)}</small></span>`
        : `<span class="screenshot-item-name empty-mini">—</span>`;
      const attached = [
        ...crystals.map(name => `<span class="screenshot-attach screenshot-crystal">${escapeHtml(name)}</span>`),
        ...(starName ? [`<span class="screenshot-attach screenshot-star">${escapeHtml(starName)}</span>`] : [])
      ].join("");
      return `<li><b>${escapeHtml(slot.label)}</b>${itemHtml}<span class="screenshot-slot-tags">${attached}</span></li>`;
    }).filter(Boolean).join("");

    const alNames = [], relicNames = [];
    state.build.alCrystas.filter(Boolean).forEach(id => {
      const name = selectedItemName(id); if (name) alNames.push(name);
    });
    (state.build.buildRelics || []).forEach(id => {
      const name = selectedItemName(id); if (name) relicNames.push(name);
    });

    // スクショでは「選択肢名(Lv1等)」だけでなく、必ずスキル名とLv/状態をセット表示する。
    const skillNames = collectSelectedSkillEffects(totalData.mode).selected.map(skill => {
      const name=String(skill["スキル名"] || skill["選択肢名"] || skill["スキルID"] || "スキル").trim();
      const choice=String(skill["選択肢名"] || skill["適用Lv"] || skill["最大Lv"] || "").trim();
      if(!choice || choice===name) return name;
      return (skill.カテゴリ==="ペットスキル"?"ペット ":"")+`${name} ${choice}`;
    }).filter(Boolean);

    const totalRows = totalData.rows.filter(row => Number(row.value) !== 0).map(row => {
      const name = displayStatName(row.statId);
      const value = `${row.value > 0 ? "+" : ""}${formatDisplayNumber(row.value)}${row.unit}`;
      return `<li><span>${escapeHtml(name)}</span><b>${escapeHtml(value)}</b></li>`;
    }).join("");
    const passiveRows = totalData.textOnly.slice(0, 8).map(text => `<li class="is-text"><span>${escapeHtml(text)}</span></li>`).join("");

    screenshotSummaryBody.innerHTML = `
      <article class="screenshot-card" id="screenshotCard">
        <header><div><strong>IrunaDB</strong><span>ビルドシミュレーター</span></div><small>v${APP_VERSION}</small></header>
        <section class="screenshot-character"><b>${escapeHtml(jobName)}</b><span>${escapeHtml(statusText)}</span></section>
        <section class="screenshot-build-slots"><h4>装備・クリスタ・☆能力</h4><ul class="screenshot-equipment">${equipmentRows || '<li class="empty-mini">未選択</li>'}</ul></section>
        <div class="screenshot-section-grid">
          <section><h4>アルクリスタ</h4><p class="screenshot-tags">${alNames.length ? alNames.map(name => `<span>${escapeHtml(name)}</span>`).join("") : '<span class="empty-mini">未選択</span>'}</p></section>
          <section><h4>レリック</h4><p class="screenshot-tags">${relicNames.length ? relicNames.map(name => `<span>${escapeHtml(name)}</span>`).join("") : '<span class="empty-mini">未選択</span>'}</p></section>
          <section><h4>スキル</h4><p class="screenshot-tags">${skillNames.length ? skillNames.map(name => `<span>${escapeHtml(name)}</span>`).join("") : '<span class="empty-mini">未選択</span>'}</p></section>
        </div>
        <section><h4>合計能力${totalData.mode === "equipment" ? "（装備のみ）" : totalData.mode === "passive" ? "（装備＋パッシブ）" : ""}</h4><ul class="screenshot-totals">${totalRows || '<li class="empty-mini">能力なし</li>'}${passiveRows}</ul></section>
      </article>`;
  }

  function applySavedBuild(entry){
      state.build = { ...createEmptyBuild(), ...structuredClone(entry.build) };
      EQUIPMENT_KEYS.forEach(key => {
        state.build.equipmentSettings[key] = {
          ...(state.build.equipmentSettings[key] || {}),
          refinement: key === "special" ? 0 : 9,
          slots: Math.min(2, Math.max(0, Number(state.build.equipmentSettings[key]?.slots) || 0))
        };
      });
      state.status = { ...state.status, ...entry.status };
      state.selectedSkills = new Set(Array.isArray(entry.skills) ? entry.skills.map(String) : []);
  }

  window.IrunaComparison = {
    saved:()=>readSavedBuilds().map(x=>x?.name),
    capture(index) {
      const original={build:state.build,status:state.status,selectedSkills:state.selectedSkills};
      const saved=index==null?null:readSavedBuilds()[index];
      try {
        if(saved)applySavedBuild(saved);
        const mode=document.getElementById("totalMode"), data=collectTotalData(mode.value);
        return {
          job:context.jobMap.get(String(state.status.jobId))?.職業名||"職業未選択",
          lv:state.status.lv, mode:mode.selectedOptions[0].textContent,
          flags:currentBattleStates(),count:data.skillCount,
          items:data.selectedEntries.map(e=>[e.label,e.originalId||e.id]),
          notes:data.textOnly.length,
          rows:data.rows.map(r=>({label:displayStatName(r.statId),v:r.value,u:r.unit||"",
            details:(r.sources||[]).map(s=>[s.label,s.name,(s.value>0?"+":"")+formatDisplayNumber(s.value)+(s.unit||""),s.conditionText].filter(Boolean).join(" "))}))
        };
      } finally {Object.assign(state,original)}
    }
  };
  function renderTotals() {
    // v3.0.43: 再計算前に旧表示を消し、解除/リセット後の残像を防ぐ。
    totalEffects.innerHTML = "";
    const totalData = collectTotalData(document.getElementById("totalMode").value);
    const { selectedIds, rows, textOnly, activeConditional, inactiveConditional } = totalData;
    selectedCount.textContent = `${selectedIds.length}件＋スキル${totalData.skillCount}件`;

    const statusHtml = ["STR","INT","VIT","AGI","DEX","CRT"].map(name => {
      const input = Number(state.status[name.toLowerCase()] || 0);
      const delta = rows.find(row => row.statId === name && row.unit === "")?.value || 0;
      return `<li><b>${name}</b> ${input} ${delta < 0 ? "−" : "+"} ${Math.abs(delta)} = ${input + delta}</li>`;
    }).join("");
    const totalsHtml =
      rows.map((row, rowIndex) => {
        const name = displayStatName(row.statId);
        const icon = /HP|体力|耐性|軽減|DEF|防御/i.test(name) ? "♥" : /MP|MATK|魔法|詠唱|スペル/i.test(name) ? "✦" : /ATK|物理|クリ|攻撃|貫通/i.test(name) ? "⚔" : "＋";
        const sources = Array.isArray(row.sources) ? row.sources : [];
        const sourceHtml = sources.map(source => {
          const sourceValue = `${source.value > 0 ? "+" : ""}${formatDisplayNumber(source.value)}${source.unit || ""}`;
          const condition = source.conditionText ? `<small class="total-source-condition">条件：${escapeHtml(source.conditionText)}</small>` : "";
          const appliedFrom = source.sourceAbility && source.sourceAbility !== source.appliedAs
            ? `<small class="total-source-condition">${escapeHtml(source.sourceAbility)}から反映</small>`
            : "";
          return `<div class="total-source-row">
            <span><b>${escapeHtml(source.label)}</b><em>${escapeHtml(source.name)}</em>${condition}${appliedFrom}</span>
            <strong>${escapeHtml(sourceValue)}</strong>
          </div>`;
        }).join("");
        return `<details class="total-row total-stat-card total-breakdown" data-total-row="${rowIndex}">
          <summary>
            <span class="total-expand-icon" aria-hidden="true"></span>
            <span class="total-stat-label"><i aria-hidden="true">${icon}</i>${escapeHtml(name)}</span>
            <strong>${row.value > 0 ? "+" : ""}${escapeHtml(formatDisplayNumber(row.value))}${escapeHtml(row.unit)}</strong>
          </summary>
          <div class="total-source-list">
            <div class="total-source-title">効果の発生元 ${sources.length}件</div>
            ${sourceHtml || '<div class="total-source-empty">内訳情報なし</div>'}
          </div>
        </details>`;
      }).join("")
      +
      textOnly.map(text =>
        `<div class="total-row passive-row">
          <span>${escapeHtml(text)}</span>
          <strong>${text.startsWith('未計算：')?'未計算':'適用'}</strong>
        </div>`
      ).join("");

    const conditionLabel = effect => {
      if (effect.conditionText) return effect.conditionText;
      const group = context.conditionMap.get(String(effect["条件グループID"])) || [];
      return group
        .map(condition => condition["表示文"])
        .filter(Boolean)
        .join(" ＆ ") || effect["条件グループID"];
    };

    const activeHtml = activeConditional.length
      ? `<div class="condition-summary">
          <h3>発動中の条件付き能力</h3>
          ${activeConditional.map(effect => `
            <div class="condition-result is-active">
              <span>${escapeHtml([effect.sourceLabel, conditionLabel(effect)].filter(Boolean).join(" · "))}</span>
              <strong>${escapeHtml(effectDisplayText(effect))}</strong>
            </div>
          `).join("")}
        </div>`
      : "";

    const inactiveHtml = inactiveConditional.length
      ? `<div class="condition-summary">
          <h3>未発動の条件付き能力</h3>
          ${inactiveConditional.map(effect => `
            <div class="condition-result is-inactive">
              <span>${escapeHtml([effect.sourceLabel, conditionLabel(effect)].filter(Boolean).join(" · "))}</span>
              <strong>${escapeHtml(effectDisplayText(effect))}</strong>
            </div>
          `).join("")}
        </div>`
      : "";

    if (
      !rows.length &&
      !textOnly.length &&
      !activeConditional.length &&
      !inactiveConditional.length
    ) {
      totalEffects.innerHTML =
        `<div class="empty-total">装備を選ぶと、ここに能力の合計が表示されます。</div>`;
      renderScreenshotSummary(totalData);
      return;
    }

    totalEffects.innerHTML = `<details><summary>入力・増加量・補正後ステータス</summary><ul>${statusHtml}</ul></details>` + totalsHtml + activeHtml + inactiveHtml;
    renderScreenshotSummary(totalData);
  }
  for (const id of ["totalMode", "totalIgnite"]) document.getElementById(id).addEventListener("change", renderTotals);

  function openPicker(slotToken) {
    state.pickerSlot = slotToken;
    state.pickerQuery = "";
    state.pickerVisibleCount = 80;
    state.pickerFilters = { weaponType: "", ability: "", attribute: "", quickTag: "", sort: "name" };
    pickerSearchInput.value = "";
    const descriptor = getSlotDescriptor(slotToken);
    if (!descriptor) return;
    const isRelicPicker = descriptor.category === "レリック";
    pickerModal.classList.toggle("is-relic-picker", isRelicPicker);
    pickerModal.classList.add("is-grid-picker");
    pickerList.classList.add("is-picker-grid");
    const pickerCategoryLabel = document.getElementById("pickerCategoryLabel");
    if (pickerCategoryLabel) pickerCategoryLabel.textContent = `${descriptor.category}を選択`;
    pickerSearchInput.placeholder = `${descriptor.category}名・効果で検索`;
    pickerTitle.textContent = descriptor.label;
    renderPicker();
    pickerModal.classList.add("is-open");
    pickerModal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    setTimeout(() => pickerSearchInput.focus(), 50);
  }
  function closePicker() {
    pickerModal.classList.remove("is-open", "is-relic-picker", "is-grid-picker");
    pickerList.classList.remove("is-relic-grid", "is-picker-grid");
    pickerModal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }
  function renderPicker() {
    const descriptor = getSlotDescriptor(state.pickerSlot);
    if (!descriptor) return;
    const query = normalizeSearchText(state.pickerQuery);
    const quickTokens = String(state.pickerFilters.quickTag || "")
      .split(/\s+/).map(normalizeSearchText).filter(Boolean);

    const baseItems = state.items.filter(item => window.IrunaItemSources.visible(item) && itemMatchesSlot(item, descriptor));
    const isWeaponCategory = descriptor.category === "武器";
    const isStarCategory = descriptor.category === "☆能力";
    const supportsAbility = PICKER_ABILITY_CATEGORIES.has(descriptor.category);
    const typeFilterLabel = document.getElementById("v12TypeFilterLabel");
    const typeFilterWrap = document.getElementById("v12TypeFilterWrap");
    const abilityFilterWrap = document.getElementById("v12AbilityFilterWrap");
    const attributeFilterWrap = document.getElementById("v12AttributeFilterWrap");
    if (typeFilterLabel) typeFilterLabel.textContent = isWeaponCategory ? "武器種" : isStarCategory ? "能力種類" : "分類";
    if (typeFilterWrap) typeFilterWrap.style.display = (isWeaponCategory || isStarCategory) ? "grid" : "none";
    if (abilityFilterWrap) abilityFilterWrap.style.display = supportsAbility ? "grid" : "none";
    if (attributeFilterWrap) attributeFilterWrap.style.display = isWeaponCategory ? "grid" : "none";
    if (!isWeaponCategory && !isStarCategory) state.pickerFilters.weaponType = "";
    if (!supportsAbility) state.pickerFilters.ability = "";
    if (!isWeaponCategory) state.pickerFilters.attribute = "";
    populatePickerFilterOptions(baseItems, descriptor);

    const items = baseItems.filter(item => {
      const itemId = String(item["アイテムID"] || "");
      const searchText = context.searchIndex.get(itemId) || "";
      const pickerType = getPickerTypeValue(item, isWeaponCategory);
      const attributeId = String(item["属性ID"] || "").trim();
      const attributeName = context.attributeMap.get(attributeId)?.["属性名"] || attributeId;
      const weaponMatched = !state.pickerFilters.weaponType || pickerType === state.pickerFilters.weaponType;
      const abilityMatched = !state.pickerFilters.ability || databaseItemHasAbility(item, state.pickerFilters.ability);
      const attributeMatched = !isWeaponCategory || !state.pickerFilters.attribute || attributeName === state.pickerFilters.attribute || attributeId === state.pickerFilters.attribute;
      const queryMatched = !query || searchText.includes(query);
      const tagMatched = !quickTokens.length || quickTokens.some(token => searchText.includes(token));
      return weaponMatched && abilityMatched && attributeMatched && queryMatched && tagMatched;
    }).sort((a, b) => {
      // お気に入りは、検索条件や並び順にかかわらず先頭へ表示する。
      const aFavorite = state.favorites.has(String(a["アイテムID"] || ""));
      const bFavorite = state.favorites.has(String(b["アイテムID"] || ""));
      if (state.pickerFilters.sort !== "abilityDesc" && state.pickerFilters.sort !== "abilityAsc" && aFavorite !== bFavorite) return aFavorite ? -1 : 1;
      if (state.pickerFilters.sort === "atkDesc") return Number(b["基礎ATK"] || 0) - Number(a["基礎ATK"] || 0);
      if (state.pickerFilters.sort === "atkAsc") return Number(a["基礎ATK"] || 0) - Number(b["基礎ATK"] || 0);
      if (state.pickerFilters.sort === "abilityDesc" || state.pickerFilters.sort === "abilityAsc") {
        const rankingAbility = state.pickerFilters.ability || detectPickerAbilityFromSearch(baseItems);
        if (rankingAbility) {
          const av = getDatabaseAbilitySortValue(a, rankingAbility);
          const bv = getDatabaseAbilitySortValue(b, rankingAbility);
          const aValid = Number.isFinite(av), bValid = Number.isFinite(bv);
          if (aValid !== bValid) return aValid ? -1 : 1;
          if (aValid && bValid && av !== bv) return state.pickerFilters.sort === "abilityDesc" ? bv - av : av - bv;
        }
      }
      return String(a["名前"] || "").localeCompare(String(b["名前"] || ""), "ja");
    });

    document.querySelectorAll("[data-v12-tag]").forEach(button =>
      button.classList.toggle("is-active", button.dataset.v12Tag === state.pickerFilters.quickTag)
    );
    const count = document.getElementById("v12PickerCount");
    if (count) count.textContent = `${items.length}件`;

    const currentId = descriptor.get();
    pickerList.innerHTML =
      `<button class="picker-item is-none" type="button" data-picker-id="">
        <span><strong>未選択にする</strong><small>このスロットを解除</small></span><b>×</b>
      </button>` +
      (items.length ? items.slice(0, state.pickerVisibleCount).map(item => {
        const itemId = String(item["アイテムID"]);
        const attributeId = String(item["属性ID"] || "");
        const attributeName = context.attributeMap.get(attributeId)?.["属性名"] || attributeId;
        const basic = [
          !isBlank(item["基礎ATK"]) ? `ATK ${item["基礎ATK"]}` : "",
          !isBlank(item["基礎DEF"]) ? `DEF ${item["基礎DEF"]}` : "",
          item.reviewId ? "照合中 "+item.reviewId : "",
          item["武器種"] ? String(item["武器種"]) : "",
          attributeName ? `${attributeName}属性` : "",
          Number(item["スロット数"]) > 0 ? `Slot ${item["スロット数"]}` : ""
        ].filter(Boolean).join(" / ");
        const effects = fullEffectSummary(item, { includeConditions: true, separator: " / " });
        const description = [item["説明文"], item["特殊性能"]].filter(Boolean).map(formatFormulaText).join(" / ");
        const isFavorite = state.favorites.has(itemId);
        return `<article class="picker-card ${String(currentId) === itemId ? "is-current" : ""} ${isFavorite ? "is-favorite" : ""}">
          <button class="picker-card-favorite ${isFavorite ? "is-active" : ""}" type="button" data-picker-favorite="${escapeHtml(itemId)}" aria-label="${isFavorite ? "お気に入りから外す" : "お気に入りに追加"}" aria-pressed="${isFavorite ? "true" : "false"}" title="${isFavorite ? "お気に入りから外す" : "お気に入りに追加"}">${isFavorite ? "♥" : "♡"}</button>
          <button class="picker-card-select" type="button" data-picker-id="${escapeHtml(itemId)}">
            <span class="picker-card-head"><strong>${escapeHtml(item["名前"] || "名称未設定")}</strong><b>選択</b></span>
            ${basic ? `<span class="picker-card-basic">${escapeHtml(basic)}</span>` : ""}
            ${effects ? `<span class="picker-card-effects">${escapeHtml(effects)}</span>` : ""}
            ${description ? `<span class="picker-card-description">${escapeHtml(description)}</span>` : ""}
          </button>
          <button class="picker-card-detail" type="button" data-picker-detail="${escapeHtml(itemId)}">詳細を見る</button>
        </article>`;
      }).join("") + (state.pickerVisibleCount < items.length
        ? `<button class="button button-secondary iruna-load-more" type="button" data-picker-load-more>さらに表示（残り ${items.length - state.pickerVisibleCount}件）</button>`
        : "") : `<div class="state-card">条件に一致する装備がありません。フィルターを解除してください。</div>`);

    pickerList.querySelectorAll("[data-picker-id]").forEach(button =>
      button.addEventListener("click", () => {
        const selectedId = button.dataset.pickerId || null;
        descriptor.set(selectedId);
        closePicker();
        syncUrl(false);
        renderBuild();
      })
    );
    pickerList.querySelectorAll("[data-picker-favorite]").forEach(button =>
      button.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        const itemId = String(button.dataset.pickerFavorite || "");
        if (!itemId) return;
        if (state.favorites.has(itemId)) state.favorites.delete(itemId); else state.favorites.add(itemId);
        localStorage.setItem("irunadb.favorites", JSON.stringify([...state.favorites]));
        renderPicker();
        renderDatabase();
      })
    );
    pickerList.querySelector("[data-picker-load-more]")?.addEventListener("click", () => {
      state.pickerVisibleCount += 80;
      renderPicker();
    });
    pickerList.querySelectorAll("[data-picker-detail]").forEach(button =>
      button.addEventListener("click", () => {
        const item = context.itemsById.get(String(button.dataset.pickerDetail));
        if (item) modal.open(item, context);
      })
    );
  }

  const RG_WORKSPACE_KEY = "irunadb.rg.workspace.v1";

  function saveRgWorkspace(){
    try{
      const board=normalizeRelicBoardState();
      const data={
        savedAt:new Date().toISOString(),
        relicPlacements:(state.build.relicPlacements||[]).map(entry=>({
          itemId:String(entry.itemId||""),
          x:Number(entry.x),
          y:Number(entry.y),
          rotation:Number(entry.rotation)||0,
          color:RELIC_COLORS.includes(String(entry.color||""))?String(entry.color):"",
          enabled:entry.enabled!==false,
          patternIndex:Number(entry.patternIndex)||0
        })),
        relicBoard:{
          mode:["physical","magic"].includes(String(board.mode||""))?String(board.mode):"none",
          red:Number(board.red)||0,
          yellow:Number(board.yellow)||0,
          white:Number(board.white)||0,
          blue:Number(board.blue)||0,
          green:Number(board.green)||0,
          black:Number(board.black)||0,
          blocked:Array.isArray(board.blocked)&&board.blocked.length===49
            ? board.blocked.map(Boolean)
            : Array(49).fill(false)
        }
      };
      localStorage.setItem(RG_WORKSPACE_KEY,JSON.stringify(data));
    }catch(error){
      console.warn("RG作業内容の保存に失敗しました",error);
    }
  }

  function restoreRgWorkspace(){
    let saved=null;
    try{
      saved=JSON.parse(localStorage.getItem(RG_WORKSPACE_KEY)||"null");
    }catch(error){
      console.warn("RG作業内容の読込に失敗しました。保存データは保護のため削除しません",error);
      return false;
    }
    if(!saved || typeof saved!=="object") return false;

    const savedBoard=saved.relicBoard||{};
    state.build.relicBoard={
      mode:["physical","magic"].includes(String(savedBoard.mode||""))?String(savedBoard.mode):"none",
      red:Number(savedBoard.red)||0,
      yellow:Number(savedBoard.yellow)||0,
      white:Number(savedBoard.white)||0,
      blue:Number(savedBoard.blue)||0,
      green:Number(savedBoard.green)||0,
      black:Number(savedBoard.black)||0,
      blocked:Array.isArray(savedBoard.blocked)&&savedBoard.blocked.length===49
        ? savedBoard.blocked.map(Boolean)
        : Array(49).fill(false)
    };

    const list=Array.isArray(saved.relicPlacements)?saved.relicPlacements:[];
    state.build.relicPlacements=list
      .map((entry,index)=>{
        const itemId=String(entry?.itemId||"");
        if(!itemId || !context.itemsById.has(itemId)) return null;
        return {
          uid:`local${Date.now()}_${index}`,
          itemId,
          x:Number.isFinite(Number(entry?.x))?Number(entry.x):-20,
          y:Number.isFinite(Number(entry?.y))?Number(entry.y):-20,
          rotation:((Number(entry?.rotation)||0)%4+4)%4,
          color:RELIC_COLORS.includes(String(entry?.color||""))?String(entry.color):"",
          enabled:entry?.enabled!==false,
          patternIndex:Math.max(0,Number(entry?.patternIndex)||0)
        };
      })
      .filter(Boolean)
      .slice(0,15);

    state.selectedRelicUid=null;
    relicV3Candidates=[];
    relicV3CandidateIndex=0;
    updateRelicBoardAutoCounts();
    return state.build.relicPlacements.length>0 || state.build.relicBoard.mode!=="none";
  }


  // v3.0.53: capture actual editor state; compactBuild() is a URL serializer.
  let environmentReady = false;
  function captureEnvironmentCurrent() {
    return JSON.parse(JSON.stringify({build: state.build, status: state.status, skills: [...state.selectedSkills],
      candidates: relicV3Candidates, candidateIndex: relicV3Candidates.length ? relicV3CandidateIndex % relicV3Candidates.length : 0,
      buildName: document.getElementById('buildNameInput')?.value || '',
      rgName: document.getElementById('rgSaveNameInput')?.value || ''}));
  }
  function restoreEnvironmentCurrent() {
    const raw = localStorage.getItem(window.IrunaEnvironment.DRAFT);
    if (!raw) return;
    try {
      window.IrunaEnvironment.validateValue(window.IrunaEnvironment.DRAFT, raw);
      const value = JSON.parse(raw);
      state.build = {...createEmptyBuild(), ...value.build}; state.status = {...state.status, ...value.status};
      state.selectedSkills = new Set(value.skills); state.selectedRelicUid = null;
      relicV3Candidates = value.candidates || []; relicV3CandidateIndex = value.candidateIndex || 0;
      document.getElementById('buildNameInput').value = value.buildName || '';
      document.getElementById('rgSaveNameInput').value = value.rgName || '';
    } catch (error) { console.warn('編集中の環境を復元できませんでした。保存データは保持します', error); }
  }
  window.IrunaCatalogBridge = {
    show: setView,
    openItem(id) {
      const item = context.itemsById.get(window.IrunaItemSources.canonical(String(id)));
      if (!item) return false;
      modal.open(item, context); return true;
    }
  };
  window.IrunaEnvironmentBridge = {capture: captureEnvironmentCurrent, ready: () => environmentReady};

  function compactBuild() {
    const build = {};
    EQUIPMENT_KEYS.forEach(key => {
      if (state.build[key]) build[key] = String(state.build[key]);
    });
    build.crystals = Object.fromEntries(EQUIPMENT_KEYS.map(key => [
      key,
      state.build.crystals[key].map(value => value ? String(value) : null)
    ]));
    build.stars = Object.fromEntries(EQUIPMENT_KEYS.map(key => [
      key,
      state.build.stars[key] ? String(state.build.stars[key]) : null
    ]));
    build.equipmentSettings = Object.fromEntries(EQUIPMENT_KEYS.map(key => [
      key,
      {
        refinement: key === "special" ? 0 : 9,
        slots: Number(state.build.equipmentSettings[key]?.slots || 0)
      }
    ]));
    build.alCrystas = state.build.alCrystas.map(value => value ? String(value) : null);
    build.buildRelics = (state.build.buildRelics || []).map(value=>String(value)).slice(0,15);
    build.relicBoardBonus = { ...normalizeBuildRelicBoardBonus() };
    build.relicPlacements = state.build.relicPlacements.map(entry => ({
      itemId: String(entry.itemId),
      x: Number(entry.x),
      y: Number(entry.y),
      rotation: Number(entry.rotation) || 0,
      color: RELIC_COLORS.includes(String(entry.color||"")) ? String(entry.color) : "",
      enabled: entry.enabled!==false,
      patternIndex: Number(entry.patternIndex)||0
    }));
    build.relicBoard = { ...(state.build.relicBoard || {}) };
    return { build, status: { ...state.status }, skills: [...state.selectedSkills] };
  }
  function syncUrl(push) {
    saveRgWorkspace();
    if (environmentReady) {
      try { localStorage.setItem(window.IrunaEnvironment.DRAFT, JSON.stringify(captureEnvironmentCurrent())); }
      catch (error) { console.warn('編集中ビルドの保存に失敗しました', error); }
    }
    const url = new URL(location.href); const payload = compactBuild();
    const hasBuild = allSelectedIds().length > 0 ||
      (state.build.relicPlacements?.length || 0) > 0 ||
      (state.build.relicBoard?.mode && state.build.relicBoard.mode !== "none") ||
      EQUIPMENT_KEYS.some(key => {
        const setting = state.build.equipmentSettings[key];
        return Number(setting?.slots || 0) !== 0;
      });
    const hasStatus = payload.status.jobId || payload.status.lv !== 1 ||
      ["str","int","vit","agi","dex","crt","rlb","glb","blb","lineRed","lineGreen","lineBlue","lineYellow","lineAqua","linePurple"].some(key => Number(payload.status[key] || 0) !== 0);
    if (hasBuild || hasStatus) url.searchParams.set("build", encodeBuild(payload)); else url.searchParams.delete("build");
    history[push ? "pushState" : "replaceState"]({}, "", url);
  }
  function restoreBuildFromUrl() {
    const encoded = new URL(location.href).searchParams.get("build"); if (!encoded) return;
    try {
      const decoded = decodeBuild(encoded);
      const decodedBuild = decoded?.build || decoded || {};
      const decodedStatus = decoded?.status || {};
      state.selectedSkills = new Set(Array.isArray(decoded?.skills) ? decoded.skills.map(String) : []);
      SLOT_DEFS.forEach(slot => {
        const id = decodedBuild?.[slot.key];
        state.build[slot.key] = id && context.itemsById.has(String(id)) ? String(id) : null;
      });
      EQUIPMENT_KEYS.forEach(key => {
        const savedSetting = decodedBuild?.equipmentSettings?.[key] || {};
        state.build.equipmentSettings[key] = {
          refinement: key === "special" ? 0 : 9,
          slots: Math.min(2, Math.max(0, Number(savedSetting.slots) || 0))
        };
        const values = decodedBuild?.crystals?.[key] || [];
        state.build.crystals[key] = [0, 1].map(index => {
          const id = values[index];
          const enabled = index < state.build.equipmentSettings[key].slots;
          return enabled && id && context.itemsById.has(String(id)) ? String(id) : null;
        });
        const starId = decodedBuild?.stars?.[key];
        state.build.stars[key] = starId && context.itemsById.has(String(starId)) ? String(starId) : null;
      });
      state.build.alCrystas = Array.from({ length: 5 }, (_, index) => {
        const id = decodedBuild?.alCrystas?.[index];
      const savedBuildRelics=Array.isArray(decodedBuild?.buildRelics)
        ? decodedBuild.buildRelics
        : (Array.isArray(decodedBuild?.relicPlacements) ? decodedBuild.relicPlacements.map(entry=>entry?.itemId) : []);
      state.build.buildRelics=savedBuildRelics
        .map(String)
        .filter(id=>context.itemsById.has(id))
        .slice(0,15);
      const savedBoardBonus=decodedBuild?.relicBoardBonus||{};
      state.build.relicBoardBonus={
        mode:["physical","magic"].includes(String(savedBoardBonus.mode||""))?String(savedBoardBonus.mode):"none",
        red:clampBuildRelicBoardCount("red",savedBoardBonus.red),
        yellow:clampBuildRelicBoardCount("yellow",savedBoardBonus.yellow),
        white:clampBuildRelicBoardCount("white",savedBoardBonus.white),
        blue:clampBuildRelicBoardCount("blue",savedBoardBonus.blue),
        green:clampBuildRelicBoardCount("green",savedBoardBonus.green),
        black:clampBuildRelicBoardCount("black",savedBoardBonus.black)
      };
        return id && context.itemsById.has(String(id)) ? String(id) : null;
      });
      const savedRelicBoard=decodedBuild?.relicBoard || {};
      state.build.relicBoard = {
        mode:["physical","magic"].includes(savedRelicBoard.mode) ? savedRelicBoard.mode : "none",
        red:Number(savedRelicBoard.red)||0,
        yellow:Number(savedRelicBoard.yellow)||0,
        white:Number(savedRelicBoard.white)||0,
        blue:Number(savedRelicBoard.blue)||0,
        green:Number(savedRelicBoard.green)||0,
        black:Number(savedRelicBoard.black)||0,
        blocked:Array.isArray(savedRelicBoard.blocked)&&savedRelicBoard.blocked.length===49
          ? savedRelicBoard.blocked.map(Boolean) : Array(49).fill(false)
      };
      state.build.relicPlacements = [];
      const savedPlacements = Array.isArray(decodedBuild?.relicPlacements)
        ? decodedBuild.relicPlacements
        : [];
      savedPlacements.forEach((entry, index) => {
        const itemId = String(entry?.itemId || "");
        const candidate = {
          uid: `saved${index}`,
          itemId,
          x: Number(entry?.x) || 0,
          y: Number(entry?.y) || 0,
          rotation: Number(entry?.rotation) || 0,
          color: RELIC_COLORS.includes(String(entry?.color||"")) ? String(entry.color) : "",
          enabled: entry?.enabled!==false,
          patternIndex: Number(entry?.patternIndex)||0
        };
        if (context.itemsById.has(itemId)) {
          const isUnplaced = candidate.x < 0 || candidate.y < 0;
          if (isUnplaced || canPlaceRelic(candidate)) state.build.relicPlacements.push(candidate);
        }
      });

      // v2.6.5の旧URL（15個のレリック枠）も可能な範囲で自動配置する
      if (!savedPlacements.length && Array.isArray(decodedBuild?.relics)) {
        decodedBuild.relics.filter(Boolean).forEach((id, index) => {
          const itemId = String(id);
          const position = context.itemsById.has(itemId) ? findRelicPosition(itemId) : null;
          if (position) state.build.relicPlacements.push({ uid: `legacy${index}`, ...position, color:"" });
        });
      }
      state.status = {
        jobId: String(decodedStatus.jobId || ""),
        lv: Number(decodedStatus.lv ?? 1),
        str: Number(decodedStatus.str ?? 0),
        int: Number(decodedStatus.int ?? 0),
        vit: Number(decodedStatus.vit ?? 0),
        agi: Number(decodedStatus.agi ?? 0),
        dex: Number(decodedStatus.dex ?? 0),
        crt: Number(decodedStatus.crt ?? 0),
        rlb: Math.min(100, Math.max(0, Number(decodedStatus.rlb ?? 0))),
        glb: Math.min(100, Math.max(0, Number(decodedStatus.glb ?? 0))),
        blb: Math.min(100, Math.max(0, Number(decodedStatus.blb ?? 0))),
        lineRed: normalizeApostoriaLineCount("red", decodedStatus.lineRed),
        lineGreen: normalizeApostoriaLineCount("green", decodedStatus.lineGreen),
        lineBlue: normalizeApostoriaLineCount("blue", decodedStatus.lineBlue),
        lineYellow: normalizeApostoriaLineCount("yellow", decodedStatus.lineYellow),
        lineAqua: normalizeApostoriaLineCount("aqua", decodedStatus.lineAqua),
        linePurple: normalizeApostoriaLineCount("purple", decodedStatus.linePurple)
      };
      document.getElementById("shareMessage").textContent = "共有URLの装備構成とステータスを読み込みました。";
    }
    catch (error) { console.warn("共有URLの復元に失敗", error); document.getElementById("shareMessage").textContent = "共有URLの形式を読み込めませんでした。"; }
  }

  function renderDatabase() {
    ui.renderTabs(state.activeCategory, category => { state.activeCategory = category; if(category !== "すべて")document.getElementById("databaseItemType").value=""; renderDatabase(); });
    let filtered = ui.filterItems(state.items.filter(window.IrunaItemSources.visible), state.activeCategory, state.searchQuery, context.searchIndex);
    filtered = filtered.filter(item => {
      const itemType = document.getElementById("databaseItemType")?.value || "";
      if (itemType && window.IrunaItemFilters.kind(item) !== itemType) return false;
      if (!window.IrunaItemFilters.matches(item,document.getElementById("databaseEffect")?.value || "",document.getElementById("databaseEffectSearch")?.value || "")) return false;
      const typeFilter = String(state.databaseFilters.weaponType || "");
      const attributeId = String(item["属性ID"] || "");
      const attributeName = context.attributeMap.get(attributeId)?.["属性名"] || attributeId;
      let typeMatch = true;
      if (typeFilter.startsWith("ability:")) typeMatch = databaseItemHasAbility(item, typeFilter.slice(8));
      else if (typeFilter.startsWith("special:")) typeMatch = databaseItemHasSpecialType(item, typeFilter.slice(8));
      return typeMatch
        && (!state.databaseFilters.attribute || attributeName === state.databaseFilters.attribute || attributeId === state.databaseFilters.attribute)
        && (!state.databaseFilters.favoriteOnly || state.favorites.has(String(item["アイテムID"] || "")));
    });
    const rankingAbility = getDatabaseRankingAbility();
    filtered.sort((a,b) => {
      const sort = state.databaseFilters.sort;
      const aFavorite = state.favorites.has(String(a["アイテムID"] || ""));
      const bFavorite = state.favorites.has(String(b["アイテムID"] || ""));
      // 能力値ランキング時だけは順位を崩さない。お気に入りは同値のタイブレークに使う。
      // それ以外は従来どおり、お気に入りを先頭へ表示する。
      if (sort !== "abilityDesc" && sort !== "abilityAsc" && aFavorite !== bFavorite) return aFavorite ? -1 : 1;
      if (sort === "atkDesc") return Number(b["基礎ATK"]||0)-Number(a["基礎ATK"]||0);
      if (sort === "atkAsc") return Number(a["基礎ATK"]||0)-Number(b["基礎ATK"]||0);
      if (sort === "defDesc") return Number(b["基礎DEF"]||0)-Number(a["基礎DEF"]||0);
      if (sort === "defAsc") return Number(a["基礎DEF"]||0)-Number(b["基礎DEF"]||0);
      if ((sort === "abilityDesc" || sort === "abilityAsc") && rankingAbility) {
        const av = getDatabaseAbilitySortValue(a, rankingAbility);
        const bv = getDatabaseAbilitySortValue(b, rankingAbility);
        const aValid = Number.isFinite(av), bValid = Number.isFinite(bv);
        if (aValid !== bValid) return aValid ? -1 : 1;
        if (aValid && bValid && av !== bv) return sort === "abilityDesc" ? bv - av : av - bv;
        if (aFavorite !== bFavorite) return aFavorite ? -1 : 1;
      }
      return String(a["名前"]||"").localeCompare(String(b["名前"]||""), "ja");
    });
    const appliedIds = new Set(allSelectedIds().map(id=>window.IrunaItemSources.canonical(String(id))));
    ui.renderItems(filtered, context, item => modal.open(item, context), state.favorites, toggleFavorite, appliedIds);
  }

  function updateDatabaseInfo(meta = {}) {
    const sourceNames = { static: "GitHub Pages（静的JSON）", all: "Apps Script（一括）", sequential: "Apps Script（互換）", cache: "ブラウザ保存データ" };
    const source = document.getElementById("dbSourceInfo");
    const version = document.getElementById("dbVersionInfo");
    const updated = document.getElementById("dbUpdatedInfo");
    if (source) source.textContent = sourceNames[meta.source] || meta.source || "-";
    if (version) version.textContent = meta.version || meta.dataVersion || "-";
    const rawDate = meta.generatedAt || meta.updatedAt || "";
    if (updated) {
      if (!rawDate) updated.textContent = "-";
      else {
        const date = new Date(rawDate);
        updated.textContent = Number.isNaN(date.getTime()) ? rawDate : date.toLocaleString("ja-JP");
      }
    }
  }

  function applyData(data, connectionText, meta = {}) {
    for (const [key, value] of Object.entries(data)) {
      if (!Array.isArray(value)) throw new Error(`${key}のデータ形式が正しくありません`);
    }
    Object.assign(state, data);
    const catalogItems = [...(window.IRUNA_ADDITIONS_110?.items || []),...(window.IRUNA_ADDITIONS_109?.items || []),...(window.IRUNA_CATALOG_DATA?.items || []),...(window.IRUNA_LOCATION_DATA?.items || []),...(window.IRUNA_WIKI_DATA?.items || []),...(window.IRUNA_EQUIPMENT_3087 || []),...(window.IRUNA_EVENT_ITEMS_3088 || []),...(window.IRUNA_LATEST_ITEMS_3094 || []),...(window.IRUNA_UPDATE_20261125?.items || [])];
    const existingIds = new Set(state.items.map(item => String(item["アイテムID"])));
    state.items = [...state.items, ...catalogItems.filter(item => item["有効"] !== false && !existingIds.has(String(item["アイテムID"])))];
    state.items = state.items.map(window.IrunaItemFilters.overlay);
    if(window.IrunaWikiData){state.items=state.items.map(window.IrunaWikiData.overlayItem);state.effects=window.IrunaWikiData.mergeEffects(state.effects);}
    if(window.IrunaNovemberCalculation)state.effects=window.IrunaNovemberCalculation.mergeEffects(state.effects);
    state.effects = [...state.effects, ...(window.IRUNA_DECEMBER_PRODUCTION_EFFECTS || []), ...(window.IRUNA_XMAS_2026_EFFECTS || []), ...(window.IRUNA_ADDITIONS_109?.effects || []), ...(window.IRUNA_ADDITIONS_110?.effects || [])];
    if (window.IRUNA_ADDITIONS_109) state.conditions = [...state.conditions, ...window.IRUNA_ADDITIONS_109.conditions];
    const corrections = window.IRUNA_BUILD_VERIFIED_EFFECTS;
    if (corrections) {
      state.effects = state.effects.map(effect => {
        const correction = corrections.effectCorrections[effect["効果ID"]];
        return correction ? {...effect, ...correction} : effect;
      });
      const ids = new Set(state.effects.map(effect => effect["効果ID"]));
      state.effects = [...state.effects, ...corrections.effects.filter(effect => !ids.has(effect["効果ID"]))];
      const conditionIds = new Set(state.conditions.map(condition => condition["条件ID"]));
      state.conditions = [...state.conditions, ...corrections.conditions.filter(condition => !conditionIds.has(condition["条件ID"]))];
    }
    mergeJobMaster();
    state.items = window.IrunaItemSources.prepare(state.items);
    state.favorites = new Set([...state.favorites].map(window.IrunaItemSources.canonical));
    buildIndexes();
    window.IrunaItemFilters.setContext(context);
    window.IrunaCatalog?.setEquipmentData(state.items,state.attributes);
    initializeSkillData();
    populateDatabaseFilters();
    const hasUrlBuild=new URL(location.href).searchParams.has("build");
    restoreBuildFromUrl();
    if(!hasUrlBuild) { restoreRgWorkspace(); restoreEnvironmentCurrent(); }
    environmentReady = true;
    renderDatabase();
    renderStatus();
    renderBuild();
    ui.setConnectionStatus("online", connectionText);
    updateDatabaseInfo(meta);
  }

  const SAVED_BUILD_KEY = "irunadb.savedBuilds.v21";

  function readSavedBuilds() {
    try {
      const value = JSON.parse(localStorage.getItem(SAVED_BUILD_KEY) || "[]");
      const builds = Array.isArray(value) ? value : [];
      while (builds.length < 3) builds.push(null);
      return builds;
    } catch (error) {
      console.warn("保存ビルドを初期化しました", error);
      return [null, null, null];
    }
  }

  function writeSavedBuilds(builds) {
    localStorage.setItem(SAVED_BUILD_KEY, JSON.stringify(builds));
  }

  function renderSavedBuildSlots() {
    const container = document.getElementById("savedBuildSlots");
    if (!container) return;
    const saved = readSavedBuilds();
    container.innerHTML = saved.map((entry, index) => {
      const title = entry?.name || `保存枠 ${index + 1}`;
      const meta = entry?.savedAt ? new Date(entry.savedAt).toLocaleString("ja-JP") : "未保存";
      return `<article class="saved-build-slot ${entry ? "has-data" : ""}">
        <div><strong>${escapeHtml(title)}</strong><small>${escapeHtml(meta)}</small></div>
        <div class="saved-build-actions">
          <button type="button" class="button button-primary compact-button" data-save-build="${index}">保存</button>
          <button type="button" class="button button-secondary compact-button" data-load-build="${index}" ${entry ? "" : "disabled"}>読込</button>
          <button type="button" class="icon-button danger-icon" data-delete-build="${index}" ${entry || index >= 3 ? "" : "disabled"} aria-label="削除">×</button>
        </div>
      </article>`;
    }).join("");

    container.querySelectorAll("[data-save-build]").forEach(button => button.addEventListener("click", () => {
      const index = Number(button.dataset.saveBuild);
      const builds = readSavedBuilds();
      const input = document.getElementById("buildNameInput");
      const fallback = `ビルド ${index + 1}`;
      builds[index] = {
        name: String(input?.value || fallback).trim() || fallback,
        savedAt: new Date().toISOString(),
        build: JSON.parse(JSON.stringify(state.build)),
        status: JSON.parse(JSON.stringify(state.status)),
        skills: [...state.selectedSkills]
      };
      writeSavedBuilds(builds);
      renderSavedBuildSlots();
    }));
    container.querySelectorAll("[data-load-build]").forEach(button => button.addEventListener("click", () => {
      const entry = readSavedBuilds()[Number(button.dataset.loadBuild)];
      if (!entry) return;
      applySavedBuild(entry);
      state.selectedRelicUid = null;
      const input = document.getElementById("buildNameInput");
      if (input) input.value = entry.name || "";
      renderStatus(); renderBuild(); syncUrl(false); setView("build");
    }));
    container.querySelectorAll("[data-delete-build]").forEach(button => button.addEventListener("click", () => {
      const index = Number(button.dataset.deleteBuild);
      const builds = readSavedBuilds();
      if (index < 3) builds[index] = null;
      else builds.splice(index, 1);
      while (builds.length < 3) builds.push(null);
      writeSavedBuilds(builds);
      renderSavedBuildSlots();
    }));
  }

  const SAVED_RG_KEY = "irunadb.savedRgSlots.v1";

  function readSavedRgSlots(){
    try{
      const value=JSON.parse(localStorage.getItem(SAVED_RG_KEY)||"[]");
      const slots=Array.isArray(value)?value:[];
      while(slots.length<3) slots.push(null);
      return slots;
    }catch(error){
      console.warn("レリック保存枠を初期化しました",error);
      return [null,null,null];
    }
  }

  function writeSavedRgSlots(slots){
    localStorage.setItem(SAVED_RG_KEY,JSON.stringify(slots));
  }

  function snapshotRgWorkspace(){
    const board=normalizeRelicBoardState();
    return {
      relicPlacements:(state.build.relicPlacements||[]).map(entry=>({
        itemId:String(entry.itemId||""),
        x:Number(entry.x),
        y:Number(entry.y),
        rotation:Number(entry.rotation)||0,
        color:RELIC_COLORS.includes(String(entry.color||""))?String(entry.color):"",
        enabled:entry.enabled!==false,
        patternIndex:Number(entry.patternIndex)||0
      })),
      relicBoard:{
        mode:["physical","magic"].includes(String(board.mode||""))?String(board.mode):"none",
        red:Number(board.red)||0,yellow:Number(board.yellow)||0,white:Number(board.white)||0,
        blue:Number(board.blue)||0,green:Number(board.green)||0,black:Number(board.black)||0,
        blocked:Array.isArray(board.blocked)&&board.blocked.length===49?board.blocked.map(Boolean):Array(49).fill(false)
      }
    };
  }

  function loadRgSnapshot(snapshot){
    if(!snapshot) return false;
    const board=snapshot.relicBoard||{};
    state.build.relicBoard={
      mode:["physical","magic"].includes(String(board.mode||""))?String(board.mode):"none",
      red:Number(board.red)||0,yellow:Number(board.yellow)||0,white:Number(board.white)||0,
      blue:Number(board.blue)||0,green:Number(board.green)||0,black:Number(board.black)||0,
      blocked:Array.isArray(board.blocked)&&board.blocked.length===49?board.blocked.map(Boolean):Array(49).fill(false)
    };
    const rows=Array.isArray(snapshot.relicPlacements)?snapshot.relicPlacements:[];
    state.build.relicPlacements=rows.map((entry,index)=>{
      const itemId=String(entry?.itemId||"");
      if(!context.itemsById.has(itemId)) return null;
      return {
        uid:`rgslot_${Date.now()}_${index}`,
        itemId,
        x:Number.isFinite(Number(entry?.x))?Number(entry.x):-20,
        y:Number.isFinite(Number(entry?.y))?Number(entry.y):-20,
        rotation:((Number(entry?.rotation)||0)%4+4)%4,
        color:RELIC_COLORS.includes(String(entry?.color||""))?String(entry.color):"",
        enabled:entry?.enabled!==false,
        patternIndex:Math.max(0,Number(entry?.patternIndex)||0)
      };
    }).filter(Boolean).slice(0,15);

    state.selectedRelicUid=null;
    relicManualPlacementMode=false;
    relicManualPreviewIndex=null;
    relicManualDraftRotation=null;
    relicManualDraftCandidate=null;
    relicManualPreviewFrozen=false;
    relicV3Candidates=[];
    relicV3CandidateIndex=0;
    updateRelicBoardAutoCounts();
    saveRgWorkspace();
    syncUrl(false);
    renderBuild();
    setView("relic");
    return true;
  }

  function renderSavedRgSlots(){
    const container=document.getElementById("savedRgSlots");
    if(!container) return;
    const slots=readSavedRgSlots();
    container.innerHTML=slots.map((entry,index)=>{
      const title=entry?.name||`保存枠 ${index+1}`;
      const meta=entry?.savedAt?new Date(entry.savedAt).toLocaleString("ja-JP"):"未保存";
      const count=entry?.workspace?.relicPlacements?.length||0;
      return `<article class="saved-build-slot ${entry?"has-data":""}">
        <div><strong>${escapeHtml(title)}</strong><small>${escapeHtml(meta)}${entry?` / ${count}候補`:""}</small></div>
        <div class="saved-build-actions">
          <button type="button" class="button button-primary compact-button" data-save-rg="${index}">保存</button>
          <button type="button" class="button button-secondary compact-button" data-load-rg="${index}" ${entry?"":"disabled"}>読込</button>
          <button type="button" class="icon-button danger-icon" data-delete-rg="${index}" ${entry||index>=3?"":"disabled"} aria-label="削除">×</button>
        </div>
      </article>`;
    }).join("");

    container.querySelectorAll("[data-save-rg]").forEach(button=>button.addEventListener("click",()=>{
      const index=Number(button.dataset.saveRg);
      const slots=readSavedRgSlots();
      const input=document.getElementById("rgSaveNameInput");
      const fallback=`RG ${index+1}`;
      slots[index]={
        name:String(input?.value||fallback).trim()||fallback,
        savedAt:new Date().toISOString(),
        workspace:snapshotRgWorkspace()
      };
      writeSavedRgSlots(slots);
      renderSavedRgSlots();
      if(relicMessage) relicMessage.textContent=`${slots[index].name} をレリック保存枠へ保存しました。`;
    }));

    container.querySelectorAll("[data-load-rg]").forEach(button=>button.addEventListener("click",()=>{
      const entry=readSavedRgSlots()[Number(button.dataset.loadRg)];
      if(!entry) return;
      loadRgSnapshot(entry.workspace);
      const input=document.getElementById("rgSaveNameInput");
      if(input) input.value=entry.name||"";
      if(relicMessage) relicMessage.textContent=`${entry.name||"保存レリック"}を読み込みました。`;
    }));

    container.querySelectorAll("[data-delete-rg]").forEach(button=>button.addEventListener("click",()=>{
      const index=Number(button.dataset.deleteRg);
      const slots=readSavedRgSlots();
      if(index<3) slots[index]=null;
      else slots.splice(index,1);
      while(slots.length<3) slots.push(null);
      writeSavedRgSlots(slots);
      renderSavedRgSlots();
    }));
  }

  function setupV21Navigation() {
    document.querySelectorAll(".main-tab").forEach(tab => tab.addEventListener("click", () => setView(tab.dataset.view)));
    document.getElementById("rgOnboardingOpen")?.addEventListener("click",()=>setView("relic"));
    document.getElementById("rgOnboardingDismiss")?.addEventListener("click",markRgOnboardingSeen);
    updateRgOnboarding();
    const addSlotButton = document.getElementById("addSavedBuildSlotButton");
    addSlotButton?.addEventListener("click", () => {
      const builds = readSavedBuilds();
      builds.push(null);
      writeSavedBuilds(builds);
      renderSavedBuildSlots();
    });
    renderSavedBuildSlots();

    const addRgSlotButton=document.getElementById("addSavedRgSlotButton");
    addRgSlotButton?.addEventListener("click",()=>{
      const slots=readSavedRgSlots();
      slots.push(null);
      writeSavedRgSlots(slots);
      renderSavedRgSlots();
    });
    renderSavedRgSlots();
  }

  async function loadData(options = {}) {
    const force = options === true || options?.force === true;
    if (!api || typeof api.readCache !== "function" || typeof api.getInitialData !== "function") {
      console.error("IrunaApiの初期化に失敗しています。config/api.jsの読込を確認してください。");
      ui?.renderError?.("アプリ初期化エラー：DB読込モジュールを読み込めませんでした。ページを再読み込みしてください。");
      return;
    }
    const cached = !force ? api.readCache() : null;
    let cacheShown = false;

    if (cached) {
      try {
        applyData(cached.data, "保存データ表示中", { ...(cached.meta || {}), source: "cache" });
        cacheShown = true;
      } catch (error) {
        console.warn("保存データの初期化に失敗したため破棄します", error);
        api.clearCache();
      }
    }

    if (!cacheShown) {
      ui.renderLoading();
      ui.setConnectionStatus("loading", "接続中");
    } else {
      ui.setConnectionStatus("loading", "最新データ確認中");
    }

    try {
      const result = await api.getInitialData();
      const connectionLabel = result.meta.source === "static"
        ? "GitHub静的DB"
        : result.meta.source === "all" ? "GAS一括取得" : "GAS互換取得";

      // v2.9.19: 起動時にキャッシュを描画済みで、取得したDBも同一なら二重描画しない。
      const cachedStamp = cached?.meta?.generatedAt || cached?.meta?.updatedAt || cached?.meta?.dataVersion || "";
      const resultStamp = result.meta?.generatedAt || result.meta?.updatedAt || result.meta?.dataVersion || "";
      const sameCachedData = cacheShown && cachedStamp && resultStamp && String(cachedStamp) === String(resultStamp);
      if (sameCachedData) {
        ui.setConnectionStatus("online", connectionLabel);
        updateDatabaseInfo(result.meta);
      } else {
        applyData(result.data, connectionLabel, result.meta);
      }
      api.writeCache(result.data, result.meta);
    } catch (error) {
      console.error("GAS API connection failed", error);
      if (cacheShown) {
        ui.setConnectionStatus("online", "オフライン・保存データ");
        return;
      }
      ui.setConnectionStatus("error", "接続エラー");
      ui.renderError(`${error.message}。保存データもないため表示できません。GASの公開設定または通信状態を確認してください。`);
      equipmentSlots.innerHTML = `<div class="state-card is-error">装備データを取得できませんでした。</div>`;
    }
  }

  // v3.0.39: DB検索イベントを維持し、能力フィルター／能力値ランキングを追加。
  // v3.0.37では入力値がstateへ反映されず、検索しても一覧が更新されなかった。
  const databaseSearchInput = document.getElementById("searchInput");
  const databaseClearButton = document.getElementById("clearButton");
  const databaseWeaponType = document.getElementById("databaseWeaponType");
  const databaseAttribute = document.getElementById("databaseAttribute");
  const databaseSort = document.getElementById("databaseSort");
  const databaseFavoriteOnly = document.getElementById("favoriteOnly");
  let databaseSearchTimer = 0;
  window.IrunaItemFilters.populate(document.getElementById("databaseEffect"));
  ["databaseItemType","databaseEffect","databaseEffectSearch"].forEach(id => document.getElementById(id).addEventListener("input",()=>{if(id==="databaseItemType")state.activeCategory="すべて";renderDatabase();}));

  databaseSearchInput?.addEventListener("input", event => {
    state.searchQuery = event.target.value || "";
    clearTimeout(databaseSearchTimer);
    databaseSearchTimer = setTimeout(renderDatabase, 100);
  });
  databaseSearchInput?.addEventListener("search", event => {
    state.searchQuery = event.target.value || "";
    clearTimeout(databaseSearchTimer);
    renderDatabase();
  });
  databaseClearButton?.addEventListener("click", () => {
    state.searchQuery = "";
    state.activeCategory = "すべて";
    state.databaseFilters = { weaponType: "", attribute: "", sort: "name", favoriteOnly: false };
    if (databaseSearchInput) databaseSearchInput.value = "";
    if (databaseWeaponType) databaseWeaponType.value = "";
    if (databaseAttribute) databaseAttribute.value = "";
    if (databaseSort) databaseSort.value = "name";
    if (databaseFavoriteOnly) databaseFavoriteOnly.checked = false;
    ["databaseItemType","databaseEffect","databaseEffectSearch"].forEach(id => {document.getElementById(id).value="";});
    renderDatabase();
  });
  databaseWeaponType?.addEventListener("change", event => {
    state.databaseFilters.weaponType = event.target.value || "";
    renderDatabase();
  });
  databaseAttribute?.addEventListener("change", event => {
    state.databaseFilters.attribute = event.target.value || "";
    renderDatabase();
  });
  databaseSort?.addEventListener("change", event => {
    state.databaseFilters.sort = event.target.value || "name";
    renderDatabase();
  });
  databaseFavoriteOnly?.addEventListener("change", event => {
    state.databaseFilters.favoriteOnly = Boolean(event.target.checked);
    renderDatabase();
  });

  document.getElementById("reloadButton").addEventListener("click", () => loadData({ force: true }));
  buildAddRelicButton?.addEventListener("click",()=>openPicker("build_relic_new"));
  buildTransferFromRg?.addEventListener("click",transferRgRelicsToBuild);
  rgApplyToBuild?.addEventListener("click",transferRgRelicsToBuild);
  buildOpenRelic?.addEventListener("click",()=>setView("relic"));
  buildRelicBoardMode?.addEventListener("change",()=>{
    const b=normalizeBuildRelicBoardBonus();
    b.mode=buildRelicBoardMode.value;
    state.build.relicBoardBonus=b;
    syncUrl(false);renderBuild();
  });
  Object.entries(buildRelicBoardSelects).forEach(([key,select])=>{
    select?.addEventListener("change",()=>{
      const b=normalizeBuildRelicBoardBonus();
      b[key]=clampBuildRelicBoardCount(key,select.value);
      state.build.relicBoardBonus=b;
      syncUrl(false);renderBuild();
    });
  });
  relicCustomPatternSelect?.addEventListener("change",()=>{
    loadSelectedRelicShapeIntoEditor();
  });
  addRelicButton.addEventListener("click", () => openPicker("relic_new"));
  rotateRelicButton.addEventListener("click", rotateSelectedRelic);
  removeRelicButton.addEventListener("click", removeSelectedRelic);
  relicBoardMode.addEventListener("change",()=>{
    normalizeRelicBoardState().mode=relicBoardMode.value;
    relicV3Candidates=[];relicV3CandidateIndex=0;
    updateRelicBoardAutoCounts();syncUrl(false);renderBuild();
  });
  relicAbilityTab.addEventListener("click",()=>{relicV3BoardOpen=false;renderBuild();});
  relicBoardTab.addEventListener("click",()=>{relicV3BoardOpen=true;renderBuild();});
  document.getElementById("relicV3ClearBlocked")?.addEventListener("click",()=>{
    normalizeRelicBoardState().blocked=Array(49).fill(false);relicV3Candidates=[];syncUrl(false);renderBuild();
    relicMessage.textContent="使用不可マスをすべて解除しました。";
  });
  document.getElementById("relicV3InvertBlocked")?.addEventListener("click",()=>{
    const b=normalizeRelicBoardState();b.blocked=b.blocked.map(v=>!v);relicV3Candidates=[];syncUrl(false);renderBuild();
  });
  relicManualMode?.addEventListener("click",()=>{
    const pl=state.build.relicPlacements.find(entry=>entry.uid===state.selectedRelicUid);
    if(!relicManualPlacementMode){
      if(!pl){relicMessage.textContent="先に配置候補または盤面上のレリックを選択してください。";return;}
      beginManualDraft(pl,false);
      relicBlockEditModeEnabled=false;
    }else{
      relicManualPlacementMode=false;
      relicManualPreviewIndex=null;
      relicManualDraftRotation=null;
      relicManualDraftCandidate=null;
      relicManualPreviewFrozen=false;
    }
    updateManualPlacementUi();renderRelicV3Board();
  });
  relicRotateManual?.addEventListener("click",()=>{
    const pl=state.build.relicPlacements.find(entry=>entry.uid===state.selectedRelicUid);
    if(!pl){relicMessage.textContent="回転するレリックを選択してください。";return;}
    if(!relicManualPlacementMode) beginManualDraft(pl);
    relicManualDraftRotation=((relicManualDraftRotation===null?Number(pl.rotation)||0:relicManualDraftRotation)+1)%4;
    const preview=relicManualPreviewIndex===null?null:setManualDraftAt(relicManualPreviewIndex,pl);
    updateManualPlacementUi();renderRelicV3Board();
    relicMessage.textContent=preview
      ?(preview.valid?"90°回転プレビューです。緑の形でよければ「変更確定」を押してください。":`90°回転後は配置不可：${preview.reason}。別の位置を選んでください。`)
      :"90°回転しました。盤面をタップして位置を選び、「変更確定」で保存します。";
  });
  relicManualConfirm?.addEventListener("click",confirmManualPlacement);
  relicManualCancel?.addEventListener("click",cancelManualDraft);
  relicManualDeselect?.addEventListener("click",deselectManualRelic);
  relicBlockEditMode?.addEventListener("click",()=>{
    relicBlockEditModeEnabled=!relicBlockEditModeEnabled;
    if(relicBlockEditModeEnabled){
      relicManualPlacementMode=false;relicManualPreviewIndex=null;relicManualDraftRotation=null;relicManualDraftCandidate=null;relicManualPreviewFrozen=false;
    }
    updateManualPlacementUi();renderRelicV3Board();
  });
  relicV3Solve.addEventListener("click",solveRelicV3);
  relicV3ResetResult.addEventListener("click",()=>{
    state.build.relicPlacements.forEach(pl=>{pl.x=-20;pl.y=-20;pl.rotation=0;});
    relicV3Candidates=[];relicV3CandidateIndex=0;updateRelicBoardAutoCounts();syncUrl(false);renderBuild();
    relicV3SolveStatus.textContent="配置を解除しました。候補は残りますが、ビルドへの能力反映は停止しています。";
  });
  relicV3Prev.addEventListener("click",()=>applyRelicV3Candidate(relicV3CandidateIndex-1));
  relicV3Next.addEventListener("click",()=>applyRelicV3Candidate(relicV3CandidateIndex+1));
  relicCandidateSearch?.addEventListener("input",event=>{relicCandidateQuery=event.target.value;renderRelicBoard();});
  relicCandidateTag?.addEventListener("change",event=>{relicCandidateTagValue=event.target.value;renderRelicBoard();});
  relicCustomLoad?.addEventListener("click",loadSelectedRelicShapeIntoEditor);
  relicCustomClear?.addEventListener("click",()=>{relicCustomEditor.fill(false);renderRelicCustomEditor();relicCustomStatus.textContent="形状をクリアしました。";});
  relicCustomSave?.addEventListener("click",()=>{
    const pl=state.build.relicPlacements.find(entry=>entry.uid===state.selectedRelicUid);
    if(!pl){relicCustomStatus.textContent="候補レリックを1つ選択してください。";return;}
    const shape=customEditorCells();
    if(!shape.length){relicCustomStatus.textContent="1マス以上入力してください。";return;}
    if(saveLocalRelicPattern(pl.itemId,shape)){
      relicV3Candidates=[];relicV3CandidateIndex=0;
      pl.x=-20;pl.y=-20;pl.rotation=0;
      syncUrl(false);renderBuild();
      relicCustomStatus.textContent=`この端末に${shape.length}マスの形状を保存しました。再度自動配置してください。`;
    }
  });
  if(relicAdminKey) relicAdminKey.value=localStorage.getItem(RELIC_ADMIN_KEY_STORAGE)||"";
  relicAdminPublish?.addEventListener("click",publishSelectedRelicShape);

  function isPetSkillId(skillId){
    const row=(window.IRUNA_SKILL_DATA?.skills||[]).find(s=>String(s["スキルID"]||"")===String(skillId||""));
    return String(row?.["カテゴリ"]||"").includes("ペットスキル");
  }

  function resetSelectedSkillsToAuto(){
    // 職業スキルだけリセットし、全JOB共通のペットスキル編成は保持する。
    [...state.selectedSkills].forEach(id=>{ if(!isPetSkillId(id)) state.selectedSkills.delete(id); });
    (context.skillsByJob.get(String(state.status.jobId)) || [])
      .filter(skill=>String(skill["選択方式"]||"")==="AUTO")
      .forEach(skill=>state.selectedSkills.add(String(skill["スキルID"])));
  }

  function partialReset(kind){
    const empty=createEmptyBuild();
    const labels={
      equipment:"装備",crystals:"クリスタ・☆能力",alcrysta:"アルクリスタ",
      relic:"レリック",petSkills:"ペットスキル",skills:"スキル",status:"ステータス",apostoria:"アポストリア"
    };
    if(!labels[kind]) return;
    if(!window.confirm(`${labels[kind]}をリセットしますか？`)) return;

    if(kind==="equipment"){
      EQUIPMENT_KEYS.forEach(key=>{
        state.build[key]=null;
        state.build.equipmentSettings[key]={...empty.equipmentSettings[key]};
      });
    }else if(kind==="crystals"){
      state.build.crystals=Object.fromEntries(EQUIPMENT_KEYS.map(key=>[key,[null,null]]));
      state.build.stars=Object.fromEntries(EQUIPMENT_KEYS.map(key=>[key,null]));
    }else if(kind==="alcrysta"){
      state.build.alCrystas=Array(5).fill(null);
    }else if(kind==="relic"){
      state.build.buildRelics=[];
      state.build.relicBoardBonus={...empty.relicBoardBonus};
    }else if(kind==="petSkills"){
      [...state.selectedSkills].forEach(id=>{ if(isPetSkillId(id)) state.selectedSkills.delete(id); });
    }else if(kind==="skills"){
      resetSelectedSkillsToAuto();
    }else if(kind==="status"){
      const keepApostoriaLines={
        lineRed:state.status.lineRed||0,lineGreen:state.status.lineGreen||0,lineBlue:state.status.lineBlue||0,
        lineYellow:state.status.lineYellow||0,lineAqua:state.status.lineAqua||0,linePurple:state.status.linePurple||0
      };
      state.status={jobId:"",lv:1,str:1,int:1,vit:1,agi:1,dex:1,crt:1,rlb:0,glb:0,blb:0,...keepApostoriaLines};
      state.selectedSkills.clear();
      renderStatus();
    }else if(kind==="apostoria"){
      Object.assign(state.status,{rlb:0,glb:0,blb:0,lineRed:0,lineGreen:0,lineBlue:0,lineYellow:0,lineAqua:0,linePurple:0});
      renderStatus();
    }
    state.selectedRelicUid=null;
    syncUrl(false);
    renderBuild();
    const msg=document.getElementById("shareMessage");
    if(msg) msg.textContent=`${labels[kind]}をリセットしました。`;
  }

  petSkillEditButton?.addEventListener("click", openPetSkillModal);
  petSkillModalClose?.addEventListener("click", closePetSkillModal);
  petSkillModal?.querySelector("[data-close-pet-skills]")?.addEventListener("click", closePetSkillModal);

  document.querySelectorAll("[data-partial-reset]").forEach(button=>{
    button.addEventListener("click",()=>partialReset(String(button.dataset.partialReset||"")));
  });

  document.getElementById("resetBuildButton").addEventListener("click", () => {
    state.build = createEmptyBuild();
    state.selectedSkills.clear();
    state.selectedRelicUid = null;
    syncUrl(false);
    renderBuild();
  });
  document.getElementById("copyUrlButton").addEventListener("click", async () => {
      // 共有するのは現在表示中のビルドだけ。
      // 保存枠・お気に入り・テーマ等のlocalStorage情報は含めない。
      const shareUrl = new URL(location.href);
      const payload = compactBuild();
      const hasBuild = allSelectedIds().length > 0 ||
        (state.build.relicPlacements?.length || 0) > 0 ||
        (state.build.relicBoard?.mode && state.build.relicBoard.mode !== "none") ||
        EQUIPMENT_KEYS.some(key => Number(state.build.equipmentSettings[key]?.slots || 0) !== 0);
      const hasStatus = payload.status.jobId || payload.status.lv !== 1 ||
        ["str","int","vit","agi","dex","crt","rlb","glb","blb","lineRed","lineGreen","lineBlue","lineYellow","lineAqua","linePurple"].some(key => Number(payload.status[key] || 0) !== 0);

      if (hasBuild || hasStatus || payload.skills.length) {
        shareUrl.searchParams.set("build", encodeBuild(payload));
      } else {
        shareUrl.searchParams.delete("build");
      }

      const shareText = shareUrl.toString();
      const message = document.getElementById("shareMessage");
      try {
        await navigator.clipboard.writeText(shareText);
        message.textContent = "現在表示中のビルドだけを共有URLにコピーしました。";
      } catch {
        window.prompt("このURLをコピーしてください", shareText);
        message.textContent = "現在表示中のビルドの共有URLを表示しました。";
      }
    });
  // v2.6.5: 共有処理修正時に消えていた選択画面の検索イベントを復元
  document.getElementById("clearUrlButton").addEventListener("click", () => {
    const url = new URL(location.href);
    url.searchParams.delete("build");
    history.replaceState({}, "", url);
    document.getElementById("shareMessage").textContent =
      "URLからビルド情報を削除しました。装備はそのままです。";
  });

  const renderPickerFromInput = debounce(value => {
    state.pickerQuery = value;
    state.pickerVisibleCount = 80;
    renderPicker();
  }, 120);
  pickerSearchInput.addEventListener("input", event => {
    renderPickerFromInput(event.target.value);
  });

  document.getElementById("pickerClearButton").addEventListener("click", () => {
    state.pickerQuery = "";
    state.pickerFilters = { weaponType: "", ability: "", attribute: "", quickTag: "", sort: "name" };
    pickerSearchInput.value = "";
    renderPicker();
    pickerSearchInput.focus();
  });

  document.getElementById("pickerCloseButton").addEventListener("click", closePicker);
  pickerModal.querySelectorAll("[data-close-picker]").forEach(element => element.addEventListener("click", closePicker));
  document.addEventListener("keydown", event => { if (event.key === "Escape" && pickerModal.classList.contains("is-open")) closePicker(); });
  window.addEventListener("popstate", event => {
    if(event.state?.irunaTrail) return;
    state.build = createEmptyBuild();
    state.selectedRelicUid = null;
    const hasUrlBuild=new URL(location.href).searchParams.has("build");
    restoreBuildFromUrl();
    if(!hasUrlBuild) restoreRgWorkspace();
    renderStatus();
    renderBuild();
  });

  document.getElementById("jobSelect").addEventListener("change", event => {
    state.status.jobId = event.target.value;
    // JOB変更ではペット編成を保持し、職業スキルだけ切り替える。
    [...state.selectedSkills].forEach(id=>{ if(!isPetSkillId(id)) state.selectedSkills.delete(id); });
    (context.skillsByJob.get(String(state.status.jobId)) || []).filter(skill => String(skill["選択方式"]||"")==="AUTO").forEach(skill => state.selectedSkills.add(String(skill["スキルID"])));
    syncUrl(false);
    renderBuild();
  });

  const renderBuildFromStatusInput = debounce(() => {
    syncUrl(false);
    renderBuild();
  }, 80);
  document.querySelectorAll("[data-status-key]").forEach(input => {
    // スマホでも既存値を一発で置き換えやすくする。
    if (input.tagName === "INPUT") {
      input.addEventListener("focus", event => {
        requestAnimationFrame(() => event.target.select?.());
      });
      input.addEventListener("click", event => event.target.select?.());
    }

    input.addEventListener("input", event => {
      const key = event.target.dataset.statusKey;
      // 数字を消して入力し直している途中は、勝手に初期値へ戻さない。
      if (event.target.tagName === "INPUT" && event.target.value === "") return;

      let value;
      if (key === "lv") {
        value = Math.max(1, Math.floor(Number(event.target.value || 1)));
      } else if (BASE_STATUS_KEYS.includes(key) || BONUS_STATUS_KEYS.includes(key)) {
        value = clampStatusValueToBudget(key, event.target.value);
      } else {
        value = Math.max(0, Number(event.target.value || 0));
      }
      const lineColor={lineRed:"red",lineGreen:"green",lineBlue:"blue",lineYellow:"yellow",lineAqua:"aqua",linePurple:"purple"}[key];
      if (lineColor) value = normalizeApostoriaLineCount(lineColor, value);
      state.status[key] = value;
      if (String(event.target.value) !== String(value)) event.target.value = value;
      const statusPointRemaining = document.getElementById("statusPointRemaining");
      if (statusPointRemaining) statusPointRemaining.textContent = `${getRemainingStatusPoints()} / ${STATUS_POINT_BUDGET} pt`;
      renderBuildFromStatusInput();
    });

    if (input.tagName === "INPUT") {
      input.addEventListener("blur", event => {
        const key = event.target.dataset.statusKey;
        if (key === "lv") state.status[key] = Math.max(1, Math.floor(Number(event.target.value || 1)));
        else if (BASE_STATUS_KEYS.includes(key) || BONUS_STATUS_KEYS.includes(key)) state.status[key] = clampStatusValueToBudget(key, event.target.value);
        renderStatus();
        renderBuildFromStatusInput();
      });
    }
  });

  document.getElementById("resetStatusButton").addEventListener("click", () => partialReset("status"));

  if (toggleScreenshotSummary && screenshotSummaryBody) {
    toggleScreenshotSummary.addEventListener("click", () => {
      const willOpen = screenshotSummaryBody.hidden;
      screenshotSummaryBody.hidden = !willOpen;
      toggleScreenshotSummary.textContent = willOpen ? "閉じる" : "表示する";
      toggleScreenshotSummary.setAttribute("aria-expanded", String(willOpen));
      if (willOpen) {
        renderScreenshotSummary();
        requestAnimationFrame(() => screenshotSummaryPanel?.scrollIntoView({ behavior: "smooth", block: "start" }));
      }
    });
  }
  if (screenshotModeButton && screenshotSummaryBody) {
    screenshotModeButton.addEventListener("click", () => {
      const active = document.body.classList.toggle("screenshot-mode");
      screenshotSummaryBody.hidden = false;
      toggleScreenshotSummary.textContent = "閉じる";
      toggleScreenshotSummary.setAttribute("aria-expanded", "true");
      screenshotModeButton.textContent = active ? "通常表示へ戻る" : "スクショモード";
      renderScreenshotSummary();
      requestAnimationFrame(() => screenshotSummaryPanel?.scrollIntoView({ behavior: "smooth", block: "start" }));
    });
  }

  setupV12Ui();
  setupV21Navigation();
  if (location.hash === "#monsters") setView("monsters");
  window.addEventListener("hashchange",()=>{if(location.hash==="#monsters")setView("monsters");});
  if (location.hash === "#events") setView("events");
  window.addEventListener("hashchange", () => { if (location.hash === "#events") setView("events"); });
  if (location.hash === "#calendar") setView("calendar");
  window.addEventListener("hashchange", () => { if (location.hash === "#calendar") setView("calendar"); });
  setupPanelCollapsibles();

  // v2.9.32:
  // DB/API読込を待たず、skills.js内の職業マスターから先に職業一覧を表示する。
  // 通信遅延・初回キャッシュ無しでも「未選択」1件だけになるのを防ぐ。
  try {
    initializeSkillData();
    mergeJobMaster();
    context.jobMap.clear();
    state.jobs.forEach(job => context.jobMap.set(String(job["職業ID"] || ""), job));
    renderStatus();
    renderPetSkills();
    renderSkills();
  } catch (error) {
    console.warn("職業一覧の先行初期化に失敗しました", error);
  }

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("./service-worker.js").catch(error => console.warn("Service Worker registration failed", error));
  }

  loadLocalRelicPatterns();
  loadSharedRelicPatternFallback();
  loadData();
})();

document.addEventListener("DOMContentLoaded", () => {

  const appVersionLabel = document.getElementById("appVersionLabel");
  if (appVersionLabel) appVersionLabel.textContent = `Version ${APP_VERSION}`;

});


// v2.9.4 mobile collapsible main menu
document.addEventListener("DOMContentLoaded", () => {
  const toggle = document.getElementById("mobileTabToggle");
  const tabs = document.getElementById("mainTabs");
  if (!toggle || !tabs) return;
  toggle.addEventListener("click", () => {
    const open = tabs.classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? "× 閉じる" : "☰ メニュー";
  });
  tabs.querySelectorAll(".main-tab").forEach(tab => tab.addEventListener("click", () => {
    if (window.matchMedia("(max-width: 720px)").matches) {
      tabs.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
      toggle.textContent = "☰ メニュー";
    }
  }));
});
