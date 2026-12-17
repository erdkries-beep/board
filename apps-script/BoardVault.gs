/** Requires the bundled noble AES-GCM implementation, V8, and operator enrollment. */
const BOARD_VAULT_MARK = "BOARD_VAULT_V1";
const BOARD_VAULT_KEY = "BOARD_VAULT_KEY_V1";
const BOARD_VAULT_SEQ = "BOARD_VAULT_SEQ_V1_";
const BOARD_VAULT_DEST = "BOARD_VAULT_DEST_V1";
const BOARD_VAULT_FAST_SRC = "BOARD_VAULT_FAST_SRC_V1";
const BOARD_VAULT_SLOW_SRC = "BOARD_VAULT_SLOW_SRC_V1";
const BOARD_VAULT_MON_SRC = "BOARD_VAULT_MON_SRC_V1";
const BOARD_VAULT_MAX = 360000;
const BOARD_VAULT_CHUNK = 24000;
const BOARD_VAULT_WIDTH = 20;

function boardVaultAssert_(ok, message) { if (!ok) throw new Error(message); }
function boardVaultBytes_(data) { return Uint8Array.from(data, v => v & 255); }
function boardVaultUtf8_(value) { return boardVaultBytes_(Utilities.newBlob(String(value)).getBytes()); }
function boardVaultBase64_(data) { return Utilities.base64Encode(Array.from(data, x => x > 127 ? x - 256 : x)); }
function boardVaultUn64_(data) { return boardVaultBytes_(Utilities.base64Decode(data)); }
function boardVaultAAD_(lane, kid, seq, at) {
  return boardVaultUtf8_(["board-vault-v1", lane, kid, String(seq), at].join("|"));
}
function boardVaultSealRecord_(lane, record, key, seq, at) {
  boardVaultAssert_(lane === "fast" || lane === "slow", "invalid lane");
  boardVaultAssert_(Number.isSafeInteger(seq) && seq > 0 && Number.isFinite(Date.parse(at)), "invalid sequence");
  const nonce = new Uint8Array(12);
  const view = new DataView(nonce.buffer);
  view.setUint32(0, 0x42445631);
  view.setUint32(4, Math.floor(seq / 4294967296));
  view.setUint32(8, seq >>> 0);
  const plain = boardVaultUtf8_(JSON.stringify({v:1,lane,at,data:record}));
  boardVaultAssert_(plain.length <= BOARD_VAULT_MAX, "vault payload too large");
  const sealed = BoardCipher.gcm(boardVaultUn64_(key.raw),nonce,boardVaultAAD_(lane,key.kid,seq,at)).encrypt(plain);
  const encoded = boardVaultBase64_(sealed);
  const chunks = encoded.match(new RegExp(".{1," + BOARD_VAULT_CHUNK + "}", "g")) || [];
  boardVaultAssert_(6 + chunks.length <= BOARD_VAULT_WIDTH, "too many vault chunks");
  return [lane,key.kid,String(seq),at,boardVaultBase64_(nonce),String(chunks.length),...chunks];
}
function boardVaultValidateBundle_(b) {
  boardVaultAssert_(b && b.v===1 && /^[0-9a-f]{32}$/.test(b.kid||"") &&
    typeof b.raw==="string" && boardVaultUn64_(b.raw).length===32 &&
    b.wrap && b.wrap.i===310000 && boardVaultUn64_(b.wrap.s).length===16 &&
    boardVaultUn64_(b.wrap.n).length===12 && boardVaultUn64_(b.wrap.c).length===48, "invalid enrollment key");
  return b;
}
function boardVaultSource_(p,lane) {
  if(lane==="fast"){
    const row=SpreadsheetApp.openById(p.getProperty(BOARD_VAULT_FAST_SRC)).getSheetByName("GILD").getRange("A7:B7").getValues()[0];
    boardVaultAssert_(String(row[0]).replace(/\s+/g,"")==="오늘매도"&&Number.isSafeInteger(row[1])&&row[1]>=0,"GILD source not ready");
    return {gildSell:row[1]};
  }
  const strategy=SpreadsheetApp.openById(p.getProperty(BOARD_VAULT_SLOW_SRC)).getSheetByName("STRATEGY_SLOW").getRange("A1:B250").getDisplayValues();
  while(strategy.length&&strategy[strategy.length-1].every(x=>!x))strategy.pop();
  boardVaultAssert_(strategy[0]?.[0]==="STRATEGY_V1"&&strategy.length>=4,"strategy source not ready");
  const head=JSON.parse(strategy[0][1]);
  boardVaultAssert_(Number.isFinite(Date.parse(head.asOf))&&head.labels?.a&&head.labels?.b,"strategy header invalid");
  const kinds={pnl:0,strategy:0};
  for(const [kind,raw] of strategy.slice(1)){
    boardVaultAssert_(Object.prototype.hasOwnProperty.call(kinds,kind)&&raw,"strategy row invalid");
    const item=JSON.parse(raw);kinds[kind]++;
    if(kind==="pnl")boardVaultAssert_(["a","b"].includes(item.group),"P/L group invalid");
    else boardVaultAssert_(["a","b","btc"].includes(item.group)&&Array.isArray(item.ledger)&&Array.isArray(item.orders),"strategy group invalid");
  }
  boardVaultAssert_(kinds.pnl===2&&kinds.strategy>0,"strategy rows missing");
  const monitor=SpreadsheetApp.openById(p.getProperty(BOARD_VAULT_MON_SRC)).getSheetByName("성과 대시보드").getRange("A6:AZ18").getDisplayValues();
  boardVaultAssert_(monitor[0]?.includes("성과 지표"),"performance source not ready");
  return {strategy,monitor};
}
function boardVaultPublishAfter_(lane) {
  const p=PropertiesService.getScriptProperties();
  const raw=p.getProperty(BOARD_VAULT_KEY);
  if(!raw||!p.getProperty(BOARD_VAULT_DEST))return {status:"not-enrolled"};
  const data=boardVaultSource_(p,lane);
  const l=LockService.getScriptLock();
  if(!l.tryLock(2500))return {status:"busy"};
  try{
    const b=boardVaultValidateBundle_(JSON.parse(raw));
    boardVaultAssert_(p.getProperty(BOARD_VAULT_KEY)===raw,"enrollment changed");
    const seqKey=BOARD_VAULT_SEQ+b.kid, last=p.getProperty(seqKey);
    boardVaultAssert_(/^[1-9]\d*$/.test(last||""),"nonce state absent; renew key");
    const seq=Number(last)+1;
    boardVaultAssert_(Number.isSafeInteger(seq),"nonce state exhausted");
    // Store high-water mark BEFORE encryption or writing; never roll back for this key.
    p.setProperty(seqKey,String(seq));
    boardVaultAssert_(p.getProperty(seqKey)===String(seq),"nonce state not saved");
    const at=new Date().toISOString(), row=boardVaultSealRecord_(lane,data,b,seq,at);
    const d=JSON.parse(p.getProperty(BOARD_VAULT_DEST));
    const sh=SpreadsheetApp.openById(d.book).getSheets().find(x=>x.getSheetId()===d.gid);
    boardVaultAssert_(sh&&sh.getName()===d.name,"wrong vault destination");
    const markers=sh.getRange(1,1,sh.getLastRow(),1).createTextFinder(BOARD_VAULT_MARK).matchEntireCell(true).findAll();
    boardVaultAssert_(markers.length===1,"vault marker missing or repeated");
    const start=markers[0].getRow();
    const header=sh.getRange(start,1,1,3).getDisplayValues()[0];
    boardVaultAssert_(header[0]===BOARD_VAULT_MARK&&header[1]===b.kid&&header[2]===JSON.stringify(b.wrap),"wrong vault key in destination");
    const out=sh.getRange(start+(lane==="fast"?1:2),1,1,BOARD_VAULT_WIDTH);
    const was=out.getDisplayValues()[0][0];
    boardVaultAssert_(was===""||was===lane,"vault row shape changed");
    while(row.length<BOARD_VAULT_WIDTH)row.push("");
    out.setNumberFormat("@");out.setValues([row]);SpreadsheetApp.flush();
    const check=out.getDisplayValues()[0];
    boardVaultAssert_(JSON.stringify(check)===JSON.stringify(row),"encrypted write verification failed");
    return {status:"written",lane,at};
  }finally{l.releaseLock();}
}


