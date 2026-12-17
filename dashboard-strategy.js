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
  const grant=el("button","전략 데이터 조회",bar);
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

  let perfRows=null,perfError=false,pending=null,current=null,group="a",original=null;
  const cursor={fast:{seq:0},slow:{seq:0}};let cachedKey=null;
  const encText=x=>new TextEncoder().encode(x);
  function vaultBytes(s,len){
    if(typeof s!=="string"||s.length>800000||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))throw Error("encoding");
    const bytes=Uint8Array.from(atob(s),c=>c.charCodeAt(0));if(len!=null&&bytes.length!==len)throw Error("length");return bytes;
  }
  function endpoint(){
    const u=new URL(CSV_URL);
    if(u.protocol!=="https:"||u.hostname!=="docs.google.com"||!u.pathname.startsWith("/spreadsheets/"))throw Error("endpoint");
    u.searchParams.set("_vault",String(Math.floor(Date.now()/15000)));return u.href;
  }
  async function vaultKey(kid,raw){
    if(cachedKey?.kid===kid&&cachedKey.raw===raw)return cachedKey.key;
    if(!/^[a-f0-9]{32}$/.test(kid||"")||typeof raw!=="string"||raw.length>400||!window.__boardVaultMaterial)throw Error("key");
    const w=JSON.parse(raw);if(w.i!==310000)throw Error("KDF");
    const key=await crypto.subtle.deriveKey({name:"PBKDF2",salt:vaultBytes(w.s,16),iterations:w.i,hash:"SHA-256"},
      window.__boardVaultMaterial,{name:"AES-GCM",length:256},false,["decrypt"]);
    const buf=await crypto.subtle.decrypt({name:"AES-GCM",iv:vaultBytes(w.n,12),additionalData:encText("board-vault-wrap-v1|"+kid)},key,vaultBytes(w.c,48));
    const result=await crypto.subtle.importKey("raw",buf,"AES-GCM",false,["decrypt"]);new Uint8Array(buf).fill(0);
    cachedKey={kid,raw,key:result};return result;
  }
  async function vaultDecode(lane,row,kid,key,prev){
    if(!row||row[0]!==lane||row[1]!==kid||!/^[1-9]\d*$/.test(row[2])||!/^[1-9]\d*$/.test(row[5]))throw Error("lane");
    const seq=Number(row[2]),at=row[3],count=Number(row[5]);
    if(!Number.isSafeInteger(seq)||!Number.isFinite(Date.parse(at))||Date.parse(at)>Date.now()+300000||count>14||
      !Array.from({length:count},(_,i)=>row[6+i]).every(c=>typeof c==="string"&&c.length>0&&c.length<=24000))throw Error("shape");
    if(prev.kid===kid&&seq<=prev.seq)return null;
    const n=vaultBytes(row[4],12),v=new DataView(n.buffer);
    if(v.getUint32(0)!==0x42445631||v.getUint32(4)!==Math.floor(seq/4294967296)||v.getUint32(8)!==(seq>>>0))throw Error("nonce");
    const aad=encText(["board-vault-v1",lane,kid,String(seq),at].join("|"));
    const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:n,additionalData:aad},key,vaultBytes(row.slice(6,6+count).join("")));
    const p=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(plain));
    if(p?.v!==1||p.lane!==lane||p.at!==at||!p.data)throw Error("payload");
    return {kid,seq,at,data:p.data};
  }
  function refresh(){
    if(pending)return pending;
    status.textContent="암호화 피드 조회 중…";
    pending=Promise.resolve().then(async()=>{
      const r=await fetch(endpoint(),{cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(6000)});
      if(!r.ok)throw Error("feed");
      const text=await r.text();if(text.length>12000000)throw Error("size");
      const rows=parseCSV(text),hits=rows.flatMap((row,i)=>row[0]==="BOARD_VAULT_V1"?[i]:[]);
      if(hits.length!==1)throw Error("marker");
      const i=hits[0],kid=rows[i][1],key=await vaultKey(kid,rows[i][2]);
      const [f,s]=await Promise.allSettled([vaultDecode("fast",rows[i+1],kid,key,cursor.fast),vaultDecode("slow",rows[i+2],kid,key,cursor.slow)]);
      if(f.status==="fulfilled"&&f.value){const {seq,kid,data}=f.value,q=data.gildSell;
        if(Number.isSafeInteger(q)&&q>=0){cursor.fast={seq,kid};document.dispatchEvent(new CustomEvent("board-gild-source",{detail:{kind:"source",qty:q}}));}}
      if(s.status==="fulfilled"&&s.value){const {seq,kid,data}=s.value;
        const next=decode(data.strategy),perf=decodePerformance(data.monitor);
        current=next;perfRows=perf;perfError=false;cursor.slow={seq,kid};}
      if(!current)throw Error("strategy not ready");
      paint();status.textContent="전략 데이터 기준 "+new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",dateStyle:"short",timeStyle:"short"}).format(new Date(current.asOf));
    }).catch(()=>{status.textContent=current?"갱신을 확인하지 못해 마지막 정상 값을 표시해요.":"암호화 데이터가 아직 준비되지 않았어요.";})
      .finally(()=>{pending=null;});return pending;
  }
  grant.addEventListener("click",refresh);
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
      if(perfError)el("p",perfRows?"성과 갱신 실패 · 직전 조회값":"성과 시트를 읽지 못했어요.",content);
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
  function hideView(clearRoute=true){
    if(clearRoute&&routePage())history.replaceState(history.state,"",routeURL(null));
    view.hidden=true;tab.setAttribute("aria-expanded","false");if(original){original.hidden=false;original=null;}
  }
  function openView(){
    if(!view.hidden)return;
    const target=[...document.querySelectorAll("main,#grid,.grid")].find(n=>!n.contains(picker)&&!n.contains(view)&&!n.hidden);
    if(!target){status.textContent="기존 화면 구조에 연결할 수 없어요.";return;}
    original=target;original.hidden=true;target.after(view);view.hidden=false;tab.setAttribute("aria-expanded","true");paint();refresh();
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
  document.addEventListener("board-gild-check-source",refresh);
  document.addEventListener("click",e=>{if(e.target.closest?.("#live"))refresh();},true);
})();