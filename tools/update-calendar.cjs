'use strict';
const fs=require('node:fs'),path=require('node:path'),P=require('./calendar-parser.cjs'),M=require('../js/calendar-model.js');
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),ROOT=path.resolve(__dirname,'..');
function officialURL(value){const u=new URL(value);if(u.username||u.password||u.port||!(u.protocol==='https:'&&u.hostname==='android.iruna.jp'&&u.pathname==='/information'))throw Error('Unsupported official source URL');return u.href;}
function needsFullScan(previous,now=new Date()){const last=Date.parse(previous?.scan?.lastFullScan);return !Number.isFinite(last)||+now-last>=86400000;}
function saveCalendar(file,data){M.validate(data);const next=file+'.tmp';fs.writeFileSync(next,JSON.stringify(data,null,2)+'\n');fs.renameSync(next,file);}
async function request(url,cache){url=officialURL(url);const file=cache&&path.join(cache,P.hash(url)+'.html');if(file&&fs.existsSync(file))return fs.readFileSync(file,'utf8');let last;for(let i=0;i<3;i++){try{const r=await fetch(url,{signal:AbortSignal.timeout(30000),redirect:'error',headers:{'User-Agent':'IrunaDB-EventCalendar/1.0 (public official event schedules)'}});if(!r.ok)throw Error(`HTTP ${r.status}`);const body=await r.text();if(body.length<500)throw Error('Unexpected empty official response');if(file){fs.mkdirSync(cache,{recursive:true});fs.writeFileSync(file,body);}return body;}catch(e){last=e;await sleep(500*(i+1));}}throw Error(`Official source unavailable: ${url}: ${last.message}`);}
async function collect({now=new Date(),full=false,cache=null,previous=null,fetchText=request}={}){const today=new Date(+now+9*3600000).toISOString().slice(0,10),year=+today.slice(0,4),month=+today.slice(5,7),cutoff=dayBeforeYear(today),review=[],events=[];
 // The official blog was retired in December 2026. Keep only verified monthly
 // entries still in scope. Rebuild notice data from the live archive below.
 if(previous)M.validate(previous);
 const monthlyCoverage=new Set(), sourceMap=new Map();
 for(const row of previous?.events||[]){
  const monthly=row.sources.filter(s=>s.kind==='monthly');
  if(!monthly.length||(row.endDate||row.startDate)<cutoff)continue;
  if(!/^\d{4}-\d{2}$/.test(row.referenceMonth))throw Error('Missing historical month');
  monthlyCoverage.add(row.referenceMonth);
  for(const src of monthly)sourceMap.set(src.url,src);
  const copy={...row,sources:monthly};
  if(monthly.length!==row.sources.length)delete copy.description;
  events.push(copy);
 }
 const sources=[...sourceMap.values()];
 const noticeKey=source=>source.kind==='notice'?`${source.publishedAt}|${source.title}`:null;
 const refreshedNotices=new Set();
 const complete=full||!previous,stopDate=complete?cutoff:new Date(Date.parse(previous.updatedAt)-3*86400000).toISOString().slice(0,10),prior=complete?[]:previous.events.filter(e=>e.sources.some(s=>s.kind==='notice')&&(!e.scheduledByRule||e.startDate<=today));let cursorYear=year,cursorMonth=month,oldest=today,pages=0,notices=0,done=false;
 for(let first=1;first<=650&&!done;first+=3){const batch=[first,first+1,first+2],result=await Promise.allSettled(batch.map(async n=>{await sleep((n-first)*150);const url='https://android.iruna.jp/information'+(n>1?'?page='+n:'');return {n,url,html:await fetchText(url,cache)};}));for(const r of result){if(r.status==='rejected')throw r.reason;const {n,url,html}=r.value,entries=P.archiveEntries(html);if(entries.length!==5)throw Error('Official archive structure changed: '+url);pages=n;for(const entry of entries){const md=/\((\d{1,2})月(\d{1,2})日\s+\d{1,2}:\d{2}\)\s*$/.exec(entry.heading);if(!md)throw Error('Notice publication date not readable: '+entry.heading);const mm=+md[1];if(mm>cursorMonth+6)cursorYear--;cursorMonth=mm;const publishedAt=P.day(cursorYear,mm,+md[2]);if(!publishedAt)throw Error('Invalid notice date');oldest=publishedAt<oldest?publishedAt:oldest;const parsed=P.archive(entry,publishedAt,url);events.push(...parsed.events);for(const event of parsed.events)refreshedNotices.add(noticeKey(event.sources[0]));review.push(...parsed.review);if(/(?:中止|延期|期間変更)/.test(entry.heading)&&P.eventTitle(entry.heading))review.push({title:entry.heading,sourceUrl:url,reason:'中止・変更の告知を確認',publishedAt});notices++;}if(oldest<stopDate&&n>=8){done=true;break;}}if(first%30===1)console.log(`Official archive: ${pages} pages, through ${oldest}`);}
 if(!done)throw Error('Archive coverage incomplete; previous data retained');
 if(!events.some(e=>e.sources[0].kind==='notice'))throw Error('No official events parsed; previous data retained');
 // Reparse recently scanned notices instead of carrying forward their old interpretations.
 events.push(...prior.filter(e=>!e.sources.some(s=>refreshedNotices.has(noticeKey(s)))));
 const rules=new Map();for(const e of events){if(!e.recurrence||e.sources[0].publishedAt<new Date(Date.parse(today)-14*86400000).toISOString().slice(0,10))continue;const key=P.canonical(e.title),old=rules.get(key);if(!old||old.sources[0].publishedAt<e.sources[0].publishedAt)rules.set(key,e);}
 for(const e of rules.values())for(let i=0;i<7;i++){const dt=new Date(Date.parse(today)+i*86400000),date=dt.toISOString().slice(0,10);if(e.recurrence.weekdays.includes(dt.getUTCDay()))events.push({...e,startDate:date,endDate:e.recurrence.endTime?date:null,scheduledByRule:true});}
 const merged=P.mergeEvents(resolveFreeGrants(events)).filter(e=>(e.endDate||e.startDate)>=cutoff),ids=new Set();for(const e of merged){if(ids.has(e.id))throw Error('Calendar ID collision');ids.add(e.id);}
 const data={schemaVersion:1,timezone:'Asia/Tokyo',updatedAt:now.toISOString(),coverageStart:cutoff,coverageEnd:today,monthlyCoverage:[...monthlyCoverage].sort(),monthlySource:"archived",automaticUpdate:'daily',events:merged,review:[...new Map(review.map(r=>[r.title+'|'+r.sourceUrl,r])).values()],sources,scan:{pages,notices,oldestNotice:oldest,mode:complete?'full':'incremental',lastFullScan:complete?now.toISOString():previous.scan.lastFullScan,lastFullScanDetails:complete?{pages,notices,oldestNotice:oldest}:previous.scan.lastFullScanDetails},scope:'日本版公式のお知らせを毎日確認。月次予定は公式ブログ停止前の保存分のみ。販売・ガチャ告知は除外。月次予定は変更されることがある。未記載の時刻・開始日・終了日は補わない。'};return data;}
