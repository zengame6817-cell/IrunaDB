const {chromium}=require(process.env.IRUNA_PLAYWRIGHT_MODULE || "playwright");
const fs=require('fs'),http=require('http'),path=require('path'),assert=require('node:assert/strict');
(async()=>{
const root=process.cwd(),server=http.createServer((req,res)=>{
 const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return}
 res.setHeader('Content-Type',({'.js':'application/javascript','.css':'text/css','.html':'text/html','.json':'application/json'})[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let b;
try{
b=await chromium.launch({channel:'msedge',headless:true});
for(const width of [1280,390]){
const p=await b.newPage({viewport:{width,height:870}});p.setDefaultTimeout(8000);
const errors=[];p.on('pageerror',e=>{console.log(e.message);errors.push(e.message)});
await p.goto((process.argv[2]||'http://127.0.0.1:'+server.address().port+'/')+'index.html?check='+Date.now()+'#build',{waitUntil:'domcontentloaded',timeout:45000});

await p.waitForSelector('[data-slot-pick="weapon"]',{state:'attached',timeout:45000});
assert.equal(await p.evaluate(()=>IRUNA_CONFIG.APP_VERSION),'3.0.114');
const click=async s=>p.locator(s).first().click(),tab=v=>p.locator('[data-view="'+v+'"]').first().evaluate(e=>e.click()),txt=s=>p.locator(s).first().innerText(),pause=()=>p.waitForTimeout(400);
const fit=async()=>{const w=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert(w<=1,'overflow '+w)};
await tab('craft');await pause();await click('[data-more-recipes]');await pause();
const material=p.locator('[data-recipe-card]').nth(54).locator('[data-drop-item]').first();
await material.evaluate(b=>b.scrollIntoView({block:'center',behavior:'instant'}));await pause();
const y=await p.evaluate(()=>scrollY);await material.click();await pause();
assert.match(await txt('[data-location-back]'),/生産/);
await click('[data-location-back]');await pause();
assert(await p.isVisible('#view-craft'));assert(Math.abs(y-await p.evaluate(()=>scrollY))<5);
assert(await p.locator('[data-recipe-card]').count()>=55);
await p.fill('#craftSearch','つるはし');await pause();
const first=p.locator('#craftList [data-drop-item]').first();await first.click();await pause();
if(await p.locator('#dropList [data-monster]').count()){
 await click('#dropList [data-monster]');await pause();await click('#locationDetail [data-map]');await pause();
 await p.goBack();await pause();assert.equal(await p.locator('#locationDetail').getAttribute('data-kind'),'monster');
 await click('[data-location-back]');await pause();assert.equal(await p.locator('#locationDetail').getAttribute('data-kind'),'item');
 console.log('map back ok');
}
await p.goBack();await pause();assert(await p.isVisible('#view-craft'));assert.equal(await p.inputValue('#craftSearch'),'つるはし');
console.log('back ok',y);
await p.fill('#craftSearch','斬鉄星・陰');await pause();await click('[data-recipe-card="DEC26REC106"] [data-item="MAT000534"]');await pause();
if(await p.locator('#modalEffectArea [data-recipe]').count()){await click('#modalEffectArea [data-recipe]');await pause();await click('#craftReturn');await pause();assert.equal(await p.inputValue('#craftSearch'),'斬鉄星・陰');console.log('craft return ok')}else await click('#modalCloseButton');

for(const v of ['database','forge','craft','monsters','drops']){
 await tab(v);await pause();
 assert(await p.isVisible('#view-'+v+' [data-lookup="find"]'));
 if(['database','forge'].includes(v))assert(await p.isVisible('#view-'+v+' [data-lookup="tree"]'));
 await click('#view-'+v+' [data-lookup="find"]');await pause();assert(await p.isVisible('#labQuery'));
 await click('[data-lookup="return"]');await pause();assert(await p.isVisible('#view-'+v));
}
await tab('forge');await click('#view-forge [data-lookup="tree"]');await p.fill('#labQuery','無銘白鞘');await click('.hit');await pause();await fit();
assert.match(await txt('#sum0'),/400,000/);await p.selectOption('[data-start]','1');assert.match(await txt('#sum0'),/300,000/);
await click('#sum0 [data-lookup="find"]');await pause();await click('#lookup [data-lookup="previous"]');
assert.match(await txt('#sum0'),/300,000/);assert.equal(await p.inputValue('[data-start]'),'1');
await click('[data-lookup="bulk"]');await pause();assert.equal(await txt('[data-hunt-count]'),'2');await fit();
await click('[data-done]');assert.equal(await txt('[data-hunt-count]'),'1');await click('[data-key="monster"]');
await click('#mobileTabToggle');await click('#mainTabs [data-view="lookup"]');await p.fill('#labQuery','赤鉄鉱');await click('.hit');await pause();await fit();assert.match(await txt('#lookup'),/ミッションでの使用/);
await tab('build');await pause();await click('[data-lookup="pin"]');
await click('[data-slot-pick="weapon"]');await p.fill('#pickerSearchInput','インドラ');await click('[data-picker-id="SW000117"]');
await p.fill('#buildNameInput','テスト構成');await click('[data-save-build="0"]');await click('#view-build [data-lookup="compare"]');await pause();await fit();assert((await p.locator('#lookup details .row').count())>0);
const [download]=await Promise.all([p.waitForEvent('download'),click('[data-lookup="png"]')]);assert.equal(await download.failure(),null);
await p.selectOption('#right','0');await pause();assert((await p.locator('#lookup details .row').count())>0);await click('[data-lookup="swap"]');await fit();
await tab('monsters');await click('#view-monsters [data-lookup="hunt"]');await pause();await fit();
await p.reload({waitUntil:'domcontentloaded'});await p.waitForSelector('[data-slot-pick="weapon"]',{state:'attached',timeout:45000});
await tab('drops');await click('#view-drops [data-lookup="hunt"]');await pause();
assert.equal(await txt('[data-hunt-count]'),'1');
assert.equal(await p.locator('[data-done]:checked').count(),1);
console.log(width,'OK');
assert.deepEqual(errors,[]);
await p.close();
}
}finally{await b?.close();server.close()}
})()
