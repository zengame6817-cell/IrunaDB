const fs=require('fs'),http=require('http'),path=require('path'),assert=require('node:assert/strict'),cp=require('child_process');
const {chromium}=require(process.env.IRUNA_PLAYWRIGHT_MODULE || "playwright");
(async()=>{
 const root=process.cwd(),types={'.js':'application/javascript','.json':'application/json','.css':'text/css','.html':'text/html'};
 const server=http.createServer((req,res)=>{
 const file=path.join(root,new URL(req.url,'http://localhost').pathname.slice(1)||'index.html');
 if(!file.startsWith(root)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
 res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const fixture=JSON.parse(fs.readFileSync('tests/fixtures/samurai-build.json','utf8').replace(/^\uFEFF/,''));
 const base=process.env.IRUNA_BUILD_PUBLIC||'http://127.0.0.1:'+server.address().port+'/';
 let browser;
 try{
 browser=await chromium.launch({headless:true,channel:'msedge'});
 const results={};
 for(const variant of process.env.IRUNA_BUILD_PUBLIC?['after']:['before','after']){
 const page=await browser.newPage({viewport:{width:1480,height:950},serviceWorkers:'block'});
 page.setDefaultTimeout(8000); const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async r=>{
  const url=r.request().url();
  if(!url.startsWith(base))return r.abort();
  if(!url.includes('/js/app-v3.0.55.js'))return r.continue();
  const body=variant==='before'?cp.execFileSync('git',['show','6108d13:js/app-v3.0.55.js']).toString():await (await r.fetch()).text();
  await r.fulfill({contentType:'application/javascript',body:body.replace(/^\}\)\(\);/m,'  window.buildAudit = {state, context, collectTotalData, renderBuild, renderTotals, calculateEffectiveStatus, displayStatName, compactBuild, restoreBuildFromUrl, createEmptyBuild};\n})();').replace(', buildSnapshot,',',')});
 });
 await page.goto(base);
 await page.waitForFunction(()=>window.IrunaEnvironmentBridge?.ready()&&window.buildAudit,null,{timeout:30000});
 const measured=await page.evaluate(({f,variant})=>{
   const a=window.buildAudit,{state}=a;
   Object.assign(state.status,f.status);
   Object.assign(state.build,f.equipment);
   Object.assign(state.build.crystals,f.crystals);
   Object.assign(state.build.stars,f.stars);
   for(const key of Object.keys(f.equipment))state.build.equipmentSettings[key]={refinement:key==='special'?0:9,slots:2};
   state.build.alCrystas=f.alCrystas;
   state.build.buildRelics=f.buildRelics;
   state.selectedSkills=new Set(f.skills);
   const ids=[...Object.values(f.equipment),...Object.values(f.crystals).flat(),...Object.values(f.stars),...f.alCrystas,...f.buildRelics];
   const missing=ids.filter(id=>!a.context.itemsById.has(id));
   const read=(mode)=>a.collectTotalData(mode).rows.map(r=>({name:a.displayStatName(r.statId),unit:r.unit,value:+r.value.toFixed(5),sources:r.sources.map(s=>({name:s.name,label:s.label,value:+s.value.toFixed(5)}))}));
   const result={missing, rows:read()};
   if(variant==='after'){
      a.renderBuild();
      result.activeStatus=a.calculateEffectiveStatus().status;
      document.getElementById('totalIgnite').checked=true;
      result.ignite=read();
      document.getElementById('totalIgnite').checked=false;
      state.selectedSkills.delete('SAMSK000005');result.noZanshin=read();
      state.selectedSkills.add('SAMSK000005');result.equipment=read('equipment'); result.passive=read('passive');
      a.renderTotals();
      const saved = a.compactBuild();
      const url = new URL(location.href);
      url.searchParams.set('build', window.IrunaUtils.encodeBuild(saved));
      state.build = a.createEmptyBuild();
      history.replaceState({}, '', url);
      a.restoreBuildFromUrl();
      result.restored = state.build.weapon === f.equipment.weapon && state.build.crystals.body.join(',') === f.crystals.body.join(',');
      state.build.additional='AD000065';
      result.baseWing=read();
      state.build.additional=f.equipment.additional;
      const first=state.build.crystals.body[1];
      state.build.crystals.body[1]=null;
      document.getElementById('totalIgnite').checked=true;
      result.singleIrai=read();
      state.build.crystals.body[1]=first;
      document.getElementById('totalIgnite').checked=false;
      state.status.jobId='JOB003';
      state.selectedSkills=new Set(['PALSK000006']);
      result.paladin=read();
      state.status.jobId=f.status.jobId;
      state.selectedSkills=new Set(f.skills);
      a.renderBuild();
   }
   return result;
 },{f:fixture,variant});
 assert.deepEqual(measured.missing,[]);
 if(variant==='after'){
  const amount=(rows,name,unit)=>rows.find(x=>x.name===name&&x.unit===unit)?.value;
  console.log('key totals',JSON.stringify(['ATK','VIT','割合軽減','クリーンヒットダメージ','スキルディレイ','アイテムディレイ'].map(n=>[n,measured.rows.filter(x=>x.name===n).map(x=>x.value)])));
  assert.equal(amount(measured.ignite,'割合軽減','%')-amount(measured.rows,'割合軽減','%'),40);
  assert.equal(+(amount(measured.rows,'スキルディレイ','秒')-amount(measured.noZanshin,'スキルディレイ','秒')).toFixed(5),-1);
  assert.equal(amount(measured.rows,'アイテムディレイ','秒'),amount(measured.noZanshin,'アイテムディレイ','秒'));
  assert.equal(amount(measured.rows,'クリーンヒットダメージ','%'),50);
  assert.equal(measured.activeStatus.vit,355);
  assert(measured.restored);
  assert.equal(amount(measured.rows,'割合軽減','%'),48);
  assert.equal(amount(measured.singleIrai,'割合軽減','%'),68);
  assert.equal(amount(measured.baseWing,'クリーンヒットダメージ','%'),40);
  assert.equal(amount(measured.rows,'無属性に物理','%'),51);
  assert.equal(amount(measured.rows,'物理貫通','%'),40);
  assert.equal(amount(measured.rows,'魔法貫通','%'),10);
  assert(measured.paladin.some(row=>row.sources.some(source=>/グランドクルセイド/.test(source.name))));
  await page.locator('#screenshotModeButton').evaluate(button=>button.click());
  const png=await page.locator('#screenshotCard').screenshot();
  assert.equal(png.subarray(1,4).toString(),'PNG');
  await page.locator('#screenshotModeButton').evaluate(button=>button.click());
  assert.equal(await page.locator('#screenshotCard .screenshot-totals').count(),1);
  await page.locator('#totalMode').selectOption('equipment');
  assert.match(await page.locator('#selectedCount').innerText(),/スキル0件/);
  await page.locator('#totalMode').selectOption('selected');
  await page.locator('#totalEffects details.total-breakdown').first().locator('summary').click();
  await page.setViewportSize({width:390,height:844});
  const widths=await page.locator('#totalEffects').evaluate(el=>[el.scrollWidth,el.clientWidth]);
  assert(widths[0] <= widths[1]+1,JSON.stringify(widths));
 }
 assert(!errors.length,errors.join('\n'));
 results[variant]=measured;
 await page.close();
 }
 if(process.env.IRUNA_BUILD_RESULTS)fs.writeFileSync(process.env.IRUNA_BUILD_RESULTS,JSON.stringify(results,null,2));
 console.log('Browser fixture passed');
 }finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
