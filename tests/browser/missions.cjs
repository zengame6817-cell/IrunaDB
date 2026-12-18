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
const offline=process.argv[2]==='file';
await p.goto(offline?require('url').pathToFileURL(path.resolve('../IrunaDB-Dev/IrunaDB-MS-115.html')).href:(process.argv[2]||'http://127.0.0.1:'+server.address().port+'/')+'index.html?check='+Date.now()+'#build',{waitUntil:'domcontentloaded',timeout:45000});

await p.waitForSelector('[data-slot-pick="weapon"]',{state:'attached',timeout:45000});
assert.equal(await p.evaluate(()=>IRUNA_CONFIG.APP_VERSION),offline?'3.0.115-dev.1':require('node:fs').readFileSync('index.html','utf8').match(/config-v([0-9.]+)\.js/)[1]);
const click=async s=>p.locator(s).first().click(),tab=v=>p.locator('[data-view="'+v+'"]').first().evaluate(e=>e.click()),txt=s=>p.locator(s).first().innerText(),pause=()=>p.waitForTimeout(400);
const fit=async()=>{const w=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert(w<=1,'overflow '+w)};

await tab('mission');await pause();
for(const [index,total] of [75,26,29,16,21,39,10].entries()){
 await click('#missionEpTabs [data-ep="EP'+(index+1)+'"]');
 assert.equal(await txt('#missionProgressText'),'0 / '+total);
 await fit();
}
await click('#missionEpTabs [data-ep="EP6"]');
await p.locator('[data-mission-done="EP6-002"]').evaluate(e=>e.click());
assert.equal(await txt('#missionProgressText'),'1 / 39');
await p.locator('#missionSearchInput').fill('闇の領域');
assert((await p.locator('#missionList').textContent()).includes('未確認'));
await p.reload({waitUntil:'domcontentloaded'});
await p.waitForSelector('[data-slot-pick="weapon"]',{state:'attached',timeout:45000});
await tab('mission');await click('#missionEpTabs [data-ep="EP6"]');
assert.equal(await txt('#missionProgressText'),'1 / 39');
console.log(width,'OK');
assert.deepEqual(errors,[]);
await p.close();
}
}finally{await b?.close();server.close()}
})()
