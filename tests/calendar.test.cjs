'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),P=require('../tools/calendar-parser.cjs'),M=require('../js/calendar-model.js'),{collect,dayBeforeYear}=require('../tools/update-calendar.cjs'),root=path.resolve(__dirname,'..');
const source={url:'https://android.iruna.jp/information',title:'公式イベント',kind:'notice',publishedAt:'2026-10-16'};
const event=(extra={})=>({id:'test',title:'テストイベント',category:'イベント',startDate:'2026-10-17',startTime:'00:00',startNote:'',endDate:'2026-10-18',endTime:'23:59',endNote:'',kind:'range',sources:[source],...extra});
test('daily full scan survives a delayed runner and unknown previous metadata',()=>{
 const {needsFullScan}=require('../tools/update-calendar.cjs');
 assert(needsFullScan(null));assert(needsFullScan({scan:{lastFullScan:'bad'}}));
 assert(needsFullScan({scan:{lastFullScan:'2026-11-11T19:37:00Z'}},new Date('2026-11-12T21:00:00Z')));
 assert(!needsFullScan({scan:{lastFullScan:'2026-11-12T19:37:00Z'}},new Date('2026-11-12T21:00:00Z')));
 const workflow=fs.readFileSync(path.join(root,'.github/workflows/update-calendar.yml'),'utf8');assert.match(workflow,/37 19 \* \* \*/);assert.match(workflow,/node tools\/update-calendar.cjs --full/);
});
test('requests allow only the official notice endpoint and refuse redirects',async()=>{
 const {officialURL,request}=require('../tools/update-calendar.cjs');
 for(const url of ['https://evil.example/information','https://android.iruna.jp.evil.example/information','https://user:pass@android.iruna.jp/information','https://android.iruna.jp:444/information','file:///etc/passwd','http://android.iruna.jp/information'])assert.throws(()=>officialURL(url));
 assert.equal(officialURL('https://android.iruna.jp/information?page=3'),'https://android.iruna.jp/information?page=3');
 const old=global.fetch;try{global.fetch=async(url,options)=>{assert.equal(options.redirect,'error');return {ok:true,text:async()=> 'x'.repeat(501)};};assert.throws(()=>officialURL('http://irunablog.iruna.jp/?feed=rss2'));assert.equal((await request('https://android.iruna.jp/information')).length,501);}finally{global.fetch=old;}
});
test('invalid dates, duplicate IDs and unsafe sources cannot replace the last saved calendar',()=>{
 const {saveCalendar}=require('../tools/update-calendar.cjs'),os=require('node:os'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'iruna-calendar-')),file=path.join(dir,'calendar.json');
 try{const original=fs.readFileSync(path.join(root,'data/calendar.json'));fs.writeFileSync(file,original);
 for(const mutate of [d=>d.events[0].startDate='2026-02-30',d=>d.events.push(d.events[0]),d=>d.events[0].sources[0].url='https://evil.example']){const data=JSON.parse(original);mutate(data);assert.throws(()=>saveCalendar(file,data));assert.deepEqual(fs.readFileSync(file),original);assert(!fs.existsSync(file+'.tmp'));}
 }finally{fs.rmSync(dir,{recursive:true});}
});
test('month overview groups repeat titles and includes periods crossing month boundaries',()=>{
 const repeat=[event(),event({startDate:'2026-10-24',endDate:'2026-10-25'})],cross=event({title:'長期イベント',startDate:'2026-09-01',endDate:'2026-11-01'}),outside=event({title:'対象外',startDate:'2026-11-01',endDate:'2026-11-02'});
 const groups=M.monthGroups([...repeat,cross,outside],'2026-10');assert.equal(groups.length,2);assert.equal(groups.find(g=>g.title==='テストイベント').events.length,2);assert(groups.some(g=>g.title==='長期イベント'));assert(!groups.some(g=>g.title==='対象外'));assert.equal(M.monthGroups([event({startDate:'2026-03-01',endDate:null})],'2026-02').length,0);
});
test('daily calendar counts continuing events but names only starts and ends on that date',()=>{
 const ongoing=event({startDate:'2026-10-01',endDate:'2026-10-31'}),start=event({endDate:'2026-10-30'}),end=event({startDate:'2026-10-01',endDate:'2026-10-17'}),point=event({kind:'point',endDate:'2026-10-17'});
 const day=M.daySummary([ongoing,start,end,point],'2026-10-17');assert.equal(day.count,4);assert.deepEqual(day.starts,[start,point]);assert.deepEqual(day.ends,[end]);assert(!day.starts.includes(ongoing));assert(!day.ends.includes(ongoing));assert.equal(M.daySummary([ongoing],'2026-11-01').count,0);
});
test('Japanese dates retain maintenance qualifiers, year rollover and unknown boundaries',()=>{
 assert.deepEqual(P.period('12月30日(水)メンテナンス後～1月6日(水)13:59まで',2026,12),{startDate:'2026-12-30',startTime:null,startNote:'メンテナンス後',endDate:'2027-01-06',endTime:'13:59',endNote:'',kind:'range'});
 const end=P.period('11月4日(水)13:59まで',2026,10);assert.equal(end.startDate,null);assert.equal(end.endDate,'2026-11-04');assert.equal(P.period('10月17日(土)',2026,10).kind,'point');assert.equal(P.dates('2026年2月30日',2026).length,0);assert.equal(P.dates('2026年10月17日25:00',2026).length,0);assert.equal(dayBeforeYear('2024-02-29'),'2023-02-28');
});
test('monthly schedules register only calendar facts and keep individual item periods',()=>{
 const r=P.monthly({title:'2026年10月アップデート＆イベント情報！',url:'http://irunablog.iruna.jp/?p=49321',publishedAt:'2026-09-29',html:'<p class="subtitle">10月14日(水)メンテナンス後〜10月21日(水)13:59まで</p><ul><li>取得経験値+50%アップキャンペーン</li></ul><p class="subtitle">10月28日(水)</p><ul><li>装備強化を追加</li></ul>'});assert.equal(r.events.length,1);assert.equal(r.events[0].startDate,'2026-10-14');assert.equal(r.events[0].endDate,'2026-10-21');assert.equal(r.events[0].startTime,null);
});
test('official notices separate shop sales, weekly grants and the next day raid occurrence',()=>{
 const body='▼イベント内容\n■開催日時\n開始:毎週月曜20:00〜\n終了:毎週月曜21:59まで';const r=P.archive({heading:'2時間限定!経験値アップキャンペーン開催!(10月12日 15:00)',html:body,body},'2026-10-12',source.url);assert.equal(r.events.length,1);assert.equal(r.events[0].startTime,'20:00');assert.equal(r.events[0].endTime,'21:59');assert.equal(r.events[0].startDate,'2026-10-12');
 const raid=P.archive({heading:'金曜24時間限定!レイドバトル「ツチノコ・ブレイク」(10月15日 22:00)',html:'',body:'毎週金曜日0:00～23:59'},'2026-10-15',source.url).events[0];assert.equal(raid.startDate,'2026-10-16');assert.equal(raid.endTime,'23:59');assert.equal(raid.scheduledByRule,true);
 assert.equal(P.archive({heading:'ガチャ販売キャンペーン(10月12日 15:00)',html:body,body},'2026-10-12',source.url).events.length,0);
});
test('duplicate notices merge without erasing unknowns or conflating yearly occurrences',()=>{
 const a=event({id:'',title:'4日間限定!精錬成功確率1.5倍キャンペーン開催!',startTime:null}),b=event({id:'',title:'精錬成功確率1.5倍キャンペーン'});assert.equal(P.mergeEvents([a,b]).length,1);assert.equal(P.mergeEvents([a,b])[0].startTime,'00:00');assert.equal(P.mergeEvents([a,event({...b,startDate:'2025-10-17',endDate:'2025-10-18'})]).length,2);
 const slots=P.mergeEvents([b,event({...b,startTime:'20:00'})]);assert.equal(slots.length,2);assert.equal(new Set(slots.map(e=>e.id)).size,2);
});
test('Japanese-time status respects times and does not keep missing end dates active forever',()=>{
 const at=s=>new Date(s+'+09:00');assert.equal(M.status(event(),at('2026-10-16T23:59:00')),'予定');assert.equal(M.status(event(),at('2026-10-17T00:00:00')),'開催中');assert.equal(M.status(event(),at('2026-10-18T23:59:30')),'開催中');assert.equal(M.status(event(),at('2026-10-19T00:00:00')),'終了');assert.equal(M.status(event({endDate:null,endTime:null}),at('2026-10-20T00:00:00')),'終了日未記載');assert.equal(M.status(event({startDate:null,startTime:null}),at('2026-10-17T00:00:00')),'開始日未記載');assert(!M.onDay(event({startDate:null,startTime:null}),'2026-10-17'));assert(M.onDay(event(),'2026-10-18'));assert.equal(M.monthDays('2026-02').filter(Boolean).length,28);
});
test('source failures stop collection before any data is replaced',async()=>{await assert.rejects(collect({fetchText:async()=>{throw Error('offline');}}),/offline/);});
test('stored year coverage and calendar shell validate, with no arbitrary source URLs',()=>{
 const data=JSON.parse(fs.readFileSync(path.join(root,'data/calendar.json')));assert.equal(M.validate(data),data);assert(data.events.length>300);assert.deepEqual(data.monthlyCoverage,[...new Set(data.events.filter(e=>e.sources.some(s=>s.kind==='monthly')).map(e=>e.referenceMonth))].sort());assert(data.scan.notices>1000||data.scan.mode==='incremental');assert(data.events.some(e=>e.category==='レイド'));assert(data.events.some(e=>!e.startTime));assert.equal(new Set(data.events.map(e=>e.id)).size,data.events.length);
 const bad=structuredClone(data);bad.events[0].sources[0].url='javascript:alert(1)';assert.throws(()=>M.validate(bad));for(const f of ['js/calendar.js','js/calendar-model.js'])new vm.Script(fs.readFileSync(path.join(root,f),'utf8'));
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),sw=fs.readFileSync(path.join(root,'service-worker.js'),'utf8');assert(html.includes('data-view="calendar"'));for(const f of ['js/calendar.js','js/calendar-model.js','css/calendar.css']){assert(html.includes(f));assert(sw.includes(f));}
});

