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
assert.equal(await p.evaluate(()=>IRUNA_CONFIG.APP_VERSION),'3.0.112');
await p.evaluate(()=>IrunaCatalogBridge.show('database'));
for(const query of ['アバンドン(強化版)','アバンドン（強化１）']){
 await p.fill('#searchInput',query);
 await p.locator('[data-favorite-id="AD000002"]').waitFor();
 assert.equal(await p.locator('[data-favorite-id="AD000927"]').count(),0);
 assert.equal(await p.locator('.item-name').filter({hasText:'アバンドン(強化1)'}).count(),1);
}
await p.evaluate(()=>IrunaCatalogBridge.openItem('AD000927'));
assert.equal(await p.textContent('#modalTitle'),'アバンドン(強化1)');
await p.click('#modalCloseButton');
await p.evaluate(()=>IrunaCatalogBridge.openItem('AD000984'));
assert.match(await p.textContent('#modalEffectArea'),/ドラフブルグ/);
await p.click('#modalCloseButton');
await p.fill('#searchInput','アルトシーア(再々強化版)');
await p.locator('.item-name').filter({hasText:'アルトシーア(強化3)'}).waitFor();
await p.fill('#searchInput','黒の原石');
await p.locator('.item-name').filter({hasText:/^黒の原石$/}).first().click();
assert.match(await p.textContent('#modalDetails'),/魔境モールガ/);
await p.locator('#modalEffectArea [data-drop-item]').first().click();
assert.match(await p.textContent('#dropList'),/57,33/);
await p.fill('#dropSearch','お楽しみ袋・種');
assert.match(await p.textContent('#dropList'),/オレンジの種/);
assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
console.log(width,'OK');
assert.deepEqual(errors,[]);
await p.close();
}
}finally{await b?.close();server.close()}
})()
