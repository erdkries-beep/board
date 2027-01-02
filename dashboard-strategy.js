(function () {
  "use strict";
  const mount = document.body;
  const picker = document.querySelector("#views");
  if (!mount || !picker || document.getElementById("board-strategies")) return;
  
  const tab = document.createElement("button");
  tab.type="button"; tab.className="vbtn board-strategy-switch"; tab.textContent="전략 현황";
  tab.setAttribute("aria-expanded","false");
  const view=document.createElement("section");view.id="board-strategies";view.hidden=true;view.setAttribute("aria-label","전략 현황"); tab.setAttribute("aria-controls",view.id);
  const el=(tag,txt,parent)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=String(txt);if(parent)parent.appendChild(n);return n;};
  // 투자 관리 웹앱(account/)으로 들어가는 상단 탭. 최상단 탭 맨 뒤(전략 현황 다음)에 붙는다.
  const accountTab=el("a","계좌·전략·설정");
  accountTab.className="board-account-link";accountTab.href="account/#home";
  accountTab.setAttribute("aria-label","계좌·전략·설정 · 투자 관리 웹앱 열기");
  view.classList.add("bui-view");
  const hero=el("div",null,view);hero.className="bui-hero";
  const hTitle=el("div",null,hero);el("div","PORTFOLIO OPERATIONS",hTitle).className="bui-kicker";
  const heroTitle=el("h2","전략 현황",hTitle);
  const asof=el("aside",null,hero);asof.className="bui-asof";
  el("span","읽기 전용",asof).className="bui-pill";
  const status=el("p",null,asof);status.setAttribute("role","status");
  const subnav=el("nav",null,view);subnav.className="views board-strategy-secondary";subnav.hidden=true;subnav.setAttribute("aria-label","전략 하위 메뉴");
  const back=el("a","← 홈",subnav);back.href="#home";
  const opsLink=el("a","운영 현황",subnav),monitorLink=el("a","모니터링",subnav);
  const grant=el("button","전략 데이터 조회",subnav);grant.type="button";grant.className="board-strategy-reload";
  const content=el("div",null,view);content.id="board-strategy-subpage";
  const key="strategyView";
  function routePage(){const p=new URL(location.href).searchParams.get(key);return p==="operations"||p==="monitoring"?p:null;}
  function routeURL(p){const u=new URL(location.href);if(p)u.searchParams.set(key,p);else u.searchParams.delete(key);return u;}
  for(const [link,p] of [[opsLink,"operations"],[monitorLink,"monitoring"]]){
    link.href=routeURL(p).href;link.setAttribute("aria-controls",content.id);
    link.addEventListener("click",e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();if(routePage()!==p)history.pushState(history.state,"",routeURL(p));paint();});
  }


  let perfRows=null,perfError=false,pending=null,current=null,original=null;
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

  function table(parent,rows,opts={}){
    if(!Array.isArray(rows)||rows.length<2){el("p",opts.empty||"표시할 기록이 없습니다.",parent);return;}
    const wrap=el("div",null,parent);wrap.className="bui-overflow";
    if(opts.compare){wrap.classList.add("bui-compare");wrap.tabIndex=0;wrap.setAttribute("role","region");wrap.setAttribute("aria-label",opts.label+" 가로 스크롤");}
    const t=el("table",null,wrap);if(opts.label)t.setAttribute("aria-label",opts.label);
    const th=el("tr",null,el("thead",null,t));
    for(const h of rows[0])el("th",h,th).scope="col";
    const tbody=el("tbody",null,t);
    for(const row of rows.slice(1)){
      if(!Array.isArray(row))continue;const tr=el("tr",null,tbody);
      for(let i=0;i<rows[0].length;i++){
        const d=el(opts.rowHeader&&i===0?"th":"td",row[i]==null||row[i]===""?"—":row[i],tr);
        if(opts.rowHeader&&i===0)d.scope="row";
        if(opts.metricColor&&i>0){const tone=monitorTone(row[0],row[i]);if(tone)d.classList.add("bui-tone",tone); }
        if(opts.rebalance){const tone=rebalanceTone(rows[0][i],row[i]);if(tone){d.replaceChildren();el("span",row[i],d).className="bui-state "+tone;}}
        if(opts.amountColor){const tone=amountTone(rows[0],row,i);if(tone)d.classList.add("bui-tone",tone);}
      }
    }
  }
  const normCol=x=>String(x??"").normalize("NFKC").toLowerCase().replace(/[\s·]/g,"");
  const cleanCell=x=>{
    const a=String(x??"").trim();
    if(/^#(?:REF!|ERROR!|VALUE!|N\/A|NAME\?|DIV\/0!)$/i.test(a)||/(?:\b[a-f\d]{32,}\b|\b(?:unified|sheet-close):)/i.test(a))return "";
    return a;
  };
  const columns=(head,alts)=>{const ns=head.map(normCol);for(const x of alts){const n=ns.indexOf(normCol(x));if(n>=0)return n;}return -1;};
  const dateCols=["뉴욕 거래일","거래일(뉴욕)","거래일","날짜","신호 기준일"];
  const heldCols=["보유 수량","보유수량","종가후 주수","종가후 보유주수","실제 보유량 (BTC)"];
  const statusCols=["상태","주문상태","체결 검증"];
  const qtyCols=["주문량","주문수량","주문수량 (BTC)"];
  const num=x=>{const a=cleanCell(x).replace(/,/g,"").replace(/\s*(?:주|BTC)$/i,"").trim();return /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(a)?Number(a):null;};
  const isDate=x=>/^\d{4}[-./]\s*\d{1,2}[-./]\s*\d{1,2}(?:\s|$)/.test(cleanCell(x));
  function ledgerSummary(entry){
    const [head=[],...rows]=entry.ledger,di=columns(head,dateCols),hi=columns(head,heldCols),si=columns(head,statusCols);
    const valid=rows.filter(r=>di>=0&&isDate(r[di]));
    const held=valid.find(r=>hi>=0&&num(r[hi])!=null);
    const latest=valid[0], qty=held&&cleanCell(held[hi]),units=entry.group==="btc"?" BTC":"주";
    const actual=qty==null||qty===""?"미확인":qty.replace(/\s*(?:주|BTC)$/i,"")+units;
    const tradeDate=held&&cleanCell(held[di]);
    const verifyCol=columns(head,["검증"]),closeCol=columns(head,["확정 종가","확정 정규장 종가$","SOXL 종가","BTC 신호종가 (KRW)"]);
    const fillCol=columns(head,["체결수량","순체결수량"]), totalCol=columns(head,["총평가액"]);
    const hasClose=r=>closeCol>=0&&(num(cleanCell(r[closeCol]).replace(/^\$/,""))??0)>0;
    const classify=r=>{
      const status=si>=0?cleanCell(r[si]):"", verify=verifyCol>=0?cleanCell(r[verifyCol]):"";
      if(/오류|실패|불일치|거부|차단/.test(status+" "+verify))return {label:status||verify,warn:true};
      if(!/대기|미확정|미확인/.test(status)&&(/정산\s*완료|정산\s*확정|종가\s*검증\s*완료|체결\s*장부\s*반영\s*완료/.test(status)||(verify==="확정"&&hasClose(r))))return {label:"정산 완료",done:true};
      // 위대리에는 별도 상태 열이 없다. 체결 0도 유효한 값이지만 빈 수식은 아니다.
      if(si<0&&fillCol>=0&&hi>=0&&totalCol>=0&&hasClose(r)&&num(r[fillCol])!=null&&num(r[hi])!=null&&num(r[totalCol])!=null)return {label:"정산 완료",done:true};
      return {label:status||verify,warn:/대기|미확정|미확인/.test(status+" "+verify)};
    };
    const latestState=latest?classify(latest):{label:""};
    // Show the prior session next to the new preparation row, never relabel a pending row as settled.
    const prior=latest&&valid.find(r=>cleanCell(r[di])!==cleanCell(latest[di]));
    const priorState=prior?classify(prior):null;
    const settlement=latestState.done?latest:priorState?.done?prior:null;
    const showRow=settlement||(!latestState.label&&priorState?.label?prior:latest);
    const showState=settlement?{label:"정산 완료",warn:false}:showRow===prior&&priorState?priorState:latestState;
    const pendingDetail=prior&&showRow===prior&&latest
      ? cleanCell(latest[di])+" · "+(latestState.label||"다음 거래일 준비")
      : "";
    const [ordersHead=[],...orders]=entry.orders,oi=columns(ordersHead,qtyCols),orderDateCol=columns(ordersHead,["거래일(NY)","날짜","거래일"]);
    const liveOrders=oi<0?[]:orders.filter(r=>num(r[oi])!=null&&num(r[oi])!==0);
    const dates=[...new Set(liveOrders.map(r=>orderDateCol>=0?cleanCell(r[orderDateCol]):"").filter(Boolean))];
    return {actual,tradeDate:tradeDate||"—",latestDate:showRow&&di>=0?cleanCell(showRow[di]):"",statusValue:showState.label||"별도 상태 없음",pendingDetail,
      warn:!!showState.warn,orders:oi<0?"미확인":liveOrders.length?("예정 "+liveOrders.length+"건"):"예정 없음",orderDates:dates.join(" · ")};
  }
  const tierCols=["현재 위치","진입 티어","보유 수량","매수일 (NY)","장부 매입 단가","장부 매입금액","매도 목표가","손절·강제청산일 (NY)","기록 구분"];
  const usd=x=>"$"+x.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
  const marks=x=>String(x??"").split(/\n/).map(cleanCell);
  function tierHoldings(holdings){
    const result={rows:[tierCols],sum:0,cost:0,known:true};
    if(holdings?.state!=="ready"||!Array.isArray(holdings.rows)||holdings.rows.length===0)return null;
    for(const r of holdings.rows){
      if(!Array.isArray(r)||r.length!==9)return null;
      const qty=marks(r[3]).map(num), prices=marks(r[5]).map(x=>num(x.replace(/^\$/,"")));
      if(!qty.length||qty.some(n=>n===null||!Number.isInteger(n)||n<0))return null;
      const size=qty.reduce((a,b)=>a+b,0);
      if(!size)continue;
      const cost=prices.length===qty.length&&prices.every(n=>n!==null&&n>0)?qty.reduce((s,n,i)=>s+n*prices[i],0):null;
      result.sum+=size;
      if(cost===null)result.known=false;else result.cost+=cost;
      result.rows.push([cleanCell(r[0]),marks(r[1]).join(" / "),marks(r[3]).join(" / "),marks(r[4]).join(" / "),
        cost===null?marks(r[5]).join(" / "):usd(cost/size),cost===null?"—":usd(cost),
        marks(r[6]).join(" / "),marks(r[7]).join(" / "),marks(r[8]).join(" / ")]);
    }
    return result;
  }
  function paintHoldings(inside,entry){
    if(entry.name.endsWith(" 위대리")){
      const [head=[],...rows]=entry.ledger, di=columns(head,dateCols), hi=columns(head,heldCols);
      const row=di<0||hi<0?null:rows.find(r=>isDate(r[di])&&num(r[hi])!==null);
      el("p","위대리는 티어제가 아니어서 합산 보유 현황을 보여줘요.",inside).className="bui-hint";
      if(!row){el("p","현재 보유 현황을 확인하지 못했어요.",inside);return;}
      const cols=[["기준일",dateCols],["보유 수량",heldCols],["보유 평가금",["SOXL평가금","BTC평가금"]],["현금",["현금잔액"]],["총평가액",["총평가액"]],["자산 비중",["SOXL비중","BTC비중"]]];
      table(inside,selectVisible([head,row],cols),{label:entry.name+" 현재 보유"});
      return;
    }
    const holdings=tierHoldings(entry.holdings);
    if(!holdings){el("p","티어별 보유 원장 데이터를 기다리는 중이에요.",inside);return;}
    const [head=[],...body]=entry.ledger, hi=columns(head,heldCols),di=columns(head,dateCols);
    const latest=body.find(row=>hi>=0&&di>=0&&isDate(row[di])&&num(row[hi])!==null);
    if(!latest||num(latest[hi])!==holdings.sum){
      el("p","티어 원장과 일별 기록의 보유 수량을 아직 맞춰 확인하지 못했어요. 아래는 티어 원장에 표시된 값이에요.",inside).className="bui-hint";
    }
    if(holdings.sum===0){el("p","티어 원장에 보유 중인 티어가 없어요.",inside);return;}
    const summary="티어 원장 합계 "+holdings.sum+"주"+(holdings.known?" · 장부 평단 "+usd(holdings.cost/holdings.sum)+" · 매입금액 "+usd(holdings.cost):"");
    el("p",summary,inside).className="bui-hint";
    table(inside,holdings.rows,{label:entry.name+" 티어별 보유 원장"});
    el("p","장부 단가에는 전략이 기록한 이관가나 종가가 포함될 수 있어요. 손절·강제청산일은 원장에 기록된 예정일이에요.",inside).className="bui-hint";
  }
  const orderCols=[
    ["종목",["종목"]],["방향",["구분","방향"]],["방식",["거래 방법","방식"]],
    ["가격",["주문가($)","BTC종가 (KRW)"]],["수량",qtyCols],["금액",["매매예정금액"]],["거래일",["거래일(NY)","날짜","거래일"]]
  ];
  function selectVisible(rows,spec){
    const [head=[],...body]=rows;
    const active=spec.map(([label,alias])=>[label,columns(head,alias)]).filter(([,i])=>i>=0);
    if(!active.length)return [];
    const content=body.map(r=>active.map(([,i])=>cleanCell(r[i]))).filter(r=>r.some(Boolean));
    return [active.map(([label])=>label),...content];
  }
  function section(parent,name,index,caption){
    const paper=el("section",null,parent);paper.className="bui-paper";
    const head=el("div",null,paper);head.className="bui-head";
    const h=el("h3",null,head);el("span",index,h).className="bui-index";h.append(document.createTextNode(name));
    if(caption)el("span",caption,head).className="bui-hint";
    return {paper,head};
  }
  let openDetail=null,lastFocusGroup=null;
  function paint(){
    content.replaceChildren();
    const page=routePage()||"operations";
    for(const [link,p] of [[opsLink,"operations"],[monitorLink,"monitoring"]]){
      link.href=routeURL(p).href;
      if(page===p)link.setAttribute("aria-current","page");else link.removeAttribute("aria-current");
    }
    heroTitle.textContent=page==="monitoring"?"전략 성과 모니터링":"전략 현황";
    if(page==="monitoring"){
      const {paper}=section(content,"전략 성과 모니터링","01","만능스위치 · 확정 종가 기준 백테스트");
      el("p","실계좌 손익은 운영 현황에서 확인하세요.",paper).className="bui-hint";
      if(perfRows)paintMonitorGroups(paper,perfRows);
      else el("p","성과 데이터를 기다리는 중이에요.",paper);
      return;
    }
    if(!current){el("p","갱신된 전략 데이터를 불러오는 중이에요.",content);return;}
    const a=section(content,"명의별 통합 실현손익","01","전략별 통합 실현손익 기준 · BTC 위대리 제외");
    const pnl=el("div",null,a.paper);pnl.className="bui-pnl";
    for(const item of current.pnl){
      const card=el("article",null,pnl);card.className="bui-money";el("h4",item.owner,card);
      table(card,[["기간","원화 합계","달러 합계"],["이번 달",item.monthKrw,item.monthUsd],["올해",item.yearKrw,item.yearUsd]],{label:item.owner+" 기간별 실현손익",rowHeader:true});
    }
    const b=section(content,"원장 · 주문표","02");
    const controls=[];
    for(const [k,name] of [["a",current.labels.a],["b",current.labels.b],["btc","BTC"]]){
      const section=el("section",null,b.paper);
      const title=el("h4",name,section);title.id="board-strategy-group-"+k;
      section.setAttribute("aria-labelledby",title.id);
      const entries=current.strategies.filter(x=>x.group===k);
      if(!entries.length){el("p","이 구분에서 조회된 전략이 없어요.",section);continue;}
      const wrap=el("div",null,section);wrap.className="bui-overflow";
      const frame=el("table",null,wrap);frame.className="bui-frame";frame.setAttribute("aria-label",name+" 전략별 보유 및 주문 요약");
      const labels=["종목 · 전략","보유 수량","보유 기준일","정산 상태","예정 주문","펼치기"];
      const heading=el("tr",null,el("thead",null,frame));for(const x of labels)el("th",x,heading).scope="col";
      const tbody=el("tbody",null,frame);
      for(const [n,entry] of entries.entries()){
        const sum=ledgerSummary(entry);
        const row=el("tr",null,tbody);row.className="bui-summary";
        const cell=(value,i)=>{const node=el("td",value,row);node.dataset.label=labels[i];return node;};
        el("strong",entry.name,cell(null,0));el("strong",sum.actual,cell(null,1));cell(sum.tradeDate,2);
        const signal=cell(null,3),tag=el("span",sum.statusValue,signal);tag.className="bui-pill"+(sum.warn?" bui-warning":"");
        if(sum.latestDate){tag.title="상태 기준일: "+sum.latestDate;el("small",sum.latestDate,signal).style.display="block";}
        if(sum.pendingDetail){const nextStatus=el("small",sum.pendingDetail,signal);nextStatus.style.display="block";}
        const order=cell(sum.orders,4);if(sum.orderDates)order.title="주문표 기준일: "+sum.orderDates;
        const buttons=cell(null,5);buttons.className="bui-controls";
        const next=el("tr",null,tbody);next.className="bui-detail";next.hidden=true;next.id="board-strategy-detail-"+k+"-"+n;
        const panel=el("td",null,next);panel.colSpan=labels.length;
        const record={next,panel,entry,buttons:[]};controls.push(record);
        for(const [k,label] of [["ledger","원장"],["orders","주문표"]]){
          const action=el("button",label+" ⌄",buttons);action.className="bui-reveal";action.type="button";
          action.setAttribute("aria-controls",next.id);action.setAttribute("aria-expanded","false");action.setAttribute("aria-label",entry.name+" "+label);
          record.buttons.push(action);
          const draw=()=>{
            for(const prior of controls){prior.next.hidden=true;prior.buttons.forEach(x=>x.setAttribute("aria-expanded","false"));}
            if(openDetail?.group===entry.group&&openDetail.name===entry.name&&openDetail.kind===k&&!next.dataset.restoring){openDetail=null;return;}
            openDetail={group:entry.group,name:entry.name,kind:k};next.hidden=false;action.setAttribute("aria-expanded","true");panel.replaceChildren();
            const inside=el("div",null,panel);inside.className="bui-detail-card";
            el("h4",entry.name+" · "+label,inside);
            if(k==="ledger"){
              paintHoldings(inside,entry);
            }else{
              el("p","예정 주문표입니다. 증권사 접수·체결과는 달라요.",inside).className="bui-hint";
              table(inside,selectVisible(entry.orders,orderCols),{label:entry.name+" 주문표",empty:"표시할 예정 주문이 없습니다."});
            }
          };
          action.addEventListener("click",draw);
          action.dataset.detailKind=k;
        }
      }
    }
    const restore=controls.find(x=>x.entry.group===openDetail?.group&&x.entry.name===openDetail.name);
    if(restore){const button=restore.buttons.find(x=>x.dataset.detailKind===openDetail.kind);if(button){restore.next.dataset.restoring="1";button.click();delete restore.next.dataset.restoring;}}
    el("p","보유 수량은 원장에 기록된 값이에요. 예정 주문과 증권사 접수·체결은 서로 다릅니다.",b.paper).className="bui-hint";
    paintOperations(current.operations);
  }
  function operationsRows(grid,width){
    if(!Array.isArray(grid)||!grid.length||grid.length>30||
       grid.some(r=>!Array.isArray(r)||r.length!==width||r.some(v=>typeof v!=="string")))return null;
    return grid.map(r=>r.map(cleanCell));
  }
  function amountTone(head,row,i){
    const col=head[i];
    if(col!=="조정 필요액"&&col!=="시드 변경액 ($)"&&!/\(\$\)$/.test(col))return "";
    const raw=String(row[i]??"").trim().replace(/[−–﹣]/g,"-").replace(/[\s$,]/g,"");
    const parsed=raw.match(/^([+-]?)(\d+(?:\.\d+)?)$/)||raw.match(/^(\()(\d+(?:\.\d+)?)\)$/);
    if(!parsed||!Number.isFinite(Number(parsed[2]))||Number(parsed[2])===0)return "";
    const sign=parsed[1];
    const direction=col==="시드 변경액 ($)"?row[head.indexOf("방향")]:"";
    return sign==="+"? "bui-return-up" : sign==="-"||sign==="(" ? "bui-return-down" :
      direction==="증액"?"bui-return-up":direction==="감액"?"bui-return-down":"";
  }
  function rebalanceTone(column,value){
    if(typeof value!=="string"||!value.trim())return "";
    const v=value.trim();
    if(column==="방향")return v==="증액"?"bui-return-up":v==="감액"?"bui-return-down":"";
    if(column==="처리 상태")return v==="확정"?"bui-rb-ok":"";
    if(column!=="배정 판단")return "";
    if(/대기|미확정|오류|검증 필요|보류/.test(v))return "bui-rb-wait";
    if(/^정상/.test(v))return "bui-rb-ok";
    if(/^별도 관리/.test(v))return "bui-rb-separate";
    return "";
  }
  function paintOperations(data){
    const a=section(content,"리밸런싱","03","중앙 리밸런싱 관리 · USD");
    const active=data?.version===1&&operationsRows(data.rebalance,8);
    if(active?.length>1)table(a.paper,active,{label:"전략별 리밸런싱 현황",rebalance:true,amountColor:true});
    else el("p","리밸런싱 현황을 아직 확인하지 못했어요.",a.paper).className="bui-hint";
    const hist=data?.version===1&&operationsRows(data.history,6);
    if(hist){
      el("h4","최근 확정 이력",a.paper);
      table(a.paper,hist,{label:"최근 확정 리밸런싱 이력",empty:"확정된 이력이 없어요.",rebalance:true,amountColor:true});
    }
    const b=section(content,"최종 포트폴리오","04","해외 포트폴리오 · USD");
    const port=data?.version===1&&Array.isArray(data.portfolio)&&data.portfolio.length===2?data.portfolio:[];
    if(!port.length){el("p","최종 포트폴리오를 아직 확인하지 못했어요.",b.paper).className="bui-hint";return;}
    const cards=el("div",null,b.paper);cards.className="bui-pnl bui-portfolio";
    for(const p of port){
      const grid=operationsRows(p?.rows,6);
      if(!grid||![current.labels.a,current.labels.b].includes(p.owner))continue;
      const card=el("article",null,cards);card.className="bui-money";
      el("h4",p.owner+" · 총평가액 "+(cleanCell(p.total)||"미확인"),card);
      table(card,grid,{label:p.owner+" 최종 포트폴리오",rowHeader:true,amountColor:true});
    }
    el("p","조정 필요액은 원본 시트 기준이며 주문이 아니에요.",b.paper).className="bui-hint";
  }
  function monitorTone(metric,value){
    const m=String(value??"").trim().replace(/[−–﹣]/g,"-").match(/^([+-]?\d+(?:\.\d+)?)\s*%/);
    if(!m)return "";
    const n=Number(m[1]);
    if(metric==="MDD (전체기간)"||metric==="현재 낙폭"||metric==="CAGR"||metric.endsWith("수익률"))return n>0?"bui-return-up":n<0?"bui-return-down":"";
    return "";
  }
  function groupMonitorRows(rows){
    const buckets=new Map([["TQQQ",[]],["SOXL",[]],["기타",[]]]);
    rows[0].slice(1).forEach((name,i)=>{
      const ticker=String(name).match(/^(TQQQ|SOXL)(?=\s|$)/i)?.[1].toUpperCase();
      buckets.get(ticker||"기타").push(i+1);
    });
    return [...buckets].filter(([,idx])=>idx.length).map(([ticker,idx])=>({
      ticker,count:idx.length,
      rows:rows.map((r,j)=>[r[0],...idx.map(i=>j===0&&ticker!=="기타"?(r[i].slice(ticker.length).trim()||r[i]):r[i])])
    }));
  }
  function paintMonitorGroups(paper,rows){
    const groups=groupMonitorRows(rows);
    const bar=el("div",null,paper);bar.className="bui-monitor-toolbar";
    const nav=el("nav",null,bar);nav.setAttribute("aria-label","비교 표 바로가기");
    groups.forEach(({ticker,count},i)=>{
      const a=el("a",ticker+" · "+count,nav);a.href="#board-monitor-group-"+i;
      a.addEventListener("click",e=>{e.preventDefault();const target=document.getElementById("board-monitor-group-"+i);target?.scrollIntoView({block:"start"});target?.focus({preventScroll:true});});
    });
    const legend=el("p",null,bar);legend.className="bui-monitor-legend bui-hint";
    el("span","양수 +",legend).className="bui-return-up";
    el("span","음수 −",legend).className="bui-return-down";
    for(const [{ticker,count,rows:tableRows},i] of groups.map((entry,i)=>[entry,i])){
      const card=el("section",null,paper);card.id="board-monitor-group-"+i;card.tabIndex=-1;card.className="bui-monitor-card";
      const head=el("div",null,card);head.className="bui-monitor-heading";
      const name=el("h4",ticker,head);name.id=card.id+"-title";
      card.setAttribute("aria-labelledby",name.id);
      el("span",count+"개 전략",head).className="bui-pill";
      table(card,tableRows,{label:ticker+" 전략 성과 비교",rowHeader:true,compare:true,metricColor:true});
    }
    el("p","가로로 넘겨 비교할 수 있어요. 지표 열은 움직이지 않아요.",paper).className="bui-hint";
  }
  function decodePerformance(rows){
    const offset=rows?.[0]?.indexOf("성과 지표")??-1;
    if(offset<0)throw Error("Performance columns");
    const names=rows[0].map((label,index)=>({label,index})).filter(x=>x.index>offset&&x.label);
    const map=new Map(rows.slice(1).map(row=>[row[offset],row]));
    const wanted=["최근 종가 확정일","첫 거래일","초기 원금 (USD)","총자산 (USD)","누적 수익률","CAGR","MDD (전체기간)","현재 낙폭","최근 거래일 수익률","이번 달 수익률","올해 수익률","갱신 상태"];
    if(!names.length||!map.has("CAGR")||!map.has("MDD (전체기간)"))throw Error("Performance rows");
    return [["성과 지표",...names.map(x=>cleanCell(x.label))],...wanted.filter(k=>map.has(k)).map(k=>[k,...names.map(x=>cleanCell(map.get(k)[x.index])||"미확인")])];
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
    const primary=document.getElementById("board-primary");
    if(tab.parentNode!==(primary||nav))(primary||nav).appendChild(tab);
    const host=primary||nav;
    // 전략 현황 탭 바로 뒤, 최상단 탭 줄의 맨 끝에 계좌·전략·설정 탭을 둔다.
    if(accountTab.parentNode!==host||accountTab.previousElementSibling!==tab)tab.after(accountTab);
    const all=nav.querySelector('button[data-view="all"]'), weekly=nav.querySelector('button[data-view="sj"]');
    if(all&&all.textContent!=="총자산 · 비용지출")all.textContent="총자산 · 비용지출";
    if(weekly&&weekly.textContent!=="투자 · 주간기록")weekly.textContent="투자 · 주간기록";
    for(const link of nav.querySelectorAll("a")){
      if(/(?:^|\/)log\/?(?:[?#]|$)/.test(link.getAttribute("href")||""))link.hidden=true;
    }
    const title=document.querySelector("header.top .ttl");
    if(title&&!title.querySelector(".board-home")){
      const heading=title.querySelector("h1")||title; const txt=Array.from(heading.childNodes).find(n=>n.nodeType===3&&n.textContent.trim().includes("대시보드"));
      if(txt){const a=el("a","대시보드");a.className="board-home";a.href="#home";a.addEventListener("click",()=>hideView());txt.replaceWith(a);}
    }
  }

  function mountLayout(){
    const header=document.querySelector("header.top"),brand=header?.querySelector(".ttl"),live=header?.querySelector("#live"),theme=header?.querySelector("#themeBtn");
    if(!header||!brand||!live||!theme||header.classList.contains("board-commonbar"))return;
    const parent=header.parentElement;
    let src=Array.from(brand.children).find(x=>x.textContent.trim().startsWith("소스"));
    if(src){src.classList.add("source-version");src.textContent="소스 12-17";src.title="HTML 업데이트 날짜: 2026-12-17";}
    const icon=el("span","◈");icon.className="board-brand-square";icon.setAttribute("aria-hidden","true");brand.prepend(icon);
    const primary=el("nav",null,header);primary.id="board-primary";primary.setAttribute("aria-label","대시보드 주요 메뉴");
    const all=el("button","총자산 · 비용지출",primary),weekly=el("button","투자 · 주간기록",primary);
    [all,weekly].forEach(x=>x.type="button");
    const legacy=document.getElementById("views");
    const secondary=el("div",null);secondary.className="board-secondary";header.append(secondary);
    if(legacy){legacy.setAttribute("aria-label","현재 페이지의 세부 메뉴");secondary.append(legacy);}
    secondary.append(subnav);
    primary.append(tab);primary.append(accountTab);
    function go(route){
      hideView();const existing=legacy?.querySelector('button[data-view="'+route+'"]');
      if(existing)existing.click();else if(location.hash!=="#"+route)location.hash=route;
    }
    all.onclick=()=>go("all");weekly.onclick=()=>go("sj");
    function updatePrimary(){
      const path=location.hash.replace(/^#\/?/,""),strategy=!view.hidden,asset=/^(?:all|mon)$/.test(path);
      all.setAttribute("aria-pressed",String(!strategy&&asset));
      weekly.setAttribute("aria-pressed",String(!strategy&&!asset&&path!==""&&path!=="home"));
      const showLegacy=!strategy&&!!legacy?.querySelector('button[data-view="home"]');
      if(legacy)legacy.hidden=!showLegacy;
      subnav.hidden=!strategy;
      secondary.hidden=!strategy&&!showLegacy;
    }
    if(legacy)new MutationObserver(updatePrimary).observe(legacy,{childList:true,subtree:true});
    new MutationObserver(updatePrimary).observe(view,{attributes:true,attributeFilter:["hidden"]});
    window.addEventListener("hashchange",updatePrimary);
    updatePrimary();
    const right=el("div",null,header);right.className="board-top-actions";right.append(live,theme);
    const refresh=header.querySelector(".refresh-data-control");
    if(refresh&&parent){const admin=el("details",null);admin.className="board-admin-actions";el("summary","관리자 동기화",admin);admin.append(refresh);parent.append(admin);}
    function labelTheme(){
      const all=[["light","라이트"],["dark","다크"],["work","업무용"]];
      const now=Math.max(0,all.findIndex(a=>a[0]===document.documentElement.dataset.theme));
      const current=all[now][1]+" 모드";if(theme.textContent!==current)theme.textContent=current;
      theme.setAttribute("aria-label",current+". 클릭하면 "+all[(now+1)%all.length][1]+" 모드로 전환");
    }
    new MutationObserver(labelTheme).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
    labelTheme();
    header.classList.add("board-commonbar");document.documentElement.dataset.boardLayout="approved";
  }
  mountTab();
  mountLayout();
  const top=document.querySelector("header.top");
  if(top)new MutationObserver(mountTab).observe(top,{childList:true,subtree:true});
  tab.onclick=(event)=>{event.stopPropagation();if(!routePage())history.pushState(history.state,"",routeURL("operations"));openView();}; back.onclick=(event)=>{if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;event.preventDefault();hideView();if(location.hash!=="#home")location.hash="home";};
  picker.addEventListener("click",e=>{if(!view.hidden&&e.target!==tab&&e.target.closest("button,a"))hideView();},true);
  window.addEventListener("hashchange",()=>hideView());
  window.addEventListener("popstate",()=>{if(routePage()){openView();paint();}else hideView(false);});
  if(routePage())openView();
  document.addEventListener("board-gild-check-source",refresh);
  document.addEventListener("click",e=>{if(e.target.closest?.("#live"))refresh();},true);
})();