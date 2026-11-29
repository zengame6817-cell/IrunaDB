'use strict';
const crypto=require('node:crypto');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
function text(html){return String(html).replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<(?:br|hr)\b[^>]*>|<\/(?:p|div|li|tr|h[1-6]|strong)>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi,(_,n,x,k)=>n||x?String.fromCodePoint(Number(n||parseInt(x,16))):({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—',hellip:'…'}[k]||' ')).normalize('NFKC').replace(/\r/g,'').split('\n').map(s=>s.trim()).filter(Boolean).join('\n');}
const day=(year,month,date)=>{const d=new Date(Date.UTC(year,month-1,date));return d.getUTCFullYear()===year&&d.getUTCMonth()===month-1&&d.getUTCDate()===date?`${year}-${String(month).padStart(2,'0')}-${String(date).padStart(2,'0')}`:null;};
function dates(value,year,month=1){const s=text(value),out=[];const re=/(?:(\d{4})年)?(\d{1,2})月[ \t]*(\d{1,2})日(?:[（(][^）)\n]*[）)])?[ \t]*(?:(\d{1,2}):[ \t]*(\d{2}))?/g;for(const m of s.matchAll(re)){let y=m[1]?+m[1]:out.length?+out[0].date.slice(0,4):year;if(!m[1]&&+m[2]<(out.length?+out[0].date.slice(5,7):month)-6)y++;const date=day(y,+m[2],+m[3]);if(!date)continue;const hh=m[4]===undefined?null:+m[4],mm=m[5]===undefined?null:+m[5];if(hh!==null&&(hh>23||mm>59))continue;const rest=s.slice(m.index+m[0].length,m.index+m[0].length+20),note=/メンテナンス[前後]/.exec(rest)?.[0]||'';out.push({date,time:hh===null?null:`${String(hh).padStart(2,'0')}:${String(mm).padStart(2,'0')}`,note,index:m.index,raw:m[0].trim()});}return out;}
function period(label,year,month){const s=text(label),ds=dates(s,year,month);if(!ds.length)return null;if(ds.length>1)return {startDate:ds[0].date,startTime:ds[0].time,startNote:ds[0].note,endDate:ds[1].date,endTime:ds[1].time,endNote:ds[1].note,kind:'range'};const d=ds[0],ending=/まで/.test(s)&&!/[~〜～]/.test(s.slice(0,d.index));return {startDate:ending?null:d.date,startTime:ending?null:d.time,startNote:ending?'':d.note,endDate:ending?d.date:null,endTime:ending?d.time:null,endNote:ending?d.note:'',kind:ending||/[~〜～]/.test(s)?'range':'point'};}
function category(title){return /レイド|ツチノコ/.test(title)?'レイド':/経験値|神速|ペット|育成|レベル|好敵手|アジャスト|移動速度/.test(title)?'育成':/ドロップ|レアドロップ|闇の結晶|天啓/.test(title)?'ドロップ':/精錬|ハンマー|ゴールドラッシュ/.test(title)?'精錬':/生産|回復/.test(title)?'生産・支援':'イベント';}
const avatarRecycle=s=>/アバターリサイクル取得経験値\s*\+\s*\d+%アップキャンペーン/.test(s);
function eventTitle(s){return /イベント|キャンペーン|ログイン|ラッシュ|レイド|経験値|ドロップ|精錬|生産|神速|ペット召喚|移動速度|支援アイテム/.test(s)&&!/キャンペーンイベントの更新|イベントスケジュール|アップデート.*イベント情報|不具合|メンテナンスについて|生放送|ガチャ|福袋|販売|コイン購入|リポスト|プレゼント企画/.test(s)&&(!/アバター/.test(s)||avatarRecycle(s));}
function canonical(s){return text(s).replace(/[\n\s]/g,'').replace(/^[▼■・]+/,'').replace(/^(?:\d+(?:日間|時間)限定|週末限定|期間限定)[!！]/,'').replace(/[（(]\d{1,2}月[^）)]*[）)]/g,'').replace(/精錬失敗時劣化確率/g,'精錬劣化確率').replace(/(?:を)?開催(?:中|予定)?[!！].*$/,'').replace(/(?:を)?開催(?:中|予定)?[!！]?$/,'').replace(/とは[?？]$/,'').replace(/[!！。]$/,'').replace(/★/g,'☆');}
function weeklyDate(line,publishedAt){const m=/毎週([日月火水木金土])曜(?:日)?\s*(\d{1,2}):\s*(\d{2})/.exec(line);if(!m)return null;const d=new Date(publishedAt+'T00:00:00Z'),weekday='日月火水木金土'.indexOf(m[1]);d.setUTCDate(d.getUTCDate()+(weekday-d.getUTCDay()+7)%7);return {date:d.toISOString().slice(0,10),time:`${m[2].padStart(2,'0')}:${m[3]}`,note:'',weekday};}
function make(title,p,source,extra={}){return {id:'',title:text(title).replace(/\n/g,' ').replace(/^[▼■]+/,''),category:category(title),...p,sources:[source],...extra};}
function feedPosts(xml){return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m=>{const get=tag=>new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+tag+'>').exec(m[1])?.[1].replace(/^<!\[CDATA\[|\]\]>$/g,'')||'';return {title:text(get('title')),url:text(get('link')),publishedAt:new Date(get('pubDate')).toISOString().slice(0,10),html:get('content:encoded')};});}
function monthly(post){const ym=/(\d{4})年(\d{1,2})月.*(?:アップデート|更新).*イベント/.exec(post.title);if(!ym)return null;const year=+ym[1],month=+ym[2],events=[],review=[],source={url:post.url,title:post.title,publishedAt:post.publishedAt,sha256:hash(post.html),kind:'monthly'};
 for(const m of post.html.matchAll(/<p\b[^>]*class=["'][^"']*\bsubtitle\b[^"']*["'][^>]*>([\s\S]*?)<\/p>\s*<ul\b[^>]*>([\s\S]*?)<\/ul>/g)){const label=text(m[1]);for(const li of m[2].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)){const title=text(li[1]);if(!eventTitle(title))continue;let p=period(label,year,month);const inner=period(title,year,month);if(p&&inner?.endDate){p={...p,endDate:inner.endDate,endTime:p.endTime||inner.endTime,endNote:p.endNote||inner.endNote,kind:'range'};}if(!p){review.push({title,sourceUrl:post.url,reason:'開催日を読み取れない',dateLabel:label});continue;}events.push(make(title,p,source,{dateLabel:label,referenceMonth:`${year}-${String(month).padStart(2,'0')}`}));}}
 return {year,month,events,review,source};}
function archiveEntries(html){return [...html.matchAll(/<h3\b[^>]*class=["']sub["'][^>]*>([\s\S]*?)<\/h3>([\s\S]*?)<\/section>/g)].map(m=>({heading:text(m[1]),html:m[2],body:text(m[2])}));}
function archive(entry,publishedAt,url){const clean=entry.heading.replace(/\s*\(\d{1,2}月\d{1,2}日\s+\d{1,2}:\d{2}\)\s*$/,''),source={url,title:clean,publishedAt,sha256:hash(entry.html),kind:'notice'},events=[],review=[];if(/ガチャ|福袋|コイン購入|生放送|セール/.test(clean)||/アバター/.test(clean)&&!avatarRecycle(clean))return {events,review};const lines=entry.body.split('\n'),year=+publishedAt.slice(0,4),month=+publishedAt.slice(5,7);let title=clean,sectionStart=0,periodHeading='';
 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  if(/^▼/.test(line)){
   sectionStart=i;
   periodHeading='';
   if(!/イベント(?:内容|期間)|参加方法|イベントスケジュール/.test(line))title=line.replace(/^▼/,'');
  }
  if(/^■/.test(line))periodHeading=line;
  if(!/^開始[:：]/.test(line)||/販売期間|購入期間|入荷期間/.test(periodHeading))continue;
  const end=lines.slice(i+1,i+5).find(l=>/^[▼■]|^(?:開始|終了)[:：]/.test(l));
  const endLine=end&&/^終了[:：]/.test(end)?end:null;
  let entryTitle=title;
  if(/^■(?:無料)?配布期間/.test(periodHeading)){
   const grant=lines.slice(sectionStart,i).findLast(l=>/無料配布/.test(l)&&!/^■/.test(l));
   if(!grant&&!/無料配布|プレゼント/.test(title)&&!/^■無料配布期間/.test(periodHeading))continue;
   const bundle=lines.slice(sectionStart,i).findLast(l=>/^-\s*「[^」]+」$/.test(l));
   const items=[...(grant||bundle||'').matchAll(/「([^」]+)」/g)].map(m=>m[1]);
   if(!/配布|プレゼント/.test(title)||!eventTitle(title))entryTitle=
    (items.length?items.join('・'):canonical(title))+' 無料アイテム配布';
  }
  if(!eventTitle(entryTitle)&&!/無料アイテム配布/.test(entryTitle))continue;
  const weekly=weeklyDate(line,publishedAt),start=dates(line,year,month)[0]||weekly,last=endLine?(dates(endLine,start?+start.date.slice(0,4):year,start?+start.date.slice(5,7):month)[0]||weeklyDate(endLine,publishedAt)):null;
  if(!start){review.push({title,sourceUrl:url,reason:'開始日時の形式が未対応'});continue;}
  if(Math.abs(Date.parse(start.date)-Date.parse(publishedAt))>180*86400000){review.push({title,sourceUrl:url,reason:'告知日と開始日の差が大きく要確認'});continue;}
  events.push(make(canonical(entryTitle),{startDate:start.date,startTime:start.time,startNote:start.note,endDate:last?.date||null,endTime:last?.time||null,endNote:last?.note||'',kind:'range'},source,{dateLabel:text(line+(endLine?' / '+endLine:'')),...(weekly?{scheduledByRule:true,recurrence:{weekdays:[weekly.weekday],startTime:weekly.time,endTime:last?.time||null}}:{})}));
 }
 if(!events.length&&/チャンネルレイド|ツチノコ・ブレイク/.test(clean)){
  const schedule=[...entry.body.matchAll(/毎週([日月火水木金土])曜(?:日)?\s*(\d{1,2}):\s*(\d{2})\s*[〜～~]?\s*(?:(\d{1,2}):\s*(\d{2}))?/g)].map(m=>({...weeklyDate(m[0],publishedAt),endTime:m[4]?`${m[4].padStart(2,'0')}:${m[5]}`:null})).sort((a,b)=>a.date.localeCompare(b.date)),next=schedule[0];
  if(next){const name=/「([^」]+)」/.exec(clean)?.[1]||'ツチノコ・ブレイク';events.push(make(/ツチノコ/.test(clean)?name:`チャンネルレイド「${name}」`,{startDate:next.date,startTime:next.time,startNote:'',endDate:next.endTime?next.date:null,endTime:next.endTime,endNote:'',kind:next.endTime?'range':'point'},source,{scheduledByRule:true,recurrence:{weekdays:[...new Set(schedule.map(s=>s.weekday))],startTime:next.time,endTime:next.endTime},dateLabel:'公式告知の週次予定'}));}
 }
 if(!events.length&&avatarRecycle(clean)&&eventTitle(clean)){
  const p=period(clean,year,month);
  if(p?.startTime&&p.endTime){
   const title=clean.replace(/\s*(?:\d{4}年)?\d{1,2}月\d{1,2}日.*$/,'');
   events.push(make(canonical(title),p,source,{dateLabel:clean}));
  }
 }
 if(events.length===1){const body=entry.body.split('▼イベントスケジュール')[0].trim();if(body&&body.length<=3500)events[0].description=body;}
 return {events,review};}
function eventFamily(title){
 return title.replace(/^学園クリスマスイベント「[^」]+」$/,'学園イベント')
  .replace(/^クリスマスイベント「[^」]+」$/,'クリスマスイベント');
}
function sameOccurrence(old,event,key){
 const oldKey=canonical(old.title);
 const oldNotice=old.sources.some(s=>s.kind==='notice'),newNotice=event.sources.some(s=>s.kind==='notice');
 const sameDates=old.startDate&&old.startDate===event.startDate&&old.endDate&&old.endDate===event.endDate;
 const sameFamily=oldNotice!==newNotice&&sameDates&&eventFamily(oldKey)===eventFamily(key);
 if(oldKey!==key&&!sameFamily)return false;
 if(old.startTime&&event.startTime&&old.startTime!==event.startTime&&!sameFamily)return false;
 return (old.startDate&&old.startDate===event.startDate)||
  (old.endDate&&old.endDate===event.endDate&&(!old.startDate||!event.startDate));
}
function mergeEvents(events){const rows=[];for(const e of events){if(e.endDate&&e.startDate&&e.endDate<e.startDate)continue;const key=canonical(e.title),old=rows.find(r=>sameOccurrence(r,e,key));if(!old){rows.push({...e,title:key,sources:[...e.sources]});continue;}const latestNotice=old.sources.filter(s=>s.kind==='notice').map(s=>s.publishedAt).sort().at(-1);
 if(e.description&&!old.description)old.description=e.description;for(const src of e.sources)if(!old.sources.some(s=>s.url===src.url&&s.publishedAt===src.publishedAt))old.sources.push(src);for(const field of ['startDate','startTime','startNote','endDate','endTime','endNote'])if(!old[field]&&e[field])old[field]=e[field];if(e.sources[0].kind==='notice'&&(!latestNotice||e.sources[0].publishedAt>=latestNotice)){if(eventFamily(key)===eventFamily(old.title)&&key!==eventFamily(key))old.title=key;for(const field of ['startTime','endDate','endTime','endNote'])if(e[field])old[field]=e[field];}if(old.endDate)old.kind='range';}
 for(const e of rows){e.sources.sort((a,b)=>(a.kind==='monthly'?-1:1)-(b.kind==='monthly'?-1:1)||b.publishedAt.localeCompare(a.publishedAt));e.id='CAL'+hash(canonical(e.title)+'|'+e.startDate+'|'+e.endDate+'|'+e.startTime+'|'+e.endTime).slice(0,16);}return rows.sort((a,b)=>(a.startDate||a.endDate).localeCompare(b.startDate||b.endDate)||a.title.localeCompare(b.title,'ja'));}
module.exports={text,hash,dates,day,period,category,eventTitle,canonical,feedPosts,monthly,archiveEntries,archive,mergeEvents};
