'use strict';
// Keep the original IDs, formulas and pet choices. New options only record selection.
(() => {
  const master = window.IRUNA_SKILL_DATA, data = window.IRUNA_SKILL_QUEST_DATA;
  const parents = {
    パラディン:'ナイト', グラディエーター:'ナイト', ビーストナイト:'ナイト',
    スナイパー:'ハンター', アサシン:'ハンター', サマナー:'ハンター',
    ハイウィザード:'ウィザード', エンチャンター:'ウィザード', ネクロマンサー:'ウィザード',
    ビショップ:'クレリック', モンク:'クレリック', サーヴァント:'クレリック'
  };
  const reflected = new Set([...master.effects,...(window.IRUNA_BUILD_VERIFIED_EFFECTS?.skillEffects || [])]
    .filter(e=>String(e.ビルド反映).toUpperCase()==='TRUE' && String(e.有効).toUpperCase()!=='FALSE').map(e=>e.スキルID));
  const byJob = new Map();
  for(const row of master.skills){
    if(row.カテゴリ==='ペットスキル'||String(row.有効).toUpperCase()==='FALSE') continue;
    const name = row.スキル名.replace('ガダルエレクシオ','カダルエレクシオ');
    row.スキル名=name;
    if(!byJob.has(row.職業ID)) byJob.set(row.職業ID,new Map());
    const groups=byJob.get(row.職業ID);
    if(!groups.has(name)) groups.set(name,[]);
    groups.get(name).push(row);
  }
  function parts(q){
    return q.skill.split(/\s*\/\s*/).flatMap(s=>{
      const m=s.match(/^(.+?)\s*S?Lv\.(\d+)(?:～(\d+))?$/i);
      if(!m)return [];
      const first=Number(m[2]), last=Number(m[3]||m[2]);
      return Array.from({length:last-first+1},(_,i)=>[m[1],first+i]);
    });
  }
  for(const job of master.jobs){
    const id=job.職業ID, parent=parents[job.職業名];
    const groups=byJob.get(id)||new Map();
    for(const q of data.quests){
      if(q.job!==job.職業名 && q.job!==parent) continue;
      for(const [part,[name,lv]] of parts(q).entries()){
        if(!groups.has(name)) groups.set(name,[]);
        const rows=groups.get(name);
        const label='Lv'+lv;
        const exact=rows.find(r=>r.選択肢名===label);
        const info=[q.summary,(q.job===parent?'前職・'+parent+' ':'')+(q.level===1?'職業条件あり':'Lv.'+q.level)+' ／ '+(q.book||q.quest||'転職時習得'),q.location].filter(Boolean).join('　');
        if(exact){if(!exact.説明文)exact.説明文=info; continue;}
        // Existing state choices (e.g. sword/claw) are independent of skill level.
        if(rows.some(r=>r.選択方式==='AUTO'||(!/^Lv\d+$/.test(r.選択肢名) && !r.referenceOnly)))continue;
        const r={スキルID:'SQ_'+id+'_'+q.id+'_'+part,職業ID:id,スキル名:name,選択肢名:label,
          カテゴリ:'習得スキル',選択方式:'LEVEL',最大Lv:lv,初期選択:'FALSE',説明文:info,
          表示順:1000+q.level,出典:q.source,検証状態:'習得情報のみ',有効:'TRUE',referenceOnly:true};
        rows.push(r);
        master.skills.push(r);
      }
    }
    for(const rows of groups.values()){
      const preferred=rows.find(r=>r.選択方式==='AUTO')||rows.find(r=>reflected.has(r.スキルID))||rows[0];
      const category=preferred.カテゴリ==='未分類'?'習得スキル':preferred.カテゴリ;
      for(const r of rows){
        r.カテゴリ=category;
        r.referenceOnly=!reflected.has(r.スキルID) && !['SNPSK000010','MONSK000022','MONSK000025','HWSK000026'].includes(r.スキルID);
        if(r.referenceOnly && r.選択方式==='AUTO' && !r.説明文)r.説明文='自動習得';
      }
    }
  }
  window.IrunaSkillCoverage={parents,parts};
})();