test('single-event official content is retained and survives merging',()=>{
 const body='取得経験値が50%増加します。\n▼イベント内容\nNPCと会話してください。\n■開催日時\n開始:10月17日20:00~\n終了:10月17日21:59まで\n▼イベントスケジュール\n別の予定';
 const e=P.archive({heading:'取得経験値50%アップキャンペーン(10月17日 15:00)',html:body,body},'2026-10-17',source.url).events[0];assert(e.description.includes('50%'));assert(!e.description.includes('別の予定'));
 assert.equal(P.mergeEvents([event({title:e.title,startTime:e.startTime,endDate:e.endDate,endTime:e.endTime}),e])[0].description,e.description);
});

const decemberNotice='クリスマスイベントと学園イベントを開催! (11月27日 17:00)';
const christmas='クリスマスイベント「クリスマスの乱入者」';
const school='学園クリスマスイベント「アンリアルホワイトナイツ」';
const decemberPeriod=(label,start)=>[
 label,`開始:2026年12月1日(火) ${start}〜`,'終了:2027年1月6日(水)13:59まで'
];
const decemberBody=[
 `▼${christmas}を開催!`,...decemberPeriod('■開催期間','0:00'),
 '※無料アイテムは12月1日(火)12:00からお受け取りできます。',
 '■他にも冒険に役立つイベントを開催!', '・「サンタ帽」「トナカイ帽」を無料配布!',
 ...decemberPeriod('■配布期間','12:00'),
 `▼${school}を開催!`,...decemberPeriod('■開催期間','0:00'),
 '▼学園イベント限定アイテムプレゼント!',...decemberPeriod('■無料配布期間','12:00'),
 '▼学園イベント限定の露店アイテム登場!',...decemberPeriod('■販売期間','12:00')
].join('\n');
test('individual notices assign Christmas event, school event and free grants their own periods',()=>{
 const result=P.archive({heading:decemberNotice,html:decemberBody,body:decemberBody},'2026-11-27',source.url);
 assert.deepEqual(result.events.map(e=>[e.title,e.startDate,e.startTime,e.endDate,e.endTime]),[
  [christmas,'2026-12-01','00:00','2027-01-06','13:59'],
  ['サンタ帽・トナカイ帽無料アイテム配布','2026-12-01','12:00','2027-01-06','13:59'],
  [school,'2026-12-01','00:00','2027-01-06','13:59'],
  ['学園イベント限定アイテムプレゼント','2026-12-01','12:00','2027-01-06','13:59']
 ]);
 const month=P.monthly({title:'2026年12月アップデート＆イベント情報',url:'http://irunablog.iruna.jp/?p=1',
  publishedAt:'2026-11-27',html:'<p class="subtitle">12月1日(火)0:00〜</p><ul><li>クリスマスイベント（12月1日～1月6日）</li><li>学園イベント（12月1日～1月6日）</li></ul>'});
 const merged=P.mergeEvents([...month.events,...result.events]);
 assert.equal(merged.length,4);
 assert.equal(merged.find(e=>e.title===christmas).sources.length,2);
 assert.equal(P.dates('12月1日(火)\n12:00から無料配布',2026,12)[0].time,null);
 const separated='▼経験値アップキャンペーン\n開始:12月1日0:00〜\n■別の期間\n終了:12月4日23:59';
 assert.equal(P.archive({heading:decemberNotice,html:separated,body:separated},'2026-11-27',source.url).events[0].endDate,null);
});
test('avatar recycling is parsed from the monthly schedule and timed individual notices',()=>{
 const title='アバターリサイクル取得経験値+100%アップキャンペーン';
 const label='12月11日(金)0:00〜12月14日(月)23:59まで';
 const month=P.monthly({title:'2026年12月アップデート＆イベント情報',url:'http://irunablog.iruna.jp/?p=1',
  publishedAt:'2026-11-27',html:`<p class="subtitle">${label}</p><ul><li>${title}</li><li>限定アバターガチャ販売キャンペーン</li></ul>`});
 const notice=P.archive({heading:`${title}開催! ${label}(12月10日 15:00)`,html:'',body:''},'2026-12-10',source.url);
 for(const events of [month.events,notice.events,P.mergeEvents([...month.events,...notice.events])]){
  assert.deepEqual(events.map(e=>[e.title,e.startDate,e.startTime,e.endDate,e.endTime]),[[title,'2026-12-11','00:00','2026-12-14','23:59']]);
 }
});