function resolveFreeGrants(events){
 // The December monthly schedule combines three offers whose individual notices give distinct deadlines.
 return events.filter(summary=>{
  if(P.canonical(summary.title)!=='イベント限定アイテム全員プレゼント(ショップ無料配布)'||
   summary.endDate||summary.sources[0].kind!=='monthly')return true;
  const details=events.filter(e=>e.startDate===summary.startDate&&e.startTime===summary.startTime&&
   e.endDate&&e.endTime&&e.sources.some(s=>s.kind==='notice'));
  const grants=['サンタ帽・トナカイ帽無料アイテム配布','学園イベント限定アイテムプレゼント',
   'アニバーサリーセット無料アイテム配布'];
  return !grants.every(title=>details.some(e=>P.canonical(e.title)===title));
 });
}
function dayBeforeYear(today){const y=+today.slice(0,4)-1,m=+today.slice(5,7),d=+today.slice(8,10);return P.day(y,m,d)||P.day(y,m,d-1);}
async function main(){const args=process.argv.slice(2),file=path.join(ROOT,'data/calendar.json'),previous=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null,full=args.includes('--full')||needsFullScan(previous),cacheIndex=args.indexOf('--cache'),cache=cacheIndex>=0?path.resolve(args[cacheIndex+1]):null;const data=await collect({full,previous,cache});saveCalendar(file,data);console.log(JSON.stringify({events:data.events.length,monthlyCoverage:data.monthlyCoverage,review:data.review.length,scan:data.scan}));}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={collect,request,dayBeforeYear,officialURL,needsFullScan,saveCalendar,resolveFreeGrants};
