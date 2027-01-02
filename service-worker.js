"use strict";
importScripts("./js/config-v3.0.136.js");
const CACHE_NAME = `irunadb-v${IRUNA_CONFIG.APP_VERSION.replaceAll(".", "-")}`;
const APP_SHELL = [
  "./", "./index.html", "./css/style.css",
  "./js/config-v3.0.136.js", "./js/utils.js", "./js/api.js",
  "./data/catalog.js", "./data/production-2026-12-09.js", "./js/catalog-model.js", "./js/catalog.js", "./js/synthesis-shop.js", "./data/synthesis-shops.js", "./js/material-uses.js", "./js/lookup.js", "./css/lookup.css", "./data/forge.js", "./css/catalog.css", "./css/navigation.css", "./js/navigation.js", "./js/environment.js", "./js/environment-ui.js", "./js/ui.js", "./js/modal.js", "./data/build-verified-effects.js", "./data/item-sources-112.js", "./js/item-sources.js", "./js/app-v3.0.55.js", "./js/theme.js",
  "./css/references.css", "./js/reference-links-model.js", "./js/reference-links.js", "./js/skill-effect-guide.js", "./data/skill-adjustments-v3.0.86.js", "./data/skill-supplement-v3.0.85.js",
  "./data/skills.js", "./data/missions.js", "./data/skill-quests.js",
  "./js/tasks-transfer-model.js", "./js/tasks-transfer.js",
  "./js/tasks-model.js", "./js/tasks.js", "./css/tasks.css",
  "./js/item-memo.js", "./css/item-memo.css",
  "./data/item-effects.js", "./js/item-filters.js",
  "./data/spellbook-2026.js", "./data/forge-2026-12-23.js", "./data/catalog-additions-109.js", "./data/catalog-additions-110.js", "./data/locations.js", "./data/christmas-2026.js", "./data/wiki.js", "./data/november-locations.js", "./data/update-2026-11-25.js", "./js/wiki-data.js", "./data/equipment-v3.0.87.js", "./data/event-items-v3.0.88.js", "./data/latest-items-v3.0.94.js", "./js/november-calculation.js",
  "./js/monster-attributes.js", "./js/monster-browser.js", "./js/location-elements.js", "./js/location-browser.js",
  "./js/calendar-model.js", "./js/calendar.js", "./css/calendar.css", "./data/calendar.json",
  "./data/event-guides.js", "./data/event-loot.js", "./js/event-guides-model.js", "./js/event-guides.js", "./css/event-guides.css",
  "./js/skill-quests.js", "./js/missions.js"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // 1ファイルの取得失敗でService Worker全体を失敗させない。
    const results = await Promise.allSettled(APP_SHELL.map(async url => {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
      await cache.put(url, response.clone());
    }));
    results.forEach((result, index) => {
      if (result.status === "rejected") console.warn("App shell cache skipped", APP_SHELL[index], result.reason);
    });
  })());
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
  )));
  self.clients.claim();
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.endsWith("/data/calendar.json")) {
    event.respondWith(fetch(event.request, {cache:"no-store"}).then(response=>{
      if(response.ok)caches.open(CACHE_NAME).then(cache=>cache.put(event.request,response.clone())).catch(()=>{});
      return response;
    }).catch(async()=> (await caches.match(event.request,{ignoreSearch:true})) || Response.error()));
    return;
  }

  if (url.pathname.endsWith("/data/db.json")) {
    event.respondWith(fetch(event.request, { cache: "no-store" }));
    return;
  }

  const isAppAsset = url.pathname.endsWith("/") || url.pathname.endsWith("/index.html") ||
    url.pathname.endsWith(".js") || url.pathname.endsWith(".css");

  if (isAppAsset) {
    event.respondWith(
      fetch(event.request, { cache: "no-store" }).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy)).catch(() => {});
        }
        return response;
      }).catch(async () => {
        return (await caches.match(event.request, { ignoreSearch: true })) ||
          (await caches.match("./index.html")) || Response.error();
      })
    );
    return;
  }
  event.respondWith(fetch(event.request));
});