test('monthly shop summary is replaced only when all three official grant periods are available',()=>{
 const {resolveFreeGrants}=require('../tools/update-calendar.cjs');
 const summary=event({title:'イベント限定アイテム全員プレゼント（ショップ無料配布）',
  startDate:'2026-12-01',startTime:'12:00',endDate:null,endTime:null,sources:[{...source,kind:'monthly'}]});
 const grants=P.archive({heading:decemberNotice,html:decemberBody,body:decemberBody},'2026-11-27',source.url)
  .events.filter(e=>e.startTime==='12:00');
 const body=['▼「ステフリの書」などをプレゼント!','-「アニバーサリーセット」','■配布期間',
  '開始:2026年12月1日(火)12:00〜','終了:2027年1月20日(水)13:59まで'].join('\n');
 const anniversary=P.archive({heading:'アニバーサリーイベントを開催!',html:body,body},'2026-11-27',source.url).events[0];
 assert.equal(anniversary.title,'アニバーサリーセット無料アイテム配布');
 assert.deepEqual(resolveFreeGrants([summary,...grants]),[summary,...grants]);
 assert.deepEqual(resolveFreeGrants([summary,...grants,anniversary]),[...grants,anniversary]);
});

test('notice-only collection crosses January without a new monthly blog post',async()=>{
 const monthly={...source,kind:'monthly',url:'http://irunablog.iruna.jp/?p=1'};
 const saved=event({referenceMonth:'2026-10',sources:[monthly]});
 const previous={...require('../data/calendar.json'),events:[saved]};
 const fetchText=async url=>{
  assert.equal(new URL(url).hostname,'android.iruna.jp');
  const page=Number(new URL(url).searchParams.get('page')||1);
  const month=page===1?1:page===2?12:Math.max(1,14-page);
  const md=month+'月17日';
  return ('<h3 class="sub">取得経験値50%アップキャンペーン('+md+' 15:00)</h3>■開催日時<br>開始:'+md+'20:00~<br>終了:'+md+'21:59まで</section>').repeat(5);
 };
 const d=await collect({now:new Date('2027-01-18T00:00:00Z'),full:true,previous,fetchText});
 M.validate(d);
 assert.deepEqual(d.monthlyCoverage,['2026-10']);
 assert(d.events.some(e=>e.title===saved.title));
 assert(d.events.some(e=>e.startDate==='2027-01-17'));
 assert(d.events.every(e=>e.startDate>=d.coverageStart));
 assert.equal(previous.events[0],saved);
});
