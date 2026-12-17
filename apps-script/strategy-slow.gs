/**
 * Add these helpers to the existing dashboard Apps Script. Do not publish the
 * resulting spreadsheet to the web. Keep the current public feed unchanged.
 */
const STRATEGY_EXPORT_KEY_ = "dashboard.strategy.export.config.v1";
const STRATEGY_PRIVATE_FILE_KEY_ = "dashboard.strategy.export.private.id.v1";

function createPrivateStrategyFeed() {
  const p=PropertiesService.getScriptProperties();
  if(p.getProperty(STRATEGY_PRIVATE_FILE_KEY_))throw Error("Private feed already exists");
  const book=SpreadsheetApp.create("Dashboard strategy feed (private)");
  book.getSheets()[0].setName("STRATEGY_SLOW");
  const file=DriveApp.getFileById(book.getId());
  requirePrivateStrategyFile_(file);
  p.setProperty(STRATEGY_PRIVATE_FILE_KEY_,book.getId());
  return book.getId();
}

function requirePrivateStrategyFile_(file){
  const me=Session.getEffectiveUser().getEmail();
  if(!me||file.getOwner()?.getEmail()!==me||
     file.getSharingAccess()!==DriveApp.Access.PRIVATE||
     file.getEditors().length||file.getViewers().length) throw Error("Feed must be owner-only");
}

function syncPrivateStrategySlow(){
  const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return "busy";
  try{
    const p=PropertiesService.getScriptProperties(), id=p.getProperty(STRATEGY_PRIVATE_FILE_KEY_);
    const cfg=JSON.parse(p.getProperty(STRATEGY_EXPORT_KEY_)||"null");
    if(!id||!cfg||!cfg.labels?.a||!cfg.labels?.b||
       !Array.isArray(cfg.pnl)||!Array.isArray(cfg.strategies))throw Error("Missing private feed configuration");
    if(cfg.pnl.length!==2||new Set(cfg.pnl.map(x=>x.group)).size!==2||
       cfg.pnl.some(x=>!["a","b"].includes(x.group)))throw Error("Invalid P/L ownership");
    const book=SpreadsheetApp.openById(id), out=book.getSheetByName("STRATEGY_SLOW");
    if(!out)throw Error("Missing private feed tab");
    requirePrivateStrategyFile_(DriveApp.getFileById(id));
    const cache=new Map();
    function values(ref){
      if(!ref||typeof ref.book!=="string"||typeof ref.tab!=="string"||
         !/^[A-Z]{1,3}[1-9]\d{0,4}:[A-Z]{1,3}[1-9]\d{0,4}$/.test(ref.range))throw Error("Invalid source range");
      if(!cache.has(ref.book))cache.set(ref.book,SpreadsheetApp.openById(ref.book));
      const tab=cache.get(ref.book).getSheetByName(ref.tab);
      if(!tab)throw Error("Missing source tab");
      const range=tab.getRange(ref.range);
      if(range.getNumRows()>80||range.getNumColumns()>60)throw Error("Source range exceeds safe bounds");
      return range.getDisplayValues();
    }
    const entries=[["STRATEGY_V1",JSON.stringify({labels:{a:cfg.labels.a,b:cfg.labels.b},asOf:new Date().toISOString()})]];
    cfg.pnl.forEach(r=>{
      const [cells]=values(r);
      const indexes=[0,2,4,7], keys=["당월 USD","당월 KRW","당해 USD","당해 KRW"];
      if(indexes.some((i,n)=>cells[i]!==keys[n]||cells[i+1]===""||/^#/.test(cells[i+1])))throw Error("Unexpected P/L header or value");
      entries.push(["pnl",JSON.stringify({group:r.group,owner:cfg.labels[r.group],
        monthKrw:cells[3],monthUsd:cells[1],yearKrw:cells[8],yearUsd:cells[5]})]);
    });
    function checkedGrid(ref){
      const rows=values(ref);
      const cols=ref.expectedHeader;
      if(!Array.isArray(cols)||!cols.length||cols.some((label,i)=>label!==null&&rows[0][i]!==label))
        throw Error("Source header mismatch");
      return rows.filter((row,i)=>i===0||row.some(Boolean));
    }
    const names=new Set();
    cfg.strategies.forEach(r=>{
      const key=r.group+"|"+r.name;
      if(!["a","b","btc"].includes(r.group)||!r.name||names.has(key))throw Error("Invalid strategy mapping");
      names.add(key);
      entries.push(["strategy",JSON.stringify({group:r.group,name:r.name,ledger:checkedGrid(r.ledger),orders:checkedGrid(r.orders)})]);
    });
    if(entries.length>300||entries.some(r=>r[1].length>45000))throw Error("Private feed exceeds safe bounds");
    const count=entries.length;
    while(entries.length<out.getLastRow())entries.push(["",""]);
    out.getRange(1,1,entries.length,2).setValues(entries);
    return {status:"updated",records:count};
  }finally{lock.releaseLock();}
}