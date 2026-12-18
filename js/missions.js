
"use strict";
(() => {
  const data = window.IRUNA_MISSION_DATA || { episodes: [], missions: [], items: [] };
  if (!data.missions?.length) {
    console.error("IrunaDB MS: mission data is empty.");
  }
  const STORAGE_DONE = "irunadb_mission_done_v1";
  const STORAGE_OWNED = "irunadb_mission_owned_v1";
  const state = {
    ep: data.episodes[0] || "EP1",
    query: "",
    hideCompleted: false,
    hideOwned: false,
    done: new Set(JSON.parse(localStorage.getItem(STORAGE_DONE) || "[]")),
    owned: new Set(JSON.parse(localStorage.getItem(STORAGE_OWNED) || "[]"))
  };

  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));

  const save = () => {
    localStorage.setItem(STORAGE_DONE, JSON.stringify([...state.done]));
    localStorage.setItem(STORAGE_OWNED, JSON.stringify([...state.owned]));
  };

  const normalize = s => String(s || "").normalize("NFKC").toLowerCase().replace(/\s+/g, "");
  const ref=(v,kinds)=>window.IrunaReferences?.html(v,kinds)||esc(v);

  function renderEpTabs() {
    const el = document.getElementById("missionEpTabs");
    if (!el) return;
    el.innerHTML = data.episodes.map(ep =>
      `<button type="button" class="mission-ep-tab ${ep===state.ep?"is-active":""}" data-ep="${esc(ep)}">${esc(ep)}</button>`
    ).join("");
    el.querySelectorAll("[data-ep]").forEach(btn => btn.addEventListener("click", () => {
      state.ep = btn.dataset.ep;
      renderAll();
    }));
  }

  function renderProgress() {
    const rows = data.missions.filter(m => m.ep === state.ep);
    const completed = rows.filter(m => state.done.has(m.id)).length;
    const text = document.getElementById("missionProgressText");
    const bar = document.getElementById("missionProgressBar");
    if (text) text.textContent = `${completed} / ${rows.length}`;
    if (bar) bar.style.width = `${rows.length ? completed / rows.length * 100 : 0}%`;
  }

  function renderItems() {
    const title = document.getElementById("missionItemTitle");
    const list = document.getElementById("missionItemList");
    if (!list) return;
    if (title) title.textContent = `${state.ep} 必要アイテムまとめ`;

    const rows = data.items.filter(x => x.ep === state.ep && (!state.hideOwned || !state.owned.has(x.id)));
    list.innerHTML = rows.length ? rows.map(x => `
      <label class="mission-item ${state.owned.has(x.id) ? "is-owned" : ""}">
        <input type="checkbox" data-item-owned="${esc(x.id)}" ${state.owned.has(x.id) ? "checked" : ""}>
        <span class="mission-item-main">
          <strong>${ref(x.name,["item"])} <b>×${esc(x.qty)}</b></strong>
          <small>${ref(x.region,["map"])} / ${esc(x.usedIn)}</small>
          <em>${ref(x.note,["item","monster","map"])}</em>
        </span>
      </label>
    `).join("") : `<div class="mission-empty">表示するアイテムはありません。</div>`;

    list.querySelectorAll("[data-item-owned]").forEach(cb => cb.addEventListener("change", () => {
      cb.checked ? state.owned.add(cb.dataset.itemOwned) : state.owned.delete(cb.dataset.itemOwned);
      save(); renderItems();
    }));
  }

  function missionMatches(m) {
    if (state.hideCompleted && state.done.has(m.id)) return false;
    const q = normalize(state.query);
    if (!q) return true;
    return normalize([
      m.title, m.chapter, m.region, m.rewards,
      ...data.items.filter(i => i.ep === m.ep && i.usedIn.includes(m.title)).map(i => i.name),
      ...(m.steps || [])
    ].join(" ")).includes(q);
  }


  function stepMeta(step) {
    const s = String(step || "");
    const tagged = s.match(/^【([^】]+)】\s*(.*)$/);
    if (tagged) return { type: tagged[1], text: tagged[2] };
    if (/BOSS|ボス|戦闘|討伐/.test(s)) return { type:"戦闘", text:s };
    if (/会話|話し|話す/.test(s)) return { type:"会話", text:s };
    if (/報告/.test(s)) return { type:"報告", text:s };
    if (/収集|入手|集め|×|x\d/.test(s)) return { type:"収集", text:s };
    if (/移動|から.*へ|付近/.test(s)) return { type:"移動", text:s };
    return { type:"進行", text:s };
  }

  function renderMissions() {
    const list = document.getElementById("missionList");
    const count = document.getElementById("missionResultCount");
    if (!list) return;

    const rows = data.missions.filter(m => m.ep === state.ep && missionMatches(m));
    if (count) count.textContent = `${rows.length}件`;

    let lastChapter = "";
    const blocks = [];
    rows.forEach(m => {
      if (m.chapter !== lastChapter) {
        lastChapter = m.chapter;
        blocks.push(`<div class="mission-chapter"><span>${esc(m.chapter)}</span></div>`);
      }
      const done = state.done.has(m.id);
      blocks.push(`
        <details class="mission-card ${done ? "is-complete" : ""}">
          <summary>
            <label class="mission-done-check" title="完了">
              <input type="checkbox" data-mission-done="${esc(m.id)}" ${done ? "checked" : ""}>
              <span></span>
            </label>
            <div class="mission-card-title">
              <strong>${esc(m.title)}</strong>
              <small>${esc(m.region || (m.chapter||"").replace(/^EP\d+\s*/,"").replace(/第\d+章.*$/,"").trim() || m.chapter || "")} / ${m.steps?.length||0}ステップ</small>
            </div>
            <b class="mission-chevron">＋</b>
          </summary>
          <div class="mission-card-body">
            <div class="mission-detail-meta">
              <div><span>章</span><strong>${esc(m.chapter||"-")}</strong></div>
              <div><span>EXP${m.expNote ? '（途中報酬含む）' : ''}</span><strong>${m.exp == null ? "未確認" : m.exp.toLocaleString("ja-JP")}</strong></div>
              <div><span>報酬</span><strong>${esc(m.rewards||"-")}</strong></div>
              <div><span>進行</span><strong>${m.steps?.length||0}ステップ</strong></div>
            </div>
            ${m.expNote ? `<p class="mission-review-note">EXP内訳：${esc(m.expNote)}</p>` : ''}
            ${m.verificationStatus ? `<p class="mission-review-note">照合：${esc(m.verificationStatus)}${m.sourceCheckedAt ? '（'+esc(m.sourceCheckedAt)+'）' : ''}${m.verificationNote ? ' · '+esc(m.verificationNote) : ''}</p>` : ''}
            <div class="mission-route-label">進行詳細</div>
            ${m.steps.map((step, idx) => { const sm=stepMeta(step); return `<div class="mission-step"><i>${idx+1}</i><p><span class="mission-step-type">${esc(sm.type)}</span>${window.IrunaReferences?.step(sm.text)||esc(sm.text)}</p></div>`; }).join("")}
          </div>
        </details>
      `);
    });
    list.innerHTML = blocks.length ? blocks.join("") : `<div class="mission-empty">条件に一致するミッションはありません。</div>`;

    list.querySelectorAll("[data-mission-done]").forEach(cb => {
      cb.addEventListener("click", e => e.stopPropagation());
      cb.addEventListener("change", () => {
        cb.checked ? state.done.add(cb.dataset.missionDone) : state.done.delete(cb.dataset.missionDone);
        save(); renderProgress(); renderMissions();
      });
    });
  }

  function renderAll() {
    const reviewNote=document.getElementById('missionReviewNote');
    if(reviewNote)reviewNote.textContent=data.sourceNote||'';
    renderEpTabs(); renderProgress(); renderItems(); renderMissions();
  }

  
  function initMissionUI() {
    const search = document.getElementById("missionSearchInput");
    const hideDone = document.getElementById("missionHideCompleted");
    const hideOwned = document.getElementById("missionHideOwned");
    if (!search || !hideDone || !hideOwned) return;

    if (!search.dataset.missionBound) {
      search.dataset.missionBound = "1";
      let searchTimer = 0;
      search.addEventListener("input", e => {
        state.query = e.target.value;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(renderMissions, 120);
      });
      hideDone.addEventListener("change", e => {
        state.hideCompleted = e.target.checked;
        renderMissions();
      });
      hideOwned.addEventListener("change", e => {
        state.hideOwned = e.target.checked;
        renderItems();
      });
    }
    renderAll();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initMissionUI, { once: true });
  } else {
    initMissionUI();
  }
})();