function boardVaultOpenSetup() {
  const h=HtmlService.createHtmlOutputFromFile("BoardVaultSetup").setWidth(420).setHeight(250);
  SpreadsheetApp.getUi().showModalDialog(h,"대시보드 암호화 최초 설정");
}
function boardVaultMenu_(){
  SpreadsheetApp.getUi().createMenu("대시보드 암호화").addItem("최초 설정","boardVaultOpenSetup").addToUi();
}
function boardVaultEnroll(bundle) {
  boardVaultValidateBundle_(bundle);
  const lock=LockService.getScriptLock();
  boardVaultAssert_(lock.tryLock(4000),"동기화 중입니다. 다시 시도해 주세요.");
  try{
    const p=PropertiesService.getScriptProperties();
    boardVaultAssert_(!p.getProperty(BOARD_VAULT_KEY),"이미 설정됐어요. 새 키는 별도 전환 필요.");
    boardVaultAssert_([BOARD_VAULT_DEST,BOARD_VAULT_FAST_SRC,BOARD_VAULT_SLOW_SRC,BOARD_VAULT_MON_SRC].every(k=>p.getProperty(k)),"원본과 목적지를 먼저 연결해야 해요.");
    const d=JSON.parse(p.getProperty(BOARD_VAULT_DEST));
    const sh=SpreadsheetApp.openById(d.book).getSheets().find(x=>x.getSheetId()===d.gid);
    boardVaultAssert_(sh&&sh.getName()===d.name,"잘못된 목적지");
    const rows=sh.getLastRow(), prior=sh.getRange(1,1,rows,1).createTextFinder(BOARD_VAULT_MARK).matchEntireCell(true).findAll();
    boardVaultAssert_(!prior.length,"기존 암호화 영역 확인이 필요해요.");
    const tail=rows+2;
    if(sh.getMaxRows()<tail+2)sh.insertRowsAfter(sh.getMaxRows(),tail+2-sh.getMaxRows());
    const header=sh.getRange(tail,1,1,3);
    header.setNumberFormat("@");header.setValues([[BOARD_VAULT_MARK,bundle.kid,JSON.stringify(bundle.wrap)]]);
    SpreadsheetApp.flush();
    boardVaultAssert_(header.getDisplayValues()[0][1]===bundle.kid,"암호화 영역 저장 확인 실패");
    p.setProperties({[BOARD_VAULT_KEY]:JSON.stringify(bundle),[BOARD_VAULT_SEQ+bundle.kid]:"1"},false);
    return {status:"enrolled"};
  }finally{lock.releaseLock();}
}
function boardVaultPublishInitial() {
  return [boardVaultPublishAfter_("fast"),boardVaultPublishAfter_("slow")];
}
