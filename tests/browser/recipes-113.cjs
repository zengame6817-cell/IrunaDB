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
assert.equal(await p.evaluate(()=>IRUNA_CONFIG.APP_VERSION),'3.0.113');
await p.evaluate(()=>IrunaCatalogBridge.show('craft'));
for(const [query,id,list] of [['斬鉄星・陰',106,['業物の刃 ×1']],['斬鉄星・陽',107,['魔鋼石 ×2']],['スモークアソート',603,['バスマティ米 ×3','カレー粉 ×3','緑の鱗粉 ×3','激辛スパイス ×3']]]){
 await p.fill('#craftSearch',query);
 const card=p.locator('[data-recipe-card="DEC26REC'+id+'"]');
 await card.waitFor();
 const names=await card.locator('ul').first().innerText();
 for(const mat of list)assert(names.includes(mat),names);
 assert.equal((await card.innerText()).includes('実機確認待ち'),id!==107);
}
console.log(width,'OK');
assert.deepEqual(errors,[]);
await p.close();
}
}finally{await b?.close();server.close()}
})()
