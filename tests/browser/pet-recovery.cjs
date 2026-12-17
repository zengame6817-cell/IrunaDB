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
const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.goto((process.argv[2]||'http://127.0.0.1:'+server.address().port+'/')+'index.html?check='+Date.now()+'#build',{waitUntil:'domcontentloaded',timeout:45000});

await p.waitForSelector('[data-slot-pick="weapon"]',{state:'attached',timeout:45000});
assert.equal(await p.evaluate(()=>IRUNA_CONFIG.APP_VERSION),'3.0.111');
const pick=async(key,id,name)=>{
await p.locator('[data-slot-pick="'+key+'"]').first().evaluate(e=>e.click());
await p.fill('#pickerSearchInput',name);await p.locator('[data-picker-id="'+id+'"]').first().click();};

await pick('weapon','SW000117','インドラ');
await pick('star_weapon','ST000230','薬学');
const row=p.locator('#totalEffects details').filter({has:p.locator('summary').filter({hasText:'アイテム回復'})});
async function verify(value,n){
 assert.equal(await row.count(),1);
 assert.equal((await row.locator('summary strong').textContent()).trim(),'+'+value+'%');
 assert.equal(await row.locator('.total-source-row').count(),n);
 assert.equal(await p.locator('#totalEffects summary').filter({hasText:'回復アイテム'}).count(),0);
 console.log(width,value,n);
}
await verify(30,2);
const name='アイテム回復+5%',find=(n,tag)=>p.locator('[data-pet-'+tag+'="'+encodeURIComponent(n)+'"]');
await p.click('#petSkillEditButton');
await find(name,'toggle').check();
await verify(35,3);
await find(name,'choice').selectOption({label:'2匹'});
await verify(40,3);
await p.click('#petSkillModalClose');
assert((await p.locator('#screenshotSummaryBody').textContent()).includes('ペット アイテム回復+5% 2匹'));
await p.selectOption('#totalMode','equipment');await verify(30,2);
await p.selectOption('#totalMode','passive');await verify(40,3);
await p.selectOption('#totalMode','selected');
await p.click('#petSkillEditButton');
await find(name,'choice').selectOption({label:'18匹'});await verify(120,3);
await find(name,'toggle').uncheck();await verify(30,2);
await find('イベーション','toggle').check();
assert((await p.locator('#totalEffects').textContent()).includes('イベーション'));
await find('イベーション','choice').selectOption({label:'Lv2'});
assert((await p.locator('#totalEffects').textContent()).includes('未計算：ペット イベーション Lv2'));
assert.deepEqual(errors,[]);
await p.close();
}
}finally{await b?.close();server.close()}
})()
