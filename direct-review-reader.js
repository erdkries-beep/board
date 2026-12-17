(function () {
  "use strict";
  const mount = document.body;
  const picker = document.querySelector("#views");
  if (!mount || !picker || document.getElementById("board-strategies")) return;
  
  const tab = document.createElement("button");
  tab.type="button"; tab.className="vbtn board-strategy-switch"; tab.textContent="전략 현황";
  tab.setAttribute("aria-expanded","false");
  const style=document.createElement("style");
  style.textContent="#board-strategies[hidden],#grid[hidden]{display:none!important}#board-strategies{max-width:none;padding:7px;color:inherit}#board-strategies nav,#board-strategies .board-actions{display:flex;justify-content:center;gap:4px;flex-wrap:wrap}#board-strategies button{min-height:26px;width:auto;padding:2px 7px;color:inherit;background:transparent;border:1px solid currentColor;border-radius:7px;font:inherit;font-size:.85em}#board-strategies button:focus-visible{outline:2px solid currentColor;outline-offset:2px}#board-strategies button[aria-pressed=true],#board-strategies button[aria-expanded=true]{font-weight:800}#board-strategies article{border-bottom:1px solid color-mix(in srgb,currentColor 22%,transparent);margin:2px 0;padding:4px 2px}#board-strategies .board-line{display:flex;justify-content:space-between;align-items:center;gap:5px}#board-strategies .board-line b{overflow-wrap:anywhere;min-width:0}#board-strategies .board-line .board-actions{flex-shrink:0;justify-content:flex-end}#board-strategies .board-scroll{overflow:auto}#board-strategies table{border-collapse:collapse;width:100%;text-align:left;font-size:.87em}#board-strategies td,#board-strategies th{padding:3px 6px;border-bottom:1px solid color-mix(in srgb,currentColor 18%,transparent)}#board-strategies form{display:grid;gap:5px;max-width:28rem}#board-strategies label{display:grid}#board-strategies input{color:inherit;background:transparent}#board-strategies h2,#board-strategies h3,#board-strategies p{margin:.35em 0}";
  style.textContent+="header.top #views a[hidden] {display:none!important} header.top .board-home {color:inherit;text-decoration:none} header.top #views {justify-content:center; flex-wrap:wrap; gap:5px} header.top #views .vbtn {width:auto; flex:0 0 auto; padding:3px 8px; min-height:26px} header.top .hrow {gap:6px} @media(max-width:550px){header.top .hrow2 {flex-wrap:wrap; justify-content:center} header.top .hrow2 #views {width:100%} header.top .hrow2 .spacer {display:none}}";
  document.head.appendChild(style);
  const sourceStamp=document.querySelector("header.top .ttl");
  if(sourceStamp){
    const badge=Array.from(sourceStamp.children).find(e=>e.textContent.trim().startsWith("소스"));
    if(badge){badge.textContent="소스 12-17 11:47";badge.title="HTML 업데이트 · 한국시간";}
  }
  const view=document.createElement("section");view.id="board-strategies";view.hidden=true;view.setAttribute("aria-label","전략 현황"); tab.setAttribute("aria-controls",view.id);
  const el=(tag,txt,parent)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=String(txt);if(parent)parent.appendChild(n);return n;};
  const bar=el("div",null,view);bar.className="board-actions";
  const back=el("button","기존 대시보드",bar);
  const grant=el("button","Google 시트 연결",bar);
  const status=el("p",null,view);status.setAttribute("role","status");
  const subnav=el("nav",null,view);subnav.setAttribute("aria-label","전략 하위 메뉴");
  const opsLink=el("a","운영 현황",subnav),monitorLink=el("a","모니터링",subnav);
  const content=el("div",null,view);content.id="board-strategy-subpage";
  const key="strategyView";
  function routePage(){const p=new URL(location.href).searchParams.get(key);return p==="operations"||p==="monitoring"?p:null;}
  function routeURL(p){const u=new URL(location.href);if(p)u.searchParams.set(key,p);else u.searchParams.delete(key);return u;}
  for(const [link,p] of [[opsLink,"operations"],[monitorLink,"monitoring"]]){
    link.href=routeURL(p).href;link.setAttribute("aria-controls",content.id);
    link.addEventListener("click",e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();if(routePage()!==p)history.pushState(history.state,"",routeURL(p));paint();});
  }
  style.textContent+="#board-strategies nav[aria-label='전략 하위 메뉴'] a{display:inline-flex;align-items:center;min-height:26px;padding:2px 8px;color:inherit;text-decoration:none;border:1px solid currentColor;border-radius:7px;font-size:.85em}#board-strategies nav a[aria-current=page]{font-weight:800;border-width:2px}";
  const settings=el("details",null,view);
  el("summary","비공개 피드 연결 설정",settings);
  const form=el("form",null,settings);
  function input(label){const l=el("label",label,form);const n=el("input",null,l);n.type="text";n.required=true;n.autocomplete="off";return n;}
  const clientId=input("Google OAuth 웹 클라이언트 ID");
  const bookId=input("비공개 피드 스프레드시트 ID");
  const perfId=input("전략 성과 스프레드시트 ID (선택)");perfId.required=false;
  const quantId=input("퀀트투자 원본 스프레드시트 ID (선택)");quantId.required=false;
  const assetId=input("월결산 원본 스프레드시트 ID (선택)");assetId.required=false;
  const statsId=input("투자통계 원본 스프레드시트 ID (선택)");statsId.required=false;
  el("button","설정 저장",form).type="submit";
  let perfRows=null,perfError=false;
  let cfg={}, token=null, expires=0, pending=null, reader=null, current=null, group="a", original=null, gis=null;
  const configKey="board.private-strategy-feed.v1";
  try{cfg=JSON.parse(localStorage.getItem(configKey)||"{}");}catch(_){}
  clientId.value=cfg.clientId||"359142834721-cjqqpmehjtang8negik93qar8okfpftv.apps.googleusercontent.com";bookId.value=cfg.bookId||"";perfId.value=cfg.perfId||"";quantId.value=cfg.quantId||"";assetId.value=cfg.assetId||"";statsId.value=cfg.statsId||"";
  function configure(e){
    e.preventDefault();
    const c=clientId.value.trim(), b=bookId.value.trim(), k=perfId.value.trim(), q=quantId.value.trim(), a=assetId.value.trim(), t=statsId.value.trim();
    if(!/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(c)||!/^[A-Za-z0-9_-]{24,150}$/.test(b)||([k,q,a,t].some(id=>id&&!/^[A-Za-z0-9_-]{24,150}$/.test(id)))){
      status.textContent="클라이언트 ID와 비공개 시트 ID를 확인해 주세요.";return;
    }
    cfg={clientId:c,bookId:b,perfId:k,quantId:q,assetId:a,statsId:t};gildEpoch++;gildPending=null;overlayInFlight=null;gildStatus("fallback");perfRows=null;perfError=false;token=null;expires=0;current=null;reader=null;content.replaceChildren();
    try{localStorage.setItem(configKey,JSON.stringify(cfg));}catch(_){}
    settings.open=false;status.textContent="설정을 저장했어요. Google 시트 연결을 누르세요.";prepareGoogle();
  }
  form.addEventListener("submit",configure);
  function prepareGoogle(){
    if(!cfg.clientId||gis)return gis;
    gis=new Promise((resolve,reject)=>{
      const s=document.createElement("script");s.src="https://accounts.google.com/gsi/client";
      s.onload=resolve;s.onerror=reject;document.head.appendChild(s);
    });
    gis.catch(()=>{gis=null;});return gis;
  }
  function connect(){
    if(!cfg.clientId||!cfg.bookId){settings.open=true;status.textContent="비공개 피드 연결 설정이 필요해요.";return;}
    if(!window.google?.accounts?.oauth2){status.textContent="Google 연결을 준비 중이에요. 잠시 뒤 다시 눌러 주세요.";prepareGoogle();return;}
    if(reader)return;
    const scope="https://www.googleapis.com/auth/spreadsheets.readonly";
    reader=window.google.accounts.oauth2.initTokenClient({client_id:cfg.clientId,scope,include_granted_scopes:false,
      callback(r){reader=null;if(r.error||!r.access_token||!window.google.accounts.oauth2.hasGrantedAllScopes(r,scope)){status.textContent="읽기 권한이 확인되지 않았어요.";return;}
        token=r.access_token;expires=Date.now()+Math.max(0,Number(r.expires_in||0)-30)*1000;refresh();if(onGild())refreshGild();if(cfg.quantId||cfg.assetId&&cfg.statsId)document.getElementById("live")?.click();},
      error_callback(){reader=null;status.textContent="Google 연결 창이 닫혔어요.";}
    });
    reader.requestAccessToken({prompt:""});
  }
  grant.addEventListener("click",connect);

  let gildEpoch=0,gildPending=null;
  const onGild=()=>location.hash.replace(/^#\/?/,"")==="gild";
  const gildStatus=(kind,qty=null)=>document.dispatchEvent(new CustomEvent("board-gild-source",{detail:{kind,qty}}));
  function readGild(payload){
    const rows=payload?.values;
    if(!Array.isArray(rows)||rows.length!==1||rows[0]?.length!==2)throw Error("range");
    const [label,qty]=rows[0];
    if(String(label).normalize("NFKC").replace(/\s+/g,"")!=="오늘매도"||!Number.isSafeInteger(qty)||qty<0)throw Error("schema");
    return qty;
  }
  function refreshGild(){
    if(!onGild())return;
    if(!cfg.quantId){gildStatus("fallback");return;}
    if(!token||Date.now()>=expires){gildStatus("connect");return;}
    if(gildPending)return gildPending;
    const epoch=gildEpoch;
    const url="https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(cfg.quantId)+"/values/"+encodeURIComponent("GILD!A7:B7")+"?valueRenderOption=UNFORMATTED_VALUE";
    gildStatus("loading");
    const task=fetch(url,{headers:{Authorization:"Bearer "+token},cache:"no-store",credentials:"omit",redirect:"error"})
      .then(async r=>{if(epoch!==gildEpoch)return;if(r.status===401){token=null;expires=0;gildStatus("connect");return;}if(!r.ok)throw Error("read");
        const value=readGild(await r.json());if(epoch===gildEpoch)gildStatus("source",value);})
      .catch(()=>{if(epoch===gildEpoch)gildStatus("fallback");})
      .finally(()=>{if(gildPending===task)gildPending=null;});
    gildPending=task;return task;
  }
  document.addEventListener("board-gild-check-source",refreshGild);
  document.addEventListener("board-gild-connect",()=>{if(onGild()&&cfg.quantId)connect();});
  window.addEventListener("hashchange",refreshGild);

  const weeklyRanges=["'신정장투기록'!A1:Z400","'신정장투기록'!AA1:AZ400","'동규장투기록'!A1:BZ500"];
  const normalizeWeekly=v=>String(v??"").normalize("NFKC").trim().replace(/\s+/g," ");
  function mergeWeeklyRanges(legacy,source){
    if(!Array.isArray(legacy)||!Array.isArray(source)||source.length!==3||source.some(a=>!Array.isArray(a)||a.length<2))return null;
    const marker=name=>{const matches=legacy.flatMap((r,i)=>normalizeWeekly(r[0])===name?[i]:[]);return matches.length===1?matches[0]:-1;};
    const block2=marker("BLOCK2"),prices=marker("PRICES"),dong=marker("DGLOG"),assets=marker("AST_W");
    if(block2<=0||prices<=block2+1||dong<=prices||assets<=dong+1)return null;
    const limits=[[0,block2,26],[block2+1,prices,26],[dong+1,assets,78]];
    if(source[0].length!==source[1].length||source[0][0]?.[0]!=="신정"||source[2][0]?.[0]!=="동규")return null;
    const canonicalDate=value=>{
      const m=normalizeWeekly(value).match(/^(\d{2}|\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*(?:일|\.)?$/);
      if(!m)return null;let y=Number(m[1]);if(m[1].length===2)y+=2000;
      const month=Number(m[2]),day=Number(m[3]),t=new Date(Date.UTC(y,month-1,day));
      if(y<2000||y>2100||t.getUTCFullYear()!==y||t.getUTCMonth()+1!==month||t.getUTCDate()!==day)return null;
      return [y,String(month).padStart(2,"0"),String(day).padStart(2,"0")].join("-");
    };
    const dates=rows=>rows.slice(1).map(r=>canonicalDate(r[0])).filter(Boolean);
    for(let i=0;i<3;i++){
      const [start,end,width]=limits[i],raw=source[i];
      if(raw.length>end-start||raw.some(r=>!Array.isArray(r)||r.length>width||r.some(x=>typeof x==="string"&&/^#(?:REF!|ERROR!|VALUE!|N\/A|NAME\?|DIV\/0!|NUM!|NULL!)$/.test(x))))return null;
      const first=legacy[start];
      if(!first||[0,1,2].some(j=>!normalizeWeekly(first[j])||normalizeWeekly(first[j])!==normalizeWeekly(raw[0][j])))return null;
      if(i!==1){
        const oldDates=dates(legacy.slice(start,end)), newDates=dates(raw);
        // Never shrink recent history; require a nonempty date series and overlap with the previous feed.
        if(!oldDates.length||!newDates.length||!oldDates.every(x=>newDates.includes(x)))return null;
      }
    }
    const rows=legacy.map(r=>r.slice());
    for(let i=0;i<3;i++){
      const [start,end,width]=limits[i],raw=source[i];
      for(let j=start;j<end;j++)rows[j]=Array.from({length:width},(_,k)=>{const v=raw[j-start]?.[k]??"";return i!==1&&j>start&&k===0?(canonicalDate(v)??v):v;}).concat(rows[j].slice(width));
    }
    return rows;
  }
  const encodeWeeklyCsv=rows=>rows.map(r=>r.map(v=>{const cell=String(v??"");return /[,"\r\n]/.test(cell)?'"'+cell.replace(/"/g,'""')+'"':cell;}).join(",")).join("\n");


 const monthlyGroups=[{key:"assetId",ranges:["'working'!B25:AB170","'롯데캐슬시세'!A3:K12"]},{key:"statsId",ranges:["'전체투자통계'!A3:AC140","'시현-M'!A3:S140","'투자통계'!A2:CM140"]}];
 function mergeMonthlyRanges(legacy,asset,stats){
   if(!Array.isArray(asset)||asset.length!==2||!Array.isArray(stats)||stats.length!==3)return null;
   const names=["AST_W","AST_T","AST_S","AST_P","AST_RE","TELEBOT"],source=[asset[0],...stats,asset[1]],widths=[27,29,19,91,11];
   const p=names.map(n=>{const m=legacy.flatMap((r,i)=>normalizeWeekly(r[0])===n?[i]:[]);return m.length===1?m[0]:-1;});
   if(p.some((n,i)=>n<0||i>0&&n<=p[i-1]+1))return null;
   const key=(v,daily)=>{
     const m=normalizeWeekly(v).match(/^(\d{2}|\d{4})\s*[-./년]\s*(\d{1,2})(?:\s*[-./월]\s*(\d{1,2}))?\s*(?:월|일|\.)?$/);
     if(!m)return null;
     const y=Number(m[1])+(m[1].length===2?2000:0),month=Number(m[2]),day=m[3]?Number(m[3]):1;
     if(y<2000||y>2100||month<1||month>12||day<1||day>31)return null;return daily?[y,month,day].join("-"):[y,month].join("-");
   };
   const bad=x=>typeof x==="string"&&/^#(?:REF!|ERROR!|VALUE!|N\/A|NAME\?|DIV\/0!|NUM!|NULL!)$/.test(x);
   const result=legacy.map(r=>r.slice());
   for(let i=0;i<source.length;i++){
     const lo=p[i]+1,hi=p[i+1],w=widths[i],block=source[i];
     if(!Array.isArray(block)||block.length<2||block.length>hi-lo||block.some(r=>!Array.isArray(r)||r.length>w||r.some(bad)))return null;
     if((i===0||i===3)&&[0,1,2].some(k=>!normalizeWeekly(legacy[lo]?.[k])||normalizeWeekly(legacy[lo][k])!==normalizeWeekly(block[0]?.[k])))return null;
     const old=legacy.slice(lo,hi).map(r=>key(r[0],i===4)).filter(Boolean),now=block.map(r=>key(r[0],i===4)).filter(Boolean),next=new Set(now);
     if(!old.length||now.length<old.length||!old.every(d=>next.has(d)))return null;
     for(let n=lo;n<hi;n++)result[n]=Array.from({length:w},(_,k)=>block[n-lo]?.[k]??"").concat(result[n].slice(w));
   }
   return result;
 }

 let overlayInFlight=null;
 function readBlocks(id,ranges,epoch){
   if(!id)return Promise.resolve(null);
   const query=new URLSearchParams({valueRenderOption:"FORMATTED_VALUE"});
   for(const range of ranges)query.append("ranges",range);
   const url="https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(id)+"/values:batchGet?"+query.toString();
   return fetch(url,{headers:{Authorization:"Bearer "+token},cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(4500)})
     .then(async r=>{if(!r.ok||epoch!==gildEpoch)return null;const p=await r.json();return epoch===gildEpoch&&p?.spreadsheetId===id&&p?.valueRanges?.length===ranges.length?p.valueRanges.map(x=>x.values):null;}).catch(()=>null);
 }
 window.boardApplyVerifiedSources=async function(text,parser){
   if(!token||Date.now()>=expires||(!cfg.quantId&&!(cfg.assetId&&cfg.statsId)))return null;
   const epoch=gildEpoch;
   if(!overlayInFlight){
     const monthly=!!(cfg.assetId&&cfg.statsId);
     const task=Promise.all([readBlocks(cfg.quantId,weeklyRanges,epoch),...monthlyGroups.map(g=>monthly?readBlocks(cfg[g.key],g.ranges,epoch):null)]).finally(()=>{if(overlayInFlight===task)overlayInFlight=null;});
     overlayInFlight=task;
   }
   const [weekly,asset,stats]=await overlayInFlight;
   if(epoch!==gildEpoch||!(weekly||asset&&stats))return null;
   try{
     const legacy=parser(text),w=weekly?mergeWeeklyRanges(legacy,weekly):null,m=asset&&stats?mergeMonthlyRanges(w||legacy,asset,stats):null;
     return w||m?{text:encodeWeeklyCsv(m||w),weekly:!!w,monthly:!!m}:null;
   }catch(_){return null;}
 };
  function table(parent,rows){
    if(!Array.isArray(rows)||rows.length===0){el("p","조회된 데이터 없음",parent);return;}
    const w=el("div",null,parent);w.className="board-scroll";const t=el("table",null,w);
    for(const [i,row] of rows.entries()){if(!Array.isArray(row))continue;const tr=el("tr",null,t);
      row.forEach(value=>{const n=el(i===0?"th":"td",value==null?"":value,tr);if(i===0)n.scope="col";});}
  }
  function paint(){
    content.replaceChildren();
    const page=routePage()||"operations";
    for(const [link,p] of [[opsLink,"operations"],[monitorLink,"monitoring"]]){
      link.href=routeURL(p).href;
      if(page===p)link.setAttribute("aria-current","page");else link.removeAttribute("aria-current");
    }
    if(page==="monitoring"){
      el("h2","전략 성과 모니터링",content);
      el("p","만능스위치 · 확정 종가 기준 백테스트. 실계좌 손익은 운영 현황에서 확인하세요.",content);
      if(!cfg.perfId)el("p","연결 설정에서 전략 성과 시트를 선택하면 표시돼요.",content);
      else if(perfError)el("p",perfRows?"성과 갱신 실패 · 직전 조회값":"성과 시트를 읽지 못했어요.",content);
      else if(!perfRows)el("p","연결 후 성과 데이터를 불러와요.",content);
      if(perfRows)table(content,perfRows);
      return;
    }
    if(!current)return;
    const h=el("h3","명의별 통합 실현손익",content);
    table(content,[["명의","이번 달 원화","이번 달 달러","올해 원화","올해 달러"],
      ...current.pnl.map(x=>[x.owner,x.monthKrw,x.monthUsd,x.yearKrw,x.yearUsd])]);
    el("h3","원장 · 주문표",content);
    const tabs=el("nav",null,content);tabs.setAttribute("aria-label","전략 명의");
    const columns=[["a",current.labels.a],["b",current.labels.b],["btc","BTC"]];
    for(const [key,label] of columns){const b=el("button",label,tabs);
      b.setAttribute("aria-pressed",String(group===key));
      b.onclick=()=>{group=key;paint();content.querySelector('[aria-pressed=true]')?.focus();};}
    const entries=current.strategies.filter(x=>x.group===group);
    if(!entries.length)el("p","이 구분에서 조회된 전략이 없어요.",content);
    for(const entry of entries){
      const item=el("article",null,content), line=el("div",null,item);line.className="board-line";
      el("b",entry.name,line);
      const actions=el("div",null,line);actions.className="board-actions";
      const details=el("div",null,item);details.hidden=true;
      const buttons=[["ledger","원장"],["orders","주문표"]].map(([k,label])=>({k,b:el("button",label,actions)}));
      details.id="board-strategy-detail-"+content.querySelectorAll("article").length;
      for(const {k,b} of buttons){
        b.setAttribute("aria-expanded","false");b.setAttribute("aria-controls",details.id);
        b.onclick=()=>{const open=b.getAttribute("aria-expanded")==="false";
          buttons.forEach(x=>x.b.setAttribute("aria-expanded",String(open&&x.b===b)));
          details.hidden=!open;details.replaceChildren();if(open)table(details,entry[k]);};
      }
    }
  }
  function decodePerformance(rows){
    const offset=rows?.[0]?.indexOf("성과 지표")??-1;
    if(offset<0)throw Error("Performance columns");
    const names=rows[0].map((label,index)=>({label,index})).filter(x=>x.index>offset&&x.label);
    const map=new Map(rows.slice(1).map(row=>[row[offset],row]));
    const wanted=["최근 종가 확정일","누적 수익률","CAGR","MDD (전체기간)","현재 낙폭","이번 달 수익률","올해 수익률","갱신 상태"];
    if(!names.length||wanted.some(k=>!map.has(k)))throw Error("Performance rows");
    return [["전략",...wanted],...names.map(x=>[x.label,...wanted.map(k=>map.get(k)[x.index]||"미확인")])];
  }
  function decode(rows){
    if(!Array.isArray(rows)||rows[0]?.[0]!=="STRATEGY_V1")throw Error("schema");
    const head=JSON.parse(rows[0][1]);if(!head.labels?.a||!head.labels?.b||!Number.isFinite(Date.parse(head.asOf)))throw Error("meta");
    const pnl=[],strategies=[];
    for(const [kind,json] of rows.slice(1)){
      const item=JSON.parse(json);
      if(kind==="pnl"&&["a","b"].includes(item.group))pnl.push(item);
      else if(kind==="strategy"&&["a","b","btc"].includes(item.group)&&typeof item.name==="string"&&Array.isArray(item.ledger)&&Array.isArray(item.orders))strategies.push(item);
      else throw Error("row");
    }
    return {...head,pnl,strategies};
  }
  function refresh(){
    if(!token||Date.now()>=expires){status.textContent="비공개 피드를 읽으려면 Google 시트 연결을 눌러 주세요.";return;}
    if(pending)return pending;
    const url="https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(cfg.bookId)+"/values/"+encodeURIComponent("STRATEGY_SLOW!A1:B300")+"?valueRenderOption=FORMATTED_VALUE";
    status.textContent="비공개 피드 조회 중…";
    pending=fetch(url,{headers:{Authorization:"Bearer "+token},cache:"no-store",credentials:"omit",redirect:"error"})
      .then(async r=>{if(r.status===401||r.status===403){token=null;expires=0;}if(!r.ok)throw Error("read");
        current=decode((await r.json()).values);
        if(cfg.perfId){try{const sheetUrl="https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(cfg.perfId)+"/values/"+encodeURIComponent("성과 대시보드!A6:AZ18")+"?valueRenderOption=FORMATTED_VALUE";
          const sr=await fetch(sheetUrl,{headers:{Authorization:"Bearer "+token},cache:"no-store",credentials:"omit",redirect:"error"});
          if(!sr.ok)throw Error("performance read");
          perfRows=decodePerformance((await sr.json()).values);perfError=false;
        }catch(_){perfError=true;}}
        paint();
        status.textContent="slow sync 기준 "+new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",dateStyle:"short",timeStyle:"short"}).format(new Date(current.asOf));})
      .catch(()=>{status.textContent=current?"갱신 실패 · 마지막 조회값을 표시 중이에요.":"비공개 피드를 읽지 못했어요. Google 권한과 시트 설정을 확인해 주세요.";})
      .finally(()=>{pending=null;});
    return pending;
  }
  function hideView(clearRoute=true){
    if(clearRoute&&routePage())history.replaceState(history.state,"",routeURL(null));
    view.hidden=true;tab.setAttribute("aria-expanded","false");if(original){original.hidden=false;original=null;}
  }
  function openView(){
    if(!view.hidden)return;
    const target=[...document.querySelectorAll("main,#grid,.grid")].find(n=>!n.contains(picker)&&!n.contains(view)&&!n.hidden);
    if(!target){status.textContent="기존 화면 구조에 연결할 수 없어요.";return;}
    original=target;original.hidden=true;target.after(view);view.hidden=false;tab.setAttribute("aria-expanded","true");paint();prepareGoogle();refresh();
  }
  mount.appendChild(view);
  function mountTab(){
    const nav=document.getElementById("views"); if(!nav)return;
    if(tab.parentNode!==nav)nav.appendChild(tab);
    for(const link of nav.querySelectorAll("a")){
      if(/(?:^|\/)log\/?(?:[?#]|$)/.test(link.getAttribute("href")||""))link.hidden=true;
    }
    const title=document.querySelector("header.top .ttl");
    if(title&&!title.querySelector(".board-home")){
      const heading=title.querySelector("h1")||title; const txt=Array.from(heading.childNodes).find(n=>n.nodeType===3&&n.textContent.trim().includes("대시보드"));
      if(txt){const a=el("a","대시보드");a.className="board-home";a.href="#home";a.addEventListener("click",()=>{hideView();const home=document.querySelector('#views button[data-view="all"]');if(location.hash==="#home"&&home)home.click();});txt.replaceWith(a);}
    }
  }
  mountTab();
  const top=document.querySelector("header.top");
  if(top)new MutationObserver(mountTab).observe(top,{childList:true,subtree:true});
  tab.onclick=(event)=>{event.stopPropagation();if(!routePage())history.pushState(history.state,"",routeURL("operations"));openView();}; back.onclick=()=>hideView();
  picker.addEventListener("click",e=>{if(!view.hidden&&e.target!==tab&&e.target.closest("button,a"))hideView();},true);
  window.addEventListener("hashchange",()=>hideView());
  window.addEventListener("popstate",()=>{if(routePage()){openView();paint();}else hideView(false);});
  if(routePage())openView();
  if(onGild())refreshGild();
  document.addEventListener("click",e=>{if(!view.hidden&&e.target.closest?.("#live"))refresh();},true);
})();