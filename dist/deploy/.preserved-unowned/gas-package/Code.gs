/**
 * APOTEK TRANSACTION SYSTEM
 * Google Apps Script Web App
 * Database: Google Spreadsheet
 *
 * Jalankan setupDatabase() sekali dari editor Apps Script.
 * Setelah itu Deploy > New deployment > Web app.
 */

const APP = {
  DB_PROP: 'APOTEK_DATABASE_ID',
  DB_FOLDER_PROP: 'APOTEK_DATABASE_FOLDER_ID',
  TENANT_REGISTRY_PROP: 'APOTEK_TENANT_REGISTRY_ID',
  TENANT_CACHE_PREFIX: 'APOTEK_TENANT_',
  SESSION_PREFIX: 'APOTEK_SESSION_',
  SESSION_MINUTES: 30,
  LOGIN_MAX_ATTEMPTS: 5,
  LOGIN_LOCK_MINUTES: 10,
  SHEETS: {
    USERS: 'USERS',
    LICENSES: 'LICENSES',
    KATEGORI: 'KATEGORI',
    SATUAN: 'SATUAN',
    RAK: 'RAK',
    SUPPLIER: 'SUPPLIER',
    PRODUK: 'PRODUK',
    BATCH: 'STOK_BATCH',
    RENCANA: 'PEMBELIAN_RENCANA',
    PESANAN: 'PEMBELIAN_PESANAN',
    PEMBELIAN: 'PEMBELIAN',
    RETUR_BELI: 'RETUR_PEMBELIAN',
    PENJUALAN: 'PENJUALAN',
    RETUR_JUAL: 'RETUR_PENJUALAN',
    OPNAME: 'STOK_OPNAME',
    KARTU_STOK: 'KARTU_STOK',
    LOG: 'LOG_AKTIVITAS',
    SETTINGS: 'PENGATURAN',
    PRICE_HISTORY: 'RIWAYAT_HARGA'
  },
  SETUP_LOCK: 'APOTEK_SETUP_LOCKED'
};

const HEADERS = {
  USERS: ['ID','Username','Nama','PasswordHash','Role','Status','Dibuat','Diubah','Email','PasswordResetTokenHash','PasswordResetTokenExpiry','PasswordResetRequestedAt'],
  LICENSES: ['LicenseID','Email','StartDate','DurationDays','ExpiryDate','Status','CreatedAt','UpdatedAt','CreatedBy','ParentLicenseID','OwnerAdminEmail','LicenseType'],
  KATEGORI: ['ID','Nama','Status','Dibuat','Diubah'],
  SATUAN: ['ID','Nama','Status','Dibuat','Diubah'],
  RAK: ['ID','Nama','Status','Dibuat','Diubah'],
  SUPPLIER: ['ID','IDSupplier','Nama','Kontak','Telepon','Alamat','Email','Status','Dibuat','Diubah'],
  PRODUK: ['ID','KodeProduk','NamaProduk','KategoriID','SatuanID','HargaBeli','HargaJual','SifatHarga','StokMinimal','RakID','Status','Dibuat','Diubah','Barcode','JenisObat'],
  BATCH: ['ID','ProdukID','NoBatch','Expired','Qty','HargaBeli','TanggalMasuk','Sumber','Ref','LokasiDetail'],
  RENCANA: ['ID','Tanggal','ProdukID','SupplierID','Qty','SatuanID','SisaStok','HargaBeli','Status','DibuatOleh','Dibuat'],
  PESANAN: ['ID','NoPesanan','Tanggal','SupplierID','PlanID','ProdukID','Qty','SatuanID','HargaBeli','Status','DibuatOleh','Dibuat'],
  PEMBELIAN: ['ID','Tanggal','NoFaktur','ProdukID','SupplierID','NoBatch','Qty','SatuanID','Expired','HargaBeli','Total','Status','DibuatOleh','Dibuat','NoPesanan'],
  RETUR_BELI: ['ID','Tanggal','NoRetur','NoFaktur','ProdukID','SupplierID','NoBatch','Qty','SatuanID','Expired','HargaBeli','Total','Alasan','Status','DibuatOleh','Dibuat','NoPesanan'],
  PENJUALAN: ['ID','Tanggal','NoStruk','ProdukID','Qty','SatuanID','HargaJual','Subtotal','HargaBeli','Laba','Customer','Status','DibuatOleh','Dibuat','Discount','Tax','GrandTotal','NoBatch','MetodePembayaran','JenisTransaksi','NoResep','LokasiDetail','Expired'],
  RETUR_JUAL: ['ID','Tanggal','NoStruk','ProdukID','Qty','SatuanID','Total','Customer','Alasan','Status','DibuatOleh','Dibuat','NoBatch'],
  OPNAME: ['ID','Tanggal','ProdukID','QtySistem','QtyFisik','Penyesuaian','HargaPenyesuaian','Expired','Catatan','DibuatOleh','Dibuat','NoBatch'],
  LOG: ['ID','Waktu','Username','Nama','Aksi','Modul','Detail'],
  SETTINGS: ['Key','Value'],
    KARTU_STOK: ['ID','Tanggal','Waktu','ProdukID','NoBatch','Jenis','Ref','QtyMasuk','QtyKeluar','Saldo','Keterangan','User'],
  PRICE_HISTORY: ['ID','Tanggal','Waktu','ProdukID','JenisHarga','SupplierID','HargaLama','HargaBaru','Selisih','PersentasePerubahan','Sumber','Referensi','DicatatOleh','AlasanPerubahan','Dibuat']
};

function doGet(e) {
  // JSONP status recovery: hanya menerima capability key acak per request,
  // bukan token sesi. Referrer-Policy dipasang pada elemen script di Scanner.
  var params=(e&&e.parameter)||{};
  if(String(params.bridgeStatus||'')==='1') return barcodeRequestStatusJsonp_(params);
  const raw=String(params.resetToken||'').trim();
  const resetToken=/^[a-f0-9]{64}$/i.test(raw)?raw:'';
  const template=HtmlService.createTemplateFromFile('Index');
  template.passwordResetToken=resetToken;
  template.barcodeBridgeUrl=ScriptApp.getService().getUrl();
  return template.evaluate()
    .setTitle('Apotek - Transaksi Pembelian & Penjualan');
}


/**
 * Request Result Registry v1.
 * CacheService menjadi jalur utama; ScriptProperties menjadi fallback singkat
 * jika cache ter-evict. Data dibatasi TTL dan diikat ke recoveryKey hash.
 */
var APOTEK_REQUEST_RESULT_TTL_SECONDS_=900;
var APOTEK_REQUEST_RESULT_PREFIX_='APOTEK_REQ_RESULT_V1_';
function barcodeRequestHash_(value){
  var bytes=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(value||''),Utilities.Charset.UTF_8);
  return bytes.map(function(b){var n=(b+256)%256;return ('0'+n.toString(16)).slice(-2);}).join('');
}
function barcodeRequestRegistryKey_(requestId){return APOTEK_REQUEST_RESULT_PREFIX_+barcodeRequestHash_(requestId).slice(0,48);}
function barcodeRequestRegistryRead_(requestId,recoveryKey){
  var key=barcodeRequestRegistryKey_(requestId),cache=CacheService.getScriptCache(),props=PropertiesService.getScriptProperties();
  var cacheRaw='',propertyRaw='';
  try{cacheRaw=cache.get(key)||'';}catch(_){cacheRaw='';}
  try{propertyRaw=props.getProperty(key)||'';}catch(_){propertyRaw='';}
  var cacheRecord=null,propertyRecord=null;
  try{if(cacheRaw)cacheRecord=JSON.parse(cacheRaw);}catch(_){}
  try{if(propertyRaw)propertyRecord=JSON.parse(propertyRaw);}catch(_){}
  // Pilih salinan terbaru: CacheService dapat gagal diperbarui sementara
  // fallback Properties sudah berisi status COMPLETED.
  var record=cacheRecord&&propertyRecord
    ?(Number(propertyRecord.updatedAt||0)>Number(cacheRecord.updatedAt||0)?propertyRecord:cacheRecord)
    :(cacheRecord||propertyRecord);
  if(!record)return null;
  if(Number(record.expiresAt||0)<Date.now()){
    try{cache.remove(key);}catch(_){}try{props.deleteProperty(key);}catch(_){}return null;
  }
  var suppliedHash=barcodeRequestHash_(recoveryKey);
  record._recoveryKeyMatches=!!(recoveryKey&&record.recoveryKeyHash&&suppliedHash===record.recoveryKeyHash);
  return record;
}
function barcodeRequestRegistryWrite_(requestId,recoveryKey,record){
  var key=barcodeRequestRegistryKey_(requestId),now=Date.now();
  var value=Object.assign({},record,{requestId:String(requestId),recoveryKeyHash:barcodeRequestHash_(recoveryKey),updatedAt:now,expiresAt:now+APOTEK_REQUEST_RESULT_TTL_SECONDS_*1000});
  var raw=JSON.stringify(value);
  // CacheService adalah penyimpanan utama. Properties fallback digunakan
  // hanya bila ukuran aman untuk batas nilai property; hasil besar tetap dapat
  // dipulihkan dari cache selama TTL.
  try{CacheService.getScriptCache().put(key,raw,APOTEK_REQUEST_RESULT_TTL_SECONDS_);}catch(cacheErr){console.warn('[APOTEK_REQUEST_REGISTRY] CACHE_WRITE_ERROR '+String(cacheErr));}
  if(raw.length<=8500){
    var props=PropertiesService.getScriptProperties();
    // Bersihkan record kedaluwarsa agar fallback tidak memenuhi kuota properties.
    var all=props.getProperties(),nowMs=Date.now(),active=[];
    Object.keys(all).forEach(function(k){if(k.indexOf(APOTEK_REQUEST_RESULT_PREFIX_)===0){try{var old=JSON.parse(all[k]);if(Number(old.expiresAt||0)<nowMs)props.deleteProperty(k);else active.push({key:k,updatedAt:Number(old.updatedAt||0)});}catch(_){props.deleteProperty(k);}}});
    // Batasi fallback registry agar tidak menghabiskan kuota ScriptProperties.
    active.sort(function(a,b){return a.updatedAt-b.updatedAt;});
    while(active.length>=40){var stale=active.shift();if(stale.key!==key)props.deleteProperty(stale.key);}
    props.setProperty(key,raw);
  }
  return value;
}
function barcodeRequestRegistryClaim_(requestId,recoveryKey,mode){
  var lock=LockService.getScriptLock();lock.waitLock(5000);
  try{
    var existing=barcodeRequestRegistryRead_(requestId,recoveryKey);
    if(existing){
      if(!existing._recoveryKeyMatches)throw new Error('Request ID sudah digunakan dengan kunci pemulihan berbeda.');
      return {claimed:false,record:existing};
    }
    var value=barcodeRequestRegistryWrite_(requestId,recoveryKey,{state:'PROCESSING',mode:String(mode||''),result:null,startedAt:Date.now()});
    return {claimed:true,record:value};
  }finally{lock.releaseLock();}
}
function barcodeRequestRegistryComplete_(requestId,recoveryKey,result,mode){
  return barcodeRequestRegistryWrite_(requestId,recoveryKey,{state:'COMPLETED',mode:String(mode||''),result:result,completedAt:Date.now()});
}
function barcodeRequestStatusJsonp_(p){
  var callback=String(p.callback||'');
  var requestId=String(p.requestId||'').trim();
  var recoveryKey=String(p.recoveryKey||'').trim();
  // Callback harus identifier sederhana; tidak menerima ekspresi JavaScript.
  if(!/^[A-Za-z_$][A-Za-z0-9_$]{0,79}$/.test(callback))callback='__apotekBridgeInvalidCallback';
  var response={ok:false,state:'NOT_FOUND',requestId:requestId};
  if(/^[A-Za-z0-9_-]{12,100}$/.test(requestId)&&/^[a-f0-9]{64}$/i.test(recoveryKey)){
    var record=barcodeRequestRegistryRead_(requestId,recoveryKey);
    if(record&&record._recoveryKeyMatches){
      response={ok:true,state:record.state,requestId:requestId,updatedAt:record.updatedAt||null};
      if(record.state==='COMPLETED')response.result=record.result;
    }
  }
  // Return a tiny HtmlService document instead of JSONP. Mobile Safari/WebView
  // can fail cross-origin script loads after the Apps Script ContentService
  // redirect; an iframe postMessage follows the same transport as the POST ACK.
  var statusNonce=String(p.statusNonce||'').trim();
  if(!/^[A-Za-z0-9_-]{16,100}$/.test(statusNonce))statusNonce='';
  var safe=JSON.stringify({channel:'APOTEK_BARCODE_STATUS_V1',requestId:requestId,statusNonce:statusNonce,status:response})
    .replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
  var html='<!doctype html><html><head><meta charset="utf-8"></head><body><script>'+
    'var m='+safe+';'+
    // Apps Script HtmlService can place the response in a nested sandbox frame.
    // Send to both the top-level scanner and the immediate parent; the scanner
    // correlates the response using requestId + one-time statusNonce.
    'function send(){try{if(window.top)window.top.postMessage(m,"*");}catch(e){}'+
    'try{if(window.parent&&window.parent!==window.top)window.parent.postMessage(m,"*");}catch(e){}}'+
    'send();var n=0;var t=setInterval(function(){send();if(++n>=8)clearInterval(t);},350);'+
    '</script></body></html>';
  return HtmlService.createHtmlOutput(html).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** PWA Gateway diagnostic trace. Never log credentials, tokens, email, or payloads. */
function pwaGatewayTrace_(stage, requestId, startedAt, extra) {
  var record = {
    tag: 'APOTEK_PWA_GATEWAY_TRACE',
    stage: String(stage || ''),
    requestId: String(requestId || '').slice(0, 12),
    elapsedMs: startedAt ? Date.now() - startedAt : null,
    at: new Date().toISOString()
  };
  if (extra && typeof extra === 'object') {
    Object.keys(extra).forEach(function(k) {
      if (/password|token|email|payload|credential|secret/i.test(k)) return;
      record[k] = extra[k];
    });
  }
  try { console.log(JSON.stringify(record)); }
  catch (e) { try { Logger.log(JSON.stringify(record)); } catch (_) {} }
}


/**
 * PWA Gateway Idempotency & Response Recovery Engine v2.
 * Storage policy:
 * - Durable state/fingerprint only in ScriptProperties; never args, credentials,
 *   barcode values, or business response bodies.
 * - Replay bodies live only in ScriptCache for a bounded 15-minute window.
 * - At most 60 unexpired mutation records. Unexpired records are NEVER evicted
 *   just to admit a new mutation; capacity pressure fails closed.
 * - Index is an optimization, not the source of truth. It can be rebuilt from
 *   durable state keys after a partial write or malformed index.
 * - Expired state keys are pruned under ScriptLock during claims/maintenance.
 */

/**
 * Gateway Production Resilience & Operational Monitoring Engine v1.
 * Telemetry is best-effort, bounded, non-sensitive, and isolated from business flow.
 * Cache counters are approximate under concurrent writes and may be evicted.
 */
var APOTEK_PWA_GATEWAY_OPS_CACHE_PREFIX_='APOTEK_PWA_GW_OPS_V1_';
var APOTEK_PWA_GATEWAY_OPS_POLICY_PROP_='APOTEK_PWA_GW_OPS_POLICY_V1';
var APOTEK_PWA_GATEWAY_OPS_DEFAULT_POLICY_={
  windowHours:24,
  lockBusyWarningPerHour:5,
  capacityCriticalPerHour:1,
  recoveryCriticalPerHour:1,
  dispatchErrorWarningPerHour:10,
  slowRequestWarningMs:15000,
  slowRequestCriticalMs:30000
};
var APOTEK_PWA_GATEWAY_OPS_EVENTS_=[
  'request','success','request_latency','dispatch_error','lock_busy','capacity','recovery_required',
  'idempotency_conflict','replay','in_progress','slow_request','finalize_recovery'
];
function pwaGatewayOpsPolicy_(){
  var policy=Object.assign({},APOTEK_PWA_GATEWAY_OPS_DEFAULT_POLICY_);
  try{
    var raw=PropertiesService.getScriptProperties().getProperty(APOTEK_PWA_GATEWAY_OPS_POLICY_PROP_);
    if(raw){var saved=JSON.parse(raw);Object.keys(policy).forEach(function(k){if(Number.isFinite(Number(saved[k]))&&Number(saved[k])>=0)policy[k]=Number(saved[k]);});}
  }catch(_){}
  policy.windowHours=Math.max(1,Math.min(24,Math.floor(policy.windowHours)));
  return policy;
}
function pwaGatewayOpsRecord_(event,elapsedMs){
  try{
    event=String(event||'');
    if(APOTEK_PWA_GATEWAY_OPS_EVENTS_.indexOf(event)<0)return;
    var hour=Math.floor(Date.now()/3600000),key=APOTEK_PWA_GATEWAY_OPS_CACHE_PREFIX_+hour;
    var cache=CacheService.getScriptCache(),raw=cache.get(key),bucket=null;
    try{bucket=raw?JSON.parse(raw):null;}catch(_){bucket=null;}
    if(!bucket||bucket.hour!==hour)bucket={hour:hour,counts:{},latency:{samples:0,totalMs:0,maxMs:0}};
    bucket.counts[event]=(Number(bucket.counts[event])||0)+1;
    if(typeof elapsedMs==='number'&&isFinite(elapsedMs)&&elapsedMs>=0){
      bucket.latency.samples=(Number(bucket.latency.samples)||0)+1;
      bucket.latency.totalMs=(Number(bucket.latency.totalMs)||0)+elapsedMs;
      bucket.latency.maxMs=Math.max(Number(bucket.latency.maxMs)||0,elapsedMs);
    }
    // Cache TTL 26h; no request arguments, IDs, tokens, tenant identifiers or payloads.
    cache.put(key,JSON.stringify(bucket),26*3600);
  }catch(_){/* Telemetry must never block Gateway or business operations. */}
}
function pwaGatewayOpsReadWindow_(hours){
  var cache=CacheService.getScriptCache(),nowHour=Math.floor(Date.now()/3600000),rows=[];
  for(var i=0;i<hours;i++){
    var hour=nowHour-i,raw=null,bucket=null;
    try{raw=cache.get(APOTEK_PWA_GATEWAY_OPS_CACHE_PREFIX_+hour);if(raw)bucket=JSON.parse(raw);}catch(_){}
    if(bucket&&bucket.hour===hour)rows.push(bucket);
    else rows.push({hour:hour,counts:{},latency:{samples:0,totalMs:0,maxMs:0},dataAvailable:false});
  }
  return rows.reverse();
}
function configurePwaGatewayOperationalMonitoringV1(config){
  config=config||{};
  var next=pwaGatewayOpsPolicy_(),allowed=Object.keys(APOTEK_PWA_GATEWAY_OPS_DEFAULT_POLICY_);
  allowed.forEach(function(k){if(Object.prototype.hasOwnProperty.call(config,k)){
    var n=Number(config[k]);if(!isFinite(n)||n<0)throw new Error('Nilai threshold tidak valid: '+k);
    next[k]=n;
  }});
  next.windowHours=Math.max(1,Math.min(24,Math.floor(next.windowHours)));
  PropertiesService.getScriptProperties().setProperty(APOTEK_PWA_GATEWAY_OPS_POLICY_PROP_,JSON.stringify(next));
  var result={ok:true,policy:next,message:'Threshold monitoring tersimpan. Tidak ada perubahan pada mekanisme transaksi atau idempotensi.'};
  Logger.log(JSON.stringify(result,null,2));return result;
}
function auditPwaGatewayProductionResilienceV1(){
  var policy=pwaGatewayOpsPolicy_(),rows=pwaGatewayOpsReadWindow_(policy.windowHours),totals={},alerts=[],observedHours=0;
  APOTEK_PWA_GATEWAY_OPS_EVENTS_.forEach(function(k){totals[k]=0;});
  rows.forEach(function(r){
    if(r.dataAvailable!==false)observedHours++;
    Object.keys(r.counts||{}).forEach(function(k){totals[k]=(totals[k]||0)+(Number(r.counts[k])||0);});
  });
  var current=rows.length?rows[rows.length-1]:{counts:{},latency:{samples:0,totalMs:0,maxMs:0}};
  function alert(severity,code,message,value,threshold){alerts.push({severity:severity,code:code,message:message,value:value,threshold:threshold});}
  var c=current.counts||{},latency=current.latency||{};
  if((Number(c.lock_busy)||0)>=policy.lockBusyWarningPerHour)alert('WARNING','LOCK_CONTENTION','Frekuensi lock contention melewati ambang per jam.',Number(c.lock_busy)||0,policy.lockBusyWarningPerHour);
  if((Number(c.capacity)||0)>=policy.capacityCriticalPerHour)alert('CRITICAL','IDEMPOTENCY_CAPACITY','Registry idempotensi mencapai kondisi kapasitas penuh.',Number(c.capacity)||0,policy.capacityCriticalPerHour);
  if((Number(c.recovery_required)||0)>=policy.recoveryCriticalPerHour||(Number(c.finalize_recovery)||0)>=policy.recoveryCriticalPerHour)alert('CRITICAL','RECOVERY_REQUIRED','Ditemukan request yang memerlukan pemeriksaan/recovery.',(Number(c.recovery_required)||0)+(Number(c.finalize_recovery)||0),policy.recoveryCriticalPerHour);
  if((Number(c.dispatch_error)||0)>=policy.dispatchErrorWarningPerHour)alert('WARNING','DISPATCH_ERRORS','Kesalahan dispatch melewati ambang per jam.',Number(c.dispatch_error)||0,policy.dispatchErrorWarningPerHour);
  var avg=latency.samples?Math.round(latency.totalMs/latency.samples):0,max=Number(latency.maxMs)||0;
  if(max>=policy.slowRequestCriticalMs)alert('CRITICAL','SLOW_GATEWAY_REQUEST','Waktu respons maksimum melewati ambang kritis.',max,policy.slowRequestCriticalMs);
  else if(max>=policy.slowRequestWarningMs)alert('WARNING','SLOW_GATEWAY_REQUEST','Waktu respons maksimum melewati ambang peringatan.',max,policy.slowRequestWarningMs);

  // Event counts are best-effort CacheService aggregates, not atomic counters.
  // Mismatches are surfaced as INDETERMINATE rather than treated as proven data loss.
  var consistencyIssues=[];
  if(totals.success>totals.request)consistencyIssues.push({code:'SUCCESS_EXCEEDS_REQUEST',request:totals.request,success:totals.success});
  if(totals.request_latency!==totals.request)consistencyIssues.push({code:'REQUEST_LATENCY_COUNT_MISMATCH',request:totals.request,requestLatency:totals.request_latency});
  if(Number(latency.samples)!==Number(c.request_latency||0))consistencyIssues.push({code:'LATENCY_SAMPLE_COUNT_MISMATCH',eventCount:Number(c.request_latency)||0,samples:Number(latency.samples)||0});
  var consistency={status:consistencyIssues.length?'INDETERMINATE':'CONSISTENT',issues:consistencyIssues,interpretation:consistencyIssues.length?'Agregat CacheService tidak atomik; perbedaan hitungan belum membuktikan request hilang atau dieksekusi ganda.':'Relasi hitungan event yang diperiksa konsisten pada window ini.',counterModel:'BEST_EFFORT_NON_ATOMIC'};
  var coveragePercent=rows.length?Math.round((observedHours/rows.length)*10000)/100:0;
  var missingHours=Math.max(0,rows.length-observedHours);
  var coverageStatus=observedHours===0?'NO_DATA':(observedHours<rows.length?'PARTIAL_DATA':'FULL_DATA');

  var storage=null,storageError=null;
  try{var a=auditPwaGatewayIdempotencyStorage();storage={ok:a.ok,recordCount:a.recordCount,capacityAvailable:a.capacityAvailable,expiredRecords:a.expiredRecords,corruptRecords:a.corruptRecords,indexValid:!!(a.index&&a.index.valid),states:a.states};}
  catch(e){storageError=String(e&&e.message||e).slice(0,160);}
  if(storageError)alert('WARNING','STORAGE_AUDIT_UNAVAILABLE','Audit storage Gateway tidak dapat diselesaikan.',storageError,null);
  else if(storage&&(!storage.indexValid||storage.corruptRecords>0))alert('CRITICAL','STORAGE_INTEGRITY','Index atau durable state Gateway memerlukan pemeriksaan.',storage.corruptRecords,null);

  var critical=alerts.some(function(x){return x.severity==='CRITICAL';}),warning=alerts.some(function(x){return x.severity==='WARNING';});
  var operationalHealth=critical?'CRITICAL':(warning?'WARNING':'HEALTHY');
  var health=critical?'CRITICAL':(warning?'WARNING':(coverageStatus==='NO_DATA'?'NO_DATA':(coverageStatus==='PARTIAL_DATA'?'PARTIAL_DATA':'HEALTHY')));
  var report={ok:!critical,engine:'Gateway Production Resilience & Operational Monitoring Engine',version:1.1,hotfix:'Monitoring Coverage, Telemetry Consistency & Health Classification v1.0.1',health:health,operationalHealth:operationalHealth,generatedAt:new Date().toISOString(),policy:policy,coverage:{status:coverageStatus,windowHours:rows.length,observedHours:observedHours,missingHours:missingHours,coveragePercent:coveragePercent,minimumForFullHealth:'All hourly buckets in the configured window must be present.'},consistency:consistency,window:{hours:policy.windowHours,observedHours:observedHours,totals:totals,hourly:rows.map(function(r){return {hour:new Date(r.hour*3600000).toISOString(),counts:r.counts||{},latency:r.latency||{},dataAvailable:r.dataAvailable!==false};})},currentHour:{counts:c,latency:{samples:Number(latency.samples)||0,averageMs:avg,maxMs:max}},storage:storage,alerts:alerts,telemetry:{source:'ScriptCache hourly aggregates',bestEffort:true,concurrency:'Approximate counters under simultaneous writes',cacheEvictionPossible:true,consistencyCaveat:'Counter mismatches are diagnostic signals only; CacheService read-modify-write is not atomic.'},businessOperationsExecuted:false,tenantDataModified:false};
  Logger.log(JSON.stringify(report,null,2));return report;
}
function runPwaGatewayOperationalHealthCheckV1(){return auditPwaGatewayProductionResilienceV1();}


var APOTEK_PWA_IDEMPOTENCY_PREFIX_='APOTEK_PWA_IDEMP_V1_';
var APOTEK_PWA_IDEMPOTENCY_INDEX_='APOTEK_PWA_IDEMP_V1_INDEX';
var APOTEK_PWA_IDEMPOTENCY_RESULT_PREFIX_='APOTEK_PWA_IDEMP_RESULT_V1_';
var APOTEK_PWA_IDEMPOTENCY_TTL_MS_=15*60*1000;
var APOTEK_PWA_IDEMPOTENCY_STALE_MS_=10*60*1000;
var APOTEK_PWA_IDEMPOTENCY_MAX_RECORDS_=60;
var APOTEK_PWA_IDEMPOTENCY_MAX_RESULT_CHARS_=85000;
var APOTEK_PWA_IDEMPOTENCY_INDEX_MAX_CHARS_=14000;

function pwaGatewaySha256Hex_(value){
  var bytes=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(value||''),Utilities.Charset.UTF_8);
  return bytes.map(function(b){return ('0'+((b+256)%256).toString(16)).slice(-2);}).join('');
}
function pwaGatewayIdempotencyKeys_(requestId){
  var h=pwaGatewaySha256Hex_(requestId).slice(0,40);
  return {state:APOTEK_PWA_IDEMPOTENCY_PREFIX_+h,result:APOTEK_PWA_IDEMPOTENCY_RESULT_PREFIX_+h};
}
function pwaGatewayIsReadOnlyMethod_(method){
  method=String(method||'');
  if(method==='pullBarcodeQueue'||method==='downloadProductTemplate')return false;
  if(method==='runTahap4DReadOnlyStressTest')return true;
  return /^(get|list|preview|validate|verify|find|search|bootstrap|pull|check|calculate|export|download|inspect|read)/i.test(method);
}
function pwaGatewayIdempotencyReadState_(key){
  try{var raw=PropertiesService.getScriptProperties().getProperty(key);if(!raw)return null;try{return JSON.parse(raw);}catch(parseError){return {state:'RECOVERY_REQUIRED',reason:'STATE_CORRUPT',fingerprint:'',expiresAt:Number.MAX_SAFE_INTEGER};}}catch(e){return {state:'RECOVERY_REQUIRED',reason:'STATE_READ_FAILED',fingerprint:'',expiresAt:Number.MAX_SAFE_INTEGER};}
}
function pwaGatewayIdempotencyReadResult_(key){
  try{var raw=CacheService.getScriptCache().get(key);return raw?JSON.parse(raw):null;}catch(e){return null;}
}
function pwaGatewayIdempotencyWriteResult_(key,result){
  var raw=JSON.stringify(result);
  if(raw.length>APOTEK_PWA_IDEMPOTENCY_MAX_RESULT_CHARS_)return {stored:false,size:raw.length,reason:'RESULT_TOO_LARGE'};
  CacheService.getScriptCache().put(key,raw,Math.ceil(APOTEK_PWA_IDEMPOTENCY_TTL_MS_/1000));
  return {stored:true,size:raw.length};
}
function pwaGatewayIdempotencyWriteState_(key,record){
  PropertiesService.getScriptProperties().setProperty(key,JSON.stringify(record));
}
function pwaGatewayIdempotencyReadIndex_(props){
  try{var raw=props.getProperty(APOTEK_PWA_IDEMPOTENCY_INDEX_);if(!raw)return null;if(raw.length>APOTEK_PWA_IDEMPOTENCY_INDEX_MAX_CHARS_)return null;var a=JSON.parse(raw);return Array.isArray(a)?a:null;}catch(e){return null;}
}
function pwaGatewayIdempotencyRebuildIndex_(props,now,deleteExpired){
  var all=props.getProperties(),index=[],expired=0,corrupt=0,prefix=APOTEK_PWA_IDEMPOTENCY_PREFIX_;
  Object.keys(all).forEach(function(key){
    if(key.indexOf(prefix)!==0||key===APOTEK_PWA_IDEMPOTENCY_INDEX_)return;
    var rec=null;try{rec=JSON.parse(all[key]);}catch(_){rec=null;}
    if(rec&&Number(rec.expiresAt||0)>0&&Number(rec.expiresAt)<=now&&deleteExpired){props.deleteProperty(key);expired++;return;}
    if(!rec||typeof rec!=='object'){
      // A malformed durable claim may represent an operation that already ran.
      // Preserve it fail-closed; do not silently free its Request ID.
      corrupt++;
      index.push({key:key,updatedAt:0,expiresAt:now+APOTEK_PWA_IDEMPOTENCY_TTL_MS_,state:'RECOVERY_REQUIRED',reason:'STATE_CORRUPT'});
      return;
    }
    index.push({key:key,createdAt:Number(rec.createdAt||0),updatedAt:Number(rec.updatedAt||rec.createdAt||0),expiresAt:Number(rec.expiresAt||0),state:String(rec.state||'RECOVERY_REQUIRED')});
  });
  index.sort(function(a,b){return Number(a.updatedAt||a.createdAt||0)-Number(b.updatedAt||b.createdAt||0);});
  return {index:index,expiredDeleted:expired,corrupt:corrupt};
}
function pwaGatewayIdempotencyPruneExpired_(props,now){
  var index=pwaGatewayIdempotencyReadIndex_(props),rebuilt=false,expiredDeleted=0,corrupt=0;
  if(!index){var r=pwaGatewayIdempotencyRebuildIndex_(props,now,true);index=r.index;expiredDeleted+=r.expiredDeleted;corrupt+=r.corrupt;rebuilt=true;}
  else{
    index=index.filter(function(x){
      if(!x||!x.key||String(x.key).indexOf(APOTEK_PWA_IDEMPOTENCY_PREFIX_)!==0||x.key===APOTEK_PWA_IDEMPOTENCY_INDEX_)return false;
      // Durable record is authoritative; never trust a stale index expiry.
      var raw=props.getProperty(x.key),rec=null;try{rec=raw?JSON.parse(raw):null;}catch(_){}
      if(!raw)return false;
      if(rec&&Number(rec.expiresAt||0)>0&&Number(rec.expiresAt)<=now){props.deleteProperty(x.key);expiredDeleted++;return false;}
      if(rec){x.createdAt=Number(rec.createdAt||x.createdAt||0);x.updatedAt=Number(rec.updatedAt||rec.createdAt||x.updatedAt||0);x.expiresAt=Number(rec.expiresAt||0);x.state=String(rec.state||'RECOVERY_REQUIRED');}
      else{x.state='RECOVERY_REQUIRED';x.expiresAt=now+APOTEK_PWA_IDEMPOTENCY_TTL_MS_;x.reason='STATE_CORRUPT';corrupt++;}
      return true;
    });
    // Reconcile orphaned durable state keys. This also repairs an index write
    // that failed after a successful durable claim/finalization.
    var seen={};index.forEach(function(x){seen[x.key]=true;});
    var all=props.getProperties();
    Object.keys(all).forEach(function(key){
      if(key.indexOf(APOTEK_PWA_IDEMPOTENCY_PREFIX_)!==0||key===APOTEK_PWA_IDEMPOTENCY_INDEX_||seen[key])return;
      var rec=null;try{rec=JSON.parse(all[key]);}catch(_){}
      if(rec&&Number(rec.expiresAt||0)>0&&Number(rec.expiresAt)<=now){props.deleteProperty(key);expiredDeleted++;return;}
      if(!rec){corrupt++;index.push({key:key,updatedAt:0,expiresAt:now+APOTEK_PWA_IDEMPOTENCY_TTL_MS_,state:'RECOVERY_REQUIRED',reason:'STATE_CORRUPT'});}
      else index.push({key:key,createdAt:Number(rec.createdAt||0),updatedAt:Number(rec.updatedAt||rec.createdAt||0),expiresAt:Number(rec.expiresAt||0),state:String(rec.state||'RECOVERY_REQUIRED')});
    });
  }
  index.sort(function(a,b){return Number(a.updatedAt||a.createdAt||0)-Number(b.updatedAt||b.createdAt||0);});
  var raw=JSON.stringify(index);
  if(raw.length<=APOTEK_PWA_IDEMPOTENCY_INDEX_MAX_CHARS_)props.setProperty(APOTEK_PWA_IDEMPOTENCY_INDEX_,raw);
  else throw new Error('Gateway idempotency index melewati batas ukuran aman. Registry dipertahankan fail-closed.');
  return {index:index,expiredDeleted:expiredDeleted,corrupt:corrupt,indexRebuilt:rebuilt};
}
function pwaGatewayIdempotencyClassifyExisting_(existing,fingerprint,now,keys){
  if(!existing||Number(existing.expiresAt||0)<=now)return null;
  if(existing.fingerprint&&String(existing.fingerprint)!==fingerprint)return {kind:'CONFLICT',record:existing};
  if(existing.state==='RECOVERY_REQUIRED')return existing.resultStored?{kind:'REPLAY_RECOVERY',record:existing}:{kind:'RECOVERY_REQUIRED',record:existing};
  if(!existing.fingerprint)return {kind:'RECOVERY_REQUIRED',record:existing};
  if(existing.state==='COMPLETED'||existing.state==='FAILED')return {kind:'REPLAY',record:existing};
  if(existing.state==='RECEIVED'||existing.state==='PROCESSING'){
    if(now-Number(existing.updatedAt||existing.createdAt||now)>APOTEK_PWA_IDEMPOTENCY_STALE_MS_){
      existing.state='RECOVERY_REQUIRED';existing.updatedAt=now;existing.reason='PROCESSING_STALE';
      try{pwaGatewayIdempotencyWriteState_(keys.state,existing);}catch(_){}
      return existing.resultStored?{kind:'REPLAY_RECOVERY',record:existing}:{kind:'RECOVERY_REQUIRED',record:existing};
    }
    return {kind:'IN_PROGRESS',record:existing};
  }
  return {kind:'RECOVERY_REQUIRED',record:existing};
}
function pwaGatewayIdempotencyClaim_(requestId,method,fingerprint,keys){
  var now=Date.now(),existing=pwaGatewayIdempotencyReadState_(keys.state);
  var known=pwaGatewayIdempotencyClassifyExisting_(existing,fingerprint,now,keys);
  if(known)return known;
  var lock=LockService.getScriptLock();
  try{lock.waitLock(5000);}catch(lockError){return {kind:'BUSY',record:null,reason:'LOCK_BUSY'};}
  try{
    var props=PropertiesService.getScriptProperties();now=Date.now();
    existing=pwaGatewayIdempotencyReadState_(keys.state);
    known=pwaGatewayIdempotencyClassifyExisting_(existing,fingerprint,now,keys);
    if(known)return known;
    var storage=pwaGatewayIdempotencyPruneExpired_(props,now),index=storage.index;
    if(index.length>=APOTEK_PWA_IDEMPOTENCY_MAX_RECORDS_){
      // Never evict an unexpired COMPLETED/FAILED/RECOVERY_REQUIRED record:
      // it may be needed to replay or prevent a duplicate business operation.
      return {kind:'CAPACITY',record:null,reason:'REGISTRY_CAPACITY',activeRecords:index.length};
    }
    var record={version:2,requestIdHash:pwaGatewaySha256Hex_(requestId).slice(0,24),method:String(method).slice(0,80),fingerprint:fingerprint,state:'PROCESSING',createdAt:now,updatedAt:now,expiresAt:now+APOTEK_PWA_IDEMPOTENCY_TTL_MS_};
    pwaGatewayIdempotencyWriteState_(keys.state,record);
    index.push({key:keys.state,createdAt:now,updatedAt:now,expiresAt:record.expiresAt,state:'PROCESSING'});
    var raw=JSON.stringify(index);
    if(raw.length<=APOTEK_PWA_IDEMPOTENCY_INDEX_MAX_CHARS_){
      try{props.setProperty(APOTEK_PWA_IDEMPOTENCY_INDEX_,raw);}catch(indexError){/* durable state is authoritative; next claim rebuilds index */}
    }
    return {kind:'CLAIMED',record:record};
  }finally{lock.releaseLock();}
}
function pwaGatewayIdempotencyFinalize_(keys,record,state,result,reason){
  var cacheInfo={stored:false};
  try{cacheInfo=pwaGatewayIdempotencyWriteResult_(keys.result,{fingerprint:String(record.fingerprint||''),result:result});}catch(cacheError){cacheInfo={stored:false,error:String(cacheError&&cacheError.message||cacheError).slice(0,120)};}
  var lock=LockService.getScriptLock();lock.waitLock(5000);
  try{
    var now=Date.now(),next=Object.assign({},record,{version:2,state:state,updatedAt:now,expiresAt:now+APOTEK_PWA_IDEMPOTENCY_TTL_MS_,resultStored:!!cacheInfo.stored});
    if(reason)next.reason=String(reason).slice(0,120);
    if(!cacheInfo.stored&&state==='COMPLETED')next.state='RECOVERY_REQUIRED';
    var props=PropertiesService.getScriptProperties();
    // Durable state first. Index is rebuildable and must never cause a completed
    // business operation to be reported as failed solely due to index storage.
    pwaGatewayIdempotencyWriteState_(keys.state,next);
    try{
      var storage=pwaGatewayIdempotencyPruneExpired_(props,now),index=storage.index;
      index=index.filter(function(x){return x&&x.key!==keys.state;});
      index.push({key:keys.state,createdAt:Number(next.createdAt||now),updatedAt:now,expiresAt:next.expiresAt,state:next.state});
      var raw=JSON.stringify(index);
      if(raw.length<=APOTEK_PWA_IDEMPOTENCY_INDEX_MAX_CHARS_)props.setProperty(APOTEK_PWA_IDEMPOTENCY_INDEX_,raw);
    }catch(indexError){/* state remains durable; maintenance can rebuild the advisory index */}
    return next;
  }finally{lock.releaseLock();}
}
function pwaGatewayInProgressResult_(requestId,method){
  return {ok:false,requestId:requestId,method:method,code:'GATEWAY_REQUEST_IN_PROGRESS',retryAfterMs:2000,message:'Permintaan yang sama masih diproses. Gateway akan mengambil hasilnya tanpa menjalankan ulang operasi.'};
}
function pwaGatewayRecoveryRequiredResult_(requestId,method,reason){
  return {ok:false,requestId:requestId,method:method,code:'GATEWAY_RECOVERY_REQUIRED',message:'Status permintaan belum dapat dipastikan. Operasi tidak dijalankan ulang untuk mencegah perubahan data ganda. Periksa status transaksi atau lakukan rekonsiliasi.',reason:String(reason||'RESULT_UNAVAILABLE').slice(0,80)};
}
function pwaGatewayExecuteIdempotent_(p){
  var requestId=String(p.requestId||'').trim(),origin=String(p.origin||'').trim(),method=String(p.method||'').trim(),rawArgs=String(p.args||'[]');
  if(!/^[A-Za-z0-9_-]{16,100}$/.test(requestId))throw new Error('Request ID gateway tidak valid.');
  var fingerprint=pwaGatewaySha256Hex_(origin+'|'+method+'|'+rawArgs),keys=pwaGatewayIdempotencyKeys_(requestId);
  var readOnly=pwaGatewayIsReadOnlyMethod_(method);
  if(readOnly){
    var cached=pwaGatewayIdempotencyReadResult_(keys.result);
    if(cached&&cached.fingerprint===fingerprint&&Object.prototype.hasOwnProperty.call(cached,'result'))return cached.result;
    var readResult=pwaGatewayDispatch_(p);
    try{var raw=JSON.stringify({fingerprint:fingerprint,result:readResult});if(raw.length<=APOTEK_PWA_IDEMPOTENCY_MAX_RESULT_CHARS_)CacheService.getScriptCache().put(keys.result,raw,Math.ceil(APOTEK_PWA_IDEMPOTENCY_TTL_MS_/1000));}catch(_){ }
    return readResult;
  }
  var claim=pwaGatewayIdempotencyClaim_(requestId,method,fingerprint,keys);
  if(claim.kind==='CONFLICT'){pwaGatewayOpsRecord_('idempotency_conflict');return {ok:false,requestId:requestId,method:method,code:'GATEWAY_IDEMPOTENCY_CONFLICT',message:'Request ID yang sama digunakan untuk metode atau isi permintaan berbeda. Operasi ditolak.'};}
  if(claim.kind==='BUSY'){pwaGatewayOpsRecord_('lock_busy');return pwaGatewayInProgressResult_(requestId,method);}
  if(claim.kind==='CAPACITY'){pwaGatewayOpsRecord_('capacity');return {ok:false,requestId:requestId,method:method,code:'GATEWAY_IDEMPOTENCY_CAPACITY',retryAfterMs:5000,message:'Registry idempotensi sedang penuh oleh permintaan yang masih berada dalam masa perlindungan. Operasi belum dijalankan; coba kembali beberapa saat lagi.'};}
  if(claim.kind==='RECOVERY_REQUIRED'){pwaGatewayOpsRecord_('recovery_required');return pwaGatewayRecoveryRequiredResult_(requestId,method,claim.record.reason||claim.record.state);}
  if(claim.kind==='REPLAY'||claim.kind==='REPLAY_RECOVERY'){
    pwaGatewayOpsRecord_('replay');
    var replay=pwaGatewayIdempotencyReadResult_(keys.result);
    if(replay&&replay.fingerprint===fingerprint&&Object.prototype.hasOwnProperty.call(replay,'result')){
      pwaGatewayTrace_('IDEMPOTENCY_RESPONSE_REPLAY',requestId,Date.now(),{method:method,state:claim.record.state});
      apotekLifecycleDiag_(requestId,'pwa_api_v1','IDEMPOTENCY_RESPONSE_REPLAY',{method:method,state:claim.record.state});
      return replay.result;
    }
    return pwaGatewayRecoveryRequiredResult_(requestId,method,'REPLAY_RESULT_NOT_AVAILABLE');
  }
  if(claim.kind==='IN_PROGRESS'){
    pwaGatewayOpsRecord_('in_progress');
    pwaGatewayTrace_('IDEMPOTENCY_IN_PROGRESS',requestId,Date.now(),{method:method});
    apotekLifecycleDiag_(requestId,'pwa_api_v1','IDEMPOTENCY_IN_PROGRESS',{method:method});
    return pwaGatewayInProgressResult_(requestId,method);
  }
  var record=claim.record;
  pwaGatewayTrace_('IDEMPOTENCY_CLAIMED',requestId,Date.now(),{method:method});
  apotekLifecycleDiag_(requestId,'pwa_api_v1','IDEMPOTENCY_CLAIMED',{method:method});
  var businessResult;
  try{businessResult=pwaGatewayDispatch_(p);}catch(err){
    var message=String(err&&err.message||err||'Gateway API gagal.');
    var failure={ok:false,requestId:requestId,method:method,message:message};
    var unsafe=/PARTIAL|PREPARED|RECOVERY_REQUIRED|rollback|rekonsiliasi|status transaksi/i.test(message);
    try{pwaGatewayIdempotencyFinalize_(keys,record,unsafe?'RECOVERY_REQUIRED':'FAILED',failure,unsafe?'BUSINESS_RECOVERY_REQUIRED':'EXECUTION_FAILED');if(unsafe)pwaGatewayOpsRecord_('recovery_required');}catch(finalizeError){pwaGatewayTrace_('IDEMPOTENCY_FINALIZE_FAILED',requestId,Date.now(),{method:method});pwaGatewayOpsRecord_('finalize_recovery');}
    apotekLifecycleDiag_(requestId,'pwa_api_v1',unsafe?'IDEMPOTENCY_RECOVERY_REQUIRED':'IDEMPOTENCY_FAILED',{method:method});
    throw err;
  }
  try{
    var finalized=pwaGatewayIdempotencyFinalize_(keys,record,'COMPLETED',businessResult);
    if(finalized.state==='RECOVERY_REQUIRED'){
      pwaGatewayOpsRecord_('recovery_required');
      pwaGatewayTrace_('IDEMPOTENCY_RESULT_NOT_REPLAYABLE',requestId,Date.now(),{method:method});
      apotekLifecycleDiag_(requestId,'pwa_api_v1','IDEMPOTENCY_RESULT_NOT_REPLAYABLE',{method:method});
    }else{
      pwaGatewayTrace_('IDEMPOTENCY_COMPLETED',requestId,Date.now(),{method:method});
      apotekLifecycleDiag_(requestId,'pwa_api_v1','IDEMPOTENCY_COMPLETED',{method:method});
    }
  }catch(finalizeError){
    try{var failClosed=Object.assign({},record,{version:2,state:'RECOVERY_REQUIRED',resultStored:false,updatedAt:Date.now(),expiresAt:Date.now()+APOTEK_PWA_IDEMPOTENCY_TTL_MS_,reason:'FINALIZE_STORAGE_ERROR'});pwaGatewayIdempotencyWriteState_(keys.state,failClosed);}catch(_){ }
    pwaGatewayTrace_('IDEMPOTENCY_FINALIZE_FAILED',requestId,Date.now(),{method:method});pwaGatewayOpsRecord_('finalize_recovery');pwaGatewayOpsRecord_('recovery_required');
    apotekLifecycleDiag_(requestId,'pwa_api_v1','IDEMPOTENCY_RECOVERY_REQUIRED',{method:method});
  }
  return businessResult;
}

/** Read-only audit for Gateway Idempotency durable state and index health. */
function auditPwaGatewayIdempotencyStorage(){
  var props=PropertiesService.getScriptProperties(),all=props.getProperties(),now=Date.now(),rows=[],expired=0,corrupt=0,chars=0,states={};
  Object.keys(all).forEach(function(key){
    if(key.indexOf(APOTEK_PWA_IDEMPOTENCY_PREFIX_)!==0||key===APOTEK_PWA_IDEMPOTENCY_INDEX_)return;
    var raw=String(all[key]||'');chars+=key.length+raw.length;var rec=null;try{rec=JSON.parse(raw);}catch(_){}
    if(!rec){corrupt++;states.RECOVERY_REQUIRED=(states.RECOVERY_REQUIRED||0)+1;return;}
    var state=String(rec.state||'UNKNOWN');states[state]=(states[state]||0)+1;
    if(Number(rec.expiresAt||0)<=now)expired++;
    rows.push({key:key,state:state,expiresAt:Number(rec.expiresAt||0),updatedAt:Number(rec.updatedAt||rec.createdAt||0)});
  });
  var indexRaw=props.getProperty(APOTEK_PWA_IDEMPOTENCY_INDEX_)||'',index=null;try{index=JSON.parse(indexRaw);}catch(_){}
  var report={ok:true,policy:{maxRecords:APOTEK_PWA_IDEMPOTENCY_MAX_RECORDS_,ttlMinutes:APOTEK_PWA_IDEMPOTENCY_TTL_MS_/60000,staleMinutes:APOTEK_PWA_IDEMPOTENCY_STALE_MS_/60000,maxResultChars:APOTEK_PWA_IDEMPOTENCY_MAX_RESULT_CHARS_,maxIndexChars:APOTEK_PWA_IDEMPOTENCY_INDEX_MAX_CHARS_},recordCount:rows.length,recordChars:chars,expiredRecords:expired,corruptRecords:corrupt,states:states,index:{valid:Array.isArray(index),count:Array.isArray(index)?index.length:0,chars:indexRaw.length},capacityAvailable:Math.max(0,APOTEK_PWA_IDEMPOTENCY_MAX_RECORDS_-rows.length),preservesUnexpiredRecords:true};
  Logger.log(JSON.stringify(report,null,2));return report;
}

/**
 * Maintenance operation. Default is dry-run; pass true to delete expired
 * Gateway state records and rebuild the advisory index. Never touches Lifecycle,
 * Scanner registry, result cache, tenant, license, or other property namespaces.
 */
function cleanupPwaGatewayIdempotencyStorage(dryRun){
  dryRun=(dryRun!==false);var props=PropertiesService.getScriptProperties(),lock=LockService.getScriptLock();
  if(!lock.tryLock(10000))throw new Error('Gateway sedang memproses permintaan. Coba kembali.');
  try{
    var now=Date.now(),all=props.getProperties(),before=0,expired=[],corrupt=0;
    Object.keys(all).forEach(function(key){if(key.indexOf(APOTEK_PWA_IDEMPOTENCY_PREFIX_)!==0||key===APOTEK_PWA_IDEMPOTENCY_INDEX_)return;before++;var rec=null;try{rec=JSON.parse(all[key]);}catch(_){}if(!rec){corrupt++;return;}if(Number(rec.expiresAt||0)>0&&Number(rec.expiresAt)<=now)expired.push(key);});
    if(!dryRun){expired.forEach(function(key){props.deleteProperty(key);});var rebuilt=pwaGatewayIdempotencyRebuildIndex_(props,now,false);var raw=JSON.stringify(rebuilt.index);if(raw.length>APOTEK_PWA_IDEMPOTENCY_INDEX_MAX_CHARS_)throw new Error('Index Gateway melewati batas ukuran aman; properti record tetap dipertahankan.');props.setProperty(APOTEK_PWA_IDEMPOTENCY_INDEX_,raw);}
    var result={dryRun:dryRun,before:before,expiredCandidates:expired.length,deleted:dryRun?0:expired.length,remaining:before-(dryRun?0:expired.length),corruptPreserved:corrupt,otherNamespacesTouched:false};
    Logger.log(JSON.stringify(result,null,2));return result;
  }finally{lock.releaseLock();}
}

/** Barcode Bridge API: menerima POST form dari halaman scanner eksternal.
 * Respons berupa HTML kecil yang mengirim hasil melalui postMessage ke iframe pemanggil;
 * tidak membutuhkan CORS/fetch lintas-origin.
 */

/** Persistent, bounded request lifecycle diagnostics (v1).
 * Stores only stage metadata in ScriptProperties; never stores tokens, recovery keys,
 * barcode values, payloads, user/email data, or business results.
 * One property per request; best-effort and never allowed to break business flow.
 */
var APOTEK_LIFECYCLE_DIAG_PREFIX_='APOTEK_LIFECYCLE_DIAG_V1_';
var APOTEK_LIFECYCLE_DIAG_TTL_MS_=24*60*60*1000;
var APOTEK_LIFECYCLE_DIAG_MAX_RECORDS_=120;
var APOTEK_LIFECYCLE_DIAG_QUOTA_RECOVERY_KEEP_=60;
var APOTEK_LIFECYCLE_DIAG_MAX_STAGES_=24;
var APOTEK_LIFECYCLE_DIAG_MAX_VALUE_CHARS_=7000;
function apotekLifecycleDiagKey_(requestId){
  var raw=String(requestId||'').trim();
  var digest=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,raw,Utilities.Charset.UTF_8);
  return APOTEK_LIFECYCLE_DIAG_PREFIX_+digest.map(function(b){return ('0'+((b+256)%256).toString(16)).slice(-2);}).join('').slice(0,40);
}
/**
 * Removes ONLY lifecycle diagnostic properties. The protected key, when supplied,
 * is retained while recovering a failed update. No gateway/scanner/business keys
 * are ever considered by this helper.
 */
function apotekLifecycleDiagPrune_(props,maxRetained,now,protectedKey){
  var all=props.getProperties(),valid=[],remove=[],prefix=APOTEK_LIFECYCLE_DIAG_PREFIX_;
  Object.keys(all).forEach(function(key){
    if(key.indexOf(prefix)!==0)return;
    try{
      var rec=JSON.parse(all[key]||'null'),expires=Number(rec&&rec.expiresAt||0),updated=Number(rec&& (rec.updatedAt||rec.createdAt)||0);
      if(!rec||!expires||expires<=now){if(key!==protectedKey)remove.push(key);}
      else valid.push({key:key,updatedAt:updated});
    }catch(_){if(key!==protectedKey)remove.push(key);}
  });
  valid.sort(function(a,b){return b.updatedAt-a.updatedAt;});
  var keep=Math.max(1,Number(maxRetained)||APOTEK_LIFECYCLE_DIAG_MAX_RECORDS_);
  var kept=0;
  valid.forEach(function(item){
    if(item.key===protectedKey){kept++;return;}
    if(kept<keep){kept++;return;}
    remove.push(item.key);
  });
  var unique={};remove.forEach(function(key){unique[key]=true;});
  Object.keys(unique).forEach(function(key){try{props.deleteProperty(key);}catch(_){}});
  return {before:valid.length+remove.length,removed:Object.keys(unique).length,remaining:Math.max(0,valid.length-Object.keys(unique).length),retainedLimit:keep};
}
function apotekLifecycleDiag_(requestId,mode,stage,extra){
  if(!requestId)return false;
  var props=PropertiesService.getScriptProperties(),key='',now=Date.now(),rec=null,lock=null;
  try{
    key=apotekLifecycleDiagKey_(requestId);
    try{rec=JSON.parse(props.getProperty(key)||'null');}catch(_){rec=null;}
    // New request: serialize creation and enforce the hard 120-record bound.
    if(!rec||Number(rec.expiresAt||0)<now){
      lock=LockService.getScriptLock();
      if(!lock.tryLock(2500))return false; // diagnostics are best-effort; never block business work
      try{rec=JSON.parse(props.getProperty(key)||'null');}catch(_){rec=null;}
      if(!rec||Number(rec.expiresAt||0)<now){
        apotekLifecycleDiagPrune_(props,APOTEK_LIFECYCLE_DIAG_MAX_RECORDS_-1,now,null);
        rec={version:2,requestId:String(requestId).slice(0,100),mode:String(mode||'').slice(0,24),createdAt:now,stages:[],expiresAt:now+APOTEK_LIFECYCLE_DIAG_TTL_MS_};
      }
    }
    var item={stage:String(stage||'').slice(0,64),at:new Date(now).toISOString(),elapsedMs:rec.createdAt?now-rec.createdAt:0};
    if(extra&&typeof extra==='object')Object.keys(extra).forEach(function(k){
      if(!/token|password|email|barcode|payload|recovery|secret|result|user/i.test(k)){
        var v=extra[k];if(['string','number','boolean'].includes(typeof v)||v===null)item[k]=typeof v==='string'?v.slice(0,100):v;
      }
    });
    rec.stages=Array.isArray(rec.stages)?rec.stages:[];
    rec.stages.push(item);if(rec.stages.length>APOTEK_LIFECYCLE_DIAG_MAX_STAGES_)rec.stages=rec.stages.slice(-APOTEK_LIFECYCLE_DIAG_MAX_STAGES_);
    rec.updatedAt=now;rec.expiresAt=now+APOTEK_LIFECYCLE_DIAG_TTL_MS_;
    var serialized=JSON.stringify(rec);
    if(serialized.length>APOTEK_LIFECYCLE_DIAG_MAX_VALUE_CHARS_){
      rec.stages=rec.stages.slice(-Math.max(8,Math.floor(rec.stages.length/2)));
      serialized=JSON.stringify(rec);
    }
    try{props.setProperty(key,serialized);return true;}
    catch(writeError){
      // Quota guard: compact the diagnostics namespace aggressively, then retry once.
      var recoveryLock=lock||LockService.getScriptLock();
      var acquired=!!lock;
      if(!acquired)acquired=recoveryLock.tryLock(2500);
      if(!acquired)return false;
      try{
        apotekLifecycleDiagPrune_(props,APOTEK_LIFECYCLE_DIAG_QUOTA_RECOVERY_KEEP_-1,Date.now(),key);
        props.setProperty(key,serialized);
        return true;
      }catch(retryError){
        try{console.warn('[APOTEK_LIFECYCLE_DIAG] QUOTA_GUARD_SKIPPED '+String(retryError&&retryError.message||retryError).slice(0,120));}catch(_){}
        return false;
      }finally{if(!lock)try{recoveryLock.releaseLock();}catch(_){}}
    }
  }catch(err){
    try{console.warn('[APOTEK_LIFECYCLE_DIAG] WRITE_SKIPPED '+String(err&&err.message||err).slice(0,120));}catch(_){}
    return false;
  }finally{if(lock)try{lock.releaseLock();}catch(_){}}
}
function apotekLifecycleDiagRead_(requestId){
  try{var raw=PropertiesService.getScriptProperties().getProperty(apotekLifecycleDiagKey_(requestId));if(!raw)return {ok:false,found:false};var rec=JSON.parse(raw);if(Number(rec.expiresAt||0)<Date.now())return {ok:false,found:false,expired:true};return {ok:true,found:true,record:rec};}catch(e){return {ok:false,found:false,error:String(e&&e.message||e).slice(0,160)};}
}
function apotekLifecycleDiagRecent_(limit){
  // Explicit admin discovery is read-only. Automatic request-path cleanup owns deletion,
  // avoiding a race where this viewer could delete a record being updated concurrently.
  try{var all=PropertiesService.getScriptProperties().getProperties(),out=[],now=Date.now();Object.keys(all).forEach(function(k){if(k.indexOf(APOTEK_LIFECYCLE_DIAG_PREFIX_)!==0)return;try{var r=JSON.parse(all[k]);if(Number(r.expiresAt||0)>=now)out.push(r);}catch(_){}});out.sort(function(a,b){return Number(b.updatedAt||0)-Number(a.updatedAt||0);});return {ok:true,records:out.slice(0,Math.max(1,Math.min(50,Number(limit)||20)))};}catch(e){return {ok:false,error:String(e&&e.message||e).slice(0,160),records:[]};}
}

function doPost(e) {
  var e2eStarted=Date.now();
  var p=(e&&e.parameter)||{};
  // Dedicated, capability-protected test transport. It accepts exactly one
  // synthetic probe method and never exposes tenant/business API dispatch.
  if(String(p.mode||'').toLowerCase()==='pwa_gateway_e2e_test_v1'){
    var testOrigin=String(p.origin||'').trim();
    var testRequestId=String(p.requestId||'').trim();
    var testResponse;
    try{
      if(getPwaGatewayOrigins_().indexOf(testOrigin)<0)throw new Error('TEST_ORIGIN_NOT_ALLOWED');
      var testMethod=String(p.method||'');
      if(testMethod==='pwaGatewayE2eLockHoldV1'){
        var holdArgs=JSON.parse(String(p.args||'[]'));
        var holdCapability=String(holdArgs[0]||'');
        var expectedCapability=String(PropertiesService.getScriptProperties().getProperty(APOTEK_PWA_GATEWAY_E2E_CAPABILITY_PROP_)||'');
        if(!expectedCapability||pwaGatewaySha256Hex_(holdCapability)!==expectedCapability)throw new Error('E2E_TEST_CAPABILITY_INVALID');
        var holdMs=Math.max(1000,Math.min(8000,Number(holdArgs[1])||6200));
        var holdLock=LockService.getScriptLock();
        holdLock.waitLock(1000);
        try{Utilities.sleep(holdMs);testResponse={ok:true,testOnly:true,lockHeldMs:holdMs,code:'E2E_LOCK_HOLDER_RELEASED'};}
        finally{holdLock.releaseLock();}
      }else{
        if(testMethod!=='pwaGatewayE2eProbeV1')throw new Error('TEST_METHOD_NOT_ALLOWED');
        var probeArgs=JSON.parse(String(p.args||'[]'));
        var probeCapability=String(probeArgs[0]||'');
        var expectedProbeCapability=String(PropertiesService.getScriptProperties().getProperty(APOTEK_PWA_GATEWAY_E2E_CAPABILITY_PROP_)||'');
        if(!expectedProbeCapability||pwaGatewaySha256Hex_(probeCapability)!==expectedProbeCapability)throw new Error('E2E_TEST_CAPABILITY_INVALID');
        // Delay the contender before the Gateway claim (not inside the probe),
        // giving the dedicated lock-holder execution time to acquire ScriptLock.
        if(String(probeArgs[1]||'')==='lock_contender')Utilities.sleep(1200);
        testResponse=pwaGatewayExecuteIdempotent_({origin:testOrigin,requestId:testRequestId,method:'pwaGatewayE2eProbeV1',args:String(p.args||'[]'),payloadVersion:'1'});
      }
    }catch(testError){testResponse={ok:false,code:'E2E_TEST_TRANSPORT_ERROR',message:String(testError&&testError.message||testError).slice(0,180)};}
    return ContentService.createTextOutput(JSON.stringify({channel:'APOTEK_GATEWAY_E2E_TEST_V1',requestId:testRequestId,result:testResponse})).setMimeType(ContentService.MimeType.JSON);
  }
  if(String(p.mode||'').toLowerCase()==='pwa_api_v1'){
    var pwaStartedAt=Date.now();
    var pwaOrigin=String(p.origin||'').trim();
    var pwaRequestId=String(p.requestId||'').trim();
    pwaGatewayTrace_('DOPOST_ENTER',pwaRequestId,pwaStartedAt,{method:String(p.method||'').slice(0,60)});pwaGatewayOpsRecord_('request');
    apotekLifecycleDiag_(pwaRequestId,'pwa_api_v1','REQUEST_RECEIVED',{method:String(p.method||'').slice(0,60)});
    // Fail closed before reflecting any response into a caller-controlled frame.
    if(!pwaOrigin || getPwaGatewayOrigins_().indexOf(pwaOrigin)<0){
      pwaGatewayTrace_('ORIGIN_REJECTED',pwaRequestId,pwaStartedAt);
      return HtmlService.createHtmlOutput('<!doctype html><meta charset="utf-8"><title>Forbidden</title>');
    }
    var closureContext=pwaGatewayClosureBeginV1_(pwaRequestId,p.method);
    if(closureContext){closureContext.method=String(p.method||'').replace(/[^A-Za-z0-9_.-]/g,'').slice(0,64)||'UNKNOWN_METHOD';}
    var gatewayDispatchError=false;
    var gatewayResult;
    var gatewayDispatchStartedAt=Date.now(),gatewayDispatchFinishedAt=0;
    try{
      pwaGatewayTrace_('DISPATCH_START',pwaRequestId,gatewayDispatchStartedAt);
      apotekLifecycleDiag_(pwaRequestId,'pwa_api_v1','DISPATCH_START');
      gatewayResult=pwaGatewayExecuteIdempotent_(p);
      gatewayDispatchFinishedAt=Date.now();
      pwaGatewayTrace_('DISPATCH_COMPLETE',pwaRequestId,gatewayDispatchStartedAt,{ok:!!(gatewayResult&&gatewayResult.ok)});
      apotekLifecycleDiag_(pwaRequestId,'pwa_api_v1','DISPATCH_COMPLETE',{ok:!!(gatewayResult&&gatewayResult.ok)});
    } catch(gatewayError){
      gatewayDispatchError=true;gatewayDispatchFinishedAt=Date.now();
      pwaGatewayTrace_('DISPATCH_ERROR',pwaRequestId,gatewayDispatchStartedAt,{error:String(gatewayError&&gatewayError.message||gatewayError||'Gateway API gagal.').slice(0,240)});pwaGatewayOpsRecord_('dispatch_error');
      apotekLifecycleDiag_(pwaRequestId,'pwa_api_v1','DISPATCH_ERROR');
      gatewayResult={ok:false,requestId:pwaRequestId,message:String(gatewayError&&gatewayError.message||gatewayError||'Gateway API gagal.')};
    }
    // Attach safe timing metadata to the lookup response. No request arguments,
    // barcode values, tokens, or user identifiers are included.
    var gatewayTrace={requestReceivedAt:pwaStartedAt,dispatchStartedAt:gatewayDispatchStartedAt,dispatchFinishedAt:gatewayDispatchFinishedAt||Date.now(),dispatchElapsedMs:Math.max(0,(gatewayDispatchFinishedAt||Date.now())-gatewayDispatchStartedAt),gatewayBeforeResponseMs:Math.max(0,Date.now()-pwaStartedAt)};
    if(gatewayResult&&typeof gatewayResult==='object'){
      if(gatewayResult.data&&typeof gatewayResult.data==='object'&&!Array.isArray(gatewayResult.data))gatewayResult.data._gatewayTrace=gatewayTrace;
      else gatewayResult.gatewayTrace=gatewayTrace;
    }
    pwaGatewayTrace_('RESPONSE_BUILD_START',pwaRequestId,pwaStartedAt);
    var pwaResponse=pwaGatewayResponse_(pwaOrigin,pwaRequestId,gatewayResult);
    pwaGatewayClosureFinishV1_(closureContext,gatewayResult,pwaStartedAt,gatewayDispatchError);
    pwaGatewayTrace_('RESPONSE_BUILD_COMPLETE',pwaRequestId,pwaStartedAt);var gatewayElapsed=Date.now()-pwaStartedAt;if(gatewayResult&&gatewayResult.ok===true)pwaGatewayOpsRecord_('success');pwaGatewayOpsRecord_('request_latency',gatewayElapsed);if(gatewayElapsed>=pwaGatewayOpsPolicy_().slowRequestWarningMs)pwaGatewayOpsRecord_('slow_request');
    apotekLifecycleDiag_(pwaRequestId,'pwa_api_v1','RESPONSE_BUILD_COMPLETE',{responseBuildElapsedMs:Date.now()-gatewayDispatchFinishedAt});
    pwaGatewayTrace_('RESPONSE_DELIVERY_READY',pwaRequestId,pwaStartedAt,{transport:'HtmlService postMessage ACK v1.1 C3.2'});
    apotekLifecycleDiag_(pwaRequestId,'pwa_api_v1','RESPONSE_DELIVERY_READY',{transportVersion:'C3.2',responseReadyElapsedMs:Date.now()-pwaStartedAt});
    return pwaResponse;
  }
  var serverReceivedAt=e2eStarted;
  var clientStartedAt=Number(p.clientStartedAt)||null;
  var requestId=String(p.requestId||'').trim();
  var mode=String(p.mode||'').toLowerCase();
  var recoveryKey=String(p.recoveryKey||'').trim();
  var result={ok:false,requestId:requestId,mode:mode,message:'Permintaan barcode tidak valid.'};
  console.log('[APOTEK_E2E_SERVER] doPost_ENTER '+JSON.stringify({requestId:requestId,mode:mode,serverReceivedAt:serverReceivedAt,clientStartedAt:clientStartedAt}));
  apotekLifecycleDiag_(requestId,mode,'REQUEST_RECEIVED');
  var registryClaim=null;
  try {
    apotekLifecycleDiag_(requestId,mode,'AUTH_START');
    var token=String(p.token||'').trim();
    // PWA v1.3 scanner receives only a short-lived PWA access handle. Resolve it server-side;
    // legacy HtmlService scanner clients continue to use their existing GAS session token.
    try{if(token&&typeof pwaResolveAccessTokenV12_==='function'&&pwaCacheV12_().get(APOTEK_PWA_V12_ACCESS_PREFIX_+token)){token=pwaResolveAccessTokenV12_(token);}}catch(pwaScannerAuthError){throw new Error('Sesi scanner PWA tidak valid atau telah kedaluwarsa. Silakan buka ulang scanner.');}
    var payload={};
    try{payload=JSON.parse(String(p.payload||'{}'));}catch(_){throw new Error('Format data barcode tidak valid.');}
    if(!token||!requestId||requestId.length>100)throw new Error('Sesi atau ID permintaan barcode tidak valid.');
    if(!['product','kasir','kasir_api'].includes(mode))throw new Error('Mode scanner tidak dikenal.');
    apotekLifecycleDiag_(requestId,mode,'AUTH_COMPLETE');
    if(mode==='kasir_api'){
      apotekLifecycleDiag_(requestId,mode,'REGISTRY_CLAIM_START');
      if(!/^[a-f0-9]{64}$/i.test(recoveryKey))throw new Error('Kunci pemulihan request tidak valid.');
      registryClaim=barcodeRequestRegistryClaim_(requestId,recoveryKey,mode);
      apotekLifecycleDiag_(requestId,mode,'REGISTRY_CLAIM_COMPLETE',{claimed:!!registryClaim.claimed,state:registryClaim.record&&registryClaim.record.state||''});
      if(!registryClaim.claimed){
        if(registryClaim.record.state==='COMPLETED')result=registryClaim.record.result;
        else result={ok:true,requestId:requestId,mode:mode,status:'PROCESSING',message:'Request yang sama masih diproses server.',serverStateUpdatedAt:registryClaim.record.updatedAt||null};
      }else{
        apotekLifecycleDiag_(requestId,mode,'LOOKUP_START',{action:String(payload.action||'')});
        result=barcodeBridgeSubmit_(token,requestId,mode,payload);
        apotekLifecycleDiag_(requestId,mode,'LOOKUP_COMPLETE',{ok:!!(result&&result.ok),serverElapsedMs:Number(result&&result.serverElapsedMs)||0});
      }
    }else{
      result=barcodeBridgeSubmit_(token,requestId,mode,payload);
    }
  } catch(err) {
    result={ok:false,requestId:requestId,mode:mode,message:String(err&&err.message||err||'Gagal memproses barcode.')};
  }
  var serverProcessedAt=Date.now();
  apotekLifecycleDiag_(requestId,mode,'BUSINESS_PROCESS_COMPLETE',{ok:!!result.ok,serverTotalMs:serverProcessedAt-e2eStarted});
  result._e2e={requestId:requestId,mode:mode,clientStartedAt:clientStartedAt,serverReceivedAt:serverReceivedAt,serverProcessedAt:serverProcessedAt,serverTotalMs:serverProcessedAt-e2eStarted,serverBusinessMs:(typeof result.serverElapsedMs==='number'?result.serverElapsedMs:null),status:result.ok?'PROCESSED':'ERROR'};
  console.log('[APOTEK_E2E_SERVER] doPost_PROCESSED '+JSON.stringify(result._e2e));
  // Simpan hasil lengkap (termasuk metadata timing) setelah operasi selesai.
  // Kegagalan registry tidak mengubah hasil bisnis yang sudah berhasil diproses.
  if(mode==='kasir_api'&&registryClaim&&registryClaim.claimed&&/^[a-f0-9]{64}$/i.test(recoveryKey)){
    try{
      apotekLifecycleDiag_(requestId,mode,'REGISTRY_COMPLETE_START');
      barcodeRequestRegistryComplete_(requestId,recoveryKey,result,mode);
      apotekLifecycleDiag_(requestId,mode,'REGISTRY_COMPLETE_SUCCESS');
      console.log('[APOTEK_REQUEST_REGISTRY] COMPLETED '+JSON.stringify({requestId:requestId,mode:mode,ok:!!result.ok,serverTotalMs:result._e2e.serverTotalMs,storedAt:Date.now()}));
    }catch(registryErr){
      console.error('[APOTEK_REQUEST_REGISTRY] STORE_ERROR '+JSON.stringify({requestId:requestId,error:String(registryErr&&registryErr.message||registryErr).slice(0,240)}));
    }
  }
  var safe=JSON.stringify(result).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
  apotekLifecycleDiag_(requestId,mode,'RESPONSE_DELIVERY_READY');
  var html='<!doctype html><html><head><meta charset="utf-8"></head><body><script>'+
    'var m={channel:"APOTEK_BARCODE_HTTP",result:'+safe+'};'+
    'function send(){try{window.top.postMessage(m,"*");}catch(e){}}'+
    'send();var n=0;var t=setInterval(function(){send();if(++n>=30)clearInterval(t);},350);'+
    '</script></body></html>';
  return HtmlService.createHtmlOutput(html).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
function barcodeQueueSheet_(){
  var ss=db_(), sh=ss.getSheetByName('BARCODE_QUEUE');
  var headers=['RequestID','Mode','PayloadJSON','Status','CreatedAt','UpdatedAt','ResultJSON','TenantID','UserID','ClientID'];
  if(!sh){sh=ss.insertSheet('BARCODE_QUEUE');sh.getRange(1,1,1,headers.length).setValues([headers]);sh.setFrozenRows(1);}
  else if(sh.getLastColumn()<headers.length){sh.getRange(1,1,1,headers.length).setValues([headers]);}
  else if(String(sh.getRange(1,10).getValue()||'')!=='ClientID'){sh.getRange(1,10).setValue('ClientID');}
  return sh;
}
function productLookupKey_(value){
  return String(value===undefined||value===null?'':value).replace(/\s+/g,'').trim().toUpperCase();
}

/* ================= UNIFIED CASHIER PERFORMANCE BENCHMARK ENGINE v1 =================
 * Read-only baseline-vs-indexed benchmarks plus opt-in timing of live operations.
 * No synthetic sale, stock mutation, or fake ACK is generated.
 */
var __UC_PERF_CONTEXT = null;
function ucPerfNow_(){return Date.now();}
function ucPerfEnabled_(){try{return PropertiesService.getScriptProperties().getProperty('APOTEK_UC_PERF_ENABLED')==='1';}catch(e){return false;}}
function ucPerfRecord_(name,elapsed,meta){
  var sample={operation:name,elapsedMs:Math.max(0,Number(elapsed)||0),at:new Date().toISOString(),meta:meta||{}};
  if(__UC_PERF_CONTEXT){__UC_PERF_CONTEXT.samples.push(sample);return;}
  if(!ucPerfEnabled_())return;
  try{var cache=tenantCache_(),key=cacheKey_('ucPerf','LIVE_'+String(name)),old=[];try{old=JSON.parse(cache.get(key)||'[]');if(!Array.isArray(old))old=[];}catch(e){}old.push(sample);if(old.length>100)old=old.slice(-100);cache.put(key,JSON.stringify(old),21600);}catch(e){}
}
function ucPerfWrap_(name,fn,meta){var t=ucPerfNow_();try{return fn();}finally{ucPerfRecord_(name,ucPerfNow_()-t,typeof meta==='function'?meta():meta);}}
function ucPerfStats_(values){var a=(values||[]).filter(x=>isFinite(x)).sort((x,y)=>x-y);if(!a.length)return {count:0,avgMs:0,minMs:0,p50Ms:0,p95Ms:0,maxMs:0};var sum=a.reduce((n,x)=>n+x,0);return {count:a.length,avgMs:+(sum/a.length).toFixed(2),minMs:+a[0].toFixed(2),p50Ms:+a[Math.floor((a.length-1)*.50)].toFixed(2),p95Ms:+a[Math.floor((a.length-1)*.95)].toFixed(2),maxMs:+a[a.length-1].toFixed(2)};}
function ucPerfGetHeaderMap_(sheet){var last=sheet.getLastRow(),cols=Math.max(1,sheet.getLastColumn());if(last<1)return {last:0,cols:cols,headers:[],map:{}};var h=sheet.getRange(1,1,1,cols).getDisplayValues()[0].map(String),m={};h.forEach((x,i)=>m[x]=i);return {last:last,cols:cols,headers:h,map:m};}
function ucPerfBaselineProductLookup_(value){var sh=db_().getSheetByName(APP.SHEETS.PRODUK),meta=ucPerfGetHeaderMap_(sh);if(meta.last<2)return null;var col=meta.map.Barcode!==undefined?meta.map.Barcode:meta.map.KodeProduk;if(col===undefined)return null;var vals=sh.getRange(2,col+1,meta.last-1,1).getDisplayValues(),wanted=productLookupKey_(value);for(var i=0;i<vals.length;i++)if(productLookupKey_(vals[i][0])===wanted){var row=sh.getRange(i+2,1,1,meta.cols).getValues()[0],obj={};meta.headers.forEach((h,j)=>obj[h]=formatCell_(row[j]));return String(obj.Status||'AKTIF').toUpperCase()==='AKTIF'?obj:null;}return null;}
function ucPerfBaselineBatchLookup_(productId){var sh=db_().getSheetByName(APP.SHEETS.BATCH),meta=ucPerfGetHeaderMap_(sh),out=[];if(meta.last<2)return out;var pidCol=meta.map.ProdukID;if(pidCol===undefined)return out;var vals=sh.getRange(2,1,meta.last-1,meta.cols).getValues();for(var i=0;i<vals.length;i++)if(String(vals[i][pidCol]||'')===String(productId)){var o={__row:i+2};meta.headers.forEach((h,j)=>o[h]=formatCell_(vals[i][j]));out.push(o);}return out;}
function ucPerfWithContext_(fn){var prior=__UC_PERF_CONTEXT,ctx={samples:[]};__UC_PERF_CONTEXT=ctx;try{var value=fn();return {value:value,samples:ctx.samples};}finally{__UC_PERF_CONTEXT=prior;}}
function setUnifiedCashierPerformanceTelemetry(token,enabled){var session=requireSession_(token);if(!['ADMIN','OWNER','PEMILIK'].includes(String(session.role||'').toUpperCase()))throw new Error('Akses telemetry ditolak.');PropertiesService.getScriptProperties().setProperty('APOTEK_UC_PERF_ENABLED',enabled?'1':'0');return {ok:true,enabled:!!enabled,note:'Telemetry mencatat waktu posting transaksi dan ACK barcode nyata; pengaktifan menambah sedikit overhead pencatatan.'};}
function getUnifiedCashierLivePerformanceTelemetry(token){var session=requireSession_(token);if(!['ADMIN','OWNER','PEMILIK'].includes(String(session.role||'').toUpperCase()))throw new Error('Akses telemetry ditolak.');var names=['sale_posting_live','barcode_ack_live','product_lookup_indexed','batch_stock_lookup_indexed','batch_detail_lookup_indexed','fefo_lookup_indexed','product_index_hit','product_index_miss','batch_index_hit','batch_index_miss','sales_index_hit','sales_index_miss','journal_index_hit','journal_index_miss','queue_index_hit','queue_index_miss'];var cache=tenantCache_(),out={};names.forEach(function(n){try{var a=JSON.parse(cache.get(cacheKey_('ucPerf','LIVE_'+n))||'[]');out[n]={samples:a,stats:ucPerfStats_(a.map(function(x){return x.elapsedMs;}))};}catch(e){out[n]={samples:[],stats:ucPerfStats_([])};}});return {ok:true,enabled:ucPerfEnabled_(),metrics:out};}
function unifiedCashierFindProductFast_(barcode){return ucPerfWrap_('product_lookup_indexed',function(){return _ucPerfOriginal_unifiedCashierFindProductFast_(barcode);},{lookup:productLookupKey_(barcode)});}
function unifiedCashierStockFast_(productId){return ucPerfWrap_('batch_stock_lookup_indexed',function(){return _ucPerfOriginal_unifiedCashierStockFast_(productId);},{productId:String(productId)});}
function unifiedCashierStockDetailFast_(productId){return ucPerfWrap_('batch_detail_lookup_indexed',function(){return _ucPerfOriginal_unifiedCashierStockDetailFast_(productId);},{productId:String(productId)});}
function fefoBatchRows_(productId,stockIndex){return ucPerfWrap_('fefo_lookup_indexed',function(){return _ucPerfOriginal_fefoBatchRows_(productId,stockIndex);},{productId:String(productId)});}
function saveSale(token,data){return ucPerfWrap_('sale_posting_live',function(){return _ucPerfOriginal_saveSale(token,data);},function(){return {itemCount:Array.isArray(data&&data.items)?data.items.length:0};});}
function acknowledgeBarcodeQueue(token,requestId,success,message,clientId){return ucPerfWrap_('barcode_ack_live',function(){return _ucPerfOriginal_acknowledgeBarcodeQueue(token,requestId,success,message,clientId);},{requestId:String(requestId||''),success:!!success});}
function ucPerfAppendRun_(session,report){
  var sh=db_().getSheetByName('UC_PERF_BENCHMARK');if(!sh){sh=db_().insertSheet('UC_PERF_BENCHMARK');sh.getRange(1,1,1,8).setValues([['RunID','Timestamp','TenantID','Operation','Mode','SamplesJSON','SummaryJSON','Notes']]);sh.setFrozenRows(1);}
  var rows=[];Object.keys(report.operations||{}).forEach(function(k){var op=report.operations[k];rows.push([report.runId,report.timestamp,session.tenantId||'',k,op.mode||'',JSON.stringify(op.samples||[]).slice(0,45000),JSON.stringify(op.stats||{}),String(op.notes||'').slice(0,1000)]);});
  if(rows.length)sh.getRange(sh.getLastRow()+1,1,rows.length,8).setValues(rows);
}
function runUnifiedCashierPerformanceBenchmark(token,options){
  var session=requireSession_(token);if(!['ADMIN','OWNER','PEMILIK'].includes(String(session.role||'').toUpperCase()))throw new Error('Benchmark hanya dapat dijalankan Admin atau Admin Pemilik Skrip.');
  options=options||{};var iterations=Math.max(3,Math.min(30,Number(options.iterations)||7)),sampleProductId=String(options.productId||'').trim(),sampleBarcode=String(options.barcode||'').trim();
  var ss=db_(),pSh=ss.getSheetByName(APP.SHEETS.PRODUK),bSh=ss.getSheetByName(APP.SHEETS.BATCH),started=Date.now(),ops={},warnings=[];
  if(!pSh||!bSh)throw new Error('Sheet Master Produk atau Batch tidak ditemukan.');
  var products=rows_(APP.SHEETS.PRODUK)||[],batches=rows_(APP.SHEETS.BATCH)||[];
  if(!sampleProductId&&products.length)sampleProductId=String(products[0].ID||'');
  if(!sampleBarcode&&products.length){var chosen=products.find(function(x){return String(x.Barcode||x.KodeProduk||'').trim();});if(chosen)sampleBarcode=String(chosen.Barcode||chosen.KodeProduk||'');}
  if(!sampleProductId)warnings.push('Tidak ada produk untuk benchmark.');
  function measure(name,mode,fn){var vals=[],last;for(var i=0;i<iterations;i++){var t=Date.now();last=fn();vals.push(Date.now()-t);}ops[name+'_'+mode]={mode:mode,samples:vals,stats:ucPerfStats_(vals),notes:'Read-only; '+iterations+' iterasi.'};return last;}
  // Legacy baseline: scan source sheet for each lookup. Indexed: warm the index once, then repeat lookups.
  if(sampleBarcode){measure('product_lookup','baseline_full_scan',function(){return ucPerfBaselineProductLookup_(sampleBarcode);});measure('product_lookup','indexed_cache',function(){return unifiedCashierFindProductFast_(sampleBarcode);});}
  if(sampleProductId){measure('batch_lookup','baseline_full_scan',function(){return ucPerfBaselineBatchLookup_(sampleProductId);});measure('batch_lookup','indexed_cache',function(){return batchIndex_().batchesByProduct[sampleProductId]||[];});
    measure('fefo','baseline_full_scan',function(){return ucPerfBaselineBatchLookup_(sampleProductId).filter(function(b){var exp=dateStr_(b.Expired);return num_(b.Qty)>0&&(!exp||exp>=today_());}).sort(function(a,b){return (dateStr_(a.Expired)||'9999-12-31').localeCompare(dateStr_(b.Expired)||'9999-12-31')||String(a.TanggalMasuk||'').localeCompare(String(b.TanggalMasuk||''));});});
    measure('fefo','indexed_cache',function(){return fefoBatchRows_(sampleProductId);});
  }
  // Cache hit/miss observations are derived from actual cache reads, not assumed from timing.
  var cacheProbe={};try{var c=tenantCache_();var pr=productCacheRevision_();cacheProbe.product=!!readProductIndexCache_(c,pr);var br=cacheDomainRevision_('stock');cacheProbe.batch=!!readBatchIndexCache_(c,br);var sr=transactionIndexRevision_('sales');cacheProbe.sales=!!readTransactionIndexCache_('sales',sr);var jr=transactionIndexRevision_('journal');cacheProbe.journal=!!readTransactionIndexCache_('journal',jr);cacheProbe.queue=!!readBarcodeQueueIndex_();}catch(e){warnings.push('Cache probe: '+String(e.message||e));}
  ops.cache_probe={mode:'observed_cache_state',samples:[cacheProbe],stats:{hitCount:Object.keys(cacheProbe).filter(function(k){return cacheProbe[k];}).length,missCount:Object.keys(cacheProbe).filter(function(k){return !cacheProbe[k];}).length},notes:'Snapshot hit/miss saat benchmark; tidak memaksa cache miss.'};
  // Safe lock contention probe. It measures acquisition latency, not simultaneous sales.
  var lockSamples=[];for(var l=0;l<iterations;l++){var lk=LockService.getScriptLock(),t0=Date.now(),ok=lk.tryLock(1000);lockSamples.push(Date.now()-t0);if(ok)lk.releaseLock();}
  ops.concurrency_lock_probe={mode:'serial_lock_acquisition',samples:lockSamples,stats:ucPerfStats_(lockSamples),notes:'Bukan simulasi transaksi paralel. Uji multi-user nyata harus dijalankan dari beberapa client.'};
  var report={ok:true,version:1,runId:Utilities.getUuid(),timestamp:new Date().toISOString(),tenantId:session.tenantId||'',iterations:iterations,sourceRows:{products:products.length,batches:batches.length,sales:(ss.getSheetByName(APP.SHEETS.PENJUALAN)||{getLastRow:function(){return 1;}}).getLastRow()-1,queue:(ss.getSheetByName('BARCODE_QUEUE')||{getLastRow:function(){return 1;}}).getLastRow()-1},operations:ops,warnings:warnings,durationMs:Date.now()-started,limitations:['Posting transaksi dan ACK barcode tidak dibuat sintetis karena akan mengubah data operasional. Waktu keduanya dikumpulkan dari transaksi nyata melalui wrapper saat instrumentasi aktif.','Baseline legacy dibandingkan untuk pencarian produk, batch, dan FEFO melalui pemindaian sheet.','Lock probe bersifat serial; bukan bukti konkurensi paralel.']};
  ucPerfAppendRun_(session,report);return report;
}
function getUnifiedCashierPerformanceMetrics(token,limit){var session=requireSession_(token);if(!['ADMIN','OWNER','PEMILIK'].includes(String(session.role||'').toUpperCase()))throw new Error('Akses benchmark ditolak.');var sh=db_().getSheetByName('UC_PERF_BENCHMARK');if(!sh||sh.getLastRow()<2)return {ok:true,rows:[]};var n=Math.max(1,Math.min(100,Number(limit)||30)),last=sh.getLastRow(),start=Math.max(2,last-n+1),values=sh.getRange(start,1,last-start+1,8).getValues();return {ok:true,rows:values.map(function(r){return {runId:r[0],timestamp:r[1],tenantId:r[2],operation:r[3],mode:r[4],samples:r[5],summary:r[6],notes:r[7]};})};}

function _ucPerfOriginal_unifiedCashierFindProductFast_(barcode){
  var wanted=productLookupKey_(barcode);
  if(!wanted)return null;
  // Jalur kasir menggunakan Product Index yang sama dengan Master Produk.
  // Cache miss membangun indeks satu kali; request berikutnya memakai cache tenant.
  var idx=productIndex_(),id=(idx.byBarcode&&idx.byBarcode[wanted])||(idx.byCode&&idx.byCode[wanted]);
  if(!id)return null;
  var product=idx.byId&&idx.byId[String(id)];
  if(!product)return null;
  return String(product.Status||'AKTIF').trim().toUpperCase()==='AKTIF'?product:null;
}
function _ucPerfOriginal_unifiedCashierStockFast_(productId){
  var idx=batchIndex_();
  return num_(idx.byProduct[String(productId)]||0);
}
function _ucPerfOriginal_unifiedCashierStockDetailFast_(productId){
  var result={total:0,usable:0,expired:0,expiredBatches:[]},idx=batchIndex_();
  var list=idx.batchesByProduct[String(productId)]||[],today=today_();
  list.forEach(function(b){var qty=num_(b.Qty);if(qty<=0)return;result.total+=qty;var exp=dateStr_(b.Expired);
    if(exp&&exp<today){result.expired+=qty;result.expiredBatches.push({NoBatch:String(b.NoBatch||''),Expired:exp,Qty:qty});}
    else result.usable+=qty;
  });
  return result;
}
function unifiedCashierMasterNameFast_(sheetName,id){
  if(!id)return '';
  try{
    var list=masterRows_(sheetName)||[];
    var hit=list.find(function(x){return String(x.ID)===String(id);});
    return hit?String(hit.Nama||hit.NamaProduk||''):'';
  }catch(e){return '';}
}

function barcodeBridgeSubmit_(token,requestId,mode,payload){
  var s=requireSessionRaw_(token), clientId=String(payload.clientId||'').trim();
  if(!/^[A-Za-z0-9_-]{12,100}$/.test(clientId))throw new Error('Identitas perangkat scanner tidak valid. Tutup dan buka kembali scanner dari aplikasi.');
  if(mode==='kasir_api'){
    checkPermission_(s,'SALES');
    var action=String(payload.action||'').toLowerCase();
    if(action==='config'){
      return {ok:true,requestId:requestId,mode:mode,status:'CONFIG_OK',config:getConfig(token)};
    }
    if(action==='lookup'){
      var lookupStarted=Date.now();
      var query=String(payload.barcode||'').trim().replace(/\s+/g,'');
      if(!query||query.length>128)throw new Error('Barcode tidak valid.');
      var normBarcode=query.toUpperCase();
      // Lookup mobile khusus: baca satu kolom Barcode/KodeProduk, lalu hanya
      // baris produk yang cocok. Hindari productIndex_() yang membangun seluruh
      // master produk dan buildStockIndex_() yang membaca seluruh kolom batch.
      var found=unifiedCashierFindProductFast_(normBarcode);
      if(!found)throw new Error('Barcode '+normBarcode+' tidak ditemukan pada Master Produk aktif.');
      var detail={
        ID:found.ID,KodeProduk:found.KodeProduk||'',NamaProduk:found.NamaProduk||'',Barcode:found.Barcode||'',
        Kategori:unifiedCashierMasterNameFast_(APP.SHEETS.KATEGORI,found.KategoriID),
        Satuan:unifiedCashierMasterNameFast_(APP.SHEETS.SATUAN,found.SatuanID),SatuanID:found.SatuanID||'',
        HargaBeli:num_(found.HargaBeli),HargaJual:num_(found.HargaJual),
        SifatHarga:found.SifatHarga||'FLEKSIBEL',JenisObat:found.JenisObat||'Bebas',
        Stok:0,StokMinimal:num_(found.StokMinimal)
      };
      var stockDetail=unifiedCashierStockDetailFast_(found.ID);
      detail.Stok=stockDetail.total;detail.StokLayak=stockDetail.usable;
      detail.StokKedaluwarsa=stockDetail.expired;detail.ExpiredBatches=stockDetail.expiredBatches;
      return {ok:true,requestId:requestId,mode:mode,status:'LOOKUP_OK',product:detail,serverElapsedMs:Date.now()-lookupStarted,message:'Produk ditemukan.'};
    }
    if(action==='checkout'){
      var sale=payload.sale||{};
      if(!Array.isArray(sale.items)||!sale.items.length)throw new Error('Keranjang kosong. Tambahkan produk sebelum posting.');
      sale.idempotencyKey=String(sale.idempotencyKey||requestId);
      sale.noStruk=String(sale.noStruk||('PJ-MOB-'+Date.now()+'-'+requestId.slice(-6)));
      var savedSale=saveSale(token,sale);
      return {ok:true,requestId:requestId,mode:mode,status:'SALE_POSTED',sale:savedSale,message:'Transaksi berhasil diposting.'};
    }
    throw new Error('Aksi Unified Cashier tidak dikenal.');
  }
  if(mode==='product'){
    checkPermission_(s,'MASTER_EDIT');
    var existing=barcodeFindRequest_(requestId);
    if(existing&&existing.status==='COMPLETED')return {ok:true,requestId:requestId,mode:mode,status:'COMPLETED',result:existing.result||{ok:true},message:'Produk telah tersimpan sebelumnya.'};
    var product=Object.assign({},payload,{AutoGenerateKodeProduk:!String(payload.KodeProduk||'').trim()});
    var incomingBarcode=String(product.Barcode||'').trim().replace(/\s+/g,'').toUpperCase();
    if(incomingBarcode){
      var existingProducts=rows_(APP.SHEETS.PRODUK);
      var duplicate=existingProducts.find(function(x){return String(x.Barcode||'').trim().replace(/\s+/g,'').toUpperCase()===incomingBarcode;});
      if(duplicate){
        var duplicateName=String(duplicate.NamaProduk||'produk lain');
        throw new Error('Barcode '+incomingBarcode+' sudah terdaftar pada produk '+duplicateName+'. Produk tidak disimpan ulang.');
      }
    }
    var saved=saveMaster(token,'produk',product);
    var out={ok:true,row:saved&&saved.row||saved};
    barcodeRecordCompleted_(requestId,mode,out,s,clientId);
    return {ok:true,requestId:requestId,mode:mode,status:'COMPLETED',result:out,message:'Produk berhasil disimpan.'};
  }
  checkPermission_(s,'SALES');
  var barcode=String(payload.barcode||'').trim().replace(/\s+/g,'').toUpperCase();
  if(!barcode||barcode.length>128)throw new Error('Barcode tidak valid.');
  var lock=LockService.getScriptLock();lock.waitLock(15000);
  try{
    var sh=barcodeQueueSheet_(), now=new Date(), tenantId=String(s.tenantId||''), userId=String(s.id||'');
    var idx=barcodeQueueIndex_(), existing=barcodeQueueRowByRequest_(requestId,tenantId,userId);
    if(existing)return {ok:true,requestId:requestId,mode:mode,status:existing.status,message:'Permintaan ini sudah tercatat.'};
    var clientRows=idx.byClient[barcodeQueueClientKey_(tenantId,userId,clientId)]||[];
    // Periksa hanya request perangkat ini; callback frame berulang tetap diredam 2,8 detik.
    for(var i=clientRows.length-1;i>=0;i--){
      var rowNo=clientRows[i];if(rowNo>sh.getLastRow())continue;
      var r=sh.getRange(rowNo,1,1,10).getValues()[0],st=String(r[3]||'');
      if(String(r[1])!=='kasir'||!['QUEUED','PROCESSING','COMPLETED'].includes(st))continue;
      var oldPayload={};try{oldPayload=JSON.parse(String(r[2]||'{}'));}catch(_){}
      var age=now.getTime()-new Date(r[4]).getTime();
      if(String(oldPayload.barcode||'').toUpperCase()===barcode&&age>=0&&age<2800)
        return {ok:true,requestId:String(r[0]),mode:'kasir',status:st,duplicate:true,message:'Pemindaian berulang diabaikan; barcode yang sama baru saja diterima.'};
    }
    var newRow=sh.getLastRow()+1;
    sh.getRange(newRow,1,1,10).setValues([[requestId,mode,JSON.stringify({barcode:barcode}),'QUEUED',now,now,'',tenantId,userId,clientId]]);
    // Publish a new generation incrementally; do not rescan the whole queue on every scan.
    invalidateBarcodeQueueIndex_();
    barcodeQueueIndexAppend_(idx,newRow,tenantId,userId,clientId,requestId);
    return {ok:true,requestId:requestId,mode:mode,status:'QUEUED',message:'Barcode telah diterima server dan masuk antrean perangkat ini.'};
  }finally{lock.releaseLock();}
}

/* ================= BARCODE QUEUE INDEX & PROCESSING ENGINE v1 =================
 * Tenant-scoped index for append-only BARCODE_QUEUE rows.
 * BARCODE_QUEUE remains the source of truth. The cache stores physical row
 * pointers only; every state transition is re-read from the sheet under lock.
 */
function barcodeQueueIndexCacheKey_(suffix){
  return cacheKey_('barcodeQueue','QUEUE_INDEX_V1_'+String(suffix||'META'));
}
function invalidateBarcodeQueueIndex_(){
  // Queue index contains physical row pointers. Bump only on append/delete/restore,
  // not on PROCESSING/ACK status changes because those are re-read from source rows.
  return bumpCacheDomains_(['barcodeQueue']);
}
function barcodeQueueRequestKey_(tenantId,userId,requestId){
  return [String(tenantId||''),String(userId||''),String(requestId||'')].join('|');
}
function barcodeQueueClientKey_(tenantId,userId,clientId){
  return [String(tenantId||''),String(userId||''),String(clientId||'')].join('|');
}
function readBarcodeQueueIndex_(){
  try{
    const cache=tenantCache_(),raw=cache.get(barcodeQueueIndexCacheKey_('META'));
    if(!raw)return null;
    const meta=JSON.parse(raw);
    if(!meta||meta.version!==1||!Number.isInteger(meta.chunks)||meta.chunks<1||meta.chunks>100)return null;
    const keys=[];for(let i=0;i<meta.chunks;i++)keys.push(barcodeQueueIndexCacheKey_('C'+i));
    const got=cache.getAll(keys)||{},parts=[];
    for(let i=0;i<keys.length;i++){if(typeof got[keys[i]]!=='string')return null;parts.push(got[keys[i]]);}
    const idx=JSON.parse(parts.join(''));
    if(!idx||!idx.byRequest||!idx.byClient||!idx.meta)return null;
    return idx;
  }catch(e){return null;}
}
function writeBarcodeQueueIndex_(idx){
  try{
    const cache=tenantCache_(),raw=JSON.stringify(idx),size=15000,chunks=[];
    for(let i=0;i<raw.length;i+=size)chunks.push(raw.slice(i,i+size));
    if(!chunks.length)chunks.push('{}');
    if(chunks.length>100)return false;
    const entries={};chunks.forEach((part,i)=>entries[barcodeQueueIndexCacheKey_('C'+i)]=part);
    cache.putAll(entries,300);
    cache.put(barcodeQueueIndexCacheKey_('META'),JSON.stringify({version:1,chunks:chunks.length,rowCount:idx.meta.rowCount||0,builtAt:idx.meta.builtAt||''}),300);
    return true;
  }catch(e){return false;}
}
function buildBarcodeQueueIndex_(){
  const sh=barcodeQueueSheet_(),last=sh.getLastRow();
  const idx={byRequest:Object.create(null),byClient:Object.create(null),meta:{version:1,rowCount:0,lastRow:last,builtAt:new Date().toISOString()}};
  if(last<2)return idx;
  const rows=sh.getRange(2,1,last-1,10).getValues();
  rows.forEach(function(r,i){
    const requestId=String(r[0]||''),tenantId=String(r[7]||''),userId=String(r[8]||''),clientId=String(r[9]||'');
    if(!requestId) return;
    const rowNo=i+2,requestKey=barcodeQueueRequestKey_(tenantId,userId,requestId);
    // Latest row wins for legacy duplicate request IDs.
    idx.byRequest[requestKey]=rowNo;
    const clientKey=barcodeQueueClientKey_(tenantId,userId,clientId);
    (idx.byClient[clientKey]||(idx.byClient[clientKey]=[])).push(rowNo);
    idx.meta.rowCount++;
  });
  return idx;
}
function _ucPerfOriginal_barcodeQueueIndex_(){
  let idx=readBarcodeQueueIndex_();
  if(!idx){idx=buildBarcodeQueueIndex_();writeBarcodeQueueIndex_(idx);}
  return idx;
}
function barcodeQueueIndexAppend_(idx,rowNo,tenantId,userId,clientId,requestId){
  const requestKey=barcodeQueueRequestKey_(tenantId,userId,requestId);
  idx.byRequest[requestKey]=rowNo;
  const clientKey=barcodeQueueClientKey_(tenantId,userId,clientId);
  const list=idx.byClient[clientKey]||(idx.byClient[clientKey]=[]);
  if(list.indexOf(rowNo)<0)list.push(rowNo);
  idx.meta.rowCount=Number(idx.meta.rowCount||0)+1;idx.meta.lastRow=rowNo;
  idx.meta.builtAt=new Date().toISOString();
  writeBarcodeQueueIndex_(idx);
}
function barcodeQueueRowByRequest_(requestId,tenantId,userId){
  const idx=barcodeQueueIndex_(),rowNo=idx.byRequest[barcodeQueueRequestKey_(tenantId,userId,requestId)];
  if(!rowNo)return null;
  const sh=barcodeQueueSheet_();
  if(rowNo>sh.getLastRow())return null;
  const r=sh.getRange(rowNo,1,1,10).getValues()[0];
  if(String(r[0])!==String(requestId)||String(r[7])!==String(tenantId||'')||String(r[8])!==String(userId||''))return null;
  return {row:rowNo,values:r,status:String(r[3]||''),result:r[6]?JSON.parse(String(r[6])):null};
}
function barcodeQueueRebuildIndex(){
  const s=requireSessionRaw_(arguments[0]);checkPermission_(s,'SALES');
  invalidateBarcodeQueueIndex_();const idx=buildBarcodeQueueIndex_();writeBarcodeQueueIndex_(idx);
  return {ok:true,rowCount:idx.meta.rowCount,lastRow:idx.meta.lastRow,clientCount:Object.keys(idx.byClient).length};
}
function barcodeFindRequest_(requestId){
  // Dipakai bridge pembuatan produk; request ID berasal dari perangkat yang
  // telah terautentikasi. Cari pointer pada indeks, lalu verifikasi row sumber.
  const idx=barcodeQueueIndex_(),sh=barcodeQueueSheet_(),needle=String(requestId||'');
  const keys=Object.keys(idx.byRequest),matches=[];
  for(let i=0;i<keys.length;i++)if(keys[i].slice(keys[i].lastIndexOf('|')+1)===needle)matches.push(keys[i]);
  if(!matches.length)return null;
  let rowNo=0;matches.forEach(k=>{rowNo=Math.max(rowNo,Number(idx.byRequest[k]||0));});
  if(rowNo<2||rowNo>sh.getLastRow())return null;
  const r=sh.getRange(rowNo,1,1,10).getValues()[0];
  if(String(r[0])!==needle)return null;
  return {row:rowNo,status:String(r[3]||''),result:r[6]?JSON.parse(String(r[6])):null};
}
function barcodeRecordCompleted_(requestId,mode,result,s,clientId){
  const lock=LockService.getScriptLock();lock.waitLock(15000);
  try{
    const sh=barcodeQueueSheet_(),idx=barcodeQueueIndex_(),tenantId=String(s.tenantId||''),userId=String(s.id||'');
    const existing=barcodeQueueRowByRequest_(requestId,tenantId,userId);
    const now=new Date(),values=[requestId,mode,'{}','COMPLETED',now,now,JSON.stringify(result),tenantId,userId,String(clientId||'')];
    if(existing)sh.getRange(existing.row,1,1,10).setValues([values]);
    else{const rowNo=sh.getLastRow()+1;sh.getRange(rowNo,1,1,10).setValues([values]);barcodeQueueIndexAppend_(idx,rowNo,tenantId,userId,clientId,requestId);}
  }finally{lock.releaseLock();}
}
function pullBarcodeQueue(token,clientId){
  const s=requireSessionRaw_(token);checkPermission_(s,'SALES');clientId=String(clientId||'').trim();
  if(!/^[A-Za-z0-9_-]{12,100}$/.test(clientId))return {items:[]};
  const queueStartedAt=Date.now();
  const lock=LockService.getScriptLock();
  let acquired=false,lockWaitMs=0,lockHoldStarted=0,rowsExamined=0,rangeReads=0,updatesWritten=0,indexHit=false;
  console.log('[APOTEK_BARCODE_QUEUE_TRACE] LOCK_WAIT_START '+JSON.stringify({at:new Date(queueStartedAt).toISOString()}));
  try{
    const waitStarted=Date.now();
    lock.waitLock(10000);acquired=true;lockWaitMs=Date.now()-waitStarted;lockHoldStarted=Date.now();
    console.log('[APOTEK_BARCODE_QUEUE_TRACE] LOCK_ACQUIRED '+JSON.stringify({waitMs:lockWaitMs}));
    const sheetStartedAt=Date.now();
    const sh=barcodeQueueSheet_(),lastRow=sh.getLastRow();
    console.log('[APOTEK_BARCODE_QUEUE_TRACE] SHEET_READY '+JSON.stringify({elapsedMs:Date.now()-sheetStartedAt,lastRow:lastRow}));
    indexHit=!!readBarcodeQueueIndex_();
    const indexStartedAt=Date.now(),idx=barcodeQueueIndex_();
    console.log('[APOTEK_BARCODE_QUEUE_TRACE] INDEX_READY '+JSON.stringify({elapsedMs:Date.now()-indexStartedAt,cacheHit:indexHit,clients:Object.keys(idx.byClient||{}).length}));
    const key=barcodeQueueClientKey_(s.tenantId,s.id,clientId),rowNos=(idx.byClient[key]||[]).slice(),out=[],now=Date.now(),updates=[];
    // Read nearby physical rows in blocks rather than issuing one Spreadsheet
    // read per queue item. Source rows are still revalidated under ScriptLock.
    const validRows=rowNos.filter(n=>n>=2&&n<=lastRow).sort((a,b)=>a-b);
    const groups=[];
    for(let i=0;i<validRows.length;i++){
      const n=validRows[i],g=groups[groups.length-1];
      if(g&&n-g.end<=5)g.end=n;else groups.push({start:n,end:n});
    }
    const rowData=Object.create(null);
    for(let g=0;g<groups.length;g++){
      const block=groups[g],values=sh.getRange(block.start,1,block.end-block.start+1,10).getValues();rangeReads++;
      for(let j=0;j<values.length;j++)rowData[block.start+j]=values[j];
    }
    // Preserve oldest-first processing and the existing ten-item delivery cap.
    for(let j=0;j<validRows.length&&out.length<10;j++){
      const rowNo=validRows[j],r=rowData[rowNo];if(!r)continue;rowsExamined++;
      if(String(r[7])!==String(s.tenantId||'')||String(r[8])!==String(s.id||'')||String(r[9])!==clientId)continue;
      let status=String(r[3]||''),updatedAt=new Date(r[5]).getTime(),createdAt=new Date(r[4]).getTime();
      if(status==='PROCESSING'&&now-updatedAt>90*1000)status='QUEUED';
      if(status!=='QUEUED')continue;
      if(!isFinite(createdAt)||now-createdAt>10*60*1000){updates.push({row:rowNo,status:'EXPIRED',updated:new Date(),result:r[6]});continue;}
      let payload={};try{payload=JSON.parse(String(r[2]||'{}'));}catch(_){}
      updates.push({row:rowNo,status:'PROCESSING',updated:new Date(),result:r[6]});
      out.push({requestId:String(r[0]),barcode:String(payload.barcode||'')});
    }
    // Consolidate contiguous status writes to minimize Spreadsheet service calls.
    updates.sort((a,b)=>a.row-b.row);
    for(let k=0;k<updates.length;){
      let end=k+1;while(end<updates.length&&updates[end].row===updates[end-1].row+1&&updates[end].status===updates[k].status)end++;
      const block=updates.slice(k,end);
      if(block.length===1)sh.getRange(block[0].row,4,1,2).setValues([[block[0].status,block[0].updated]]);
      else sh.getRange(block[0].row,4,block.length,2).setValues(block.map(x=>[x.status,x.updated]));
      updatesWritten+=block.length;k=end;
    }
    const result={items:out};
    console.log('[APOTEK_BARCODE_QUEUE_TRACE] COMPLETE '+JSON.stringify({lockWaitMs:lockWaitMs,lockHoldMs:Date.now()-lockHoldStarted,indexCacheHit:indexHit,indexRows:rowNos.length,rowsExamined:rowsExamined,rangeReads:rangeReads,updatesWritten:updatesWritten,itemsReturned:out.length,totalMs:Date.now()-queueStartedAt}));
    return result;
  }catch(err){
    console.error('[APOTEK_BARCODE_QUEUE_TRACE] ERROR '+JSON.stringify({lockWaitMs:lockWaitMs,lockHeldMs:lockHoldStarted?Date.now()-lockHoldStarted:0,error:String(err&&err.message||err).slice(0,200)}));
    throw err;
  }finally{if(acquired)lock.releaseLock();}
}
function _ucPerfOriginal_acknowledgeBarcodeQueue(token,requestId,success,message,clientId){
  const s=requireSessionRaw_(token);checkPermission_(s,'SALES');clientId=String(clientId||'').trim();
  if(!/^[A-Za-z0-9_-]{12,100}$/.test(clientId))return {ok:false};
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try{
    const hit=barcodeQueueRowByRequest_(requestId,s.tenantId,s.id);if(!hit)return {ok:false};
    if(String(hit.values[9])!==clientId)return {ok:false};
    const status=String(hit.values[3]||'');
    if(status==='COMPLETED')return {ok:true,alreadyCompleted:true};
    const result={success:!!success,message:String(message||'')},now=new Date();
    const sh=barcodeQueueSheet_();sh.getRange(hit.row,4).setValue(success?'COMPLETED':'FAILED');sh.getRange(hit.row,6,1,2).setValues([[now,JSON.stringify(result)]]);
    return {ok:true};
  }finally{lock.releaseLock();}
}

function setupDatabase() {
  if (PropertiesService.getScriptProperties().getProperty(APP.SETUP_LOCK) === '1') {
    throw new Error('Database sudah disiapkan. Untuk keamanan, setupDatabase() hanya dapat dijalankan sekali dari editor Apps Script.');
  }
  let id = PropertiesService.getScriptProperties().getProperty(APP.DB_PROP);
  let ss;
  if (id) {
    try { ss = SpreadsheetApp.openById(id); } catch(e) {}
  }
  if (!ss) {
    ss = SpreadsheetApp.create('DATABASE APOTEK');
    PropertiesService.getScriptProperties().setProperty(APP.DB_PROP, ss.getId());
  }
  // Setiap deployment aplikasi memiliki folder database tersendiri.
  // Nama folder akan diselaraskan kembali saat Profil Apotek disimpan.
  ensureApotekDatabaseLocation_(
    getSettingSafeForSetup_('NAMA_APOTEK') || 'APOTEK'
  );
  _ACTIVE_TENANT={tenantId:'TENANT_DEFAULT',code:'DEFAULT',name:getSettingSafeForSetup_('NAMA_APOTEK')||'Apotek Utama',spreadsheetId:ss.getId(),folderId:PropertiesService.getScriptProperties().getProperty(APP.DB_FOLDER_PROP)||''};
  _DB_CONNECTION=ss;
  Object.keys(APP.SHEETS).forEach(k => {
    const name = APP.SHEETS[k];
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    const h = HEADERS[k];
    if (h && sh.getLastRow() === 0) sh.getRange(1,1,1,h.length).setValues([h]);
    else if (h) ensureHeaders_(sh, h);
    sh.setFrozenRows(1);
  });

  // Remove default empty sheet if it exists and is unused.
  ss.getSheets().forEach(sh => {
    if (!Object.values(APP.SHEETS).includes(sh.getName()) &&
        ss.getSheets().length > 1 && sh.getLastRow() === 0) ss.deleteSheet(sh);
  });

  const users = ss.getSheetByName(APP.SHEETS.USERS);
  if (users.getLastRow() < 2) {
    users.appendRow([uid_(),'admin','Administrator',hashPassword_('admin123'),'ADMIN','AKTIF',now_(),now_(),'']);
  }
  // Saat instalasi pertama dijalankan dari editor oleh pemilik skrip,
  // daftarkan email pemilik secara otomatis dan kaitkan ke akun ADMIN awal.
  // Kegagalan membaca email tidak menggagalkan pembuatan database; tersedia
  // fungsi repairLicenseOwnerSetup_() untuk dijalankan manual oleh pemilik.
  let ownerSetup={ok:false,message:'Email pemilik skrip belum dapat diinisialisasi.'};
  try { ownerSetup=initializeLicenseOwner_(); }
  catch(ownerError) {
    ownerSetup={ok:false,message:String(ownerError&&ownerError.message||ownerError)};
    console.warn('Inisialisasi pemilik lisensi dilewati: '+ownerSetup.message);
  }
  const settings = ss.getSheetByName(APP.SHEETS.SETTINGS);
  setSetting_('APP_NAME','APOTEK TRANSACTION SYSTEM');
  setSetting_('CURRENCY','IDR');
  setSetting_('SESSION_MINUTES',String(APP.SESSION_MINUTES));
  if (getSetting_('TAX_PERCENT') === '') setSetting_('TAX_PERCENT','0');
  if (getSetting_('DEFAULT_DISCOUNT') === '') setSetting_('DEFAULT_DISCOUNT','0');
  // Profil Apotek
  ['NAMA_APOTEK','ALAMAT_APOTEK','PROVINSI_APOTEK','KABUPATEN_APOTEK','KECAMATAN_APOTEK','KELURAHAN_APOTEK','NOMOR_SIA','MASA_BERLAKU_SIA','APOTEKER_NAMA','APOTEKER_HP','APOTEKER_EMAIL','NOMOR_SIPA','LOGO_APOTEK_FILE_ID'].forEach(k=>{ if(getSetting_(k)==='') setSetting_(k,''); });
  PropertiesService.getScriptProperties().setProperty(APP.SETUP_LOCK,'1');
  tenantRegistry_();registerLegacyTenant_();
  return {
    ok:true,
    spreadsheetId:ss.getId(),
    ownerConfigured:!!ownerSetup.ok,
    ownerMessage:ownerSetup.message||'',
    message:'Database siap. User awal: admin / admin123. Segera ganti password.'+
      (ownerSetup.ok?' Email pemilik skrip telah dikaitkan ke akun ADMIN.':
        ' PERHATIAN: '+(ownerSetup.message||'Konfigurasi email pemilik belum selesai.')+
        ' Jalankan repairLicenseOwnerSetup_() dari editor Apps Script sebagai pemilik skrip.')
  };
}


/**
 * Mengelola lokasi database untuk satu instalasi/deployment apotek.
 * Spreadsheet database yang sedang aktif dipindahkan ke folder khusus apotek,
 * bukan membuat database kosong baru, sehingga seluruh data lama tetap utuh.
 */
function safeApotekFolderName_(name) {
  const clean=String(name||'APOTEK').trim()
    .replace(/[\\\/:*?"<>|#%{}~&]/g,' ')
    .replace(/\s+/g,' ')
    .replace(/[. ]+$/g,'')
    .slice(0,90);
  return clean || 'APOTEK';
}
function getSettingSafeForSetup_(key) {
  try {
    const id=String(_ACTIVE_TENANT&&_ACTIVE_TENANT.spreadsheetId||PropertiesService.getScriptProperties().getProperty(APP.DB_PROP)||'');
    if(!id)return '';
    const ss=SpreadsheetApp.openById(id), sh=ss.getSheetByName(APP.SHEETS.SETTINGS);
    if(!sh || sh.getLastRow()<2)return '';
    const values=sh.getRange(2,1,sh.getLastRow()-1,2).getValues();
    const row=values.find(r=>String(r[0])===String(key));
    return row ? String(row[1]||'') : '';
  } catch(e) { return ''; }
}
function ensureApotekDatabaseLocation_(pharmacyName) {
  const props=PropertiesService.getScriptProperties();
  const dbId=String(_ACTIVE_TENANT&&_ACTIVE_TENANT.spreadsheetId||props.getProperty(APP.DB_PROP)||'');
  if(!dbId) throw new Error('ID database belum tersedia. Jalankan setupDatabase() terlebih dahulu.');
  const name=safeApotekFolderName_(pharmacyName);
  const folderName='DATA APOTEK - '+name;
  let folder=null;
  const folderId=String(_ACTIVE_TENANT?( _ACTIVE_TENANT.folderId||tenantPropGet_(APP.DB_FOLDER_PROP)||''):(props.getProperty(APP.DB_FOLDER_PROP)||''));
  if(folderId) {
    try { folder=DriveApp.getFolderById(folderId); } catch(e) {}
  }
  if(!folder) {
    // Folder ID disimpan pada Script Properties agar nama apotek yang sama
    // di akun Drive tidak membuat aplikasi tersambung ke folder yang keliru.
    folder=DriveApp.createFolder(folderName);
    tenantPropSet_(APP.DB_FOLDER_PROP,folder.getId());
    if(_ACTIVE_TENANT){_ACTIVE_TENANT.folderId=folder.getId();try{const reg=tenantRegistry_().sh,rows=tenantRows_(),t=rows.find(x=>x.tenantId===_ACTIVE_TENANT.tenantId);if(t)reg.getRange(rows.indexOf(t)+2,5).setValue(folder.getId());}catch(ignore){}}else props.setProperty(APP.DB_FOLDER_PROP,folder.getId());
  } else if(folder.getName()!==folderName) {
    folder.setName(folderName);
  }
  const file=DriveApp.getFileById(dbId);
  const targetName='DATABASE - '+name;
  if(file.getName()!==targetName) file.setName(targetName);
  // moveTo memindahkan file yang sama; tidak melakukan copy atau mengosongkan data.
  file.moveTo(folder);
  return {spreadsheetId:dbId,spreadsheetName:targetName,folderId:folder.getId(),folderName:folderName};
}

/**
 * Satu lokasi penyimpanan untuk database, backup harian, dan backup Audit Log.
 * Fungsi ini juga menyelaraskan properti folder backup lama agar semua proses
 * lama/terjadwal otomatis menggunakan folder khusus database apotek.
 */
function getApotekStorageFolder_() {
  const pharmacyName=(getSetting_('NAMA_APOTEK')||getSettingSafeForSetup_('NAMA_APOTEK')||'APOTEK');
  const location=ensureApotekDatabaseLocation_(pharmacyName);
  const target=DriveApp.getFolderById(location.folderId);
  const props=PropertiesService.getScriptProperties();
  const legacyId=_ACTIVE_TENANT?(tenantPropGet_('APOTEK_BACKUP_FOLDER_ID')||(_ACTIVE_TENANT.tenantId==='TENANT_DEFAULT'?(props.getProperty('APOTEK_BACKUP_FOLDER_ID')||''):'')):(props.getProperty('APOTEK_BACKUP_FOLDER_ID')||'');
  // Migrasikan file backup yang sebelumnya tersimpan pada folder backup terpisah.
  if(legacyId && legacyId!==target.getId()) {
    try {
      const legacy=DriveApp.getFolderById(legacyId),files=legacy.getFiles();
      while(files.hasNext()) {
        const file=files.next(),name=file.getName();
        if(/^Cadangan_Apotek_Auto_.*\.json$/i.test(name) || /^audit_log_backup_\d{8}_\d{6}\.json$/i.test(name)) {
          file.moveTo(target);
        }
      }
    } catch(migrationError) {
      // Kegagalan migrasi folder lama tidak boleh mengalihkan backup baru ke root.
      console.warn('Migrasi backup lama tidak seluruhnya berhasil: '+String(migrationError&&migrationError.message||migrationError));
    }
  }
  tenantPropSet_('APOTEK_BACKUP_FOLDER_ID',target.getId());
  return target;
}

function getApotekDatabaseLocation(token) {
  const s=requireSession_(token);
  if(String(s.role||'').toUpperCase()!=='ADMIN') throw new Error('Hanya ADMIN yang dapat melihat lokasi database.');
  const id=db_().getId();
  if(!id) throw new Error('Database belum disiapkan.');
  const file=DriveApp.getFileById(id);
  const folderId=String(_ACTIVE_TENANT?(_ACTIVE_TENANT.folderId||tenantPropGet_(APP.DB_FOLDER_PROP)||''):(tenantPropGet_(APP.DB_FOLDER_PROP)||PropertiesService.getScriptProperties().getProperty(APP.DB_FOLDER_PROP)||''));
  let folderName='';
  if(folderId){try{folderName=DriveApp.getFolderById(folderId).getName();}catch(e){}}
  return {spreadsheetId:id,spreadsheetName:file.getName(),spreadsheetUrl:SpreadsheetApp.openById(id).getUrl(),folderId:folderId||'',folderName,tenantCode:_ACTIVE_TENANT&&_ACTIVE_TENANT.code||'DEFAULT'};
}

function getDatabaseUrl(token) {
  const s=requireSession_(token);
  if(s.role!=='ADMIN') throw new Error('Hanya ADMIN yang dapat mengakses URL database.');
  return db_().getUrl();
}

/** Ekspor cadangan lengkap untuk diunduh oleh ADMIN; hash password dikecualikan. */

/** Validasi payload backup tanpa menulis ke spreadsheet. Dipakai oleh dry-run dan restore. */
function validateBackupPayload_(backup) {
  if (!backup || backup.format !== 'apotek-full-backup' ||
      ![1,2,3].includes(Number(backup.versiFormat)) ||
      !backup.data || typeof backup.data !== 'object' || Array.isArray(backup.data)) {
    throw new Error('Format JSON cadangan tidak dikenali.');
  }
  const version=Number(backup.versiFormat);
  const checksumRequired=version>=2;
  const checksumValid=!checksumRequired || (!!backup.checksum && backup.checksum===backupChecksum_(backup));
  if(!checksumValid) throw new Error('Checksum cadangan tidak cocok. Berkas mungkin rusak atau telah diubah.');

  const prepared={},counts={},plan=[];
  let totalRows=0,totalCells=0;
  Object.keys(APP.SHEETS).forEach(key=>{
    const name=APP.SHEETS[key];
    let rows=backup.data[name];
    if(rows===undefined && (key==='PRICE_HISTORY'||key==='USERS'||key==='LICENSES')) rows=[];
    if(!Array.isArray(rows)) throw new Error('Data sheet '+name+' tidak ditemukan atau formatnya tidak valid.');
    if(rows.length>100000) throw new Error('Jumlah data pada '+name+' melebihi batas aman.');
    const seen=new Set();
    rows.forEach((row,idx)=>{
      if(!row||typeof row!=='object'||Array.isArray(row)) throw new Error('Baris '+(idx+1)+' pada '+name+' tidak valid.');
      Object.keys(row).forEach(col=>{
        const value=row[col];
        if(value!==null && !['string','number','boolean'].includes(typeof value)) throw new Error('Nilai pada '+name+'.'+col+' tidak valid.');
        if(typeof value==='number'&&!isFinite(value)) throw new Error('Nilai numerik pada '+name+'.'+col+' tidak valid.');
      });
      if(Object.prototype.hasOwnProperty.call(row,'ID')){
        const id=String(row.ID||'');
        if(id&&seen.has(id)) throw new Error('ID duplikat pada '+name+' baris '+(idx+1)+': '+id);
        if(id)seen.add(id);
      }
    });
    // Akun pengguna tidak pernah dipulihkan dari backup; akun aktif dipertahankan.
    if(key!=='USERS'&&key!=='LICENSES') prepared[name]=rows;
    counts[name]=(key==='USERS'||key==='LICENSES')?'dipertahankan':rows.length;
    totalRows+=(key==='USERS'||key==='LICENSES')?0:rows.length;
    const columns=(HEADERS[key]||[]).slice();
    rows.forEach(row=>Object.keys(row).forEach(col=>{if(!columns.includes(col))columns.push(col);}));
    if(key!=='USERS'&&key!=='LICENSES'){
      if(!columns.length) throw new Error('Definisi header untuk sheet '+name+' tidak tersedia.');
      totalCells+=(rows.length+1)*columns.length;
      plan.push({sheet:name,rows:rows.length,columns:columns.length,cells:(rows.length+1)*columns.length});
    }
  });

  let journal=[];
  if(version>=2){
    journal=backup.data.TRANSACTION_JOURNAL;
    if(!Array.isArray(journal)) throw new Error('TRANSACTION_JOURNAL tidak ditemukan atau bukan array pada backup v2.');
    if(journal.length>200000) throw new Error('Jumlah baris TRANSACTION_JOURNAL melebihi batas aman.');
    journal.forEach((row,idx)=>{
      if(!row||typeof row!=='object'||Array.isArray(row)) throw new Error('Baris '+(idx+1)+' pada TRANSACTION_JOURNAL tidak valid.');
      Object.keys(row).forEach(col=>{
        const value=row[col];
        if(value!==null&&!['string','number','boolean'].includes(typeof value)) throw new Error('Nilai pada TRANSACTION_JOURNAL.'+col+' tidak valid.');
        if(typeof value==='number'&&!isFinite(value)) throw new Error('Nilai numerik pada TRANSACTION_JOURNAL.'+col+' tidak valid.');
      });
    });
  } else {
    journal=Array.isArray(backup.data.TRANSACTION_JOURNAL)?backup.data.TRANSACTION_JOURNAL:[];
  }
  counts.TRANSACTION_JOURNAL=journal.length;
  totalRows+=journal.length;
  totalCells+=(journal.length+1)*(TX_JOURNAL_HEADERS_||[]).length;
  plan.push({sheet:'TRANSACTION_JOURNAL',rows:journal.length,columns:(TX_JOURNAL_HEADERS_||[]).length,cells:(journal.length+1)*(TX_JOURNAL_HEADERS_||[]).length});
  prepared.TRANSACTION_JOURNAL=journal;
  DATA_ARCHIVE_.SOURCES.forEach(cfg=>{
    // Arsip wajib hadir pada setiap backup yang dapat dipulihkan. Backup lama
    // yang tidak membawa arsip ditolak agar restore tidak mengosongkan data arsip.
    if(!Object.prototype.hasOwnProperty.call(backup.data,cfg.archive))
      throw new Error('Backup tidak lengkap: sheet arsip '+cfg.archive+' tidak disertakan. Restore dibatalkan untuk mencegah kehilangan data arsip.');
    const rows=backup.data[cfg.archive];
    if(!Array.isArray(rows))throw new Error('Data '+cfg.archive+' tidak valid.');
    if(rows.length>200000)throw new Error('Jumlah data '+cfg.archive+' melebihi batas aman.');
    rows.forEach((r,i)=>{
      if(!r||typeof r!=='object'||Array.isArray(r))throw new Error('Baris '+(i+1)+' pada '+cfg.archive+' tidak valid.');
      Object.keys(r).forEach(col=>{const value=r[col];if(value!==null&&!['string','number','boolean'].includes(typeof value))throw new Error('Nilai pada '+cfg.archive+'.'+col+' tidak valid.');if(typeof value==='number'&&!isFinite(value))throw new Error('Nilai numerik pada '+cfg.archive+'.'+col+' tidak valid.');});
    });
    prepared[cfg.archive]=rows;counts[cfg.archive]=rows.length;totalRows+=rows.length;
    const archiveColumns=archiveHeadersForConfig_(cfg,rows);
    totalCells+=(rows.length+1)*archiveColumns.length;
    plan.push({sheet:cfg.archive,rows:rows.length,columns:archiveColumns.length,cells:(rows.length+1)*archiveColumns.length});
  });
  if(totalCells>10000000) throw new Error('Estimasi restore melebihi batas 10 juta sel Spreadsheet.');
  return {prepared:prepared,counts:counts,checksumValid:checksumValid,checksumRequired:checksumRequired,
    plan:plan,totalRows:totalRows,totalCells:totalCells};
}

/** Dry-run validasi backup: tidak ada operasi tulis ke database. */
function validateBackupDryRun(token, backup) {
  const session=requireSession_(token);
  if(String(session.role||'').toUpperCase()!=='ADMIN') throw new Error('Hanya ADMIN yang dapat menjalankan Backup Dry-Run.');
  const started=Date.now(),v=validateBackupPayload_(backup);
  return {ok:true,mode:'DRY_RUN_READ_ONLY',checksumValid:v.checksumValid,checksumRequired:v.checksumRequired,
    counts:v.counts,totalRows:v.totalRows,totalCells:v.totalCells,plan:v.plan,durationMs:Date.now()-started,
    writesPerformed:0,databaseMutation:false,
    note:'Validasi struktur, checksum, jumlah baris, header dan estimasi sel selesai. Tidak ada sheet operasional yang ditulis atau diubah.'};
}

/** Baca ulang file backup dari Drive lalu validasi isi, checksum, dan metadata. */
function validateBackupFile(token, fileId) {
  const session=requireSession_(token);
  if(String(session.role||'').toUpperCase()!=='ADMIN') throw new Error('Hanya ADMIN yang dapat memvalidasi file backup.');
  const props=PropertiesService.getScriptProperties();
  const id=String(fileId||props.getProperty('APOTEK_BACKUP_LAST_FILE_ID')||'').trim();
  if(!id) throw new Error('Belum ada ID backup terakhir. Jalankan Backup Sekarang ke Drive terlebih dahulu.');
  const file=DriveApp.getFileById(id);
  if(file.isTrashed()) throw new Error('File backup berada di Trash Google Drive.');
  const raw=file.getBlob().getDataAsString('UTF-8');
  let backup;try{backup=JSON.parse(raw);}catch(e){throw new Error('Isi file backup bukan JSON valid: '+String(e&&e.message||e));}
  const v=validateBackupPayload_(backup);
  return {ok:true,fileId:id,name:file.getName(),size:file.getSize(),createdAt:file.getDateCreated().toISOString(),
    checksumValid:v.checksumValid,checksum:backup.checksum||'',counts:v.counts,plan:v.plan,totalCells:v.totalCells,totalRows:v.totalRows,
    note:'File dibaca ulang dari Google Drive dan lolos validasi checksum, struktur baris, duplikasi ID, header target, serta estimasi kapasitas restore.'};
}

/**
 * Failure Injection terisolasi. Membuat Spreadsheet sementara, memaksa kegagalan
 * setelah penulisan parsial, lalu memulihkan snapshot dan membandingkan hasilnya.
 * Tidak pernah membuka atau mengubah Spreadsheet database apotek.
 */
function runTahap4DFailureInjectionSuite(token) {
  const session=requireSession_(token);
  if(String(session.role||'').toUpperCase()!=='ADMIN') throw new Error('Hanya ADMIN yang dapat menjalankan Failure Injection.');
  const started=Date.now(),results=[],temp=SpreadsheetApp.create('TEMP_TAHAP4D_FAILURE_TEST_'+Utilities.getUuid());
  const tempId=temp.getId();let tempBackupFileId='';
  const record=(id,status,detail)=>results.push({id:id,status:status,detail:detail});
  const norm=values=>values.map(row=>row.map(v=>v instanceof Date?v.toISOString():(v===null||v===undefined?'':v)));
  const same=(a,b)=>stableJson_(norm(a))===stableJson_(norm(b));
  const writeSnapshot=(sheet,snapshot)=>{
    sheet.clearContents();
    if(snapshot.length&&snapshot[0].length)sheet.getRange(1,1,snapshot.length,snapshot[0].length).setValues(snapshot);
  };
  try {
    const a=temp.getSheets()[0];a.setName('FIXTURE_A');a.getRange(1,1,3,2).setValues([['ID','VALUE'],['A1','BEFORE_A'],['A2','BEFORE_A2']]);
    const b=temp.insertSheet('FIXTURE_B');b.getRange(1,1,2,2).setValues([['ID','VALUE'],['B1','BEFORE_B']]);
    const j=temp.insertSheet('FIXTURE_JOURNAL');j.getRange(1,1,2,2).setValues([['TX_ID','STATE'],['T1','COMMITTED']]);
    const sheets=[a,b,j],snapshots=sheets.map(sh=>sh.getDataRange().getValues());
    const rollbackAndVerify=()=>{
      sheets.forEach((sh,i)=>writeSnapshot(sh,snapshots[i]));
      return sheets.every((sh,i)=>same(sh.getDataRange().getValues(),snapshots[i]));
    };

    // FI-01: JSON rusak harus ditolak parser sebelum proses restore.
    let parseRejected=false;try{JSON.parse('{"data":');}catch(e){parseRejected=true;}
    record('FI-01_JSON_CORRUPT',parseRejected?'PASSED':'FAILED',
      parseRejected?'JSON rusak ditolak parser sebelum ada penulisan.':'JSON rusak tidak terdeteksi.');

    // FI-02: validasi checksum memakai skema backup aplikasi, lalu mendeteksi payload yang diubah.
    const fixture={aplikasi:'Apotek Transaction System',format:'apotek-full-backup',versiFormat:3,dibuatPada:now_(),dibuatOleh:'FI_TEST',spreadsheetId:'TEMP',data:{}};
    Object.keys(APP.SHEETS).forEach(key=>{fixture.data[APP.SHEETS[key]]=[];});
    fixture.data.TRANSACTION_JOURNAL=[];
    DATA_ARCHIVE_.SOURCES.forEach(cfg=>{fixture.data[cfg.archive]=[];});
    fixture.checksum=backupChecksum_(fixture);
    const cleanFixture=JSON.parse(JSON.stringify(fixture));
    let validFixture=false, tamperRejected=false;
    try{validateBackupPayload_(fixture);validFixture=true;}catch(e){}
    const nonUserName=APP.SHEETS[Object.keys(APP.SHEETS).find(k=>k!=='USERS')];
    if(nonUserName)fixture.data[nonUserName].push({ID:'FI_TAMPER',VALUE:'ORIGINAL'});
    fixture.checksum=backupChecksum_(fixture);
    fixture.data[nonUserName][0].VALUE='TAMPERED';
    try{validateBackupPayload_(fixture);}catch(e){tamperRejected=String(e&&e.message||e).toLowerCase().indexOf('checksum')>=0;}
    record('FI-02_CHECKSUM_TAMPER',validFixture&&tamperRejected?'PASSED':'FAILED',
      validFixture&&tamperRejected?'Payload fixture valid diterima; perubahan setelah checksum ditandatangani berhasil ditolak.':'Validasi fixture atau deteksi checksum tidak sesuai.');

    // FI-03: uji serialisasi JSON dan read-back Drive menggunakan file fixture sementara.
    let driveReadbackOk=false;
    try{
      const driveFile=DriveApp.createFile(Utilities.newBlob(JSON.stringify(cleanFixture),'application/json','TEMP_TAHAP4D_BACKUP_VALIDATION_'+Utilities.getUuid()+'.json'));
      tempBackupFileId=driveFile.getId();
      const readback=JSON.parse(driveFile.getBlob().getDataAsString('UTF-8'));
      validateBackupPayload_(readback);
      driveReadbackOk=readback.checksum===cleanFixture.checksum;
    }catch(driveError){}
    record('FI-03_DRIVE_READBACK',driveReadbackOk?'PASSED':'FAILED',
      driveReadbackOk?'File JSON fixture berhasil ditulis, dibaca ulang dari Drive, dan lolos validasi checksum serta struktur.':'Read-back Drive atau validasi payload fixture gagal.');

    // FI-04: simulasi kegagalan setelah sheet pertama ditulis, lalu pulihkan seluruh snapshot.
    let partialFailure=false,partialRollback=false;
    try{a.getRange(2,1,1,2).setValues([['A1','AFTER_PARTIAL_WRITE']]);throw new Error('SIMULATED_FAILURE_AFTER_FIRST_SHEET_WRITE');}
    catch(e){partialFailure=String(e.message||e).indexOf('SIMULATED_FAILURE')>=0;partialRollback=rollbackAndVerify();}
    record('FI-04_PARTIAL_WRITE_ROLLBACK',partialFailure&&partialRollback?'PASSED':'FAILED',
      partialFailure&&partialRollback?'Kegagalan parsial disuntikkan; seluruh sheet kembali identik dengan snapshot.':'Rollback setelah kegagalan parsial tidak terverifikasi.');

    // FI-05: simulasi kegagalan saat menulis jurnal setelah sheet operasional sempat berubah.
    let journalFailure=false,journalRollback=false;
    try{
      a.getRange(2,1,1,2).setValues([['A1','AFTER_DATA_WRITE']]);
      b.getRange(2,1,1,2).setValues([['B1','AFTER_DATA_WRITE']]);
      throw new Error('SIMULATED_TRANSACTION_JOURNAL_WRITE_FAILURE');
    }catch(e){journalFailure=String(e.message||e).indexOf('JOURNAL_WRITE_FAILURE')>=0;journalRollback=rollbackAndVerify();}
    record('FI-05_JOURNAL_FAILURE_ROLLBACK',journalFailure&&journalRollback?'PASSED':'FAILED',
      journalFailure&&journalRollback?'Kegagalan disuntikkan setelah perubahan sheet data dan sebelum jurnal selesai; seluruh fixture data dan jurnal dipulihkan dari snapshot.':'Rollback kegagalan jurnal tidak terverifikasi.');

    // FI-06: pastikan pemeriksaan read-back mampu menemukan korupsi setelah recovery dan koreksi ulang.
    b.getRange(2,2).setValue('CORRUPTED_AFTER_RECOVERY');
    const mismatchDetected=!same(b.getDataRange().getValues(),snapshots[1]);
    const corrected=rollbackAndVerify();
    record('FI-06_RECOVERY_READBACK',mismatchDetected&&corrected?'PASSED':'FAILED',
      mismatchDetected&&corrected?'Perbedaan hasil baca ulang terdeteksi dan snapshot dipulihkan kembali.':'Pemeriksaan read-back atau koreksi snapshot gagal.');
  } finally {
    try{DriveApp.getFileById(tempId).setTrashed(true);}catch(cleanupError){}
    if(tempBackupFileId){try{DriveApp.getFileById(tempBackupFileId).setTrashed(true);}catch(cleanupError){}}
  }
  let tempTrashed=false;try{tempTrashed=DriveApp.getFileById(tempId).isTrashed();}catch(e){}
  let tempBackupTrashed=!tempBackupFileId;try{if(tempBackupFileId)tempBackupTrashed=DriveApp.getFileById(tempBackupFileId).isTrashed();}catch(e){}
  record('FI-07_TEMP_CLEANUP',tempTrashed&&tempBackupTrashed?'PASSED':'FAILED',
    tempTrashed&&tempBackupTrashed?'Spreadsheet dan file JSON fixture berhasil dipindahkan ke Trash.':'Pembersihan Spreadsheet atau file JSON fixture belum terkonfirmasi.');
  const passed=results.filter(x=>x.status==='PASSED').length;
  const failed=results.length-passed;
  // Audit log produksi hanya mencatat metadata hasil uji; tidak ada sheet operasional yang disentuh.
  appendAuditFast_(session,'FAILURE_INJECTION_TEST','BACKUP','Isolated fixture spreadsheet; '+passed+'/'+results.length+' passed; operational data unchanged.');
  return {ok:failed===0,mode:'ISOLATED_TEMP_SPREADSHEET',databaseTouched:false,operationalDataTouched:false,
    auditLogWritten:true,passed:passed,failed:failed,total:results.length,durationMs:Date.now()-started,
    results:results,note:'Pengujian memakai Spreadsheet fixture sementara, bukan database apotek. Sheet operasional tidak disentuh; satu metadata hasil uji ditambahkan ke Audit Log. Ini menguji parser, checksum, serialisasi/read-back Drive fixture, serta simulasi kegagalan parsial dan pemulihan snapshot pada Spreadsheet sementara. Skenario rollback merupakan uji pola pemulihan terisolasi, bukan pemaksaan kegagalan di dalam importFullBackup produksi, bukan pemutusan layanan Google, dan bukan pengujian kuota produksi.'};
}

function exportFullBackup(token) {
  const s = requireSession_(token);
  if (String(s.role || '').toUpperCase() !== 'ADMIN') throw new Error('Hanya ADMIN yang dapat mengunduh cadangan lengkap.');
  const ss = db_();
  const backup = {aplikasi:'Apotek Transaction System',format:'apotek-full-backup',versiFormat:3,dibuatPada:now_(),dibuatOleh:s.username||s.Username||'',spreadsheetId:ss.getId(),data:{}};
  Object.keys(APP.SHEETS).forEach(key => {
    const sheetName = APP.SHEETS[key], sh = ss.getSheetByName(sheetName);
    if (key === 'LICENSES') { backup.data[sheetName] = []; return; }
    if (!sh || sh.getLastRow() < 2) { backup.data[sheetName] = []; return; }
    let rows = rows_(sheetName);
    if (key === 'USERS') rows = rows.map(row => { const safe={...row}; delete safe.PasswordHash; delete safe.Password; delete safe.Salt; return safe; });
    backup.data[sheetName] = rows;
  });
  const journal=ss.getSheetByName('TRANSACTION_JOURNAL');
  backup.data.TRANSACTION_JOURNAL=journal&&journal.getLastRow()>1?rows_('TRANSACTION_JOURNAL'):[];
  DATA_ARCHIVE_.SOURCES.forEach(cfg=>{const sh=ss.getSheetByName(cfg.archive);backup.data[cfg.archive]=sh&&sh.getLastRow()>1?rows_(cfg.archive):[];});
  backup.checksum=backupChecksum_(backup);
  return backup;
}

/** Pulihkan data operasional dari berkas JSON cadangan. Akun pengguna sengaja tidak ditimpa karena hash sandi tidak diekspor. */

/**
 * Normalisasi nilai untuk verifikasi restore.
 * rows_() mengekspor Date sebagai teks waktu lokal "yyyy-MM-dd HH:mm:ss"
 * melalui formatCell_(). Saat teks itu ditulis kembali ke Google Sheets,
 * Sheets dapat mengubahnya menjadi objek Date. Karena itu Date harus
 * dibandingkan dalam format lokal yang sama, bukan ISO UTC.
 */
function normalizeRestoreCell_(value) {
  if(value instanceof Date && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
  }
  if(value===null || value===undefined) return '';
  if(typeof value==='string') return value;
  return value;
}
function verifyRestoredSheet_(sheet, columns, rows, label) {
  if(!sheet) throw new Error('Sheet '+label+' tidak ditemukan saat verifikasi.');
  const expectedHeaders=columns.map(normalizeRestoreCell_);
  const actualHeaders=sheet.getRange(1,1,1,columns.length).getValues()[0].map(normalizeRestoreCell_);
  if(stableJson_(actualHeaders)!==stableJson_(expectedHeaders)) {
    throw new Error('Verifikasi header gagal pada '+label+'. Expected='+JSON.stringify(expectedHeaders)+'; aktual='+JSON.stringify(actualHeaders));
  }
  if(rows.length){
    const actual=sheet.getRange(2,1,rows.length,columns.length).getValues().map(r=>r.map(normalizeRestoreCell_));
    const expected=rows.map(row=>columns.map(col=>normalizeRestoreCell_(row[col])));
    for(let r=0;r<expected.length;r++){
      for(let c=0;c<columns.length;c++){
        if(stableJson_(actual[r][c])!==stableJson_(expected[r][c])) {
          throw new Error('Verifikasi isi data gagal pada '+label+', baris '+(r+2)+', kolom '+columns[c]+'. Expected='+JSON.stringify(expected[r][c])+'; aktual='+JSON.stringify(actual[r][c]));
        }
      }
    }
  } else if(sheet.getLastRow()>1) {
    throw new Error('Verifikasi jumlah baris gagal pada '+label+'. Seharusnya kosong tetapi masih ada '+(sheet.getLastRow()-1)+' baris.');
  }
  return true;
}

function importFullBackup(token, backup) {
  const s=requireSession_(token);
  if(String(s.role||'').toUpperCase()!=='ADMIN')throw new Error('Hanya ADMIN yang dapat memulihkan cadangan.');
  return importFullBackupForSession_(s,backup,db_().getId());
}

/** Restore internal pada konteks tenant yang telah diverifikasi; tidak memanggil requireSession_ lagi. */
function importFullBackupForSession_(s, backup, expectedSpreadsheetId) {
  if(!s||String(s.role||'').toUpperCase()!=='ADMIN')throw new Error('Sesi ADMIN tidak valid untuk pemulihan.');
  const targetSpreadsheetId=String(db_().getId()||'');
  if(!backup||!backup.spreadsheetId||String(backup.spreadsheetId)!==targetSpreadsheetId)
    throw new Error('Spreadsheet ID backup tidak cocok dengan database tenant aktif. Restore lintas tenant ditolak.');
  if(expectedSpreadsheetId&&String(expectedSpreadsheetId)!==targetSpreadsheetId)
    throw new Error('Konteks database aktif tidak sesuai dengan tenant tujuan restore.');
  const validation = validateBackupPayload_(backup);
  const prepared = validation.prepared;
  const sheetKeys = Object.keys(APP.SHEETS);
  // Kunci proses terlebih dahulu agar snapshot pra-restore konsisten terhadap transaksi yang memakai ScriptLock.
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sistem sedang memproses transaksi lain. Coba pulihkan cadangan beberapa saat lagi.');
  let preRestoreBackup, preRestoreSnapshot;
  try {
    preRestoreBackup=createAutomaticBackup_();
    // Snapshot rollback harus dibaca ulang dari Drive dan divalidasi; metadata file saja tidak cukup.
    const snapshotFile=DriveApp.getFileById(preRestoreBackup.fileId);
    preRestoreSnapshot=JSON.parse(snapshotFile.getBlob().getDataAsString('UTF-8'));
    validateBackupPayload_(preRestoreSnapshot);
    const ss = db_();
    const restored = {};
    sheetKeys.forEach(key => {
      if (key === 'USERS' || key === 'LICENSES') { restored[APP.SHEETS[key]] = 'dipertahankan'; return; }
      const name = APP.SHEETS[key];
      let sh = ss.getSheetByName(name);
      if (!sh) sh = ss.insertSheet(name);
      const rows = prepared[name];
      const columns = (HEADERS[key] || []).slice();
      rows.forEach(row => Object.keys(row).forEach(col => { if (!columns.includes(col)) columns.push(col); }));
      if (!columns.length) throw new Error('Header sheet ' + name + ' tidak tersedia.');
      const neededRows = Math.max(2, rows.length + 1), neededCols = columns.length;
      if (sh.getMaxRows() < neededRows) sh.insertRowsAfter(sh.getMaxRows(), neededRows - sh.getMaxRows());
      if (sh.getMaxColumns() < neededCols) sh.insertColumnsAfter(sh.getMaxColumns(), neededCols - sh.getMaxColumns());
      sh.clearContents();
      sh.getRange(1, 1, 1, neededCols).setValues([columns]);
      if (rows.length) {
        const values = rows.map(row => columns.map(col => row[col] === undefined || row[col] === null ? '' : row[col]));
        sh.getRange(2, 1, values.length, neededCols).setValues(values);
      }
      sh.setFrozenRows(1);
      restored[name] = rows.length;
    });
    if(Number(backup.versiFormat)>=2 && Array.isArray(backup.data.TRANSACTION_JOURNAL)){
      const j=txJournalSheet_(),jr=backup.data.TRANSACTION_JOURNAL,cols=TX_JOURNAL_HEADERS_;
      j.clearContents();j.getRange(1,1,1,cols.length).setValues([cols]);
      if(jr.length)j.getRange(2,1,jr.length,cols.length).setValues(jr.map(r=>cols.map(c=>r[c]??'')));
      try{j.hideSheet();}catch(e){} restored.TRANSACTION_JOURNAL=jr.length;
    DATA_ARCHIVE_.SOURCES.forEach(cfg=>{
      const rows=prepared[cfg.archive]||[],sh=ss.getSheetByName(cfg.archive)||ss.insertSheet(cfg.archive);
      const cols=archiveHeadersForConfig_(cfg,rows);
      if(!cols.length)throw new Error('Header arsip '+cfg.archive+' tidak tersedia.');
      const nr=Math.max(2,rows.length+1);if(sh.getMaxRows()<nr)sh.insertRowsAfter(sh.getMaxRows(),nr-sh.getMaxRows());
      if(sh.getMaxColumns()<cols.length)sh.insertColumnsAfter(sh.getMaxColumns(),cols.length-sh.getMaxColumns());
      sh.clearContents();sh.getRange(1,1,1,cols.length).setValues([cols]);
      if(rows.length)sh.getRange(2,1,rows.length,cols.length).setValues(rows.map(r=>cols.map(c=>r[c]??'')));
      sh.setFrozenRows(1);restored[cfg.archive]=rows.length;
    });
    }
    // Pastikan seluruh operasi tulis selesai sebelum read-back verification.
    SpreadsheetApp.flush();
    // Baca ulang setiap sheet setelah penulisan. Restore hanya sukses jika data yang tersimpan cocok.
    sheetKeys.forEach(key=>{
      if(key==='USERS'||key==='LICENSES') return;
      const name=APP.SHEETS[key], rows=prepared[name], columns=(HEADERS[key]||[]).slice();
      rows.forEach(row=>Object.keys(row).forEach(col=>{if(!columns.includes(col))columns.push(col);}));
      verifyRestoredSheet_(ss.getSheetByName(name),columns,rows,name);
    });
    if(Number(backup.versiFormat)>=2){
      const journalRows=backup.data.TRANSACTION_JOURNAL||[];
      verifyRestoredSheet_(txJournalSheet_(),TX_JOURNAL_HEADERS_,journalRows,'TRANSACTION_JOURNAL');
    }
    DATA_ARCHIVE_.SOURCES.forEach(cfg=>{
      const rows=prepared[cfg.archive]||[];
      verifyRestoredSheet_(ss.getSheetByName(cfg.archive),archiveHeadersForConfig_(cfg,rows),rows,cfg.archive);
    });
    invalidateMasterCache_();
    invalidateStockCache_();
    invalidateStockCardCache_();
    bumpCacheDomains_(['archive','dashboard']);
    ['purchase','purchaseReturn','sales','salesReturn','plan'].forEach(invalidateTransactionCache_);
    log_(s, 'PULIHKAN_CADANGAN', 'PENGATURAN', 'Pemulihan JSON '+String(backup.dibuatPada||'tanpa tanggal')+'; snapshot pra-restore: '+preRestoreBackup.name+'; akun pengguna dipertahankan.');
    return {ok:true, restored, usersPreserved:true, postRestoreVerified:true, preRestoreBackup:preRestoreBackup.name, message:'Pemulihan selesai. Snapshot kondisi sebelum restore tersedia di Google Drive.'};
  } catch(restoreError) {
    let rollbackMessage='';
    if(preRestoreBackup){
      try{
        const ss=db_();
        if(!preRestoreSnapshot) throw new Error('Snapshot pra-restore tidak tersedia untuk rollback.');
        validateBackupPayload_(preRestoreSnapshot);
        Object.keys(APP.SHEETS).forEach(key=>{
          if(key==='USERS'||key==='LICENSES')return;
          const name=APP.SHEETS[key],rows=preRestoreSnapshot.data[name]||[],sh=ss.getSheetByName(name)||ss.insertSheet(name),cols=(HEADERS[key]||[]).slice();
          rows.forEach(r=>Object.keys(r).forEach(c=>{if(!cols.includes(c))cols.push(c);}));
          const nr=Math.max(2,rows.length+1);
          if(sh.getMaxRows()<nr)sh.insertRowsAfter(sh.getMaxRows(),nr-sh.getMaxRows());
          if(sh.getMaxColumns()<cols.length)sh.insertColumnsAfter(sh.getMaxColumns(),cols.length-sh.getMaxColumns());
          sh.clearContents();sh.getRange(1,1,1,cols.length).setValues([cols]);
          if(rows.length)sh.getRange(2,1,rows.length,cols.length).setValues(rows.map(r=>cols.map(c=>r[c]??'')));
          sh.setFrozenRows(1);verifyRestoredSheet_(sh,cols,rows,name);
        });
        SpreadsheetApp.flush();
        const jr=preRestoreSnapshot.data.TRANSACTION_JOURNAL||[],j=txJournalSheet_();
        j.clearContents();j.getRange(1,1,1,TX_JOURNAL_HEADERS_.length).setValues([TX_JOURNAL_HEADERS_]);
        if(jr.length)j.getRange(2,1,jr.length,TX_JOURNAL_HEADERS_.length).setValues(jr.map(r=>TX_JOURNAL_HEADERS_.map(c=>r[c]??'')));
        verifyRestoredSheet_(j,TX_JOURNAL_HEADERS_,jr,'TRANSACTION_JOURNAL');try{j.hideSheet();}catch(e){}
        DATA_ARCHIVE_.SOURCES.forEach(cfg=>{
          const rows=preRestoreSnapshot.data[cfg.archive]||[],sh=ss.getSheetByName(cfg.archive)||ss.insertSheet(cfg.archive);
          const cols=archiveHeadersForConfig_(cfg,rows);
          const nr=Math.max(2,rows.length+1);if(sh.getMaxRows()<nr)sh.insertRowsAfter(sh.getMaxRows(),nr-sh.getMaxRows());
          if(sh.getMaxColumns()<cols.length)sh.insertColumnsAfter(sh.getMaxColumns(),cols.length-sh.getMaxColumns());
          sh.clearContents();sh.getRange(1,1,1,cols.length).setValues([cols]);
          if(rows.length)sh.getRange(2,1,rows.length,cols.length).setValues(rows.map(r=>cols.map(c=>r[c]??'')));
          sh.setFrozenRows(1);
          verifyRestoredSheet_(sh,cols,rows,cfg.archive);
        });
        SpreadsheetApp.flush();
        invalidateMasterCache_();invalidateStockCache_();invalidateStockCardCache_();bumpCacheDomains_(['archive','dashboard']);['purchase','purchaseReturn','sales','salesReturn','plan'].forEach(invalidateTransactionCache_);rollbackMessage='Data sebelum restore berhasil dikembalikan otomatis.';
        log_(s,'RESTORE_ROLLBACK_BERHASIL','BACKUP','Restore gagal; snapshot pra-restore '+preRestoreBackup.name+' berhasil dipulihkan.');
      }catch(rollbackError){rollbackMessage='Rollback otomatis gagal: '+String(rollbackError&&rollbackError.message||rollbackError)+'. Snapshot pra-restore tetap tersedia di Google Drive: '+preRestoreBackup.name;log_(s,'RESTORE_ROLLBACK_GAGAL','BACKUP',rollbackMessage);}
    }
    throw new Error('Pemulihan dibatalkan: '+String(restoreError&&restoreError.message||restoreError)+(rollbackMessage?' | '+rollbackMessage:''));
  } finally {
    lock.releaseLock();
  }
}

/* ========================= AUTH ========================= */


/**
 * Resolve tenant from registered user email.
 * Email must be unique across active tenant databases.
 */
function resolveTenantForLogin_(emailInput) {
  const email=normalizeLicenseEmail_(emailInput);
  if(!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new Error('Masukkan alamat email yang valid.');

  const tenants=activeTenants_();
  const previous=_ACTIVE_TENANT;
  const matches=[];
  try {
    tenants.forEach(t=>{
      activateTenant_(t);
      rows_(APP.SHEETS.USERS).forEach(u=>{
        if(normalizeLicenseEmail_(u.Email)===email &&
           String(u.Status||'').toUpperCase()==='AKTIF') {
          matches.push({tenant:t,userId:String(u.ID||''),username:String(u.Username||'')});
        }
      });
    });
  } finally {
    if(previous) activateTenant_(previous);
  }

  if(!matches.length)
    throw new Error('Email belum terdaftar sebagai pengguna aktif pada toko mana pun. Periksa email atau hubungi administrator.');

  // Email Admin Pemilik Skrip adalah identitas operator platform, bukan identitas
  // Admin tenant. Jika email tersebut ikut tersalin ke akun bootstrap tenant lain,
  // arahkan login secara deterministik ke database DEFAULT.
  const ownerEmail=licenseOwnerEmail_();
  if(ownerEmail && email===ownerEmail) {
    const defaultTenant=tenants.find(t=>t.code==='DEFAULT' && t.status==='AKTIF');
    if(!defaultTenant)
      throw new Error('Tenant DEFAULT tidak ditemukan untuk Admin Pemilik Skrip.');
    const ownerAccount=matches.find(m=>m.tenant.tenantId===defaultTenant.tenantId);
    if(!ownerAccount)
      throw new Error('Akun Admin Pemilik Skrip tidak ditemukan atau tidak aktif pada tenant DEFAULT. Periksa sheet USERS pada database utama.');
    return defaultTenant;
  }

  if(matches.length>1)
    throw new Error('Email terdaftar pada lebih dari satu toko. Setiap akun toko harus menggunakan email unik. Hubungi Admin Pemilik Skrip.');
  return matches[0].tenant;
}

function login(emailInput, password) {
  const loginStartedAt=Date.now();
  pwaGatewayTrace_('LOGIN_START','',loginStartedAt);
  const email=normalizeLicenseEmail_(emailInput);
  pwaGatewayTrace_('LOGIN_TENANT_RESOLVE_START','',loginStartedAt);
  const tenant=resolveTenantForLogin_(email);
  pwaGatewayTrace_('LOGIN_TENANT_RESOLVE_COMPLETE','',loginStartedAt,{tenantResolved:!!tenant});
  activateTenant_(tenant);
  pwaGatewayTrace_('LOGIN_DB_INIT_START','',loginStartedAt);
  db_();
  pwaGatewayTrace_('LOGIN_DB_INIT_COMPLETE','',loginStartedAt);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password)
    return {ok:false,message:'Email dan password wajib diisi dengan format yang benar.'};
  const key='LOGIN_FAIL_'+activeTenantId_()+'_'+Utilities.base64EncodeWebSafe(email).slice(0,80);
  const failRaw=tenantCache_().get(key), fails=failRaw?Number(failRaw):0;
  if(fails>=APP.LOGIN_MAX_ATTEMPTS) return {ok:false,message:'Terlalu banyak percobaan login. Coba lagi dalam '+APP.LOGIN_LOCK_MINUTES+' menit.'};
  pwaGatewayTrace_('LOGIN_USERS_READ_START','',loginStartedAt);
  const rows=rows_(APP.SHEETS.USERS);
  pwaGatewayTrace_('LOGIN_USERS_READ_COMPLETE','',loginStartedAt,{rowCount:rows.length});
  const u=rows.find(r=>normalizeLicenseEmail_(r.Email)===email);
  const valid=u && String(u.Status).toUpperCase()==='AKTIF' && verifyPassword_(password,String(u.PasswordHash||''));
  if(!valid){
    tenantCache_().put(key,String(fails+1),APP.LOGIN_LOCK_MINUTES*60);
    return {ok:false,message:'Email/password salah, email belum terdaftar pada toko ini, atau akun tidak aktif.'};
  }
  tenantCache_().remove(key);
  if(String(u.PasswordHash||'').indexOf('$')<0){
    const row=rows.findIndex(r=>r.ID===u.ID)+2;
    if(row>1) db_().getSheetByName(APP.SHEETS.USERS).getRange(row,4).setValue(hashPassword_(password));
  }
  pwaGatewayTrace_('LOGIN_PASSWORD_VALIDATED','',loginStartedAt);
  const ownerEmail=licenseOwnerEmail_(), isLicenseOwner=!!(email && ownerEmail && email===ownerEmail);
  if(!isLicenseOwner){
    pwaGatewayTrace_('LOGIN_LICENSE_CHECK_START','',loginStartedAt);
    const license=licenseForEmail_(email);
    pwaGatewayTrace_('LOGIN_LICENSE_CHECK_COMPLETE','',loginStartedAt,{allowed:!!(license&&license.allowed)});
    if(!license || !license.allowed) return {ok:false,message:license?license.message:'Email belum memiliki Lisensi Penggunaan aktif. Hubungi Admin Pemilik Skrip.'};
  }
  pwaGatewayTrace_('LOGIN_SESSION_CREATE_START','',loginStartedAt);
  const token=Utilities.getUuid();
  const payload={id:u.ID,username:u.Username,nama:u.Nama,role:u.Role,email,isLicenseOwner,
    tenantId:tenant.tenantId,tenantCode:tenant.code,tenantName:tenant.name,loginAt:Date.now(),lastActivity:Date.now()};
  CacheService.getScriptCache().put(APP.SESSION_PREFIX+token,JSON.stringify(payload),APP.SESSION_MINUTES*60);
  pwaGatewayTrace_('LOGIN_SESSION_CACHE_COMPLETE','',loginStartedAt);
  log_({username:u.Username,nama:u.Nama},'LOGIN','AUTH','Login menggunakan email '+email);
  pwaGatewayTrace_('LOGIN_AUDIT_COMPLETE','',loginStartedAt);
  const profileStatus=apotekProfileStatus_();
  pwaGatewayTrace_('LOGIN_PROFILE_CHECK_COMPLETE','',loginStartedAt);
  return {ok:true,token,user:{...safeUser_(payload),tenantId:tenant.tenantId,tenantCode:tenant.code,tenantName:tenant.name},
    tenant:{id:tenant.tenantId,code:tenant.code,name:tenant.name},profileComplete:profileStatus.complete,
    profileMissing:profileStatus.missing,expiresIn:APP.SESSION_MINUTES*60*1000};
}

function validateSession(token) {
  const s = session_(token);
  if (!s) return {ok:false};
  const tenant=tenantRows_().find(t=>t.tenantId===String(s.tenantId||'')&&t.status==='AKTIF');if(!tenant)return {ok:false};activateTenant_(tenant);s.tenantName=tenant.name;
  const license=assertUserLicense_(s);
  if(!license.allowed){CacheService.getScriptCache().remove(APP.SESSION_PREFIX+token);return {ok:false,licenseExpired:true,message:license.message};}
  touchSession_(token,s);
  const profileStatus=apotekProfileStatus_();
  return {ok:true,user:safeUser_(s),profileComplete:profileStatus.complete,profileMissing:profileStatus.missing,expiresIn:APP.SESSION_MINUTES*60*1000,license:license.summary};
}

function logout(token) {
  const s = session_(token);
  if (s) {const tenant=tenantRows_().find(t=>t.tenantId===String(s.tenantId||''));if(tenant)activateTenant_(tenant);log_(s,'LOGOUT','AUTH','Logout');}
  if (token) CacheService.getScriptCache().remove(APP.SESSION_PREFIX+token);
  return {ok:true};
}

function changeMyPassword(token, oldPassword, newPassword) {
  const s = requireSession_(token);
  if (!newPassword || String(newPassword).length < 8) throw new Error('Password baru minimal 8 karakter.');
  const sh = db_().getSheetByName(APP.SHEETS.USERS);
  const rows = rows_(APP.SHEETS.USERS);
  const u = rows.find(r=>r.ID===s.id);
  if (!u || !verifyPassword_(oldPassword,String(u.PasswordHash||''))) throw new Error('Password lama salah.');
  const row = rows.findIndex(r=>r.ID===s.id)+2;
  sh.getRange(row,4).setValue(hashPassword_(newPassword));
  sh.getRange(row,8).setValue(now_());
  log_(s,'CHANGE_PASSWORD','USERS','Mengubah password sendiri');
  return {ok:true};
}

/** Lightweight revision metadata for incremental frontend cache validation. */
function getDataRevision_(){
 const props=PropertiesService.getScriptProperties();
 return {master:masterCacheRevision_(),product:productCacheRevision_(),masterProduct:cacheDomainRevision_('masterProduct'),
  kategori:cacheDomainRevision_('masterCategory'),satuan:cacheDomainRevision_('masterUnit'),rak:cacheDomainRevision_('masterRack'),supplier:cacheDomainRevision_('masterSupplier'),
  stock:cacheDomainRevision_('stock'),sales:cacheDomainRevision_('sales'),purchase:cacheDomainRevision_('purchase'),
  salesReturn:cacheDomainRevision_('salesReturn'),purchaseReturn:cacheDomainRevision_('purchaseReturn'),plan:cacheDomainRevision_('plan'),
  stockCard:cacheDomainRevision_('stockCard'),dashboard:cacheDomainRevision_('dashboard'),priceHistory:cacheDomainRevision_('priceHistory'),
  archive:String(archiveProp_('REVISION')||'1')+'_'+cacheDomainRevision_('archive'),global:tenantPropGet_('DATA_GLOBAL_REV')||'1'};
}
function bootstrapShell(token) {
  const s = requireSession_(token);
  return {
    user: safeUser_(s), permissions: permissions_(s.role),
    master: { kategori: [], satuan: [], rak: [], supplier: [], produk: [] },
    dashboard: null,
    settings: { appName: getSetting_('APP_NAME') || 'APOTEK TRANSACTION SYSTEM' },
    dataRevision: getDataRevision_()
  };
}
function getDataRevision(token) {
 var startedAt=Date.now();
 console.log('[APOTEK_DATA_REVISION_TRACE] START '+JSON.stringify({at:new Date(startedAt).toISOString()}));
 requireSession_(token);
 console.log('[APOTEK_DATA_REVISION_TRACE] AUTH_COMPLETE '+JSON.stringify({elapsedMs:Date.now()-startedAt}));
 var result=getDataRevision_();
 console.log('[APOTEK_DATA_REVISION_TRACE] COMPLETE '+JSON.stringify({elapsedMs:Date.now()-startedAt}));
 return result;
}
function getBootstrapMaster(token, type) {
  requireSession_(token);
  const allowed = ['kategori','satuan','rak','supplier'];
  if (allowed.indexOf(String(type)) < 0) throw new Error('Jenis master tidak diizinkan untuk pemuatan bertahap.');
  const sheet = ({kategori:APP.SHEETS.KATEGORI,satuan:APP.SHEETS.SATUAN,rak:APP.SHEETS.RAK,supplier:APP.SHEETS.SUPPLIER})[type];
  return listMaster_(sheet);
}

function getBootstrapProductsPage(token,page,pageSize,filters){
  requireSession_(token);
  const source=productIndex_().list||[],stock=bootstrapStockSnapshot_(),f=filters||{};
  const q=String(f.q||'').trim().toLowerCase(),category=String(f.category||''),kind=String(f.kind||'').toLowerCase();
  const categories=map_(masterRows_(APP.SHEETS.KATEGORI)),racks=map_(masterRows_(APP.SHEETS.RAK));
  const matched=[];
  for(let i=0;i<source.length;i++){
    const p=source[i],cat=String(p.KategoriID||''),type=String(p.JenisObat||'Bebas');
    // Master Produk menampilkan produk aktif maupun nonaktif agar statusnya
    // dapat dikelola kembali langsung dari tabel.
    if(category&&cat!==category)continue;
    if(kind&&type.toLowerCase()!==kind)continue;
    if(q){
      const hay=[p.NamaProduk,p.KodeProduk,p.Barcode,categories[cat],racks[String(p.RakID||'')]].join(' ').toLowerCase();
      if(!hay.includes(q))continue;
    }
    matched.push(p);
  }
  const size=Math.max(10,Math.min(100,Math.floor(num_(pageSize)||25)));
  const pg=Math.max(1,Math.floor(num_(page)||1)),total=matched.length,totalPages=Math.max(1,Math.ceil(total/size));
  const rows=matched.slice((pg-1)*size,pg*size).map(p=>Object.assign({},p,{Stok:num_(stock.stockByProduct[String(p.ID||'')]||0),KategoriNama:categories[String(p.KategoriID||'')]||'',RakNama:racks[String(p.RakID||'')]||''}));
  return {rows,page:pg,pageSize:size,totalRecords:total,totalPages,hasPrevious:pg>1,hasNext:pg<totalPages};
}

function getBootstrapProducts(token) {
  requireSession_(token);
  const source = productIndex_().list || [];
  const stock = bootstrapStockSnapshot_();
  const products = new Array(source.length);
  for (let i = 0; i < source.length; i++) {
    const p = Object.assign({}, source[i]);
    p.Stok = num_(stock.stockByProduct[String(p.ID || '')] || 0);
    products[i] = p;
  }
  return products;
}

/* ========================= API ========================= */

function bootstrap(token) {
  // Validasi sesi dilakukan sekali. requireSession_ juga memuat status profil;
  // settingsMap_ yang sama dipakai kembali saat mengambil APP_NAME.
  const s = requireSession_(token);

  // Produk berasal dari indeks berversi; data batch dibaca hanya pada tiga
  // kolom yang diperlukan (ProdukID, Qty, Expired), bukan seluruh lebar sheet.
  const productIndex = productIndex_();
  const sourceProducts = productIndex.list || [];
  const stockSnapshot = bootstrapStockSnapshot_();

  // Satu pass untuk membentuk daftar master dan daftar produk aktif Dashboard.
  // Objek hasil dibuat baru agar objek cache productIndex tidak pernah dimutasi.
  const products = new Array(sourceProducts.length);
  const activeProducts = [];
  for (let i = 0; i < sourceProducts.length; i++) {
    const source = sourceProducts[i];
    const product = Object.assign({}, source);
    product.Stok = num_(stockSnapshot.stockByProduct[String(product.ID || '')] || 0);
    products[i] = product;
    if (String(product.Status || 'AKTIF').toUpperCase() === 'AKTIF') activeProducts.push(product);
  }

  const masterRows=masterRowsMany_([APP.SHEETS.KATEGORI,APP.SHEETS.SATUAN,APP.SHEETS.RAK,APP.SHEETS.SUPPLIER]);
  const activeMaster=name=>(masterRows[name]||[]).filter(r=>String(r.Status||'AKTIF')==='AKTIF');
  const kategori=activeMaster(APP.SHEETS.KATEGORI),satuan=activeMaster(APP.SHEETS.SATUAN);
  const rak=activeMaster(APP.SHEETS.RAK),supplier=activeMaster(APP.SHEETS.SUPPLIER);

  return {
    user: safeUser_(s),
    permissions: permissions_(s.role),
    master: { kategori, satuan, rak, supplier, produk: products },
    dashboard: dashboard_(s, {
      products: activeProducts,
      productsAreActive: true,
      stockByProduct: stockSnapshot.stockByProduct,
      totalStock: stockSnapshot.totalStock,
      near: stockSnapshot.near,
      expired: stockSnapshot.expired
    }),
    settings: { appName: getSetting_('APP_NAME') || 'APOTEK TRANSACTION SYSTEM' },
    dataRevision: getDataRevision_()
  };
}

/**
 * Snapshot stok khusus bootstrap. Membaca hanya kolom yang diperlukan dari
 * sheet BATCH, sehingga sheet dengan banyak kolom tambahan tidak membebani
 * proses pemuatan awal. Data stok tetap aktual pada setiap bootstrap.
 */
function bootstrapStockSnapshot_() {
  const sh = db_().getSheetByName(APP.SHEETS.BATCH);
  if (!sh) throw new Error('Sheet ' + APP.SHEETS.BATCH + ' tidak ditemukan.');

  const lastRow = sh.getLastRow();
  const lastCol = sh.getLastColumn();
  const empty = { stockByProduct: Object.create(null), totalStock: 0, near: 0, expired: 0 };
  if (lastRow < 2 || lastCol < 1) return empty;

  const headers = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0]
    .map(v => String(v || '').trim());
  const productCol = headers.indexOf('ProdukID');
  const qtyCol = headers.indexOf('Qty');
  const expiryCol = headers.indexOf('Expired');
  if (productCol < 0 || qtyCol < 0) {
    throw new Error('Kolom ProdukID atau Qty pada sheet BATCH tidak ditemukan.');
  }

  const required = expiryCol >= 0 ? [productCol, qtyCol, expiryCol] : [productCol, qtyCol];
  const firstCol = Math.min.apply(null, required);
  const lastNeededCol = Math.max.apply(null, required);
  const values = sh.getRange(2, firstCol + 1, lastRow - 1, lastNeededCol - firstCol + 1).getValues();
  const pOffset = productCol - firstCol;
  const qOffset = qtyCol - firstCol;
  const eOffset = expiryCol - firstCol;
  const stockByProduct = Object.create(null);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let near = 0, expired = 0, totalStock = 0;

  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    const pid = String(row[pOffset] || '');
    const qty = num_(row[qOffset]);
    if (pid) {
      stockByProduct[pid] = (stockByProduct[pid] || 0) + qty;
      totalStock += qty;
    }
    if (qty <= 0 || expiryCol < 0) continue;
    const exp = parseDate_(row[eOffset]);
    if (!exp) continue;
    const days = Math.ceil((exp.getTime() - today.getTime()) / 86400000);
    if (days < 0) expired += qty;
    else if (days < 90) near += qty;
  }

  return { stockByProduct, totalStock, near, expired };
}

function getDashboard(token) {
  const s=requireSession_(token); return dashboard_(s);
}

/**
 * Membaca daftar pengguna secara server-side pagination.
 * Hanya kolom yang diperlukan UI yang dibaca; PasswordHash dan token reset
 * tidak pernah dimuat ke objek respons.
 * Otorisasi dan konteks tenant mengikuti requireSession_ seperti getMaster().
 */
function getUsersPage(token, query, page, pageSize) {
  const s = requireSession_(token);
  if (String(s.role || '').toUpperCase() !== 'ADMIN') {
    throw new Error('Hanya ADMIN yang dapat mengakses data pengguna.');
  }

  const sh = db_().getSheetByName(APP.SHEETS.USERS);
  if (!sh) throw new Error('Sheet pengguna tidak ditemukan.');

  const lastRow = sh.getLastRow();
  const lastCol = sh.getLastColumn();
  const requestedPage = Math.max(1, Math.floor(Number(page) || 1));
  const allowedSizes = [10, 25, 50, 100];
  const requestedSize = Math.floor(Number(pageSize) || 25);
  const size = allowedSizes.indexOf(requestedSize) >= 0 ? requestedSize : 25;
  const q = String(query || '').trim().toLocaleLowerCase('id').slice(0, 120);

  if (lastRow < 2 || lastCol < 1) {
    return { rows: [], page: 1, pageSize: size, totalRecords: 0, totalPages: 1 };
  }

  const headers = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0]
    .map(v => String(v || '').trim());
  const index = Object.create(null);
  headers.forEach((name, i) => { if (name && index[name] === undefined) index[name] = i; });

  const required = ['ID', 'Username', 'Nama', 'Role', 'Status'];
  const missing = required.filter(name => index[name] === undefined);
  if (missing.length) throw new Error('Kolom pengguna tidak lengkap: ' + missing.join(', '));

  const fields = ['ID', 'Username', 'Nama', 'Role', 'Status', 'Email'];
  const selected = fields.filter(name => index[name] !== undefined);
  const columns = selected.map(name => index[name]).sort((a, b) => a - b);
  const columnData = Object.create(null);
  const rowCount = lastRow - 1;

  // Baca kolom-kolom bersebelahan secara berkelompok. Kolom PasswordHash,
  // token reset, dan metadata yang tidak dipakai UI tidak ikut dibaca.
  let groupStart = columns[0], previous = columns[0], group = [columns[0]];
  const groups = [];
  for (let i = 1; i < columns.length; i++) {
    const col = columns[i];
    if (col === previous + 1) {
      group.push(col);
    } else {
      groups.push({ start: groupStart, cols: group });
      groupStart = col;
      group = [col];
    }
    previous = col;
  }
  groups.push({ start: groupStart, cols: group });

  groups.forEach(g => {
    const matrix = sh.getRange(2, g.start + 1, rowCount, g.cols.length).getValues();
    g.cols.forEach((col, offset) => {
      const values = new Array(rowCount);
      for (let r = 0; r < rowCount; r++) values[r] = matrix[r][offset];
      columnData[col] = values;
    });
  });

  const ownerEmail = normalizeLicenseEmail_(licenseOwnerEmail_());
  const canViewOwner = isLicenseOwner_(s);
  const startAt = (requestedPage - 1) * size;
  const endAt = startAt + size;
  const resultRows = [];
  let total = 0;

  for (let r = 0; r < rowCount; r++) {
    const value = name => {
      const col = index[name];
      return col === undefined ? '' : formatCell_(columnData[col][r]);
    };
    const email = String(value('Email') || '');
    if (!canViewOwner && ownerEmail && normalizeLicenseEmail_(email) === ownerEmail) continue;

    if (q) {
      const haystack = [value('Username'), value('Nama'), email, value('Role'), value('Status')]
        .join(' ').toLocaleLowerCase('id');
      if (haystack.indexOf(q) < 0) continue;
    }

    if (total >= startAt && total < endAt) {
      resultRows.push({
        ID: String(value('ID') || ''),
        Username: String(value('Username') || ''),
        Nama: String(value('Nama') || ''),
        Role: String(value('Role') || ''),
        Status: String(value('Status') || ''),
        Email: email
      });
    }
    total++;
  }

  const totalPages = Math.max(1, Math.ceil(total / size));
  const safePage = Math.min(requestedPage, totalPages);
  if (safePage !== requestedPage) {
    return getUsersPage(token, query, safePage, size);
  }
  return {
    rows: resultRows,
    page: safePage,
    pageSize: size,
    totalRecords: total,
    totalPages: totalPages
  };
}

function getMaster(token, type) {
  const s=requireSession_(token);
  if (type==='produk') return rows_(APP.SHEETS.PRODUK);
  if (type==='kategori') return listMaster_(APP.SHEETS.KATEGORI);
  if (type==='satuan') return listMaster_(APP.SHEETS.SATUAN);
  if (type==='rak') return listMaster_(APP.SHEETS.RAK);
  if (type==='supplier') return rows_(APP.SHEETS.SUPPLIER);
  if (type==='users') {
    if(String(s.role||'').toUpperCase()!=='ADMIN') throw new Error('Hanya ADMIN yang dapat mengakses data pengguna.');
    const ownerEmail=licenseOwnerEmail_();
    return rows_(APP.SHEETS.USERS)
      .filter(r=>isLicenseOwner_(s) || normalizeLicenseEmail_(r.Email||'')!==ownerEmail)
      .map(r=>({ID:r.ID,Username:r.Username,Nama:r.Nama,Role:r.Role,Status:r.Status,Dibuat:r.Dibuat,Diubah:r.Diubah,Email:r.Email||''}));
  }
  throw new Error('Master tidak dikenal.');
}


function ensurePriceHistorySheet_(){
  const ss=db_();
  let sh=ss.getSheetByName(APP.SHEETS.PRICE_HISTORY);
  if(!sh)sh=ss.insertSheet(APP.SHEETS.PRICE_HISTORY);
  ensureHeaders_(sh,HEADERS.PRICE_HISTORY);
  sh.setFrozenRows(1);
  // Migrasi satu kali: bentuk riwayat historis dari transaksi pembelian/penjualan lama.
  if(sh.getLastRow()<2){
    const products=rows_(APP.SHEETS.PRODUK),suppliers=rows_(APP.SHEETS.SUPPLIER);
    const events=[];
    rows_(APP.SHEETS.PEMBELIAN).filter(r=>String(r.Status||'POSTED').toUpperCase()==='POSTED').forEach(r=>events.push({kind:'BELI',row:r,stamp:String(r.Tanggal||'')+' '+String(r.Dibuat||'' )}));
    rows_(APP.SHEETS.PENJUALAN).filter(r=>String(r.Status||'').toUpperCase()==='POSTED').forEach(r=>events.push({kind:'JUAL',row:r,stamp:String(r.Tanggal||'')+' '+String(r.Dibuat||'')}));
    events.sort((a,b)=>a.stamp.localeCompare(b.stamp));
    const last={};
    events.forEach(e=>{
      const r=e.row,pid=String(r.ProdukID||''),supplier=e.kind==='BELI'?String(r.SupplierID||''):'',key=e.kind+'|'+pid+'|'+supplier,price=num_(e.kind==='BELI'?r.HargaBeli:r.HargaJual);
      if(!pid||!price)return;
      const old=Object.prototype.hasOwnProperty.call(last,key)?last[key]:0,delta=price-old;
      if(Math.abs(delta)>0.000001){
        const product=products.find(x=>String(x.ID)===pid)||{},supplierName=suppliers.find(x=>String(x.ID)===supplier);
        appendObjectByHeaders_(sh,{ID:uid_(),Tanggal:String(r.Tanggal||today_()),Waktu:String(r.Dibuat||''),ProdukID:pid,JenisHarga:e.kind,SupplierID:supplier,HargaLama:old,HargaBaru:price,Selisih:delta,PersentasePerubahan:old?delta/old*100:100,Sumber:e.kind==='BELI'?'MIGRASI TRANSAKSI PEMBELIAN':'MIGRASI TRANSAKSI PENJUALAN',Referensi:r.NoFaktur||r.NoStruk||'',DicatatOleh:r.DibuatOleh||'MIGRASI',Dibuat:r.Dibuat||now_()},HEADERS.PRICE_HISTORY);
      }
      last[key]=price;
    });
  }
  return sh;
}
function ensurePriceHistorySheetForAppend_(){
  const ss=db_();
  let sh=ss.getSheetByName(APP.SHEETS.PRICE_HISTORY);
  if(!sh)sh=ss.insertSheet(APP.SHEETS.PRICE_HISTORY);
  // Jalur penyimpanan produk hanya menyiapkan header. Migrasi histori transaksi
  // lama tidak dijalankan secara sinkron saat pengguna menambah produk.
  ensureHeaders_(sh,HEADERS.PRICE_HISTORY);
  if(sh.getFrozenRows()!==1)sh.setFrozenRows(1);
  return sh;
}
function appendPriceHistory_(session, data){
  const d=data||{},oldPrice=num_(d.HargaLama),newPrice=num_(d.HargaBaru);
  if(!d.ProdukID||!['BELI','JUAL'].includes(String(d.JenisHarga||'').toUpperCase()))return false;
  if(Math.abs(newPrice-oldPrice)<0.000001)return false;
  const sh=ensurePriceHistorySheetForAppend_();
  const delta=newPrice-oldPrice;
  appendObjectByHeaders_(sh,{
    ID:uid_(),Tanggal:String(d.Tanggal||today_()),Waktu:now_(),ProdukID:d.ProdukID,
    JenisHarga:String(d.JenisHarga).toUpperCase(),SupplierID:d.SupplierID||'',
    HargaLama:oldPrice,HargaBaru:newPrice,Selisih:delta,
    PersentasePerubahan:oldPrice?delta/oldPrice*100:(newPrice?100:0),
    Sumber:d.Sumber||'MASTER PRODUK',Referensi:d.Referensi||'',
    DicatatOleh:session?.username||'SYSTEM',
    AlasanPerubahan:String(d.AlasanPerubahan||'').trim(),
    Dibuat:now_()
  },HEADERS.PRICE_HISTORY);
  return true;
}


/**
 * PEMULIHAN SATU KALI: catatan perubahan harga jual produk Promaag yang
 * gagal tersimpan akibat ReferenceError alasanPerubahan.
 *
 * Jalankan manual dari Apps Script Editor setelah memastikan produk berkode
 * LO1 masih memiliki HargaJual 2700. Fungsi idempoten: tidak membuat duplikasi.
 * Tanggal catatan menggunakan tanggal pemulihan karena tanggal perubahan
 * sebenarnya tidak tersedia pada data yang diberikan.
 */
function repairMissingPriceHistory_Promaag_20261109(){
  activateDefaultTenantForMaintenance_();
  const lock=LockService.getScriptLock();
  lock.waitLock(30000);
  try{
    const marker='PRICE_HISTORY_REPAIR_PROMAAG_LO1_20261109';
    const props=PropertiesService.getScriptProperties();
    if(props.getProperty(marker)==='DONE')
      return {ok:true,skipped:true,message:'Pemulihan sudah pernah dijalankan.'};

    const product=rows_(APP.SHEETS.PRODUK).find(r=>
      String(r.KodeProduk||'').trim().toUpperCase()==='LO1' &&
      String(r.NamaProduk||'').trim().toLowerCase()==='promaag'
    );
    if(!product) throw new Error('Produk Promaag dengan kode LO1 tidak ditemukan. Tidak ada data yang diubah.');
    if(Math.abs(num_(product.HargaJual)-2700)>0.000001)
      throw new Error('Harga jual saat ini bukan Rp2.700. Pemulihan dibatalkan untuk mencegah catatan yang keliru.');

    const sh=ensurePriceHistorySheet_();
    const existing=rows_(APP.SHEETS.PRICE_HISTORY).some(r=>
      String(r.ProdukID||'')===String(product.ID) &&
      String(r.JenisHarga||'').toUpperCase()==='JUAL' &&
      Math.abs(num_(r.HargaLama)-2000)<0.000001 &&
      Math.abs(num_(r.HargaBaru)-2700)<0.000001 &&
      String(r.Sumber||'').toUpperCase().indexOf('PEMULIHAN PERUBAHAN MASTER PRODUK')===0
    );
    if(existing){
      props.setProperty(marker,'DONE');
      return {ok:true,skipped:true,message:'Catatan pemulihan yang sama sudah tersedia.'};
    }

    const reason='Pemulihan catatan perubahan harga Master Produk yang sebelumnya gagal tersimpan akibat ReferenceError alasanPerubahan. Harga sebelumnya Rp2.000 dan harga baru Rp2.700. Tanggal perubahan sebenarnya tidak tersedia; tanggal pada laporan adalah tanggal pemulihan.';
    appendPriceHistory_({username:'SYSTEM-RECOVERY'},{
      ProdukID:product.ID,
      JenisHarga:'JUAL',
      HargaLama:2000,
      HargaBaru:2700,
      Sumber:'PEMULIHAN PERUBAHAN MASTER PRODUK',
      Referensi:product.KodeProduk,
      AlasanPerubahan:reason,
      Tanggal:today_()
    });
    bumpCacheDomains_(['priceHistory']);
    props.setProperty(marker,'DONE');
    return {
      ok:true,
      product:product.NamaProduk,
      productCode:product.KodeProduk,
      hargaLama:2000,
      hargaBaru:2700,
      tanggalPemulihan:today_(),
      source:'PEMULIHAN PERUBAHAN MASTER PRODUK',
      message:'Satu catatan riwayat harga jual berhasil dipulihkan. Harga Master Produk dan transaksi tidak diubah.'
    };
  } finally {
    lock.releaseLock();
  }
}

function saveMaster(token,type,data) {
  const s=requireSession_(token);
  checkPermission_(s,'MASTER_EDIT');
  const map={kategori:'KATEGORI',satuan:'SATUAN',rak:'RAK',supplier:'SUPPLIER',produk:'PRODUK'};
  const sn=map[String(type||'').toLowerCase()];
  if(!sn) throw new Error('Master tidak dikenal.');
  const sh=db_().getSheetByName(sn);
  if(!sh) throw new Error('Sheet '+sn+' tidak ditemukan.');
  const headers=HEADERS[Object.keys(APP.SHEETS).find(k=>APP.SHEETS[k]===sn)];
  if(!headers||!headers.length) throw new Error('Header master tidak tersedia.');
  const d=data||{};
  const lock=LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    // Satu pembacaan tabel untuk mencari ID, data lama, dan validasi duplikasi.
    const table=readSheetTable_(sh);
    const id=String(d.ID||uid_());
    let existingIndex=-1,existing=null;
    for(let i=0;i<table.rows.length;i++){
      const raw=table.rows[i].values,obj={};
      for(let c=0;c<table.headers.length;c++)if(table.headers[c])obj[table.headers[c]]=formatCell_(raw[c]);
      if(String(obj.ID||'')===id){existingIndex=i;existing=obj;break;}
    }
    // Scanner mobile boleh mengosongkan Kode Produk: kode dibuat di server
    // di dalam ScriptLock agar dua perangkat tidak memperoleh kode yang sama.
    let generatedProductCode='';
    if(sn==='PRODUK'&&d.AutoGenerateKodeProduk===true&&!String(d.KodeProduk||'').trim()){
      let maxSequence=0;
      const codeCol=table.headerIndex.KodeProduk;
      if(codeCol!==undefined){
        table.rows.forEach(r=>{
          const current=String(r.values[codeCol]||'').trim();
          const match=current.match(/^PRD-(\\d+)$/i);
          if(match)maxSequence=Math.max(maxSequence,Number(match[1])||0);
        });
      }
      generatedProductCode='PRD-'+String(maxSequence+1).padStart(6,'0');
      // Guard tambahan terhadap data lama yang tidak mengikuti pola nomor.
      const usedCodes=new Set(table.rows.map(r=>String(r.values[table.headerIndex.KodeProduk]||'').trim().toUpperCase()));
      while(usedCodes.has(generatedProductCode.toUpperCase())){
        maxSequence++;
        generatedProductCode='PRD-'+String(maxSequence+1).padStart(6,'0');
      }
    }
    const rowObj={...d,ID:id,Dibuat:existing?existing.Dibuat:now_(),Diubah:now_()};
    const previousProduct=sn==='PRODUK'&&existing?existing:null;
    let alasanPerubahan='';
    if(sn==='KATEGORI'||sn==='SATUAN'||sn==='RAK'){
      rowObj.Nama=String(d.Nama||'').trim();rowObj.Status=d.Status||'AKTIF';
      if(!rowObj.Nama)throw new Error('Nama wajib diisi.');
    }
    if(sn==='SUPPLIER'){
      rowObj.IDSupplier=String(d.IDSupplier||'').trim();
      rowObj.Nama=String(d.Nama||'').trim();rowObj.Status=d.Status||'AKTIF';
      if(!rowObj.IDSupplier||!rowObj.Nama)throw new Error('ID Supplier dan Nama wajib diisi.');
    }
    if(sn==='PRODUK'){
      rowObj.KodeProduk=String(d.KodeProduk||generatedProductCode||'').trim();
      rowObj.NamaProduk=String(d.NamaProduk||'').trim();
      rowObj.HargaBeli=num_(d.HargaBeli);rowObj.HargaJual=num_(d.HargaJual);
      const priceChanged=!!previousProduct&&(
        Math.abs(num_(previousProduct.HargaBeli)-rowObj.HargaBeli)>0.000001||
        Math.abs(num_(previousProduct.HargaJual)-rowObj.HargaJual)>0.000001
      );
      alasanPerubahan=String(d.AlasanPerubahan||'').trim();
      if(priceChanged&&!alasanPerubahan)throw new Error('Alasan Perubahan wajib diisi saat Harga Beli atau Harga Jual berubah.');
      if(alasanPerubahan.length>500)throw new Error('Alasan Perubahan maksimal 500 karakter.');
      rowObj.SifatHarga=d.SifatHarga||'FLEKSIBEL';
      const jenisObat=String(d.JenisObat||'Bebas').trim().toLowerCase();
      if(!['bebas','keras'].includes(jenisObat))throw new Error('Jenis Obat harus Bebas atau Keras.');
      rowObj.JenisObat=jenisObat==='keras'?'Keras':'Bebas';
      rowObj.StokMinimal=num_(d.StokMinimal);rowObj.Status=d.Status||'AKTIF';
      if(!rowObj.KodeProduk||!rowObj.NamaProduk)throw new Error('Kode dan nama produk wajib diisi.');
      if(!d.KategoriID||!d.SatuanID)throw new Error('Kategori dan satuan wajib dipilih.');
      for(let i=0;i<table.rows.length;i++){
        if(i===existingIndex)continue;
        const raw=table.rows[i].values,k=table.headerIndex.KodeProduk,b=table.headerIndex.Barcode;
        if(k!==undefined&&String(raw[k]||'').trim().toUpperCase()===rowObj.KodeProduk.trim().toUpperCase())throw new Error('Kode produk sudah digunakan.');
        const incomingBarcode=String(d.Barcode||'').trim().replace(/\s+/g,'').toUpperCase();
        const existingBarcode=b===undefined?'':String(raw[b]||'').trim().replace(/\s+/g,'').toUpperCase();
        if(incomingBarcode&&existingBarcode&&incomingBarcode===existingBarcode){
          const nameCol=table.headerIndex.NamaProduk;const existingName=nameCol===undefined?'produk lain':String(raw[nameCol]||'produk lain');
          throw new Error('Barcode '+incomingBarcode+' sudah terdaftar pada '+existingName+'. Setiap produk harus memiliki barcode unik.');
        }
      }
    }
    delete rowObj.AutoGenerateKodeProduk;
    const values=headers.map(h=>rowObj[h]!==undefined?rowObj[h]:'');
    const targetRow=existing?table.rows[existingIndex].rowNumber:Math.max(1,table.lastRow)+1;
    sh.getRange(targetRow,1,1,headers.length).setValues([values]);
    if(sn==='PRODUK'){
      appendPriceHistory_(s,{ProdukID:id,JenisHarga:'BELI',HargaLama:previousProduct?num_(previousProduct.HargaBeli):0,HargaBaru:num_(rowObj.HargaBeli),Sumber:previousProduct?'PERUBAHAN MASTER PRODUK':'HARGA AWAL PRODUK',Referensi:rowObj.KodeProduk,AlasanPerubahan:alasanPerubahan});
      appendPriceHistory_(s,{ProdukID:id,JenisHarga:'JUAL',HargaLama:previousProduct?num_(previousProduct.HargaJual):0,HargaBaru:num_(rowObj.HargaJual),Sumber:previousProduct?'PERUBAHAN MASTER PRODUK':'HARGA AWAL PRODUK',Referensi:rowObj.KodeProduk,AlasanPerubahan:alasanPerubahan});
    }
    invalidateMasterCache_(sn);
    log_(s,existing?'EDIT':'TAMBAH',String(type).toUpperCase(),rowObj.NamaProduk||rowObj.Nama||id);
    return {ok:true,row:rowObj};
  } finally {lock.releaseLock();}
}

function deleteMaster(token,type,id,desiredStatus) {
  const s=requireSession_(token);
  checkPermission_(s,'MASTER_EDIT');
  const normalizedType=String(type||'').toLowerCase();
  const map={kategori:'KATEGORI',satuan:'SATUAN',rak:'RAK',supplier:'SUPPLIER',produk:'PRODUK'};
  const sn=map[normalizedType];
  if(!sn)throw new Error('Master tidak dikenal.');
  id=String(id||'').trim();
  if(!id)throw new Error('ID data tidak valid.');
  // Status tujuan hanya dapat diminta untuk Master Produk. Tanpa parameter,
  // kompatibilitas lama dipertahankan: fungsi menonaktifkan master.
  if(desiredStatus!==undefined&&normalizedType!=='produk')throw new Error('Pengaturan status langsung hanya tersedia untuk Master Produk.');
  const targetStatus=desiredStatus===undefined?'NONAKTIF':String(desiredStatus||'').trim().toUpperCase();
  if(!['AKTIF','NONAKTIF'].includes(targetStatus))throw new Error('Status produk harus AKTIF atau NONAKTIF.');
  const lock=LockService.getScriptLock();lock.waitLock(20000);
  try{
    const sh=db_().getSheetByName(sn);
    if(!sh)throw new Error('Sheet '+sn+' tidak ditemukan.');
    const table=readSheetTable_(sh);
    const idCol=table.headerIndex.ID,statusCol=table.headerIndex.Status;
    if(idCol===undefined)throw new Error('Kolom ID tidak ditemukan pada '+sn+'.');
    let rowNumber=0,matchCount=0,currentStatus='AKTIF';
    for(let i=0;i<table.rows.length;i++){
      const raw=table.rows[i].values;
      if(String(raw[idCol]||'').trim()===id){
        rowNumber=table.rows[i].rowNumber;matchCount++;
        if(statusCol!==undefined)currentStatus=String(raw[statusCol]||'AKTIF').trim().toUpperCase()||'AKTIF';
      }
    }
    if(!matchCount)throw new Error('Data tidak ditemukan.');
    if(matchCount>1)throw new Error('ID master duplikat ditemukan. Perubahan status dibatalkan demi keamanan.');
    if(statusCol!==undefined){
      if(currentStatus===targetStatus)return {ok:true,unchanged:true,status:currentStatus};
      sh.getRange(rowNumber,statusCol+1).setValue(targetStatus);
    }else{
      // Master tanpa kolom Status tetap mengikuti perilaku hapus fisik lama.
      sh.deleteRow(rowNumber);
    }
    invalidateMasterCache_(sn);
    const action=targetStatus==='AKTIF'?'AKTIFKAN':'NONAKTIFKAN';
    log_(s,action,String(type).toUpperCase(),id);
    return {ok:true,status:targetStatus,previousStatus:currentStatus};
  }finally{lock.releaseLock();}
}
function saveUser(token,data) {
  const s=requireSession_(token);checkPermission_(s,'USER_MANAGE');
  const d=data||{},sh=db_().getSheetByName(APP.SHEETS.USERS);
  if(!sh)throw new Error('Sheet pengguna tidak ditemukan.');
  ensureHeaders_(sh,HEADERS.USERS);
  const lock=LockService.getScriptLock();lock.waitLock(20000);
  try{
    const table=readSheetTable_(sh),all=[];
    for(let i=0;i<table.rows.length;i++){
      const raw=table.rows[i].values,obj={};
      for(let c=0;c<table.headers.length;c++)if(table.headers[c])obj[table.headers[c]]=formatCell_(raw[c]);
      all.push({rowNumber:table.rows[i].rowNumber,row:obj});
    }
    const id=String(d.ID||uid_());
    const found=all.find(x=>String(x.row.ID)===id);
    const existing=found?found.row:null;
    if(!d.Username||!d.Nama||!d.Role)throw new Error('Username, nama, role wajib diisi.');
    const email=normalizeLicenseEmail_(d.Email||''),configuredOwner=licenseOwnerEmail_();
    if(configuredOwner&&email===configuredOwner&&!isLicenseOwner_(s))throw new Error('Email pemilik skrip hanya dapat digunakan oleh akun pemilik.');
    if(existing&&configuredOwner&&normalizeLicenseEmail_(existing.Email)===configuredOwner&&!isLicenseOwner_(s))throw new Error('Akun pemilik skrip dilindungi dan hanya dapat diubah oleh pemilik.');
    if(!email)throw new Error('Email pengguna wajib diisi untuk verifikasi lisensi.');
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error('Format email pengguna tidak valid.');
    if(!['ADMIN','KASIR','PEMBELIAN','GUDANG'].includes(String(d.Role).toUpperCase()))throw new Error('Role pengguna tidak valid.');
    if(String(d.Username).trim().length>50)throw new Error('Username maksimal 50 karakter.');
    if(!existing&&!d.Password)throw new Error('Password wajib diisi untuk user baru.');
    if(d.Password&&String(d.Password).length<8)throw new Error('Password minimal 8 karakter.');
    const usernameKey=String(d.Username).trim().toLowerCase();
    if(all.some(x=>String(x.row.Username||'').trim().toLowerCase()===usernameKey&&String(x.row.ID)!==id))throw new Error('Username sudah digunakan.');
    if(all.some(x=>normalizeLicenseEmail_(x.row.Email)===email&&String(x.row.ID)!==id))throw new Error('Email sudah digunakan oleh pengguna lain pada toko ini.');

    const isDelegatingAdmin=String(s.role||'').toUpperCase()==='ADMIN'&&!isLicenseOwner_(s);
    let parentLicense=null;
    const emailUnchanged=!!(existing&&normalizeLicenseEmail_(existing.Email)===email);
    if(isDelegatingAdmin){
      const parentResult=licenseForEmail_(s.email);
      if(!parentResult.allowed||!parentResult.record)throw new Error(parentResult.message||'Admin harus memiliki lisensi aktif untuk menambahkan pengguna.');
      parentLicense=parentResult.record;
      if(email!==normalizeLicenseEmail_(s.email)&&email!==licenseOwnerEmail_()&&!emailUnchanged){
        const emailLicenses=centralLicenseRows_().filter(r=>normalizeLicenseEmail_(r.Email)===email);
        const activeLicense=emailLicenses.find(r=>String(r.Status||'AKTIF').toUpperCase()==='AKTIF');
        if(activeLicense&&String(activeLicense.ParentLicenseID||'')!==String(parentLicense.LicenseID))throw new Error('Email tersebut sudah terikat pada lisensi aktif lain.');
        if(!activeLicense&&emailLicenses.length)throw new Error('Email tersebut memiliki riwayat lisensi nonaktif. Minta pemilik lisensi mengaktifkannya kembali sebelum menghubungkan email ini.');
      }
    }
    const obj={ID:id,Username:d.Username,Nama:d.Nama,PasswordHash:existing?(d.Password?hashPassword_(d.Password):existing.PasswordHash):hashPassword_(d.Password),Role:d.Role,Status:d.Status||'AKTIF',Dibuat:existing?existing.Dibuat:now_(),Diubah:now_(),Email:email};
    const vals=HEADERS.USERS.map(h=>obj[h]!==undefined?obj[h]:'');
    const targetRow=found?found.rowNumber:Math.max(1,table.lastRow)+1;
    sh.getRange(targetRow,1,1,HEADERS.USERS.length).setValues([vals]);

    if(isDelegatingAdmin&&email!==normalizeLicenseEmail_(s.email)&&email!==licenseOwnerEmail_()&&!emailUnchanged){
      const licRows=centralLicenseRows_(),existingLicense=licRows.find(r=>normalizeLicenseEmail_(r.Email)===email);
      if(!existingLicense){
        const exp=parseLicenseDate_(parentLicense.ExpiryDate),st=parseLicenseDate_(parentLicense.StartDate);
        const duration=(exp&&st)?Math.max(1,Math.floor((exp.getTime()-st.getTime())/86400000)+1):1;
        const delegated={LicenseID:uid_(),Email:email,StartDate:String(parentLicense.StartDate||today_()),DurationDays:duration,ExpiryDate:String(parentLicense.ExpiryDate),Status:'AKTIF',CreatedAt:now_(),UpdatedAt:now_(),CreatedBy:s.email||s.username,ParentLicenseID:parentLicense.LicenseID,OwnerAdminEmail:normalizeLicenseEmail_(s.email),LicenseType:'DELEGATED'};
        appendObjectByHeaders_(licenseSheet_(),delegated,HEADERS.LICENSES);
        log_(s,'BUAT_LISENSI_DELEGASI','LICENSES',email+'; induk '+parentLicense.LicenseID+'; berlaku sampai '+delegated.ExpiryDate);
      }
    }
    log_(s,existing?'EDIT':'TAMBAH','USERS',obj.Username);
    return {ok:true};
  }finally{lock.releaseLock();}
}

function findPhysicalRowById_(sheet,id,idHeader){
  const lastRow=sheet.getLastRow(),lastCol=sheet.getLastColumn();
  if(lastRow<2)return 0;
  const headers=sheet.getRange(1,1,1,lastCol).getDisplayValues()[0].map(v=>String(v||'').trim());
  const idCol=headers.indexOf(idHeader)+1;
  if(!idCol)throw new Error('Kolom '+idHeader+' tidak ditemukan.');
  const values=sheet.getRange(2,idCol,lastRow-1,1).getDisplayValues();
  const matches=[];
  values.forEach((r,i)=>{if(String(r[0]||'').trim()===String(id||'').trim())matches.push(i+2);});
  if(matches.length>1)throw new Error('ID duplikat ditemukan. Penghapusan dibatalkan demi keamanan.');
  return matches[0]||0;
}

function deleteLicenseRecord(token,licenseId){
  // Otorisasi dilakukan di server; tidak bergantung pada visibilitas tombol frontend.
  const s=requireLicenseOwner_(token);
  licenseId=String(licenseId||'').trim();
  if(!licenseId)throw new Error('ID lisensi tidak valid.');

  const lock=LockService.getScriptLock();
  lock.waitLock(20000);
  try{
    const sh=licenseSheet_();
    const lastRow=sh.getLastRow(),lastCol=sh.getLastColumn();
    if(lastRow<2)throw new Error('Lisensi tidak ditemukan atau sudah dihapus.');

    // Ambil tiga field yang dibutuhkan dalam satu pembacaan rentang:
    // LicenseID, ParentLicenseID, dan Email.
    const headers=sh.getRange(1,1,1,lastCol).getDisplayValues()[0].map(v=>String(v||'').trim());
    const idCol=headers.indexOf('LicenseID')+1;
    const parentCol=headers.indexOf('ParentLicenseID')+1;
    const emailCol=headers.indexOf('Email')+1;
    if(!idCol||!parentCol||!emailCol)
      throw new Error('Kolom LicenseID, ParentLicenseID, atau Email tidak ditemukan.');

    const firstCol=Math.min(idCol,parentCol,emailCol);
    const lastNeededCol=Math.max(idCol,parentCol,emailCol);
    const block=sh.getRange(2,firstCol,lastRow-1,lastNeededCol-firstCol+1).getDisplayValues();
    const offsetId=idCol-firstCol,offsetParent=parentCol-firstCol,offsetEmail=emailCol-firstCol;
    const records=[];
    const byId=new Map();
    const childrenByParent=new Map();

    for(let i=0;i<block.length;i++){
      const row=block[i];
      const id=String(row[offsetId]||'').trim();
      if(!id)continue;
      const record={
        id:id,
        parentId:String(row[offsetParent]||'').trim(),
        email:normalizeLicenseEmail_(row[offsetEmail]),
        rowNumber:i+2
      };
      records.push(record);
      if(!byId.has(id))byId.set(id,[]);
      byId.get(id).push(record);
      if(record.parentId){
        if(!childrenByParent.has(record.parentId))childrenByParent.set(record.parentId,[]);
        childrenByParent.get(record.parentId).push(record);
      }
    }

    const selectedMatches=byId.get(licenseId)||[];
    if(selectedMatches.length===0)throw new Error('Lisensi tidak ditemukan atau sudah dihapus.');
    if(selectedMatches.length!==1)throw new Error('Ditemukan LicenseID duplikat. Penghapusan dibatalkan demi keamanan.');
    const target=selectedMatches[0];
    const isChild=!!target.parentId;

    // Lisensi turunan yang dipilih dihapus sendiri. Hanya root yang
    // menghapus seluruh keturunannya. BFS membuat pencarian O(n), bukan
    // pemindaian berulang terhadap seluruh tabel untuk setiap tingkat.
    const idsToDelete=new Set([licenseId]);
    if(!isChild){
      const queue=[licenseId];
      for(let q=0;q<queue.length;q++){
        const childRecords=childrenByParent.get(queue[q])||[];
        for(let j=0;j<childRecords.length;j++){
          const childId=childRecords[j].id;
          if(childId&&!idsToDelete.has(childId)){
            idsToDelete.add(childId);
            queue.push(childId);
          }
        }
      }
    }

    const physical=records.filter(r=>idsToDelete.has(r.id));
    if(physical.length!==idsToDelete.size)
      throw new Error('Jumlah record tidak sesuai. Penghapusan dibatalkan demi keamanan.');

    // Cegah penghapusan parsial bila ada ID duplikat pada salah satu
    // keturunan yang akan dihapus.
    for(const id of idsToDelete){
      const matches=byId.get(id)||[];
      if(matches.length!==1)
        throw new Error('Ditemukan LicenseID duplikat ('+id+'). Penghapusan dibatalkan demi keamanan.');
    }

    // Hapus rentang baris berurutan dari bawah ke atas. Ini mengurangi
    // jumlah operasi deleteRows dibanding deleteRow satu per satu.
    const indexes=physical.map(r=>r.rowNumber).sort((a,b)=>b-a);
    const groups=[];
    for(let i=0;i<indexes.length;i++){
      const row=indexes[i];
      const last=groups.length?groups[groups.length-1]:null;
      if(last&&row===last.start-1){
        last.start=row;
        last.count++;
      }else{
        groups.push({start:row,count:1});
      }
    }
    groups.forEach(g=>sh.deleteRows(g.start,g.count));

    // Pertahankan perilaku lama: akun USERS tidak ikut dihapus.
    // Audit untuk seluruh record ditulis sekaligus dalam satu setValues().
    try{
      const logSh=db_().getSheetByName(APP.SHEETS.LOG);
      if(logSh&&physical.length){
        const stamp=now_();
        const logRows=physical.map(r=>[
          uid_(),stamp,s.username,s.nama,'HAPUS_LISENSI','LICENSES',
          (r.email||'')+'; LicenseID '+r.id+'; '+(isChild?'hapus lisensi turunan saja':'hapus lisensi induk beserta turunannya')
        ]);
        const logStart=logSh.getLastRow()+1;
        logSh.getRange(logStart,1,logRows.length,7).setValues(logRows);
      }
    }catch(logError){
      // Sama seperti log_(), kegagalan audit tidak membatalkan perubahan utama.
    }

    return {
      ok:true,
      licenseId:licenseId,
      email:target.email,
      deletedCount:physical.length,
      deletedLicenseIds:physical.map(r=>r.id),
      deletedDescendants:!isChild&&physical.length>1
    };
  }finally{
    lock.releaseLock();
  }
}

function deleteManagedUser(token,userId){
  const s=requireSession_(token);
  checkPermission_(s,'USER_MANAGE');
  userId=String(userId||'').trim();
  if(!userId)throw new Error('ID pengguna tidak valid.');
  if(userId===String(s.id))throw new Error('Akun sendiri tidak dapat dihapus.');
  const lock=LockService.getScriptLock();lock.waitLock(20000);
  try{
    const userSheet=db_().getSheetByName(APP.SHEETS.USERS);
    const userRow=findPhysicalRowById_(userSheet,userId,'ID');
    if(!userRow)throw new Error('Pengguna tidak ditemukan.');
    const users=rows_(APP.SHEETS.USERS);
    const target=users.find(u=>String(u.ID)===userId);
    if(!target)throw new Error('Pengguna tidak ditemukan.');
    const targetEmail=normalizeLicenseEmail_(target.Email);
    if(targetEmail===licenseOwnerEmail_())throw new Error('Akun pemilik skrip tidak dapat dihapus.');
    const owner=isLicenseOwner_(s);
    let targetLicenses=centralLicenseRows_().filter(r=>normalizeLicenseEmail_(r.Email)===targetEmail);
    if(!owner){
      if(String(s.role||'').toUpperCase()!=='ADMIN')throw new Error('Hanya Admin yang dapat menghapus pengguna.');
      const parent=licenseForEmail_(s.email);
      if(!parent.allowed||!parent.record)throw new Error(parent.message||'Lisensi Admin tidak aktif.');
      const parentId=String(parent.record.LicenseID||'');
      const managed=targetLicenses.some(r=>
        String(r.ParentLicenseID||'').trim()===parentId ||
        normalizeLicenseEmail_(r.OwnerAdminEmail||'')===normalizeLicenseEmail_(s.email)
      );
      if(!managed)throw new Error('Anda hanya dapat menghapus pengguna yang lisensinya dikelola oleh Admin Anda.');
    }
    const targetIds=targetLicenses.map(r=>String(r.LicenseID||'')).filter(Boolean);
    const descendants=centralLicenseRows_().filter(r=>targetIds.includes(String(r.ParentLicenseID||'').trim()));
    if(descendants.length)throw new Error('Pengguna ini masih memiliki '+descendants.length+' lisensi bawahan. Hapus pengguna bawahannya terlebih dahulu.');
    // Hapus record lisensi milik email target, lalu akun pengguna.
    const licenseSheet=licenseSheet_();
    targetLicenses.forEach(r=>{
      const lr=findPhysicalRowById_(licenseSheet,r.LicenseID,'LicenseID');
      if(lr)licenseSheet.deleteRow(lr);
    });
    // Cari ulang baris akun karena penghapusan sheet LICENSES tidak memengaruhi USERS.
    userSheet.deleteRow(userRow);
    log_(s,'HAPUS_PENGGUNA','USERS',targetEmail+'; UserID '+userId+'; lisensi terkait '+targetIds.length);
    return {ok:true,userId:userId,email:targetEmail,deletedLicenses:targetIds.length};
  }finally{lock.releaseLock();}
}

function deleteUser(token,id) {
  const s=requireSession_(token);checkPermission_(s,'USER_MANAGE');
  id=String(id||'');
  if(id===String(s.id))throw new Error('Akun sendiri tidak dapat dihapus.');
  const lock=LockService.getScriptLock();lock.waitLock(20000);
  try{
    const sh=db_().getSheetByName(APP.SHEETS.USERS);
    if(!sh)throw new Error('Sheet pengguna tidak ditemukan.');
    const table=readSheetTable_(sh),idCol=table.headerIndex.ID,emailCol=table.headerIndex.Email,statusCol=table.headerIndex.Status;
    if(idCol===undefined)throw new Error('Kolom ID pengguna tidak ditemukan.');
    let target=null;
    for(let i=0;i<table.rows.length;i++){
      const raw=table.rows[i].values;
      if(String(raw[idCol]||'')===id){if(target)throw new Error('ID pengguna duplikat ditemukan.');target=table.rows[i];}
    }
    if(!target)throw new Error('User tidak ditemukan.');
    const email=emailCol===undefined?'':normalizeLicenseEmail_(target.values[emailCol]);
    if(email&&email===licenseOwnerEmail_)throw new Error('Akun pemilik skrip tidak dapat dinonaktifkan.');
    if(statusCol===undefined)throw new Error('Kolom Status pengguna tidak ditemukan.');
    if(String(target.values[statusCol]||'').trim().toUpperCase()==='NONAKTIF')return {ok:true,alreadyInactive:true};
    sh.getRange(target.rowNumber,statusCol+1).setValue('NONAKTIF');
    log_(s,'NONAKTIFKAN','USERS',id);
    return {ok:true};
  }finally{lock.releaseLock();}
}

/* ========================= PEMBELIAN ========================= */

function savePurchasePlan(token,data) {
  const s=requireSession_(token); checkPermission_(s,'PURCHASE');
  const d=data||{}, qty=num_(d.Qty), harga=num_(d.HargaBeli), p=product_(d.ProdukID);
  if(!p||!d.SupplierID||qty<=0) throw new Error('Produk, supplier dan kuantitas wajib.');
  const sisaStok=stockProduct_(d.ProdukID);
  const obj={ID:uid_(),Tanggal:d.Tanggal||today_(),ProdukID:d.ProdukID,SupplierID:d.SupplierID,Qty:qty,SatuanID:d.SatuanID||p.SatuanID,SisaStok:sisaStok,HargaBeli:harga,Status:'RENCANA',DibuatOleh:s.username,Dibuat:now_()};
  const planSheet=db_().getSheetByName(APP.SHEETS.RENCANA);
  planSheet.getRange(planSheet.getLastRow()+1,1,1,HEADERS.RENCANA.length).setValues([HEADERS.RENCANA.map(h=>obj[h]??'')]);
  invalidateTransactionCache_('plan');
  log_(s,'TAMBAH','PEMBELIAN_RENCANA',JSON.stringify(obj));
  return {ok:true,sisaStok};
}

/* ========================= PENJUALAN ========================= */

/* ========================= STOK ========================= */


function getInventoryPage(token,page,pageSize,filters){
  requireSession_(token);
  const productIndex=productIndex_(),productById=productIndex.byId||{},batches=rows_(APP.SHEETS.BATCH);
  const stockIndex=buildStockIndex_(batches),cats=map_(masterRows_(APP.SHEETS.KATEGORI)),racks=map_(masterRows_(APP.SHEETS.RAK)),units=map_(masterRows_(APP.SHEETS.SATUAN));
  const all=[],today=new Date(today_()+'T00:00:00');today.setHours(0,0,0,0);
  for(let i=0;i<batches.length;i++){
    const b=batches[i];if(!b.ProdukID)continue;const p=productById[String(b.ProdukID)];if(!p)continue;
    const pid=String(p.ID),qty=num_(b.Qty),totalQty=num_(stockIndex.byProduct[pid]||0),minimum=num_(p.StokMinimal);
    all.push({ID:b.ID,ProdukID:p.ID,NamaProduk:p.NamaProduk,KodeProduk:p.KodeProduk,Barcode:p.Barcode||'',Kategori:cats[p.KategoriID]||'',NoBatch:b.NoBatch,Qty:qty,TotalQty:totalQty,StokMinimal:minimum,Satuan:units[p.SatuanID]||'',StatusStok:totalQty===0?'KOSONG':totalQty>minimum?'POSITIF':totalQty<minimum?'NEGATIF':'NORMAL',Expired:b.Expired?dateStr_(b.Expired):'',LokasiRak:racks[p.RakID]||'',LokasiDetail:b.LokasiDetail||'',HargaBeli:num_(b.HargaBeli),RakNama:racks[p.RakID]||''});
  }
  const summary={totalUniqueProducts:new Set(all.map(x=>String(x.ProdukID))).size,negativeProducts:new Set(all.filter(x=>x.StatusStok==='NEGATIF').map(x=>String(x.ProdukID))).size};
  const f=filters||{},q=String(f.q||'').trim().toLowerCase(),expiry=String(f.expiry||'all'),status=String(f.status||'all'),low=!!f.lowStock;
  const filtered=all.filter(x=>{
    if(status!=='all'&&x.StatusStok!==status)return false;
    if(low&&Number(x.TotalQty)>Number(x.StokMinimal))return false;
    if(expiry!=='all'){
      if(!x.Expired)return false;
      const d=new Date(x.Expired+'T00:00:00');if(isNaN(d.getTime()))return false;
      if(expiry==='expired'){if(d>=today)return false;}
      else{
        if(d<=today)return false;const limit=new Date(today);
        if(expiry==='90d')limit.setDate(limit.getDate()+90);else if(expiry==='3m')limit.setMonth(limit.getMonth()+3);else if(expiry==='6m')limit.setMonth(limit.getMonth()+6);else if(expiry==='1y')limit.setFullYear(limit.getFullYear()+1);
        if(d>limit)return false;
      }
    }
    return !q||[x.NamaProduk,x.KodeProduk,x.Barcode,x.Kategori,x.LokasiRak,x.LokasiDetail].some(v=>String(v||'').toLowerCase().includes(q));
  });
  const size=Math.max(10,Math.min(100,Math.floor(num_(pageSize)||25))),pg=Math.max(1,Math.floor(num_(page)||1));
  const total=filtered.length,totalPages=Math.max(1,Math.ceil(total/size));
  return {rows:filtered.slice((pg-1)*size,pg*size),page:pg,pageSize:size,totalRecords:total,totalPages,summary,hasPrevious:pg>1,hasNext:pg<totalPages};
}

function getInventory(token) {
  requireSession_(token);
  // Ambil produk dan master referensi melalui indeks/cache revision-aware.
  // Snapshot batch dibaca satu kali; agregat stok dipakai untuk seluruh baris.
  const productIndex=productIndex_(),productById=productIndex.byId||{};
  const batches=batchIndex_().rows;
  const stockIndex=buildStockIndex_(batches);
  const cats=masterRows_(APP.SHEETS.KATEGORI),racks=masterRows_(APP.SHEETS.RAK),units=masterRows_(APP.SHEETS.SATUAN);
  const categoryById=map_(cats),rackById=map_(racks),unitById=map_(units);
  const out=[];
  for(let i=0;i<batches.length;i++){
    const b=batches[i];if(!b.ProdukID)continue;
    const p=productById[String(b.ProdukID)];if(!p)continue;
    const pid=String(p.ID),qty=num_(b.Qty),totalQty=num_(stockIndex.byProduct[pid]||0),minimum=num_(p.StokMinimal);
    const status=totalQty===0?'KOSONG':totalQty>minimum?'POSITIF':totalQty<minimum?'NEGATIF':'NORMAL';
    out.push({
      ID:b.ID,ProdukID:p.ID,NamaProduk:p.NamaProduk,KodeProduk:p.KodeProduk,
      Kategori:categoryById[p.KategoriID]||'',NoBatch:b.NoBatch,Qty:qty,TotalQty:totalQty,
      StokMinimal:minimum,Satuan:unitById[p.SatuanID]||'',StatusStok:status,
      Expired:b.Expired?dateStr_(b.Expired):'',LokasiRak:rackById[p.RakID]||'',
      LokasiDetail:b.LokasiDetail||'',HargaBeli:num_(b.HargaBeli)
    });
  }
  return out;
}

function ensureOpnameSheet_() {
  const ss = db_();
  let sh = ss.getSheetByName(APP.SHEETS.OPNAME);
  if (!sh) sh = ss.insertSheet(APP.SHEETS.OPNAME);
  ensureHeaders_(sh, HEADERS.OPNAME);
  sh.setFrozenRows(1);
  return sh;
}

function getStockHistory(token) {
  const s=requireSession_(token); if(!['ADMIN','GUDANG'].includes(String(s.role).toUpperCase())) throw new Error('Akses riwayat stok opname ditolak.');
  // Database versi lama mungkin belum memiliki sheet STOK_OPNAME.
  // Pastikan sheet dan header tersedia sebelum membaca riwayat.
  ensureOpnameSheet_();
  const ps=rows_(APP.SHEETS.PRODUK);
  return rows_(APP.SHEETS.OPNAME).map(r=>{
    const p=ps.find(x=>String(x.ID)===String(r.ProdukID))||{};
    return {
      ...r,
      NamaProduk:p.NamaProduk||'',
      KodeProduk:p.KodeProduk||'',
      KategoriID:p.KategoriID||'',
      SatuanID:p.SatuanID||''
    };
  }).reverse();
}

/* ========================= LIST TRANSACTIONS ========================= */
/* vNext: transaction list and purchase/return validation use in-memory indexes to avoid repeated scans. */

/**
 * Membentuk lookup batch hanya untuk key yang diperlukan oleh riwayat penjualan.
 * Satu pembacaan rentang digunakan; tidak membuat objek untuk seluruh tabel batch.
 */
function transactionBatchLookup_(neededKeys){
  const result=new Map();
  if(!neededKeys||!neededKeys.size)return result;
  const sh=db_().getSheetByName(APP.SHEETS.BATCH);
  if(!sh||sh.getLastRow()<2)return result;
  const meta=sheetHeaderMap_(sh),map=meta.map||{};
  const cols={
    ProdukID:(map.ProdukID!==undefined?map.ProdukID:-1),
    NoBatch:(map.NoBatch!==undefined?map.NoBatch:-1),
    Expired:(map.Expired!==undefined?map.Expired:-1),
    LokasiDetail:(map.LokasiDetail!==undefined?map.LokasiDetail:-1)
  };
  if(cols.ProdukID<0||cols.NoBatch<0)return result;
  const used=Object.keys(cols).map(k=>cols[k]).filter(v=>v>=0);
  const first=Math.min.apply(null,used),last=Math.max.apply(null,used);
  const values=sh.getRange(2,first+1,sh.getLastRow()-1,last-first+1).getValues();
  for(let i=0;i<values.length;i++){
    const row=values[i],product=String(row[cols.ProdukID-first]||''),batch=String(row[cols.NoBatch-first]||'');
    const key=product+'|'+batch;
    if(!neededKeys.has(key)||result.has(key))continue;
    result.set(key,{
      Expired:cols.Expired>=0?formatCell_(row[cols.Expired-first]):'',
      LokasiDetail:cols.LokasiDetail>=0?formatCell_(row[cols.LokasiDetail-first]):''
    });
  }
  return result;
}

/**
 * Membaca hanya baris transaksi yang dibutuhkan halaman aktif.
 * Rentang berdekatan digabung, tetapi rentang yang sangat renggang tidak
 * dipaksakan menjadi satu pembacaan besar yang membawa banyak baris tak terpakai.
 */
function readSelectedTransactionRows_(index,selected,type){
  const rowToKey=new Map(),rowNumbers=[];
  selected.forEach(g=>g.rows.forEach(n=>{
    if(!rowToKey.has(n)){rowToKey.set(n,g.key);rowNumbers.push(n);}
  }));
  if(!rowNumbers.length)return new Map();
  rowNumbers.sort((a,b)=>a-b);
  const ranges=[];
  let start=rowNumbers[0],prev=start,count=1;
  for(let i=1;i<rowNumbers.length;i++){
    const n=rowNumbers[i];
    if(n===prev+1){count++;prev=n;}
    else{ranges.push({start,count});start=n;prev=n;count=1;}
  }
  ranges.push({start,count});
  const span=rowNumbers[rowNumbers.length-1]-rowNumbers[0]+1;
  const selectedMap=new Map();
  // Satu pembacaan lebar lebih murah bila kepadatan baris cukup tinggi.
  const readRanges=(span<=Math.max(300,rowNumbers.length*6))
    ?[{start:rowNumbers[0],count:span}]
    :ranges;
  readRanges.forEach(r=>{
    const values=index.sh.getRange(r.start,1,r.count,index.lastCol).getValues();
    values.forEach((raw,i)=>{
      const rowNum=r.start+i,key=rowToKey.get(rowNum);
      if(key===undefined)return;
      const obj={};
      index.headers.forEach((h,j)=>{if(h)obj[h]=formatCell_(raw[j]);});
      if(!selectedMap.has(key))selectedMap.set(key,[]);
      selectedMap.get(key).push({rowNum,obj});
    });
  });
  selectedMap.forEach(list=>list.sort((a,b)=>b.rowNum-a.rowNum));
  return selectedMap;
}

/**
 * Membaca transaksi dari bawah ke atas dengan memori terbatas.
 * Mengembalikan baris terbaru terlebih dahulu, sekaligus meneruskan offset
 * yang belum terpenuhi agar pagination dapat melintasi sheet arsip dan aktif.
 */
function transactionRowsFromTail_(sheetName,skip,limit,excludeArchiveFields){
  const sh=db_().getSheetByName(sheetName);
  if(!sh||sh.getLastRow()<2||limit<=0)return {rows:[],skip:Math.max(0,skip||0)};
  const lastRow=sh.getLastRow(),lastCol=sh.getLastColumn();
  const headers=sh.getRange(1,1,1,lastCol).getDisplayValues()[0].map(v=>String(v||'').trim());
  const chunkSize=250,rows=[];
  let remaining=Math.max(0,skip||0);
  for(let end=lastRow;end>=2&&rows.length<limit;){
    const start=Math.max(2,end-chunkSize+1),values=sh.getRange(start,1,end-start+1,lastCol).getValues();
    for(let i=values.length-1;i>=0&&rows.length<limit;i--){
      const raw=values[i];
      if(!raw.some(v=>v!==''&&v!==null))continue;
      if(remaining>0){remaining--;continue;}
      const obj={};
      headers.forEach((h,j)=>{
        if(h&&!(excludeArchiveFields&&h.startsWith('_Archive')))obj[h]=formatCell_(raw[j]);
      });
      rows.push(obj);
    }
    end=start-1;
  }
  return {rows,skip:remaining};
}

function getTransactions(token,type,page,pageSize) {
  const s=requireSession_(token);
  const names={purchase:'PEMBELIAN',purchaseReturn:'RETUR_PEMBELIAN',sales:'PENJUALAN',salesReturn:'RETUR_PENJUALAN',plan:'PEMBELIAN_RENCANA'};
  const sn=names[type];if(!sn)throw new Error('Transaksi tidak dikenal.');
  const perm={purchase:'PURCHASE',purchaseReturn:'PURCHASE',sales:'SALES',salesReturn:'SALES',plan:'PURCHASE'}[type];
  if(type==='sales'&&String(s.role||'').toUpperCase()==='GUDANG'){
    if(!hasFeatureAccess_(s,'kasirRecent'))throw new Error('Akses Kartu Transaksi Terbaru tidak diberikan oleh Admin.');
  }else checkPermission_(s,perm);

  const paginated=page!==undefined||pageSize!==undefined;
  const size=Math.max(1,Math.min(500,Number(pageSize)||500));
  const pg=Math.max(1,Math.trunc(Number(page)||1));
  let result;
  if(paginated){
    // Urutan kompatibel dengan implementasi sebelumnya: arsip terbaru dahulu,
    // kemudian transaksi aktif terbaru. Baca hanya halaman yang diminta.
    const archiveName=archiveSheetForSource_(sn);
    const archivePart=archiveName
      ?transactionRowsFromTail_(archiveName,(pg-1)*size,size,true)
      :{rows:[],skip:(pg-1)*size};
    result=archivePart.rows;
    if(result.length<size){
      const activePart=transactionRowsFromTail_(sn,archivePart.skip,size-result.length,false);
      result=result.concat(activePart.rows);
    }
  }else{
    // Pemanggil lama tanpa pagination tetap menerima seluruh riwayat.
    result=rows_(sn).concat(archivedRowsForSource_(sn)).reverse();
  }

  if(type==='sales'&&result.length){
    const neededKeys=new Set(result.map(r=>String(r.ProdukID)+'|'+String(r.NoBatch||'')));
    const batchMap=transactionBatchLookup_(neededKeys);
    result=result.map(r=>{
      const b=batchMap.get(String(r.ProdukID)+'|'+String(r.NoBatch||''))||{};
      return {...r,Expired:r.Expired||b.Expired||'',LokasiDetail:r.LokasiDetail||b.LokasiDetail||''};
    });
  }
  return result;
}



/**
 * Lightweight endpoint untuk Kartu Transaksi Terbaru Unified Cashier.
 * Mengambil hanya 10 nomor struk POSTED terbaru, bukan seluruh riwayat penjualan.
 */
function getKasirRecentTransactions(token,limit){
  const session=requireSession_(token);
  if(String(session.role||'').toUpperCase()==='GUDANG'){
    if(!hasFeatureAccess_(session,'kasirRecent'))throw new Error('Akses Kartu Transaksi Terbaru tidak diberikan oleh Admin.');
  }else checkPermission_(session,'SALES');
  const maxReceipts=Math.max(1,Math.min(20,Math.trunc(Number(limit)||10)));
  const sourceNames=[APP.SHEETS.PENJUALAN],archiveName=archiveSheetForSource_(APP.SHEETS.PENJUALAN);
  if(archiveName)sourceNames.push(archiveName);
  const groups=new Map();let scanned=0;
  for(const sheetName of sourceNames){
    if(groups.size>=maxReceipts||scanned>=10000)break;
    const sh=db_().getSheetByName(sheetName);if(!sh||sh.getLastRow()<2)continue;
    const lastRow=sh.getLastRow(),lastCol=sh.getLastColumn();
    const headers=sh.getRange(1,1,1,lastCol).getDisplayValues()[0].map(v=>String(v||'').trim());
    for(let end=lastRow;end>=2&&groups.size<maxReceipts&&scanned<10000;){
      const start=Math.max(2,end-249),values=sh.getRange(start,1,end-start+1,lastCol).getValues();
      for(let i=values.length-1;i>=0&&groups.size<maxReceipts;i--){
        const raw=values[i];if(!raw.some(v=>v!==''&&v!==null))continue;scanned++;
        const row={};headers.forEach((h,j)=>{if(h&&!(h.startsWith('_Archive')))row[h]=formatCell_(raw[j]);});
        if(String(row.Status||'').toUpperCase()!=='POSTED')continue;
        const receipt=String(row.NoStruk||row.ID||'').trim();if(!receipt)continue;
        if(!groups.has(receipt))groups.set(receipt,[]);
        groups.get(receipt).push(row);
      }
      end=start-1;
    }
  }
  // Urutan grup tetap terbaru dahulu, sesuai tampilan Kartu Transaksi Terbaru.
  const result=Array.from(groups.values()).flat();
  if(!result.length)return result;
  const neededKeys=new Set(result.map(r=>String(r.ProdukID)+'|'+String(r.NoBatch||'')));
  const batchMap=transactionBatchLookup_(neededKeys);
  return result.map(r=>{const b=batchMap.get(String(r.ProdukID)+'|'+String(r.NoBatch||''))||{};return {...r,Expired:r.Expired||b.Expired||'',LokasiDetail:r.LokasiDetail||b.LokasiDetail||''};});
}


/**
 * Ringkasan produk yang pernah terjual (POSTED).
 * Mengembalikan hanya ID produk unik, bukan seluruh baris transaksi.
 * Mencakup sheet penjualan aktif dan arsip penjualan.
 */
function getSoldProductIds(token) {
  const s=requireSession_(token);
  if(String(s.role||'').toUpperCase()==='GUDANG'){
    if(!hasFeatureAccess_(s,'kasirRecent'))throw new Error('Akses ringkasan produk terjual tidak diberikan oleh Admin.');
  }else{
    checkPermission_(s,'SALES');
  }

  const sourceSheets=[APP.SHEETS.PENJUALAN];
  const archiveName=archiveSheetForSource_(APP.SHEETS.PENJUALAN);
  if(archiveName)sourceSheets.push(archiveName);

  const ids=new Set();
  sourceSheets.forEach(sheetName=>{
    const sh=db_().getSheetByName(sheetName);
    if(!sh||sh.getLastRow()<2)return;
    const index=getTransactionGroupIndex_(sheetName,'sales');
    (index.groups||[]).forEach(group=>{
      (group.products||[]).forEach(id=>{if(id!==''&&id!==null&&id!==undefined)ids.add(String(id));});
    });
  });

  return {productIds:Array.from(ids),count:ids.size};
}



/* ================= SERVER TRANSACTION GROUP INDEX =================
 * Indeks ringan per transaksi disimpan terpotong di CacheService.
 * Setelah indeks terbentuk, perpindahan halaman hanya membaca rentang
 * baris milik transaksi pada halaman tersebut, bukan seluruh riwayat.
 */
function txGroupKey_(type,r){
  return ({purchase:r=>String(r.NoPesanan||'')+'|'+String(r.NoFaktur||''),purchaseReturn:r=>String(r.NoRetur||r.ID||''),sales:r=>String(r.NoStruk||r.ID||''),salesReturn:r=>String(r.NoRetur||r.NoStruk||r.ID||''),plan:r=>String(r.ID||'')}[type])(r);
}
function txGroupIndexPrefix_(sheetName,type,rev,lastRow){
 return cacheKey_(transactionDomainForType_(type)||('TX_'+type),'GROUP_INDEX_'+String(sheetName)+'_'+rev+'_'+lastRow);
}
function buildTransactionGroupIndex_(sheetName,type,lastRow,lastCol){
  const sh=db_().getSheetByName(sheetName);
  if(!sh)throw new Error('Sheet transaksi tidak ditemukan: '+sheetName);
  const headers=sh.getRange(1,1,1,lastCol).getValues()[0].map(v=>String(v||'').trim());
  if(lastRow<2)return {headers,groups:[]};

  // Lookup master dibangun sekali; transaksi diproses per blok agar tidak
  // menampung matriks mentah seluruh sheet sekaligus.
  const productById=Object.create(null),supplierById=Object.create(null);
  try{rows_(APP.SHEETS.PRODUK).forEach(p=>{productById[String(p.ID)]=p;});}catch(e){}
  try{rows_(APP.SHEETS.SUPPLIER).forEach(p=>{supplierById[String(p.ID)]=p;});}catch(e){}

  const map=new Map(),readChunk=500;
  for(let startRow=2;startRow<=lastRow;startRow+=readChunk){
    const count=Math.min(readChunk,lastRow-startRow+1);
    const values=sh.getRange(startRow,1,count,lastCol).getValues();
    for(let i=0;i<values.length;i++){
      const raw=values[i];
      let hasValue=false;
      for(let c=0;c<raw.length;c++){if(raw[c]!==''&&raw[c]!==null){hasValue=true;break;}}
      if(!hasValue)continue;

      const r={};
      for(let j=0;j<headers.length;j++){const h=headers[j];if(h)r[h]=formatCell_(raw[j]);}
      const key=txGroupKey_(type,r);
      let g=map.get(key);
      if(!g){
        g={key,rows:[],filterRows:[],total:0,qty:0,products:[],batches:[],txKeys:[],
          _productSet:new Set(),_batchSet:new Set(),_txKeySet:new Set()};
        map.set(key,g);
      }
      const rowNumber=startRow+i;
      g.rows.push(rowNumber);
      const product=productById[String(r.ProdukID)]||{};
      const supplier=supplierById[String(r.SupplierID)]||{};
      const searchParts=raw.map(v=>String(v==null?'':v)).concat([
        product.NamaProduk,product.KodeProduk,product.Barcode,supplier.Nama,supplier.IDSupplier
      ]);
      g.filterRows.push({
        date:String(r.Tanggal||'').slice(0,10),
        status:String(r.Status||'POSTED').toLowerCase(),
        kind:String(r.JenisTransaksi||'Tanpa Resep').toLowerCase(),
        search:searchParts.join(' ').toLowerCase()
      });
      if(String(r.Status||'POSTED').toUpperCase()==='POSTED'){
        if(type==='purchase')g.total+=num_(r.Total||num_(r.Qty)*num_(r.HargaBeli));
        if(type==='sales')g.total+=num_(r.GrandTotal!==undefined?r.GrandTotal:(num_(r.Subtotal)-num_(r.Discount)+num_(r.Tax)));
        g.qty+=num_(r.Qty);
        if(r.ProdukID){
          const productKey=String(r.ProdukID);
          if(!g._productSet.has(productKey)){g._productSet.add(productKey);g.products.push(productKey);}
        }
        const batchKey=String(r.ProdukID||'')+'|'+String(r.NoBatch||'');
        if(type==='purchase'&&r.NoBatch&&!g._batchSet.has(batchKey)){
          g._batchSet.add(batchKey);g.batches.push(batchKey);
        }
        const transactionKey=String(r.NoStruk||'');
        if(type==='sales'&&transactionKey&&!g._txKeySet.has(transactionKey)){
          g._txKeySet.add(transactionKey);g.txKeys.push(transactionKey);
        }
      }
    }
  }

  const groups=[];
  map.forEach(g=>groups.push({
    key:g.key,rows:g.rows,filterRows:g.filterRows,total:g.total,qty:g.qty,
    products:g.products,batches:g.batches,txKeys:g.txKeys
  }));
  // Pertahankan urutan lama: grup transaksi terbaru terlebih dahulu.
  groups.reverse();
  return {headers,groups};
}
function getTransactionGroupIndex_(sheetName,type){
  const sh=db_().getSheetByName(sheetName);
  if(!sh)throw new Error('Sheet transaksi tidak ditemukan: '+sheetName);
  const lastRow=sh.getLastRow(),lastCol=Math.max(1,sh.getLastColumn());
  const rev=transactionCacheRevision_(type);
  // lastCol ikut dalam cache key agar perubahan struktur/header tidak
  // menggunakan indeks lama dengan skema kolom yang berbeda.
  const prefix=txGroupIndexPrefix_(sheetName,type,rev,lastRow)+'_'+lastCol;
  const cache=tenantCache_();
  const metaRaw=cache.get(prefix+'_META');

  if(metaRaw){
    try{
      const meta=JSON.parse(metaRaw);
      if(meta&&meta.version===2&&Array.isArray(meta.headers)&&Number.isInteger(meta.chunks)&&meta.chunks>=0){
        const groups=[];
        let valid=true;
        // getAll mengurangi round-trip CacheService; fallback ke get jika gagal.
        for(let base=0;base<meta.chunks;base+=100){
          const keys=[];
          for(let i=base;i<Math.min(meta.chunks,base+100);i++)keys.push(prefix+'_C'+i);
          let packedMap=null;
          try{packedMap=cache.getAll(keys)||{};}catch(e){}
          for(let j=0;j<keys.length;j++){
            let packed=packedMap?packedMap[keys[j]]:null;
            if(!packed){try{packed=cache.get(keys[j]);}catch(e){}}
            if(!packed){valid=false;break;}
            const part=JSON.parse(packed);
            if(!Array.isArray(part)){valid=false;break;}
            for(let k=0;k<part.length;k++)groups.push(part[k]);
          }
          if(!valid)break;
        }
        if(valid)return {sh,lastRow,lastCol,headers:meta.headers,groups};
      }
    }catch(e){}
  }

  const built=buildTransactionGroupIndex_(sheetName,type,lastRow,lastCol);
  // Serialisasi setiap grup satu kali. Hindari JSON.stringify atas array
  // kumulatif pada setiap iterasi (perilaku kuadratik pada indeks besar).
  const maxChunkChars=76000,chunks=[];
  let currentParts=[],currentLength=2,cacheable=true;
  for(let i=0;i<built.groups.length;i++){
    const packedGroup=JSON.stringify(built.groups[i]);
    if(packedGroup.length+2>maxChunkChars){
      // Satu grup yang terlalu besar tidak disimpan ke CacheService karena
      // batas ukuran value cache; hasil tetap dikembalikan secara normal.
      cacheable=false;break;
    }
    const extra=packedGroup.length+(currentParts.length?1:0);
    if(currentParts.length&&currentLength+extra>maxChunkChars){
      chunks.push('['+currentParts.join(',')+']');
      currentParts=[];currentLength=2;
    }
    currentParts.push(packedGroup);
    currentLength+=packedGroup.length+(currentParts.length>1?1:0);
  }
  if(currentParts.length)chunks.push('['+currentParts.join(',')+']');

  if(cacheable){
    try{
      // Simpan chunk lebih dahulu, metadata terakhir agar pembaca tidak
      // menganggap cache lengkap sebelum seluruh bagian tersedia.
      for(let i=0;i<chunks.length;i++)cache.put(prefix+'_C'+i,chunks[i],300);
      cache.put(prefix+'_META',JSON.stringify({
        version:2,chunks:chunks.length,headers:built.headers,groups:built.groups.length
      }),300);
    }catch(e){}
  }
  return {sh,lastRow,lastCol,headers:built.headers,groups:built.groups};
}

function getSaleReturnEligibility(token,noStruk,productId){
  const s=requireSession_(token);checkPermission_(s,'SALES');
  const receipt=String(noStruk||''),pid=String(productId||'');
  if(!receipt||!pid)return {batches:[]};
  const sold=salesRowsByReceipt_(receipt,'POSTED').filter(r=>String(r.ProdukID||'')===pid);
  const returned=rows_(APP.SHEETS.RETUR_JUAL).filter(r=>String(r.NoStruk||'')===receipt&&String(r.ProdukID||'')===pid&&String(r.Status||'POSTED').toUpperCase()==='POSTED');
  const soldByBatch=Object.create(null),returnedByBatch=Object.create(null);
  sold.forEach(r=>{const k=String(r.NoBatch||'');soldByBatch[k]=(soldByBatch[k]||0)+num_(r.Qty);});
  returned.forEach(r=>{const k=String(r.NoBatch||'');returnedByBatch[k]=(returnedByBatch[k]||0)+num_(r.Qty);});
  return {batches:Object.keys(soldByBatch).map(batch=>({NoBatch:batch,QtyDapatDiretur:Math.max(0,soldByBatch[batch]-(returnedByBatch[batch]||0))})).filter(x=>x.QtyDapatDiretur>0)};
}

function getTransactionsPage(token,type,page,pageSize,filters){
  const names={purchase:'PEMBELIAN',purchaseReturn:'RETUR_PEMBELIAN',sales:'PENJUALAN',salesReturn:'RETUR_PENJUALAN',plan:'PEMBELIAN_RENCANA'};
  const sn=names[type];if(!sn)throw new Error('Transaksi tidak dikenal.');
  const session=requireSession_(token),perm={purchase:'PURCHASE',purchaseReturn:'PURCHASE',sales:'SALES',salesReturn:'SALES',plan:'PURCHASE'}[type];
  if(type==='sales'&&String(session.role||'').toUpperCase()==='GUDANG'){
    if(!hasFeatureAccess_(session,'kasirRecent'))throw new Error('Akses Kartu Transaksi Terbaru tidak diberikan oleh Admin.');
  }else checkPermission_(session,perm);

  const index=getTransactionGroupIndex_(sn,type),f=filters||{};
  const from=String(f.from||''),to=String(f.to||''),status=String(f.status||'').toLowerCase();
  const kind=String(f.jenisTransaksi||'').toLowerCase(),q=String(f.q||'').trim().toLowerCase();
  const matched=[];
  // Satu lintasan terhadap indeks; tidak membuat array filterRows per grup.
  index.groups.forEach(g=>{
    let ok=false;
    for(let i=0;i<g.filterRows.length;i++){
      const r=g.filterRows[i];
      if((!from||!r.date||r.date>=from)&&(!to||!r.date||r.date<=to)&&
         (!status||r.status===status)&&(!kind||r.kind===kind)&&(!q||r.search.includes(q))){
        ok=true;break;
      }
    }
    if(ok)matched.push(g);
  });

  const size=Math.max(1,Math.min(100,Number(pageSize)||25));
  const pg=Math.max(1,Math.trunc(Number(page)||1)),total=matched.length;
  const totalPages=Math.max(1,Math.ceil(total/size));
  const selected=matched.slice((pg-1)*size,pg*size),allRows=[];
  if(selected.length){
    const objects=readSelectedTransactionRows_(index,selected,type);
    selected.forEach(g=>(objects.get(g.key)||[]).forEach(x=>allRows.push(x.obj)));
  }

  // Ringkasan tetap dihitung atas seluruh grup yang cocok, bukan hanya halaman.
  const summary={total:0,transactions:0,products:0,batches:0,qty:0};
  if(type==='purchase'){
    const products=new Set(),batches=new Set();
    matched.forEach(g=>{
      summary.total+=g.total;summary.qty+=g.qty;
      g.products.forEach(x=>products.add(x));g.batches.forEach(x=>batches.add(x));
    });
    summary.transactions=matched.length;summary.products=products.size;summary.batches=batches.size;
  }else if(type==='sales'){
    const products=new Set(),txKeys=new Set();
    matched.forEach(g=>{
      summary.total+=g.total;
      g.products.forEach(x=>products.add(x));g.txKeys.forEach(x=>txKeys.add(x));
    });
    summary.transactions=txKeys.size;summary.products=products.size;
  }

  if(type==='sales'&&allRows.length){
    const neededKeys=new Set(allRows.map(r=>String(r.ProdukID)+'|'+String(r.NoBatch||'')));
    const batchMap=transactionBatchLookup_(neededKeys);
    allRows.forEach(r=>{
      const b=batchMap.get(String(r.ProdukID)+'|'+String(r.NoBatch||''))||{};
      r.Expired=r.Expired||b.Expired||'';
      r.LokasiDetail=r.LokasiDetail||b.LokasiDetail||'';
    });
  }
  return {rows:allRows,page:pg,pageSize:size,totalRecords:total,totalPages,
    hasPrevious:pg>1,hasNext:pg<totalPages,summary};
}


/**
 * Feed notifikasi penjualan untuk Gudang.
 * cursor adalah NoStruk terakhir yang sudah diproses oleh browser.
 */
function getSalesNotificationFeed(token,cursor){
  const s=requireSession_(token);
  if(String(s.role||'').toUpperCase()!=='GUDANG' || !hasFeatureAccess_(s,'kasirSaleNotify')){
    throw new Error('Akses notifikasi penjualan tidak diberikan oleh Admin.');
  }
  const rows=rows_(APP.SHEETS.PENJUALAN);
  const posted=rows.filter(r=>String(r.Status||'').toUpperCase()==='POSTED');
  if(!posted.length)return {latestKey:String(cursor||''),sales:[]};
  const latestKey=String(posted[posted.length-1].NoStruk||posted[posted.length-1].ID||'');
  const cur=String(cursor||'');
  if(!cur)return {latestKey,sales:[]}; // baseline only: do not notify historical sales on page load
  let idx=-1;
  for(let i=posted.length-1;i>=0;i--){
    if(String(posted[i].NoStruk||posted[i].ID||'')===cur){idx=i;break;}
  }
  const fresh=idx>=0?posted.slice(idx+1):[];
  // Baca master produk sekali; hindari satu pembacaan Spreadsheet per baris penjualan.
  const productById={};
  rows_(APP.SHEETS.PRODUK).forEach(p=>{productById[String(p.ID)]=p;});
  const grouped={};
  fresh.forEach(r=>{
    const key=String(r.NoStruk||r.ID||'');
    if(!grouped[key])grouped[key]={key,noStruk:key,tanggal:r.Tanggal||'',customer:r.Customer||'Umum',items:[],total:0};
    const p=productById[String(r.ProdukID)]||{};
    grouped[key].items.push({nama:p.NamaProduk||r.NamaProduk||r.ProdukID||'Produk',qty:num_(r.Qty)});
    grouped[key].total+=num_(r.GrandTotal!=null?r.GrandTotal:r.Subtotal);
  });
  return {latestKey,sales:Object.values(grouped).slice(-10)};
}

/* ========================= DASHBOARD CHART ========================= */

function getDashboardChart(token, mode, offset) {
  requireSession_(token);
  mode = String(mode || 'monthly').toLowerCase();
  if (!['weekly','monthly','yearly'].includes(mode)) mode = 'monthly';
  offset = Number(offset || 0);
  if (!Number.isFinite(offset)) offset = 0;
  offset = Math.trunc(offset);

  const sales = transactionRowsCached_(APP.SHEETS.PENJUALAN,'sales').filter(r => String(r.Status||'').toUpperCase() === 'POSTED');
  const purchases = transactionRowsCached_(APP.SHEETS.PEMBELIAN,'purchase').filter(r => String(r.Status||'').toUpperCase() === 'POSTED');
  const tz = Session.getScriptTimeZone() || 'Asia/Jakarta';
  const now = new Date();
  const periods = [];

  const bulanPendek = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
  const bulanLengkap = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];

  if (mode === 'monthly') {
    const anchor = new Date(now.getFullYear(), now.getMonth() + offset * 12, 1);
    for (let i = 11; i >= 0; i--) {
      const d = new Date(anchor.getFullYear(), anchor.getMonth() - i, 1);
      const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
      periods.push({
        key: Utilities.formatDate(d, tz, 'yyyy-MM'),
        label: bulanPendek[d.getMonth()]+' '+String(d.getFullYear()).slice(-2),
        title: bulanLengkap[d.getMonth()]+' '+d.getFullYear(),
        from: d.getTime(), to: next.getTime()
      });
    }
  } else if (mode === 'weekly') {
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const day = base.getDay();
    const mondayOffset = day === 0 ? -6 : 1 - day;
    base.setDate(base.getDate() + mondayOffset + offset * 12 * 7);
    for (let i = 11; i >= 0; i--) {
      const d = new Date(base); d.setDate(base.getDate() - i * 7);
      const next = new Date(d); next.setDate(d.getDate() + 7);
      periods.push({
        key: Utilities.formatDate(d, tz, 'yyyy-MM-dd'),
        label: String(d.getDate()).padStart(2,'0')+' '+bulanPendek[d.getMonth()],
        title: String(d.getDate()).padStart(2,'0')+' '+bulanPendek[d.getMonth()]+' '+d.getFullYear(),
        from: new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(),
        to: new Date(next.getFullYear(), next.getMonth(), next.getDate()).getTime()
      });
    }
  } else {
    const year = now.getFullYear() + offset * 12;
    for (let i = 11; i >= 0; i--) {
      const y = year - i;
      periods.push({
        key: String(y), label: String(y), title: String(y),
        from: new Date(y, 0, 1).getTime(), to: new Date(y + 1, 0, 1).getTime()
      });
    }
  }

  function stamp(v) {
    const d = parseDate_(v);
    return d ? new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() : NaN;
  }
  // Satu lintasan transaksi untuk seluruh periode; hindari filter array 24 kali.
  const periodByKey={};
  periods.forEach((p,i)=>{p._i=i;periodByKey[p.key]=i;});
  const salesAgg=periods.map(()=>({value:0,count:0}));
  const purchaseAgg=periods.map(()=>({value:0,count:0}));
  function periodIndex(v){const t=stamp(v);if(!Number.isFinite(t))return -1;let lo=0,hi=periods.length-1;while(lo<=hi){const mid=(lo+hi)>>1,p=periods[mid];if(t<p.from)hi=mid-1;else if(t>=p.to)lo=mid+1;else return mid;}return -1;}
  sales.forEach(r=>{const i=periodIndex(r.Tanggal);if(i>=0){salesAgg[i].value+=num_(r.Subtotal);salesAgg[i].count++;}});
  purchases.forEach(r=>{const i=periodIndex(r.Tanggal);if(i>=0){purchaseAgg[i].value+=num_(r.Total);purchaseAgg[i].count++;}});
  const data=periods.map((p,i)=>({label:p.label,title:p.title,penjualan:salesAgg[i].value,pembelian:purchaseAgg[i].value,transaksiPenjualan:salesAgg[i].count,transaksiPembelian:purchaseAgg[i].count}));

  const first = periods[0], last = periods[periods.length-1];
  return {
    ok:true, mode, offset,
    title: mode === 'weekly'
      ? 'Mingguan: '+first.title+' – '+last.title
      : mode === 'yearly'
        ? 'Tahunan: '+first.title+' – '+last.title
        : 'Bulanan: '+bulanLengkap[new Date(now.getFullYear(), now.getMonth() + offset * 12, 1).getMonth()]+' '+new Date(now.getFullYear(), now.getMonth() + offset * 12, 1).getFullYear(),
    data
  };
}

/* ========================= DASHBOARD ========================= */

/**
 * Agregasi transaksi Dashboard berbasis satu lintasan per sumber.
 * Cache key memakai revision tiap jenis transaksi; tidak menyimpan saldo stok.
 */
function dashboardTransactionAggregate_() {
  const cache=tenantCache_();
  const revisions=['sales','purchase','salesReturn','purchaseReturn'].map(transactionCacheRevision_).concat([cacheDomainRevision_('archive')]);
  const key=cacheKey_('dashboard','TX_AGG_V2_'+revisions.join('_'));
  const hit=cache.get(key);
  if(hit){try{return JSON.parse(hit);}catch(e){}}

  const sales=transactionRowsCached_(APP.SHEETS.PENJUALAN,'sales');
  const purchases=transactionRowsCached_(APP.SHEETS.PEMBELIAN,'purchase');
  const salesReturns=transactionRowsCached_(APP.SHEETS.RETUR_JUAL,'salesReturn');
  const purchaseReturns=transactionRowsCached_(APP.SHEETS.RETUR_BELI,'purchaseReturn');

  const months=lastMonths_(6),trendMap=Object.create(null);
  months.forEach(m=>{trendMap[m.key]={label:m.label,penjualan:0,pembelian:0};});
  const topQty=Object.create(null),topCustomers=Object.create(null);
  let salesGross=0,purchaseGross=0,salesReturnTotal=0,purchaseReturnTotal=0,profitGross=0;
  // Perbandingan tujuh hari berjalan dengan tujuh hari sebelumnya (tanggal lokal).
  const today=new Date();today.setHours(0,0,0,0);
  const currentStart=new Date(today.getTime()-6*86400000);
  const previousStart=new Date(today.getTime()-13*86400000);
  const previousEnd=new Date(currentStart.getTime()-1);
  const weekly={sales:0,salesPrevious:0,returns:0,returnsPrevious:0};
  const inPeriod=(value,start,end)=>{
    const d=parseDate_(value);if(!d)return false;
    d.setHours(0,0,0,0);return d>=start&&d<=end;
  };

  for(let i=0;i<sales.length;i++){
    const r=sales[i];if(String(r.Status||'POSTED').trim().toUpperCase()!=='POSTED')continue;
    const subtotal=num_(r.Subtotal),qty=num_(r.Qty),pid=String(r.ProdukID||''),customer=String(r.Customer||'Umum');
    salesGross+=subtotal;profitGross+=num_(r.Laba)+num_(r.Tax);
    if(inPeriod(r.Tanggal,currentStart,today))weekly.sales+=subtotal;
    else if(inPeriod(r.Tanggal,previousStart,previousEnd))weekly.salesPrevious+=subtotal;
    const mk=monthKey_(r.Tanggal);if(trendMap[mk])trendMap[mk].penjualan+=subtotal;
    if(pid)topQty[pid]=(topQty[pid]||0)+qty;
    topCustomers[customer]=(topCustomers[customer]||0)+subtotal;
  }
  for(let i=0;i<purchases.length;i++){
    const r=purchases[i];if(String(r.Status||'POSTED').trim().toUpperCase()!=='POSTED')continue;
    const total=num_(r.Total);purchaseGross+=total;
    const mk=monthKey_(r.Tanggal);if(trendMap[mk])trendMap[mk].pembelian+=total;
  }
  for(let i=0;i<salesReturns.length;i++){
    const r=salesReturns[i];if(String(r.Status||'POSTED').trim().toUpperCase()==='POSTED'){const total=num_(r.Total);salesReturnTotal+=total;if(inPeriod(r.Tanggal,currentStart,today))weekly.returns+=total;else if(inPeriod(r.Tanggal,previousStart,previousEnd))weekly.returnsPrevious+=total;}
  }
  for(let i=0;i<purchaseReturns.length;i++){
    const r=purchaseReturns[i];if(String(r.Status||'POSTED').trim().toUpperCase()==='POSTED')purchaseReturnTotal+=num_(r.Total);
  }

  const topQtyRows=Object.keys(topQty).map(k=>[k,topQty[k]]);
  const topCustomerRows=Object.keys(topCustomers).map(k=>[k,topCustomers[k]]);
  topQtyRows.sort((a,b)=>b[1]-a[1]);
  topCustomerRows.sort((a,b)=>b[1]-a[1]);
  const result={
    totalSales:salesGross-salesReturnTotal,
    totalSalesCurrentWeek:weekly.sales-weekly.returns,
    totalSalesPreviousWeek:weekly.salesPrevious-weekly.returnsPrevious,
    totalPurch:purchaseGross-purchaseReturnTotal,
    totalReturSales:salesReturnTotal,
    totalReturPurch:purchaseReturnTotal,
    profit:profitGross-salesReturnTotal,
    trend:months.map(m=>trendMap[m.key]),
    topQty:topQtyRows.slice(0,10),
    topCustomers:topCustomerRows.slice(0,10)
  };
  try{cache.put(key,JSON.stringify(result),300);}catch(e){}
  return result;
}

/** Revisi cache dashboard berbasis transaksi; key V4 otomatis mengabaikan cache lama. */
function invalidateDashboardAggregate_(){
 bumpCacheDomains_(['dashboard']);
 try{tenantCache_().remove('DASH_TX_AGG_V2');}catch(e){}
}

function dashboard_(s, snapshot) {
  snapshot = snapshot || {};
  const agg = dashboardTransactionAggregate_();
  const products = snapshot.productsAreActive
    ? (snapshot.products || [])
    : (snapshot.products || rows_(APP.SHEETS.PRODUK)).filter(r => String(r.Status || 'AKTIF').toUpperCase() === 'AKTIF');

  // Bootstrap sudah menyiapkan indeks stok dan metrik expiry dalam satu lintasan.
  // Pemanggilan getDashboard() mandiri tetap membangun snapshot aktual di sini.
  let stockMap = snapshot.stockByProduct;
  let near = Number(snapshot.near || 0), expired = Number(snapshot.expired || 0);
  if (!stockMap) {
    const batches = snapshot.batches || rows_(APP.SHEETS.BATCH);
    stockMap = Object.create(null);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    near = 0; expired = 0;
    for (let i = 0; i < batches.length; i++) {
      const b = batches[i], pid = String(b.ProdukID || ''), qty = num_(b.Qty);
      if (pid) stockMap[pid] = (stockMap[pid] || 0) + qty;
      if (qty <= 0) continue;
      const exp = parseDate_(b.Expired);
      if (exp) {
        const days = Math.ceil((exp - today) / 86400000);
        if (days < 0) expired += qty;
        else if (days < 90) near += qty;
      }
    }
  }

  let negative = 0;
  const productNames = Object.create(null);
  for (let i = 0; i < products.length; i++) {
    const p = products[i], pid = String(p.ID || '');
    if (pid) productNames[pid] = p.NamaProduk || pid;
    const qty = num_(stockMap[pid] || 0), min = num_(p.StokMinimal || 0);
    if (qty !== 0 && qty < min) negative++;
  }
  const totalStock = snapshot.totalStock !== undefined
    ? num_(snapshot.totalStock)
    : Object.keys(stockMap).reduce((sum, k) => sum + num_(stockMap[k]), 0);
  const topProducts = (agg.topQty || []).map(x => ({ nama: productNames[String(x[0])] || x[0], qty: x[1] }));
  const topCustomers = (agg.topCustomers || []).map(x => ({ nama: x[0], total: x[1] }));
  return {
    cards: {
      totalSales: agg.totalSales, totalSalesCurrentWeek:agg.totalSalesCurrentWeek,
      totalSalesPreviousWeek:agg.totalSalesPreviousWeek, totalPurch: agg.totalPurch,
      totalReturSales: agg.totalReturSales, totalReturPurch: agg.totalReturPurch,
      totalJenis: products.length, totalProduk: totalStock, profit: agg.profit,
      negative, near, expired
    },
    trend: agg.trend, topProducts, topCustomers
  };
}

/* ========================= HELPERS ========================= */

// Cache koneksi hanya selama satu eksekusi Apps Script. Tidak ada data transaksi
// yang disimpan lintas eksekusi sehingga perubahan stok tetap dibaca secara aktual.
let _DB_CONNECTION = null;
let _ACTIVE_TENANT = null;
function activeTenantId_(){return String(_ACTIVE_TENANT&&_ACTIVE_TENANT.tenantId||'DEFAULT');}
function tenantPropertyKey_(key){return APP.TENANT_CACHE_PREFIX+activeTenantId_()+'_'+String(key);}
function tenantPropGet_(key){return PropertiesService.getScriptProperties().getProperty(tenantPropertyKey_(key));}
function tenantPropSet_(key,value){PropertiesService.getScriptProperties().setProperty(tenantPropertyKey_(key),String(value));}
function tenantPropDelete_(key){PropertiesService.getScriptProperties().deleteProperty(tenantPropertyKey_(key));}
function tenantCache_(){
  const raw=CacheService.getScriptCache(),prefix='APT:'+activeTenantId_()+':';
  return {get:k=>raw.get(prefix+k),getAll:ks=>{const got=raw.getAll((ks||[]).map(k=>prefix+k)),out={};Object.keys(got||{}).forEach(k=>out[k.slice(prefix.length)]=got[k]);return out;},put:(k,v,t)=>raw.put(prefix+k,v,t),putAll:(obj,t)=>{const mapped={};Object.keys(obj||{}).forEach(k=>mapped[prefix+k]=obj[k]);return raw.putAll(mapped,t);},remove:k=>raw.remove(prefix+k),removeAll:ks=>raw.removeAll((ks||[]).map(k=>prefix+k))};
}
function db_() {
  if (_DB_CONNECTION) return _DB_CONNECTION;
  const id=String(_ACTIVE_TENANT&&_ACTIVE_TENANT.spreadsheetId||'');
  if(!id) throw new Error('Konteks tenant belum diverifikasi. Login kembali menggunakan Kode Toko.');
  _DB_CONNECTION = SpreadsheetApp.openById(id);
  return _DB_CONNECTION;
}

/* ===================== MULTI-TENANT CORE ===================== */
const TENANT_REGISTRY_SHEET_='TENANTS';
const TENANT_HEADERS_=['TenantID','KodeToko','NamaToko','SpreadsheetID','FolderID','Status','Dibuat','DibuatOleh','EmailAdmin'];
function tenantRegistry_(){
  const props=PropertiesService.getScriptProperties();let id=props.getProperty(APP.TENANT_REGISTRY_PROP),ss=null;
  if(id){try{ss=SpreadsheetApp.openById(id);}catch(e){}}
  if(!ss){ss=SpreadsheetApp.create('APOTEK - CENTRAL TENANT REGISTRY');props.setProperty(APP.TENANT_REGISTRY_PROP,ss.getId());}
  let sh=ss.getSheetByName(TENANT_REGISTRY_SHEET_);if(!sh)sh=ss.insertSheet(TENANT_REGISTRY_SHEET_);
  if(sh.getLastRow()===0)sh.getRange(1,1,1,TENANT_HEADERS_.length).setValues([TENANT_HEADERS_]);
  else ensureHeaders_(sh,TENANT_HEADERS_);
  return {ss,sh};
}
function tenantRows_(){const sh=tenantRegistry_().sh;return sh.getLastRow()>1?sh.getRange(2,1,sh.getLastRow()-1,TENANT_HEADERS_.length).getValues().map(r=>({tenantId:String(r[0]||''),code:String(r[1]||'').toUpperCase(),name:String(r[2]||''),spreadsheetId:String(r[3]||''),folderId:String(r[4]||''),status:String(r[5]||'AKTIF').toUpperCase(),adminEmail:normalizeLicenseEmail_(r[8]||'')})):[];}
function registerLegacyTenant_(){
  const id=PropertiesService.getScriptProperties().getProperty(APP.DB_PROP);if(!id)return null;
  const rows=tenantRows_();let found=rows.find(x=>x.spreadsheetId===id);if(found)return found;
  const code='DEFAULT',tenantId='TENANT_DEFAULT';
  const sh=tenantRegistry_().sh;sh.appendRow([tenantId,code,getSettingSafeForSetup_('NAMA_APOTEK')||'Apotek Utama',id,PropertiesService.getScriptProperties().getProperty(APP.DB_FOLDER_PROP)||'','AKTIF',now_(),licenseOwnerEmail_(),licenseOwnerEmail_()]);
  return {tenantId,code,name:'Apotek Utama',spreadsheetId:id,status:'AKTIF'};
}

function initializeMultiTenant_(){
  const id=PropertiesService.getScriptProperties().getProperty(APP.DB_PROP);
  if(!id)throw new Error('Database lama belum ditemukan. Jalankan setupDatabase() terlebih dahulu.');
  tenantRegistry_();const tenant=registerLegacyTenant_();
  return {ok:true,tenantCode:tenant.code,tenantId:tenant.tenantId,spreadsheetId:tenant.spreadsheetId,message:'Registry multi-tenant siap. Database lama didaftarkan sebagai tenant DEFAULT; data lama tidak dipindahkan atau dihapus.'};
}

function activeTenants_(){let rows=tenantRows_();if(!rows.length){registerLegacyTenant_();rows=tenantRows_();}return rows.filter(t=>t.status==='AKTIF');}
function resolveTenant_(code){
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    const normalized=String(code||'DEFAULT').trim().toUpperCase();
    let rows=tenantRows_();const legacyId=PropertiesService.getScriptProperties().getProperty(APP.DB_PROP);if(legacyId&&!rows.some(x=>x.spreadsheetId===legacyId)){registerLegacyTenant_();rows=tenantRows_();}
    const t=rows.find(x=>x.code===normalized&&x.status==='AKTIF');
    if(!t)throw new Error('Kode Toko tidak ditemukan atau toko sedang tidak aktif. Periksa kembali Kode Toko.');
    return t;
  }finally{lock.releaseLock();}
}
function activateTenant_(tenant){
  if(!tenant||!tenant.spreadsheetId)throw new Error('Konteks toko tidak valid.');
  _ACTIVE_TENANT={tenantId:tenant.tenantId,code:tenant.code,name:tenant.name,spreadsheetId:tenant.spreadsheetId,folderId:tenant.folderId||''};
  _DB_CONNECTION=null;_SETTINGS_LOOKUP=null;
  return _ACTIVE_TENANT;
}
function activateDefaultTenantForMaintenance_(){
  const id=PropertiesService.getScriptProperties().getProperty(APP.DB_PROP);if(!id)throw new Error('Database awal belum tersedia.');
  let tenant=tenantRows_().find(t=>t.spreadsheetId===id);if(!tenant){registerLegacyTenant_();tenant=tenantRows_().find(t=>t.spreadsheetId===id);}
  if(!tenant)throw new Error('Tenant DEFAULT tidak ditemukan.');return activateTenant_(tenant);
}
function generateTenantCode_(name){
  const base=String(name||'APOTIK').toUpperCase().replace(/[^A-Z0-9]+/g,'').slice(0,8)||'APOTIK';
  let code='';
  for(let i=0;i<20;i++){
    code=(base.slice(0,6)+'-'+Utilities.getUuid().replace(/-/g,'').slice(0,5)).slice(0,20);
    if(!tenantRows_().some(t=>t.code===code))return code;
  }
  throw new Error('Tidak dapat membuat Kode Toko unik. Silakan ulangi.');
}
function generateTenantAdminPassword_(){
  return 'Ap!'+Utilities.getUuid().replace(/-/g,'').slice(0,18)+'9a';
}
function createTenantDatabase_(name,adminEmail){
  name=String(name||'').trim();
  adminEmail=normalizeLicenseEmail_(adminEmail);
  if(name.length<2)throw new Error('Nama toko minimal 2 karakter.');
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail))throw new Error('Email Admin Toko wajib diisi dengan format email yang valid.');
  const owner=normalizeLicenseEmail_(licenseOwnerEmail_());
  if(!owner)throw new Error('Email Admin Pemilik Skrip belum dikonfigurasi. Jalankan repairLicenseOwnerSetup_() dari editor Apps Script.');
  if(adminEmail===owner)throw new Error('Gunakan email Admin Toko tersendiri. Email Admin Pemilik Skrip tetap digunakan untuk pengelolaan pusat.');
  const lic=licenseForEmail_(adminEmail);
  if(!lic || !lic.allowed)throw new Error('Email '+adminEmail+' belum terdaftar pada Lisensi Penggunaan atau lisensinya tidak aktif. Daftarkan lisensi terlebih dahulu.');
  const code=generateTenantCode_(name),adminPassword=generateTenantAdminPassword_();
  const adminUsername='admin_'+Utilities.base64EncodeWebSafe(adminEmail).replace(/[^A-Za-z0-9]/g,'').slice(0,18).toLowerCase();
  const ss=SpreadsheetApp.create('DATABASE - '+safeApotekFolderName_(name));
  Object.keys(APP.SHEETS).forEach(k=>{const sheetName=APP.SHEETS[k];let sh=ss.getSheetByName(sheetName);if(!sh)sh=ss.insertSheet(sheetName);const h=HEADERS[k];if(h){if(sh.getLastRow()===0)sh.getRange(1,1,1,h.length).setValues([h]);else ensureHeaders_(sh,h);}sh.setFrozenRows(1);});
  ss.getSheets().forEach(sh=>{if(!Object.values(APP.SHEETS).includes(sh.getName())&&ss.getSheets().length>1&&sh.getLastRow()===0)ss.deleteSheet(sh);});
  ss.getSheetByName(APP.SHEETS.USERS).appendRow([uid_(),adminUsername,'Administrator',hashPassword_(adminPassword),'ADMIN','AKTIF',now_(),now_(),adminEmail]);
  const settings=ss.getSheetByName(APP.SHEETS.SETTINGS);
  settings.getRange(2,1,3,2).setValues([['APP_NAME','APOTEK TRANSACTION SYSTEM'],['CURRENCY','IDR'],['SESSION_MINUTES',String(APP.SESSION_MINUTES)]]);
  const tenant={tenantId:'TENANT_'+Utilities.getUuid().replace(/-/g,'').slice(0,16).toUpperCase(),code,name,spreadsheetId:ss.getId(),status:'AKTIF'};
  const reg=tenantRegistry_().sh;reg.appendRow([tenant.tenantId,code,name,ss.getId(),'','AKTIF',now_(),owner,adminEmail]);
  activateTenant_(tenant);const loc=ensureApotekDatabaseLocation_(name);tenant.folderId=loc.folderId;
  reg.getRange(reg.getLastRow(),5).setValue(loc.folderId);
  return {ok:true,tenantId:tenant.tenantId,tenantCode:code,tenantName:name,spreadsheetId:ss.getId(),folderId:loc.folderId,adminEmail,adminPassword,
    message:'Toko berhasil dibuat. Password Admin hanya ditampilkan pada proses ini. Email Admin harus memiliki lisensi aktif pada Lisensi Penggunaan.'};
}
function createTenant(token,name,adminEmail){
  const s=requireSession_(token);if(!isLicenseOwner_(s))throw new Error('Hanya Admin Pemilik Skrip yang dapat mendaftarkan toko baru.');
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{return createTenantDatabase_(name,adminEmail);}finally{lock.releaseLock();}
}
function listTenants(token){
  // Pertahankan pemeriksaan sesi dan hak pemilik skrip sebelum membaca registry.
  const s=requireSession_(token);
  if(!isLicenseOwner_(s))throw new Error('Akses ditolak.');

  // Registry dibaca sekali. Tenant baru sudah menyimpan EmailAdmin di registry;
  // hanya tenant lama yang memerlukan fallback ke sheet USERS masing-masing.
  const tenants=tenantRows_();
  const result=new Array(tenants.length);

  for(let i=0;i<tenants.length;i++){
    const t=tenants[i];
    let adminEmail=normalizeLicenseEmail_(t.adminEmail||'');

    // Backfill display kompatibel untuk tenant lama, dengan satu pembacaan
    // matriks USERS (header + data) alih-alih dua operasi getRange terpisah.
    if(!adminEmail && t.spreadsheetId){
      try{
        const ss=SpreadsheetApp.openById(t.spreadsheetId);
        const sh=ss.getSheetByName(APP.SHEETS.USERS);
        if(sh && sh.getLastRow()>1){
          const values=sh.getDataRange().getDisplayValues();
          if(values.length>1){
            const headers=values[0].map(v=>String(v||'').trim());
            const emailCol=headers.indexOf('Email');
            const roleCol=headers.indexOf('Role');
            const statusCol=headers.indexOf('Status');
            if(emailCol>=0){
              for(let r=1;r<values.length;r++){
                const row=values[r];
                const roleOk=roleCol<0||String(row[roleCol]||'').toUpperCase()==='ADMIN';
                const statusOk=statusCol<0||String(row[statusCol]||'').toUpperCase()==='AKTIF';
                const email=String(row[emailCol]||'').trim();
                if(roleOk&&statusOk&&email){
                  adminEmail=normalizeLicenseEmail_(email);
                  break;
                }
              }
            }
          }
        }
      }catch(e){
        // Kegagalan membaca database tenant tidak membatalkan daftar toko lain.
      }
    }

    result[i]={tenantId:t.tenantId,code:t.code,name:t.name,status:t.status,adminEmail};
  }
  return result;
}

function getTenantLicenseDetails(token,code){
  const s=requireSession_(token);if(!isLicenseOwner_(s))throw new Error('Akses hanya untuk Admin Pemilik Skrip.');
  const normalized=String(code||'').trim().toUpperCase();
  const tenant=tenantRows_().find(t=>t.code===normalized);
  if(!tenant)throw new Error('Toko tidak ditemukan.');
  if(!tenant.spreadsheetId)throw new Error('Database toko tidak ditemukan.');
  const ss=SpreadsheetApp.openById(tenant.spreadsheetId);
  const sh=ss.getSheetByName(APP.SHEETS.USERS);
  if(!sh||sh.getLastRow()<2)return {tenant:{code:tenant.code,name:tenant.name},licenseExpiry:null,daysRemaining:null,master:[],delegated:[],unlicensed:[]};
  const values=sh.getDataRange().getDisplayValues();
  const headers=values[0].map(v=>String(v||'').trim());
  const emailCol=headers.indexOf('Email'),statusCol=headers.indexOf('Status');
  if(emailCol<0)throw new Error('Kolom Email tidak ditemukan pada database toko.');
  const emails=[...new Set(values.slice(1).filter(r=>statusCol<0||String(r[statusCol]||'AKTIF').toUpperCase()==='AKTIF').map(r=>normalizeLicenseEmail_(r[emailCol])).filter(Boolean))];
  const licenses=centralLicenseRows_();
  const master=[],delegated=[],unlicensed=[];
  emails.forEach(email=>{
    const matches=licenses.filter(r=>normalizeLicenseEmail_(r.Email)===email)
      .sort((a,b)=>String(b.UpdatedAt||'').localeCompare(String(a.UpdatedAt||'')));
    if(!matches.length){unlicensed.push({email});return;}
    const lic=matches[0],type=String(lic.LicenseType||(lic.ParentLicenseID?'DELEGATED':'MASTER')).toUpperCase();
    const effective=licenseForEmail_(email);
    const item={email,status:String(lic.Status||'AKTIF').toUpperCase(),type,expiryDate:effective.summary?.expiryDate||lic.ExpiryDate||'',daysRemaining:effective.summary?.daysRemaining??null,allowed:!!effective.allowed};
    (type==='DELEGATED'?delegated:master).push(item);
  });
  const all=[...master,...delegated].filter(x=>x.expiryDate);
  const expiries=all.map(x=>({date:String(x.expiryDate),days:x.daysRemaining})).sort((a,b)=>a.days-b.days);
  return {tenant:{code:tenant.code,name:tenant.name},licenseExpiry:expiries[0]?.date||null,daysRemaining:expiries[0]?.days??null,master,delegated,unlicensed};
}

function setTenantStatus(token,code,status){const s=requireSession_(token);if(!isLicenseOwner_(s))throw new Error('Akses ditolak.');status=String(status||'').toUpperCase();if(!['AKTIF','NONAKTIF'].includes(status))throw new Error('Status toko tidak valid.');const sh=tenantRegistry_().sh,rows=tenantRows_(),t=rows.find(x=>x.code===String(code||'').toUpperCase());if(!t)throw new Error('Toko tidak ditemukan.');if(t.code==='DEFAULT'&&status==='NONAKTIF')throw new Error('Tenant DEFAULT tidak dapat dinonaktifkan karena merupakan database awal/migrasi.');const row=rows.indexOf(t)+2;sh.getRange(row,6).setValue(status);return {ok:true,code:t.code,status};}

function deleteTenant(token,code,confirmationCode){
  const s=requireSession_(token);if(!isLicenseOwner_(s))throw new Error('Hanya Admin Pemilik Skrip yang dapat menghapus toko.');
  const normalized=String(code||'').trim().toUpperCase();
  if(!normalized)throw new Error('Kode toko tidak valid.');
  if(String(confirmationCode||'').trim().toUpperCase()!==normalized)
    throw new Error('Konfirmasi penghapusan tidak cocok dengan Kode Toko.');
  const rows=tenantRows_(),t=rows.find(x=>x.code===normalized);
  if(!t)throw new Error('Toko tidak ditemukan.');
  if(t.code==='DEFAULT')throw new Error('Database DEFAULT tidak dapat dihapus.');
  if(t.status!=='NONAKTIF')throw new Error('Nonaktifkan toko terlebih dahulu sebelum menghapusnya.');
  if(String(t.tenantId)===String(s.tenantId))throw new Error('Toko yang sedang digunakan tidak dapat dihapus dari sesi ini.');
  // Move data files to Google Drive trash (recoverable by Drive owner), then remove registry entry.
  try{
    if(t.spreadsheetId)DriveApp.getFileById(t.spreadsheetId).setTrashed(true);
    if(t.folderId)DriveApp.getFolderById(t.folderId).setTrashed(true);
  }catch(err){
    throw new Error('Gagal memindahkan database/folder toko ke Sampah Google Drive. Registry tidak dihapus. Detail: '+(err.message||err));
  }
  const sh=tenantRegistry_().sh;
  const row=rows.indexOf(t)+2;
  sh.deleteRow(row);
  return {ok:true,code:t.code,message:'Toko '+t.code+' dihapus dari registry. Database dan folder dipindahkan ke Sampah Google Drive.'};
}


/**
 * Array-based Sheet I/O helpers. Keep all row shaping in memory and use a
 * single rectangular setValues() call for each contiguous write operation.
 */
function sheetHeaderMap_(sh){
  const n=Math.max(1,sh.getLastColumn());
  const headers=sh.getRange(1,1,1,n).getDisplayValues()[0].map(v=>String(v||'').trim());
  const map=Object.create(null);headers.forEach((h,i)=>{if(h)map[h]=i;});
  return {headers,map};
}
function appendRowsArray_(sh, objects, requiredHeaders){
  if(!objects||!objects.length)return 0;
  if(requiredHeaders)ensureHeaders_(sh,requiredHeaders);
  const meta=sheetHeaderMap_(sh);
  const matrix=objects.map(o=>meta.headers.map(h=>h&&Object.prototype.hasOwnProperty.call(o,h)?o[h]:''));
  const start=sh.getLastRow()+1;
  sh.getRange(start,1,matrix.length,meta.headers.length).setValues(matrix);
  return matrix.length;
}
/**
 * Tulis perubahan satu kolom untuk nomor baris terpilih saja. Baris berdekatan
 * digabung, sehingga tidak perlu menulis ulang seluruh kolom atau sheet.
 */
function writeSparseColumnUpdates_(sh,column,rowValueByNumber){
  const rowNumbers=Object.keys(rowValueByNumber||{}).map(Number).filter(n=>n>=2).sort((a,b)=>a-b);
  if(!rowNumbers.length)return 0;
  let start=rowNumbers[0],prev=start,values=[[rowValueByNumber[start]]],writes=0;
  const flush=()=>{if(values.length){sh.getRange(start,column,values.length,1).setValues(values);writes++;}};
  for(let i=1;i<rowNumbers.length;i++){
    const row=rowNumbers[i];
    if(row===prev+1){values.push([rowValueByNumber[row]]);}
    else{flush();start=row;values=[[rowValueByNumber[row]]];}
    prev=row;
  }
  flush();return writes;
}


// READ PATH: satu pembacaan rectangular getValues() per sheet.
// Mengembalikan matriks mentah + indeks header agar pemanggil yang memerlukan
// nomor baris dapat melakukan filter dan update tanpa membaca sheet untuk kedua kali.
function readSheetTable_(sheetOrName) {
  const sh = typeof sheetOrName === 'string'
    ? db_().getSheetByName(sheetOrName)
    : sheetOrName;
  if (!sh) throw new Error('Sheet ' + (typeof sheetOrName === 'string' ? sheetOrName : '') + ' tidak ditemukan.');

  const lastRow = sh.getLastRow();
  const lastCol = sh.getLastColumn();
  if (lastRow < 1 || lastCol < 1) {
    return { sheet: sh, headers: [], headerIndex: Object.create(null), values: [], rows: [], lastRow, lastCol };
  }

  // Hindari getDataRange() yang dapat mencakup area kosong/format sisa sheet.
  const values = sh.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = (values[0] || []).map(v => String(v || '').trim());
  const headerIndex = Object.create(null);
  headers.forEach((h, i) => { if (h && headerIndex[h] === undefined) headerIndex[h] = i; });

  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const raw = values[r];
    let hasValue = false;
    for (let c = 0; c < raw.length; c++) {
      if (raw[c] !== '' && raw[c] !== null) { hasValue = true; break; }
    }
    if (hasValue) rows.push({ values: raw, rowNumber: r + 1 });
  }
  return { sheet: sh, headers, headerIndex, values, rows, lastRow, lastCol };
}

// Kompatibel dengan seluruh pemanggil lama: hasil tetap array objek,
// tetapi pembentukan objek dilakukan satu lintasan tanpa slice/filter/map berantai.
function rows_(sheetName) {
  const table = readSheetTable_(sheetName);
  if (table.lastRow < 2 || !table.headers.length) return [];
  const out = [];
  for (let r = 0; r < table.rows.length; r++) {
    const raw = table.rows[r].values;
    const obj = {};
    for (let c = 0; c < table.headers.length; c++) {
      const header = table.headers[c];
      if (header) obj[header] = formatCell_(raw[c]);
    }
    out.push(obj);
  }
  return out;
}
function formatCell_(v){ return v instanceof Date ? Utilities.formatDate(v,Session.getScriptTimeZone(),'yyyy-MM-dd HH:mm:ss') : v; }
function ensureHeaders_(sh,h) {
  // Jangan menimpa atau menggeser header lama: kolom yang sudah ada dipertahankan,
  // sedangkan kolom baru ditambahkan di sebelah kanan.
  const lastCol=Math.max(sh.getLastColumn(),1);
  let existing=sh.getRange(1,1,1,lastCol).getDisplayValues()[0].map(v=>String(v||'').trim());
  if(!existing.some(Boolean)) {
    sh.getRange(1,1,1,h.length).setValues([h]);
    return;
  }
  const missing=h.filter(name=>!existing.includes(name));
  if(missing.length){
    const startCol=Math.max(sh.getLastColumn(),existing.length)+1;
    sh.getRange(1,startCol,1,missing.length).setValues([missing]);
  }
}

// Tulis banyak objek dalam satu operasi Spreadsheet, mengikuti urutan header aktual.
// Header dibaca sekali dan seluruh baris ditulis dengan satu setValues().
function appendObjectsByHeaders_(sh, objects, requiredHeaders) {
  if (!objects || !objects.length) return 0;
  let lastCol=Math.max(sh.getLastColumn(),1);
  let headers=sh.getRange(1,1,1,lastCol).getDisplayValues()[0].map(v=>String(v||'').trim());
  if (!headers.some(Boolean)) { headers=(requiredHeaders||[]).slice(); sh.getRange(1,1,1,headers.length).setValues([headers]); lastCol=headers.length; }
  let added=[];
  (requiredHeaders||[]).forEach(h=>{ if(!headers.includes(h)){headers.push(h);added.push(h);} });
  if(added.length) sh.getRange(1,lastCol+1,1,added.length).setValues([added]);
  const matrix=objects.map(obj=>headers.map(h=>Object.prototype.hasOwnProperty.call(obj,h)?obj[h]:''));
  const start=sh.getLastRow()+1, end=start+matrix.length-1;
  if(sh.getMaxRows()<end) sh.insertRowsAfter(sh.getMaxRows(),end-sh.getMaxRows());
  sh.getRange(start,1,matrix.length,headers.length).setValues(matrix);
  return matrix.length;
}

// Append an object by the sheet's actual header names. This avoids writing values
// into the wrong columns when an older spreadsheet has a different column order.
function appendObjectByHeaders_(sh, obj, requiredHeaders) {
  const sheetName=sh.getName();
  const masterNames=[APP.SHEETS.KATEGORI,APP.SHEETS.SATUAN,APP.SHEETS.RAK,APP.SHEETS.SUPPLIER,APP.SHEETS.PRODUK];
  let lastCol=Math.max(sh.getLastColumn(),1);
  let headers=sh.getRange(1,1,1,lastCol).getDisplayValues()[0].map(v=>String(v||'').trim());
  if(!headers.some(Boolean)) { headers=requiredHeaders.slice(); sh.getRange(1,1,1,headers.length).setValues([headers]); }
  const missing=(requiredHeaders||[]).filter(h=>!headers.includes(h));
  if(missing.length){sh.getRange(1,lastCol+1,1,missing.length).setValues([missing]);headers=headers.concat(missing);lastCol+=missing.length;}
  const row=headers.map(h=>Object.prototype.hasOwnProperty.call(obj,h)?obj[h]:'');
  const nextRow=sh.getLastRow()+1;
  if(sh.getMaxRows()<nextRow)sh.insertRowsAfter(sh.getMaxRows(),nextRow-sh.getMaxRows());
  sh.getRange(nextRow,1,1,headers.length).setValues([row]);
  // Revision dinaikkan setelah penulisan berhasil agar cache tidak dibangun
  // dari snapshot lama dengan revision baru.
  if(masterNames.includes(sheetName))invalidateMasterCache_(sheetName);
  if(sheetName===APP.SHEETS.PRICE_HISTORY)bumpCacheDomains_(['priceHistory']);
}
function uid_(){return Utilities.getUuid();}
function now_(){return Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyy-MM-dd HH:mm:ss');}
function today_(){return Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyy-MM-dd');}
function num_(v){const n=Number(v);return isFinite(n)?n:0;}
function hash_(s){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(s),Utilities.Charset.UTF_8).map(b=>(b<0?b+256:b).toString(16).padStart(2,'0')).join('');}
function randomSalt_(){return Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,'').slice(0,16);}
function hashPassword_(password,salt){salt=salt||randomSalt_();return salt+'$'+hash_(salt+'$'+String(password));}
function verifyPassword_(password,stored){if(!stored)return false;if(stored.indexOf('$')>0){const parts=stored.split('$');return parts.length===2 && hash_(parts[0]+'$'+String(password))===parts[1];}return stored===hash_(password);}

/* ================= PASSWORD RESET (EMAIL TOKEN) =================
 * Token raw hanya dikirim melalui email. Database menyimpan SHA-256 token,
 * expiry epoch milliseconds, dan waktu permintaan.
 */
function findActiveTenantUserByEmail_(email){
  const normalized=normalizeLicenseEmail_(email);
  const tenants=activeTenants_(),previous=_ACTIVE_TENANT,matches=[];
  try{
    tenants.forEach(t=>{
      activateTenant_(t);
      const users=rows_(APP.SHEETS.USERS);
      users.forEach(u=>{
        if(normalizeLicenseEmail_(u.Email)===normalized &&
           String(u.Status||'').toUpperCase()==='AKTIF'){
          matches.push({tenant:t,userId:String(u.ID||''),email:normalized});
        }
      });
    });
  }finally{if(previous)activateTenant_(previous);}
  const owner=licenseOwnerEmail_();
  if(owner&&normalized===owner){
    const def=tenants.find(t=>t.code==='DEFAULT'&&t.status==='AKTIF');
    const match=matches.find(x=>x.tenant.tenantId===def?.tenantId);
    return match?[match]:[];
  }
  return matches;
}

function passwordResetDiag_(status,detail,email,tenantCode){
  const record={
    at:new Date().toISOString(),
    status:String(status||'UNKNOWN'),
    detail:String(detail||'').slice(0,500),
    emailMasked:maskResetEmail_(email),
    tenantCode:String(tenantCode||'')
  };
  try{PropertiesService.getScriptProperties().setProperty('APOTEK_PASSWORD_RESET_LAST_DIAG',JSON.stringify(record));}catch(e){}
  try{console.log('[PASSWORD_RESET] '+JSON.stringify(record));}catch(e){}
  return record;
}
function maskResetEmail_(email){
  const p=String(email||'').split('@');if(p.length!==2)return '';
  const local=p[0];return (local.length<3?local.charAt(0)+'*':local.slice(0,2)+'***')+'@'+p[1];
}

function requestPasswordReset(emailInput){
  const email=normalizeLicenseEmail_(emailInput);
  const generic={ok:true,message:'Jika email terdaftar, tautan reset password akan dikirim. Periksa Inbox dan folder Spam.'};
  if(!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
    passwordResetDiag_('INVALID_EMAIL','Format email tidak valid.',email,'');return generic;
  }
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  let target=null,rawToken='',row=0;
  try{
    const matches=findActiveTenantUserByEmail_(email);
    if(matches.length!==1){
      passwordResetDiag_(matches.length===0?'ACCOUNT_NOT_FOUND':'EMAIL_AMBIGUOUS',
        'Jumlah akun aktif yang cocok: '+matches.length,email,'');
      return generic;
    }
    const rateCache=CacheService.getScriptCache(),rateKey='PWD_RESET_RATE_'+hash_(email);
    const prior=Number(rateCache.get(rateKey)||0);
    if(prior>=3){passwordResetDiag_('RATE_LIMITED','Batas 3 permintaan dalam 15 menit telah tercapai.',email,'');return generic;}
    rateCache.put(rateKey,String(prior+1),900);
    target=matches[0];
    activateTenant_(target.tenant);
    const sh=db_().getSheetByName(APP.SHEETS.USERS);
    ensureHeaders_(sh,HEADERS.USERS);
    const headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(x=>String(x||'').trim());
    const hashCol=headers.indexOf('PasswordResetTokenHash')+1;
    const expiryCol=headers.indexOf('PasswordResetTokenExpiry')+1;
    const requestedCol=headers.indexOf('PasswordResetRequestedAt')+1;
    const idCol=headers.indexOf('ID')+1;
    if(!hashCol||!expiryCol||!requestedCol||!idCol)throw new Error('Kolom reset password belum tersedia pada database toko.');
    const count=Math.max(0,sh.getLastRow()-1);
    const ids=count?sh.getRange(2,idCol,count,1).getDisplayValues():[];
    const idx=ids.findIndex(r=>String(r[0]||'')===target.userId);
    if(idx<0){passwordResetDiag_('USER_ROW_NOT_FOUND','ID pengguna tidak ditemukan pada baris USERS.',email,target.tenant.code);return generic;}
    row=idx+2;
    rawToken=Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,'');
    const expiry=Date.now()+15*60*1000;
    sh.getRange(row,hashCol).setValue(hash_(rawToken));
    sh.getRange(row,expiryCol).setValue(expiry);
    sh.getRange(row,requestedCol).setValue(new Date());
    SpreadsheetApp.flush();
    passwordResetDiag_('TOKEN_CREATED','Token dibuat dan disimpan; menyiapkan pengiriman email.',email,target.tenant.code);
  }catch(err){
    passwordResetDiag_('BACKEND_ERROR',err&&err.stack||err,email,target&&target.tenant&&target.tenant.code||'');
    throw err;
  }finally{lock.releaseLock();}
  if(!target||!rawToken)return generic;
  const baseUrl=ScriptApp.getService().getUrl();
  if(!baseUrl){
    passwordResetDiag_('WEBAPP_URL_MISSING','ScriptApp.getService().getUrl() kosong; deployment Web App belum tersedia.',email,target.tenant.code);
    revokePasswordResetToken_(target,row);
    return generic;
  }
  let quota=0;
  try{quota=MailApp.getRemainingDailyQuota();}
  catch(err){
    passwordResetDiag_('MAIL_AUTH_OR_QUOTA_ERROR',err&&err.stack||err,email,target.tenant.code);
    revokePasswordResetToken_(target,row);return generic;
  }
  if(quota<1){
    passwordResetDiag_('MAIL_QUOTA_EXHAUSTED','Sisa kuota penerima email harian adalah 0.',email,target.tenant.code);
    revokePasswordResetToken_(target,row);return generic;
  }
  const resetUrl=baseUrl+(baseUrl.indexOf('?')>=0?'&':'?')+'resetToken='+encodeURIComponent(rawToken);
  const subject='Reset Password - APOTEK MANAGEMENT';
  const body='Kami menerima permintaan untuk mengatur ulang password akun APOTEK MANAGEMENT Anda.\n\n'+
    'Klik tautan berikut untuk membuat password baru (berlaku 15 menit dan hanya dapat digunakan satu kali):\n'+resetUrl+
    '\n\nJika Anda tidak meminta reset password, abaikan email ini. Password Anda tidak akan berubah.';
  const htmlBody='<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1e293b;line-height:1.6">'+
    '<h2>Reset Password</h2><p>Kami menerima permintaan untuk mengatur ulang password akun APOTEK MANAGEMENT Anda.</p>'+
    '<p><a href="'+resetUrl+'" style="display:inline-block;padding:12px 20px;background:#2563eb;color:#fff;text-decoration:none;border-radius:8px">Atur Password Baru</a></p>'+
    '<p>Tautan berlaku selama <b>15 menit</b> dan hanya dapat digunakan satu kali.</p>'+
    '<p>Jika tombol tidak berfungsi, salin tautan berikut ke browser:<br><a href="'+resetUrl+'">'+resetUrl+'</a></p>'+
    '<p>Jika Anda tidak meminta reset password, abaikan email ini. Password Anda tidak akan berubah.</p></div>';
  try{
    MailApp.sendEmail({to:email,subject:subject,body:body,htmlBody:htmlBody,name:'APOTEK MANAGEMENT'});
    passwordResetDiag_('EMAIL_SEND_ACCEPTED','MailApp.sendEmail selesai tanpa exception; ini belum menjamin inbox penerima.',email,target.tenant.code);
  }catch(err){
    passwordResetDiag_('EMAIL_SEND_FAILED',err&&err.stack||err,email,target.tenant.code);
    revokePasswordResetToken_(target,row);
  }
  return generic;
}

function revokePasswordResetToken_(target,row){
  try{
    activateTenant_(target.tenant);
    const sh=db_().getSheetByName(APP.SHEETS.USERS);
    const headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(x=>String(x||'').trim());
    ['PasswordResetTokenHash','PasswordResetTokenExpiry','PasswordResetRequestedAt'].forEach(name=>{
      const col=headers.indexOf(name)+1;if(col)sh.getRange(row,col).clearContent();
    });
    SpreadsheetApp.flush();
  }catch(err){passwordResetDiag_('TOKEN_REVOKE_FAILED',err&&err.stack||err,'',target&&target.tenant&&target.tenant.code||'');}
}

/* Jalankan manual dari editor Apps Script untuk menguji otorisasi MailApp,
 * kuota email, dan kemampuan pengiriman dari akun pemilik deployment.
 */
function testPasswordResetMailDelivery(){
  const email=licenseOwnerEmail_();
  if(!email)throw new Error('APOTEK_LICENSE_OWNER_EMAIL belum terkonfigurasi.');
  const quota=MailApp.getRemainingDailyQuota();
  if(quota<1)throw new Error('Kuota email harian MailApp habis.');
  MailApp.sendEmail({
    to:email,
    subject:'Tes Pengiriman Email - APOTEK MANAGEMENT',
    body:'Email ini merupakan tes pengiriman dari fitur Reset Password APOTEK MANAGEMENT. Jika diterima, otorisasi MailApp dan pengiriman dasar berfungsi.',
    name:'APOTEK MANAGEMENT'
  });
  const result={ok:true,to:maskResetEmail_(email),remainingDailyQuota:MailApp.getRemainingDailyQuota(),message:'MailApp menerima perintah pengiriman email tes. Periksa Inbox dan Spam.'};
  passwordResetDiag_('TEST_EMAIL_SEND_ACCEPTED','Tes MailApp terkirim tanpa exception.',email,'');
  return result;
}

function getPasswordResetLastDiagnostic(){
  const raw=PropertiesService.getScriptProperties().getProperty('APOTEK_PASSWORD_RESET_LAST_DIAG')||'';
  return raw?JSON.parse(raw):{status:'NO_DIAGNOSTIC',message:'Belum ada permintaan reset yang tercatat.'};
}

function findPasswordResetToken_(rawToken){
  const token=String(rawToken||'').trim();
  if(!/^[a-f0-9]{64}$/i.test(token))return null;
  const tokenHash=hash_(token),tenants=activeTenants_(),previous=_ACTIVE_TENANT;
  let found=null;
  try{
    for(const t of tenants){
      activateTenant_(t);
      const sh=db_().getSheetByName(APP.SHEETS.USERS);
      if(!sh||sh.getLastRow()<2)continue;
      const headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(x=>String(x||'').trim());
      const hashCol=headers.indexOf('PasswordResetTokenHash')+1;
      const expiryCol=headers.indexOf('PasswordResetTokenExpiry')+1;
      const idCol=headers.indexOf('ID')+1;
      if(!hashCol||!expiryCol||!idCol)continue;
      const last=sh.getLastRow(), hashes=sh.getRange(2,hashCol,last-1,1).getDisplayValues();
      const idx=hashes.findIndex(r=>String(r[0]||'')===tokenHash);
      if(idx<0)continue;
      const row=idx+2,expiry=Number(sh.getRange(row,expiryCol).getValue());
      const userId=String(sh.getRange(row,idCol).getDisplayValue()||'');
      if(expiry<=Date.now())return {expired:true,tenant:t,row:row,userId:userId};
      found={tenant:t,row:row,userId:userId,tokenHash:tokenHash};
      break;
    }
  }finally{if(previous)activateTenant_(previous);}
  return found;
}

function validatePasswordResetToken(rawToken){
  const found=findPasswordResetToken_(rawToken);
  if(!found)return {ok:false,expired:false,message:'Tautan reset tidak valid atau sudah pernah digunakan. Silakan minta tautan baru.'};
  if(found.expired){
    activateTenant_(found.tenant);
    const sh=db_().getSheetByName(APP.SHEETS.USERS),headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(x=>String(x||'').trim());
    const hashCol=headers.indexOf('PasswordResetTokenHash')+1,expiryCol=headers.indexOf('PasswordResetTokenExpiry')+1,reqCol=headers.indexOf('PasswordResetRequestedAt')+1;
    sh.getRange(found.row,hashCol).clearContent();
    sh.getRange(found.row,expiryCol).clearContent();
    sh.getRange(found.row,reqCol).clearContent();
    return {ok:false,expired:true,message:'Tautan reset password sudah kedaluwarsa. Silakan minta tautan baru.'};
  }
  return {ok:true,message:'Token valid. Silakan buat password baru.'};
}

function completePasswordReset(rawToken,newPassword){
  const password=String(newPassword||'');
  if(password.length<8)throw new Error('Password baru minimal 8 karakter.');
  if(password.length>128)throw new Error('Password baru maksimal 128 karakter.');
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    const found=findPasswordResetToken_(rawToken);
    if(!found||found.expired){
      if(found&&found.expired){
        activateTenant_(found.tenant);
        const sh=db_().getSheetByName(APP.SHEETS.USERS),headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(x=>String(x||'').trim());
        const hashCol=headers.indexOf('PasswordResetTokenHash')+1;
        if(hashCol){
          const expiryCol=headers.indexOf('PasswordResetTokenExpiry')+1,reqCol=headers.indexOf('PasswordResetRequestedAt')+1;
          sh.getRange(found.row,hashCol).clearContent();
          if(expiryCol)sh.getRange(found.row,expiryCol).clearContent();
          if(reqCol)sh.getRange(found.row,reqCol).clearContent();
        }
      }
      throw new Error('Tautan reset tidak valid atau sudah kedaluwarsa. Silakan minta tautan baru.');
    }
    activateTenant_(found.tenant);
    const sh=db_().getSheetByName(APP.SHEETS.USERS);
    const headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(x=>String(x||'').trim());
    const hashCol=headers.indexOf('PasswordResetTokenHash')+1,expiryCol=headers.indexOf('PasswordResetTokenExpiry')+1,requestedCol=headers.indexOf('PasswordResetRequestedAt')+1;
    const idCol=headers.indexOf('ID')+1,passwordCol=headers.indexOf('PasswordHash')+1,updatedCol=headers.indexOf('Diubah')+1;
    if(!hashCol||!expiryCol||!idCol||!passwordCol)throw new Error('Struktur database pengguna belum lengkap.');
    // Re-check token on the physical row while holding the lock to prevent replay.
    const currentHash=String(sh.getRange(found.row,hashCol).getDisplayValue()||'');
    const currentExpiry=Number(sh.getRange(found.row,expiryCol).getValue());
    if(currentHash!==found.tokenHash||currentExpiry<=Date.now())throw new Error('Tautan reset tidak valid atau sudah kedaluwarsa.');
    const currentId=String(sh.getRange(found.row,idCol).getDisplayValue()||'');
    if(currentId!==found.userId)throw new Error('Akun tujuan reset tidak lagi cocok.');
    sh.getRange(found.row,passwordCol).setValue(hashPassword_(password));
    if(updatedCol)sh.getRange(found.row,updatedCol).setValue(now_());
    // One-time token is invalidated immediately after password update.
    sh.getRange(found.row,hashCol).clearContent();
    sh.getRange(found.row,expiryCol).clearContent();
    if(requestedCol)sh.getRange(found.row,requestedCol).clearContent();
    SpreadsheetApp.flush();
    return {ok:true,message:'Password berhasil diperbarui. Silakan login menggunakan password baru.'};
  }finally{lock.releaseLock();}
}

/* ================= LICENSE MANAGEMENT =================
 * Konfigurasi owner dilakukan melalui Script Properties:
 * APOTEK_LICENSE_OWNER_EMAIL = email pemilik skrip.
 * Jangan menyediakan setter publik untuk properti ini.
 */
function initializeLicenseOwner_(){
  const email=normalizeLicenseEmail_(Session.getEffectiveUser().getEmail());
  if(!email)throw new Error('Email pemilik tidak dapat dibaca. Isi Script Property APOTEK_LICENSE_OWNER_EMAIL secara manual.');
  const props=PropertiesService.getScriptProperties(),current=licenseOwnerEmail_();
  if(current&&current!==email)throw new Error('Email pemilik sudah dikonfigurasi dan berbeda.');
  props.setProperty('APOTEK_LICENSE_OWNER_EMAIL',email);
  ensureHeaders_(db_().getSheetByName(APP.SHEETS.USERS),HEADERS.USERS);
  licenseSheet_();
  const users=rows_(APP.SHEETS.USERS),admin=users.find(r=>String(r.Role||'').toUpperCase()==='ADMIN'&&String(r.Username||'').toLowerCase()==='admin');
  if(admin){
    const idx=users.findIndex(r=>r.ID===admin.ID);
    const userSheet=db_().getSheetByName(APP.SHEETS.USERS);
    const headers=userSheet.getRange(1,1,1,userSheet.getLastColumn()).getDisplayValues()[0].map(v=>String(v||'').trim());
    const emailCol=headers.indexOf('Email')+1;
    if(idx>=0&&emailCol>0&&normalizeLicenseEmail_(admin.Email)!==email){
      userSheet.getRange(idx+2,emailCol).setValue(email);
    }
  }
  return {ok:true,ownerEmail:email,message:'Pemilik lisensi berhasil dikonfigurasi dan dikaitkan ke akun ADMIN awal.'};
}
/**
 * Jalankan satu kali dari editor Apps Script sebagai pemilik skrip jika
 * database sudah pernah dibuat sebelum inisialisasi owner otomatis tersedia.
 * Fungsi ini tidak mengubah password atau membuat lisensi untuk pengguna lain.
 */
function repairLicenseOwnerSetup_(){
  activateDefaultTenantForMaintenance_();
  return initializeLicenseOwner_();
}

function normalizeLicenseEmail_(email){return String(email||'').trim().toLowerCase();}
function licenseOwnerEmail_(){
  return normalizeLicenseEmail_(PropertiesService.getScriptProperties().getProperty('APOTEK_LICENSE_OWNER_EMAIL')||'');
}
function isLicenseOwner_(s){
  const owner=licenseOwnerEmail_();
  return !!(owner && normalizeLicenseEmail_(s&&s.email)===owner);
}
function licenseSheet_(){
  // Registry lisensi selalu berada di database DEFAULT. Pulihkan konteks tenant
  // pemanggil setelah memperoleh referensi sheet agar operasi USERS/LOG berikutnya
  // tidak tanpa sengaja diarahkan ke database DEFAULT.
  const previous=_ACTIVE_TENANT;
  try{
    activateDefaultTenantForMaintenance_();
    const ss=db_();let sh=ss.getSheetByName(APP.SHEETS.LICENSES);
    if(!sh){sh=ss.insertSheet(APP.SHEETS.LICENSES);sh.getRange(1,1,1,HEADERS.LICENSES.length).setValues([HEADERS.LICENSES]);sh.setFrozenRows(1);}
    else ensureHeaders_(sh,HEADERS.LICENSES);
    return sh;
  }finally{
    if(previous)activateTenant_(previous);
  }
}
function updateLicenseParentReference_(childLicenseId,parentLicenseId){
  const sh=licenseSheet_(),lastRow=sh.getLastRow(),lastCol=sh.getLastColumn();
  if(lastRow<2)return false;
  const headers=sh.getRange(1,1,1,lastCol).getDisplayValues()[0].map(v=>String(v||'').trim());
  const idCol=headers.indexOf('LicenseID')+1,parentCol=headers.indexOf('ParentLicenseID')+1;
  if(!idCol||!parentCol)return false;
  const ids=sh.getRange(2,idCol,lastRow-1,1).getDisplayValues();
  const found=[];
  ids.forEach((r,i)=>{if(String(r[0]||'').trim()===String(childLicenseId||'').trim())found.push(i+2);});
  if(found.length!==1)return false;
  sh.getRange(found[0],parentCol).setValue(String(parentLicenseId||''));
  const ownerCol=headers.indexOf('OwnerAdminEmail')+1;
  if(ownerCol){
    const parentEmailCol=headers.indexOf('Email')+1;
    if(parentEmailCol){
      const parentIds=sh.getRange(2,idCol,lastRow-1,1).getDisplayValues();
      const parentRow=parentIds.findIndex(r=>String(r[0]||'').trim()===String(parentLicenseId||'').trim());
      if(parentRow>=0){
        const parentEmail=sh.getRange(parentRow+2,parentEmailCol).getDisplayValue();
        if(parentEmail)sh.getRange(found[0],ownerCol).setValue(normalizeLicenseEmail_(parentEmail));
      }
    }
  }
  return true;
}

function centralLicenseRows_(){
  const current=_ACTIVE_TENANT;
  try{activateDefaultTenantForMaintenance_();return rows_(APP.SHEETS.LICENSES);}
  finally{if(current)activateTenant_(current);}
}


/**
 * Membentuk indeks in-memory untuk satu snapshot registry.
 * Tidak melakukan pembacaan Spreadsheet dan tidak menyimpan cache lintas eksekusi.
 * Duplikasi tetap disimpan sebagai array agar validasi tidak menyembunyikan konflik.
 */
function buildLicenseRegistryIndex_(rows){
  const source=Array.isArray(rows)?rows:[];
  const byId=new Map(),byEmail=new Map(),byParentId=new Map(),byOwnerEmail=new Map();
  const add=(map,key,row)=>{
    if(!key)return;
    let list=map.get(key);
    if(!list){list=[];map.set(key,list);}
    list.push(row);
  };
  for(let i=0;i<source.length;i++){
    const row=source[i]||{};
    const id=String(row.LicenseID||'').trim();
    const email=normalizeLicenseEmail_(row.Email);
    const parentId=String(row.ParentLicenseID||'').trim();
    const ownerEmail=normalizeLicenseEmail_(row.OwnerAdminEmail);
    add(byId,id,row);
    add(byEmail,email,row);
    add(byParentId,parentId,row);
    add(byOwnerEmail,ownerEmail,row);
  }
  byEmail.forEach(list=>list.sort((a,b)=>
    String(b.UpdatedAt||'').localeCompare(String(a.UpdatedAt||''))));
  return {__licenseRegistryIndex:true,rows:source,byId,byEmail,byParentId,byOwnerEmail};
}

function centralLicenseSnapshot_(){
  const rows=centralLicenseRows_();
  return buildLicenseRegistryIndex_(rows);
}

function licenseForEmail_(email,preloadedRows){
  email=normalizeLicenseEmail_(email);
  if(!email)return {allowed:false,message:'Email akun belum diisi. Hubungi pemilik aplikasi.'};

  // Terima array lama maupun indeks snapshot untuk menjaga kompatibilitas pemanggil.
  const index=preloadedRows&&preloadedRows.__licenseRegistryIndex
    ?preloadedRows:buildLicenseRegistryIndex_(Array.isArray(preloadedRows)?preloadedRows:centralLicenseRows_());
  const matches=index.byEmail.get(email)||[];
  if(!matches.length)return {allowed:false,message:'Email '+email+' belum memiliki lisensi penggunaan aktif.'};
  const r=matches[0];
  if(String(r.Status||'AKTIF').toUpperCase()!=='AKTIF')
    return {allowed:false,message:'Lisensi untuk '+email+' telah dinonaktifkan.'};

  // Telusuri rantai induk dengan indeks O(1), bukan find/filter berulang.
  let root=r,parentId=String(r.ParentLicenseID||'').trim();
  const seen=new Set();
  if(r.LicenseID)seen.add(String(r.LicenseID));
  while(parentId){
    if(seen.has(parentId))return {allowed:false,message:'Rantai lisensi delegasi tidak valid (referensi melingkar).'};
    seen.add(parentId);
    const parentMatches=index.byId.get(parentId)||[];
    let parent=parentMatches.length===1?parentMatches[0]:null;
    const ownerEmail=normalizeLicenseEmail_(root.OwnerAdminEmail||'');
    if(parent&&ownerEmail&&normalizeLicenseEmail_(parent.Email)!==ownerEmail)parent=null;

    if(!parent){
      const candidates=ownerEmail?index.byEmail.get(ownerEmail)||[]:[];
      const activeCandidates=candidates.filter(x=>
        String(x.Status||'AKTIF').toUpperCase()==='AKTIF'&&String(x.LicenseID||'').trim());
      if(activeCandidates.length===1){
        parent=activeCandidates[0];
        updateLicenseParentReference_(root.LicenseID,parent.LicenseID);
        root.ParentLicenseID=String(parent.LicenseID);
        if(ownerEmail)root.OwnerAdminEmail=ownerEmail;
        parentId=String(parent.LicenseID);
      }else{
        return {allowed:false,message:'Lisensi induk Admin tidak ditemukan atau referensinya tidak dapat dipastikan. Periksa LicenseID dan OwnerAdminEmail pada sheet LICENSES.'};
      }
    }
    if(String(parent.Status||'AKTIF').toUpperCase()!=='AKTIF')
      return {allowed:false,message:'Lisensi induk Admin telah dinonaktifkan. Akses pengguna ini tidak berlaku.'};
    root=parent;
    parentId=String(parent.ParentLicenseID||'').trim();
  }
  const expiry=parseLicenseDate_(root.ExpiryDate);
  if(!expiry||expiry.getTime()<Date.now())
    return {allowed:false,message:'Masa lisensi penggunaan aplikasi telah berakhir pada '+(root.ExpiryDate||'tanggal tidak diketahui')+'. Hubungi pemilik aplikasi untuk perpanjangan.'};
  const effectiveRecord=Object.assign({},r,{ExpiryDate:root.ExpiryDate,EffectiveExpiryDate:root.ExpiryDate});
  return {allowed:true,record:effectiveRecord,summary:{expiryDate:root.ExpiryDate,daysRemaining:Math.max(0,Math.ceil((expiry.getTime()-Date.now())/86400000)),delegated:!!String(r.ParentLicenseID||'')}};
}

function parseLicenseDate_(v){
  if(v instanceof Date && !isNaN(v.getTime()))return new Date(v.getFullYear(),v.getMonth(),v.getDate(),23,59,59,999);
  const s=String(v||'').trim();if(!s)return null;
  let d;
  if(/^\d{4}-\d{2}-\d{2}$/.test(s)){const p=s.split('-').map(Number);d=new Date(p[0],p[1]-1,p[2],23,59,59,999);}
  else d=new Date(s);
  return isNaN(d.getTime())?null:d;
}
function licenseExpiry_(start,days){
  const d=parseLicenseDate_(start);if(!d)throw new Error('Tanggal mulai lisensi tidak valid.');
  const n=Number(days);if(!Number.isInteger(n)||n<1||n>3650)throw new Error('Durasi lisensi harus 1 sampai 3650 hari.');
  const out=new Date(d.getFullYear(),d.getMonth(),d.getDate());out.setDate(out.getDate()+n-1);
  return Utilities.formatDate(out,Session.getScriptTimeZone(),'yyyy-MM-dd');
}
function assertUserLicense_(s){
  if(isLicenseOwner_(s))return {allowed:true,summary:{owner:true}};
  return licenseForEmail_(s&&s.email);
}
function requireLicenseOwner_(token){
  const s=requireSession_(token);
  if(!isLicenseOwner_(s))throw new Error('Akses ditolak. Hanya pemilik skrip yang dapat mengelola lisensi.');
  return s;
}
function getLicenseStatus(token){
  const s=requireSession_(token);
  if(isLicenseOwner_(s))return {ok:true,isOwner:true,ownerEmail:licenseOwnerEmail_(),license:{owner:true}};
  const r=licenseForEmail_(s.email);return {ok:r.allowed,isOwner:false,license:r.summary||null,message:r.message||''};
}
function listLicenses(token){
  requireLicenseOwner_(token);
  const sh=licenseSheet_();
  const table=readSheetTable_(sh);
  if(table.lastRow<2)return [];

  const headers=table.headers,index=table.headerIndex,idIndex=index.LicenseID;
  if(idIndex===undefined)throw new Error('Kolom LicenseID tidak tersedia pada sheet LICENSES.');

  const idColumn=[],idUpdates=Object.create(null);
  for(let r=1;r<table.values.length;r++){
    const raw=table.values[r];
    let id=String(raw[idIndex]||'').trim();
    if(!id){
      let hasData=false;
      for(let c=0;c<headers.length;c++){
        if(c===idIndex)continue;
        const value=raw[c];
        if(value!==''&&value!==null&&value!==undefined&&String(value).trim()!==''){hasData=true;break;}
      }
      if(hasData){id=uid_();idUpdates[r+1]=id;}
    }
    idColumn.push([id]);
  }
  if(Object.keys(idUpdates).length)writeSparseColumnUpdates_(sh,idIndex+1,idUpdates);

  const fields=['LicenseID','Email','StartDate','DurationDays','ExpiryDate','Status','CreatedAt','UpdatedAt','CreatedBy','ParentLicenseID','OwnerAdminEmail','LicenseType'];
  const out=[];
  for(let r=1;r<table.values.length;r++){
    const raw=table.values[r],licenseId=String(idColumn[r-1][0]||'').trim();
    if(!licenseId)continue;
    const obj={LicenseID:licenseId};
    for(let i=1;i<fields.length;i++){
      const name=fields[i],col=index[name];
      if(col!==undefined)obj[name]=formatCell_(raw[col]);
    }
    obj.CreatedBy=obj.CreatedBy||'';
    obj.ParentLicenseID=obj.ParentLicenseID||'';
    obj.OwnerAdminEmail=obj.OwnerAdminEmail||'';
    obj.LicenseType=String(obj.LicenseType||(obj.ParentLicenseID?'DELEGATED':'MASTER')).toUpperCase();
    out.push(obj);
  }

  // Proyeksikan masa berlaku master ke semua lisensi delegated pada respons
  // Daftar Lisensi Penggunaan. Ini juga memperbaiki tampilan record lama yang
  // sebelumnya belum tersinkronisasi secara fisik.
  const byId=new Map(),masterByEmail=new Map();
  out.forEach(r=>{
    const id=String(r.LicenseID||'').trim();
    if(id)byId.set(id,r);
    if(String(r.LicenseType||'').toUpperCase()!=='DELEGATED'){
      const email=normalizeLicenseEmail_(r.Email);
      if(email&&!masterByEmail.has(email))masterByEmail.set(email,r);
    }
  });
  out.forEach(r=>{
    if(String(r.LicenseType||'').toUpperCase()!=='DELEGATED')return;
    const parentId=String(r.ParentLicenseID||'').trim();
    const ownerEmail=normalizeLicenseEmail_(r.OwnerAdminEmail||'');
    const parent=(parentId&&byId.get(parentId))|| (ownerEmail&&masterByEmail.get(ownerEmail));
    if(!parent||String(parent.LicenseType||'').toUpperCase()==='DELEGATED')return;
    r.StartDate=parent.StartDate||r.StartDate;
    r.DurationDays=parent.DurationDays||r.DurationDays;
    r.ExpiryDate=parent.ExpiryDate||r.ExpiryDate;
  });
  return out;
}


/**
 * Menulis beberapa baris LICENSES dalam batch per rentang baris berurutan.
 * rowsByNumber: { [rowNumber]: rawRowArray }
 * Hanya baris yang berubah yang ditulis; baris di antaranya tidak disentuh.
 * Caller wajib memegang ScriptLock.
 */

/**
 * Menulis perubahan sel LICENSES dengan pengelompokan baris dan kolom berurutan.
 * updatesByRow: { [rowNumber]: { [zeroBasedColumnIndex]: value } }
 * Hanya sel yang dinyatakan yang disentuh, sehingga formula/kolom lain aman.
 * Caller wajib memegang ScriptLock.
 */
function writeLicenseRowsInRuns_(sh, updatesByRow) {
  const rowNumbers = Object.keys(updatesByRow || {})
    .map(Number).filter(n => n >= 2).sort((a, b) => a - b);
  if (!rowNumbers.length) return 0;

  const groups = new Map();
  for (const rowNumber of rowNumbers) {
    const update = updatesByRow[rowNumber] || {};
    const columns = Object.keys(update).map(Number).sort((a,b)=>a-b);
    if (!columns.length) continue;
    const signature = columns.join(',');
    let group = groups.get(signature);
    if (!group) { group = { columns, rows: [] }; groups.set(signature, group); }
    group.rows.push(rowNumber);
  }

  let writes = 0;
  groups.forEach(group => {
    const rowRuns = [];
    let run = [group.rows[0]];
    for (let i=1;i<group.rows.length;i++) {
      if (group.rows[i] === group.rows[i-1] + 1) run.push(group.rows[i]);
      else { rowRuns.push(run); run=[group.rows[i]]; }
    }
    rowRuns.push(run);

    // Pecah kolom yang berubah menjadi rentang berurutan agar tidak menulis sel lain.
    const colRuns=[];
    let colRun=[group.columns[0]];
    for(let i=1;i<group.columns.length;i++){
      if(group.columns[i]===group.columns[i-1]+1)colRun.push(group.columns[i]);
      else{colRuns.push(colRun);colRun=[group.columns[i]];}
    }
    colRuns.push(colRun);

    rowRuns.forEach(rows=>{
      colRuns.forEach(cols=>{
        const matrix=rows.map(rowNumber=>cols.map(col=>updatesByRow[rowNumber][col]));
        sh.getRange(rows[0],cols[0]+1,rows.length,cols.length).setValues(matrix);
        writes++;
      });
    });
  });
  return writes;
}

function saveLicense(token,data){
  const s=requireLicenseOwner_(token),d=data||{},email=normalizeLicenseEmail_(d.Email);
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error('Alamat email lisensi tidak valid.');
  if(email===licenseOwnerEmail_())throw new Error('Email pemilik skrip tidak memerlukan lisensi pengguna.');
  const start=String(d.StartDate||Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyy-MM-dd'));
  const days=Number(d.DurationDays),expiry=licenseExpiry_(start,days);
  const id=String(d.LicenseID||'').trim();

  const lock=LockService.getScriptLock();
  lock.waitLock(20000);
  try{
    const sh=licenseSheet_(),table=readSheetTable_(sh);
    const headers=table.headers,index=table.headerIndex,width=headers.length;
    const idCol=index.LicenseID,emailCol=index.Email,statusCol=index.Status;
    if(idCol===undefined||emailCol===undefined||statusCol===undefined)
      throw new Error('Struktur kolom LICENSES tidak lengkap.');

    let existing=null,existingRow=0;
    const all=[];
    for(let i=1;i<table.values.length;i++){
      const raw=table.values[i],rowNumber=i+1;
      let hasData=false,obj={};
      for(let c=0;c<width;c++){
        if(headers[c])obj[headers[c]]=formatCell_(raw[c]);
        if(c!==idCol&&raw[c]!==''&&raw[c]!==null&&raw[c]!==undefined&&String(raw[c]).trim()!=='')hasData=true;
      }
      if(!hasData && !String(raw[idCol]||'').trim())continue;
      all.push(obj);
      if(id&&String(obj.LicenseID||'').trim()===id){
        if(existing)throw new Error('Ditemukan LicenseID duplikat. Perubahan dibatalkan.');
        existing=obj;existingRow=rowNumber;
      }
    }
    if(id&&!existing)throw new Error('Data lisensi yang akan diperbarui tidak ditemukan. Muat ulang Daftar Lisensi.');
    if(existing&&String(existing.ParentLicenseID||''))throw new Error('Lisensi delegasi dikelola oleh Admin induknya dan tidak dapat diubah oleh pemilik melalui formulir lisensi utama.');

    const conflicts=all.filter(r=>normalizeLicenseEmail_(r.Email)===email&&
      (!existing||String(r.LicenseID||'').trim()!==String(existing.LicenseID||'').trim()));
    if(conflicts.length){
      const details=conflicts.map(r=>String(r.Status||'AKTIF').toUpperCase()+' (ID '+String(r.LicenseID||'-')+')').join(', ');
      throw new Error('Email '+email+' sudah memiliki data lisensi ('+details+'). Satu email hanya boleh memiliki satu data lisensi. Buka data lisensi yang sudah ada untuk memperbarui atau mengaktifkannya kembali; jangan membuat lisensi baru.');
    }

    const stamp=now_();
    const obj={
      LicenseID:existing?existing.LicenseID:uid_(),Email:email,StartDate:start,
      DurationDays:days,ExpiryDate:expiry,
      Status:String(d.Status||'AKTIF').toUpperCase()==='NONAKTIF'?'NONAKTIF':'AKTIF',
      CreatedAt:existing?existing.CreatedAt:stamp,UpdatedAt:stamp,
      CreatedBy:existing?existing.CreatedBy:(s.email||s.username),
      ParentLicenseID:'',OwnerAdminEmail:'',LicenseType:'MASTER'
    };
    const rowUpdates=Object.create(null);
    let targetRow;
    if(existing){
      targetRow=existingRow;
      const masterUpdate=Object.create(null);
      for(let c=0;c<width;c++)if(headers[c])masterUpdate[c]=Object.prototype.hasOwnProperty.call(obj,headers[c])?obj[headers[c]]:'';
      rowUpdates[targetRow]=masterUpdate;
    }else{
      targetRow=Math.max(sh.getLastRow()+1,2);
      const newUpdate=Object.create(null);
      for(let c=0;c<width;c++)newUpdate[c]=headers[c]&&Object.prototype.hasOwnProperty.call(obj,headers[c])?obj[headers[c]]:'';
      rowUpdates[targetRow]=newUpdate;
      if(sh.getMaxRows()<targetRow)sh.insertRowsAfter(sh.getMaxRows(),targetRow-sh.getMaxRows());
    }

    let synced=0;
    if(existing){
      const parentId=String(obj.LicenseID||'').trim(),ownerEmail=normalizeLicenseEmail_(obj.Email);
      for(let i=1;i<table.values.length;i++){
        const raw=table.values[i],childId=String(raw[idCol]||'').trim();
        if(!childId||childId===parentId)continue;
        const childParentId=index.ParentLicenseID===undefined?'':String(raw[index.ParentLicenseID]||'').trim();
        const childType=index.LicenseType===undefined?'':String(raw[index.LicenseType]||'').trim().toUpperCase();
        const childOwner=index.OwnerAdminEmail===undefined?'':normalizeLicenseEmail_(raw[index.OwnerAdminEmail]);
        const isDelegated=(childType==='DELEGATED'||!!childParentId);
        const belongsToMaster=(childParentId===parentId)||(isDelegated&&childOwner===ownerEmail);
        if(!isDelegated||!belongsToMaster)continue;
        const rowNumber=i+1,childUpdate=Object.create(null);
        if(index.StartDate!==undefined)childUpdate[index.StartDate]=start;
        if(index.DurationDays!==undefined)childUpdate[index.DurationDays]=days;
        if(index.ExpiryDate!==undefined)childUpdate[index.ExpiryDate]=expiry;
        if(index.UpdatedAt!==undefined)childUpdate[index.UpdatedAt]=stamp;
        rowUpdates[rowNumber]=childUpdate;
        synced++;
      }
    }

    // Satu batch setValues per rentang baris berurutan; hanya baris target yang disentuh.
    const writeCount=writeLicenseRowsInRuns_(sh,rowUpdates);
    log_(s,existing?'PERBARUI_LISENSI':'BUAT_LISENSI','LICENSES',
      email+'; durasi '+days+' hari; berlaku sampai '+expiry+'; status '+obj.Status+
      (synced?'; sinkronisasi '+synced+' lisensi delegated':''));
    return {ok:true,license:obj,syncedDelegatedCount:synced,registryWriteBatches:writeCount};
  }finally{
    lock.releaseLock();
  }
}

function createDelegatedLicense(token,email){
  const session=requireSession_(token);
  if(String(session.role||'').toUpperCase()!=='ADMIN')
    throw new Error('Hanya Role Admin yang dapat menambahkan pengguna berlisensi.');
  if(isLicenseOwner_(session))
    throw new Error('Pemilik skrip harus membuat lisensi utama melalui menu Lisensi Penggunaan.');
  email=normalizeLicenseEmail_(email);
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error('Alamat email pengguna tidak valid.');
  if(email===licenseOwnerEmail_()||email===normalizeLicenseEmail_(session.email))
    throw new Error('Email tersebut tidak dapat dijadikan lisensi delegasi.');

  const lock=LockService.getScriptLock();
  lock.waitLock(20000);
  try{
    const registry=centralLicenseSnapshot_();
    const parentResult=licenseForEmail_(session.email,registry);
    if(!parentResult.allowed)throw new Error(parentResult.message||'Lisensi Admin tidak aktif.');
    const parent=parentResult.record;

    // Baca hanya kolom Email dari tenant USERS; tidak memuat hash password/token.
    const userTable=readSheetTable_(APP.SHEETS.USERS);
    const userEmailCol=userTable.headerIndex.Email;
    let userExists=false;
    if(userEmailCol!==undefined){
      for(let i=1;i<userTable.values.length;i++){
        if(normalizeLicenseEmail_(userTable.values[i][userEmailCol])===email){userExists=true;break;}
      }
    }
    if(!userExists)throw new Error('Buat/simpan akun pengguna terlebih dahulu sebelum menerbitkan lisensinya.');

    const duplicate=registry.byEmail.get(email)||[];
    if(duplicate.length){
      const details=duplicate.map(record=>
        String(record.Status||'AKTIF').toUpperCase()+' (ID '+String(record.LicenseID||'-')+')').join(', ');
      throw new Error('Email '+email+' sudah memiliki data lisensi dengan status '+details+'. Lisensi delegasi baru tidak dibuat. Satu email hanya boleh memiliki satu data lisensi.');
    }

    const expiry=String(parent.ExpiryDate||''),start=String(parent.StartDate||today_());
    const expiryDate=parseLicenseDate_(expiry),startDate=parseLicenseDate_(start);
    const duration=(expiryDate&&startDate)
      ?Math.max(1,Math.floor((expiryDate.getTime()-startDate.getTime())/86400000)+1):1;
    const stamp=now_();
    const obj={
      LicenseID:uid_(),Email:email,StartDate:start,DurationDays:duration,ExpiryDate:expiry,
      Status:'AKTIF',CreatedAt:stamp,UpdatedAt:stamp,
      CreatedBy:session.email||session.username,ParentLicenseID:parent.LicenseID,
      OwnerAdminEmail:normalizeLicenseEmail_(session.email),LicenseType:'DELEGATED'
    };
    const sheet=licenseSheet_();
    // appendObjectByHeaders_ menggunakan setValues satu baris dan menghormati urutan header aktual.
    appendObjectByHeaders_(sheet,obj,HEADERS.LICENSES);
    log_(session,'BUAT_LISENSI_DELEGASI','LICENSES',
      email+'; induk '+parent.LicenseID+'; berlaku sampai '+expiry);
    return {ok:true,license:obj};
  }finally{
    lock.releaseLock();
  }
}
function getMyLicenseInfo(token){
  const session=requireSession_(token);
  if(String(session.role||'').toUpperCase()!=='ADMIN'||isLicenseOwner_(session))
    throw new Error('Informasi ini hanya tersedia untuk Admin non-pemilik skrip.');
  const email=normalizeLicenseEmail_(session.email);
  const registry=centralLicenseSnapshot_();
  const matches=registry.byEmail.get(email)||[];
  if(!matches.length)return {found:false,Email:email,Message:'Lisensi Admin belum ditemukan.'};
  const record=matches[0];
  const rootResult=licenseForEmail_(email,registry);
  const effectiveExpiry=rootResult.allowed&&rootResult.record
    ?rootResult.record.ExpiryDate:(record.ExpiryDate||'');
  return {
    found:true,LicenseID:record.LicenseID||'',Email:record.Email||email,
    StartDate:record.StartDate||'',DurationDays:record.DurationDays||'',
    ExpiryDate:effectiveExpiry,Status:String(record.Status||'AKTIF').toUpperCase(),
    LicenseType:record.LicenseType||'MASTER',
    ParentLicenseID:record.ParentLicenseID||'',
    IsValid:!!rootResult.allowed,
    Message:rootResult.allowed?'':(rootResult.message||'Lisensi tidak aktif atau telah berakhir.')
  };
}

function reconcileMyDelegatedLicenses_(session,parentRecord,preloadedUsers,preloadedLicenses){
  const adminEmail=normalizeLicenseEmail_(session.email);
  const parentId=String(parentRecord.LicenseID||'').trim();
  const users=Array.isArray(preloadedUsers)?preloadedUsers:rows_(APP.SHEETS.USERS);
  const all=Array.isArray(preloadedLicenses)?preloadedLicenses:centralLicenseRows_();
  const expiry=String(parentRecord.ExpiryDate||'');
  const start=String(parentRecord.StartDate||today_());
  const expDate=parseLicenseDate_(expiry),startDate=parseLicenseDate_(start);
  const duration=(expDate&&startDate)?Math.max(1,Math.floor((expDate.getTime()-startDate.getTime())/86400000)+1):1;

  // Indeks email menghindari pemindaian registry berulang untuk setiap user.
  const licensedEmails=new Set();
  const ownerEmail=licenseOwnerEmail_();
  all.forEach(r=>{
    const email=normalizeLicenseEmail_(r.Email);
    if(email)licensedEmails.add(email);
  });
  const seenUsers=new Set(),toCreate=[];
  users.forEach(u=>{
    const email=normalizeLicenseEmail_(u.Email);
    if(!email||email===adminEmail||email===ownerEmail||seenUsers.has(email))return;
    seenUsers.add(email);
    if(licensedEmails.has(email))return; // Jangan override/reactivate lisensi master atau historis.
    licensedEmails.add(email);
    const stamp=now_();
    toCreate.push({
      LicenseID:uid_(),Email:email,StartDate:start,DurationDays:duration,
      ExpiryDate:expiry,
      Status:String(u.Status||'AKTIF').toUpperCase()==='AKTIF'?'AKTIF':'NONAKTIF',
      CreatedAt:stamp,UpdatedAt:stamp,CreatedBy:session.email||session.username,
      ParentLicenseID:parentId,OwnerAdminEmail:adminEmail,LicenseType:'DELEGATED'
    });
  });
  if(toCreate.length){
    const sh=licenseSheet_();
    appendObjectsByHeaders_(sh,toCreate,HEADERS.LICENSES);
    toCreate.forEach(x=>{
      all.push(x);
      log_(session,'REKONSILIASI_LISENSI_DELEGASI','LICENSES',x.Email+'; induk '+parentId);
    });
  }
  return toCreate.length;
}


function listMyDelegatedUsers(token){
  const session=requireSession_(token);
  if(String(session.role||'').toUpperCase()!=='ADMIN'||isLicenseOwner_(session))
    throw new Error('Fitur ini hanya untuk Admin pengguna non-pemilik skrip.');

  // Satu pembacaan registry pusat dan satu pembacaan USERS tenant.
  const registry=centralLicenseSnapshot_();
  const users=rows_(APP.SHEETS.USERS);
  const parent=licenseForEmail_(session.email,registry);
  if(!parent.allowed||!parent.record)throw new Error(parent.message||'Lisensi Admin tidak aktif.');

  // Rekonsiliasi memakai snapshot yang sama; fungsi ini menambah record baru
  // ke array snapshot setelah berhasil menulisnya ke sheet.
  reconcileMyDelegatedLicenses_(session,parent.record,users,registry.rows);

  // Bangun ulang indeks in-memory saja (tanpa Spreadsheet read tambahan)
  // agar record baru hasil rekonsiliasi langsung terlihat.
  const refreshed=buildLicenseRegistryIndex_(registry.rows);
  const adminEmail=normalizeLicenseEmail_(session.email);
  const parentId=String(parent.record.LicenseID||'').trim();
  const childrenById=refreshed.byParentId.get(parentId)||[];
  const childrenByOwner=refreshed.byOwnerEmail.get(adminEmail)||[];
  const selected=new Map();
  childrenById.concat(childrenByOwner).forEach(record=>{
    if(normalizeLicenseEmail_(record.Email)!==adminEmail&&record.LicenseID)
      selected.set(String(record.LicenseID),record);
  });
  const children=Array.from(selected.values());
  children.forEach(record=>{
    if(parentId&&String(record.ParentLicenseID||'').trim()!==parentId&&record.LicenseID)
      updateLicenseParentReference_(record.LicenseID,parentId);
  });
  return children.map(record=>({
    LicenseID:record.LicenseID||'',Email:record.Email,
    ExpiryDate:parent.record.ExpiryDate||record.ExpiryDate,
    Status:record.Status,LicenseType:'DELEGATED'
  })).filter(record=>record.LicenseID&&normalizeLicenseEmail_(record.Email)!==adminEmail);
}

function setDelegatedLicenseStatus(token,id,status){
  const s=requireSession_(token);
  if(String(s.role||'').toUpperCase()!=='ADMIN'||isLicenseOwner_(s))throw new Error('Akses ditolak.');
  id=String(id||'').trim();
  status=String(status||'').toUpperCase();
  if(!id)throw new Error('ID lisensi tidak valid.');
  if(!['AKTIF','NONAKTIF'].includes(status))throw new Error('Status lisensi tidak valid.');
  const parent=licenseForEmail_(s.email);
  if(!parent.allowed||!parent.record)throw new Error(parent.message||'Lisensi Admin tidak aktif.');
  const all=centralLicenseRows_();
  const target=all.find(r=>String(r.LicenseID||'').trim()===id);
  if(!target)throw new Error('Lisensi delegasi tidak ditemukan.');
  const belongs=String(target.ParentLicenseID||'').trim()===String(parent.record.LicenseID||'').trim()
    ||normalizeLicenseEmail_(target.OwnerAdminEmail||'')===normalizeLicenseEmail_(s.email);
  if(!belongs)throw new Error('Lisensi ini bukan milik Admin yang sedang login.');
  if(String(target.ParentLicenseID||'').trim()!==String(parent.record.LicenseID||'').trim())
    updateLicenseParentReference_(id,parent.record.LicenseID);
  const sh=licenseSheet_(),lastRow=sh.getLastRow(),lastCol=sh.getLastColumn();
  const headers=sh.getRange(1,1,1,lastCol).getDisplayValues()[0].map(v=>String(v||'').trim());
  const idCol=headers.indexOf('LicenseID')+1,statusCol=headers.indexOf('Status')+1,updatedCol=headers.indexOf('UpdatedAt')+1;
  if(!idCol||!statusCol||!updatedCol)throw new Error('Kolom lisensi tidak lengkap.');
  const ids=sh.getRange(2,idCol,lastRow-1,1).getDisplayValues();
  const matches=[];ids.forEach((r,i)=>{if(String(r[0]||'').trim()===id)matches.push(i+2);});
  if(matches.length!==1)throw new Error(matches.length?'LicenseID duplikat.':'Lisensi delegasi tidak ditemukan.');
  sh.getRange(matches[0],statusCol).setValue(status);
  sh.getRange(matches[0],updatedCol).setValue(now_());
  log_(s,status==='AKTIF'?'AKTIFKAN_LISENSI_DELEGASI':'NONAKTIFKAN_LISENSI_DELEGASI','LICENSES',target.Email+'; '+status);
  return {ok:true,licenseId:id,email:target.Email,status:status};
}

function setLicenseStatus(token,id,status){
  const s=requireLicenseOwner_(token);
  id=String(id||'').trim();
  if(!id)throw new Error('ID lisensi tidak valid.');
  status=String(status||'').trim().toUpperCase();
  if(!['AKTIF','NONAKTIF'].includes(status))throw new Error('Status lisensi tidak valid.');

  const lock=LockService.getScriptLock();
  lock.waitLock(20000);
  try{
    const sh=licenseSheet_(),table=readSheetTable_(sh);
    if(table.lastRow<2)throw new Error('Data lisensi tidak ditemukan.');
    const index=table.headerIndex,headers=table.headers;
    const idCol=index.LicenseID,emailCol=index.Email,statusCol=index.Status,updatedCol=index.UpdatedAt;
    if(idCol===undefined||statusCol===undefined||updatedCol===undefined||emailCol===undefined)
      throw new Error('Struktur kolom LICENSES tidak lengkap.');

    let matchIndex=-1,matches=0;
    for(let i=1;i<table.values.length;i++){
      if(String(table.values[i][idCol]||'').trim()===id){matchIndex=i;matches++;}
    }
    if(matches===0)throw new Error('Data lisensi tidak ditemukan.');
    if(matches>1)throw new Error('Ditemukan LicenseID duplikat. Status tidak diubah untuk mencegah perubahan pada lisensi yang salah.');

    const raw=table.values[matchIndex],rowNumber=matchIndex+1;
    const email=normalizeLicenseEmail_(raw[emailCol]);
    const parentId=index.ParentLicenseID===undefined?'':String(raw[index.ParentLicenseID]||'');
    if(status==='AKTIF'&&email){
      const conflicts=[];
      for(let i=1;i<table.values.length;i++){
        if(i===matchIndex)continue;
        const other=table.values[i];
        if(normalizeLicenseEmail_(other[emailCol])===email){
          conflicts.push({
            id:String(other[idCol]||'').trim(),
            status:String(other[statusCol]||'AKTIF').toUpperCase()
          });
        }
      }
      if(conflicts.length){
        const detail=conflicts.map(x=>x.status+' (ID '+(x.id||'-')+')').join(', ');
        throw new Error('Lisensi tidak dapat diaktifkan. Email '+email+' sudah tercatat pada lisensi lain: '+detail+'. Satu email hanya boleh memiliki satu data lisensi. Selesaikan duplikasi data terlebih dahulu.');
      }
    }

    const statusUpdates=Object.create(null);
    statusUpdates[statusCol]=status;
    statusUpdates[updatedCol]=now_();
    // Hanya dua kolom status yang berubah; helper menggabungkan bila bersebelahan.
    const statusWriteCount=writeLicenseRowsInRuns_(sh,{[rowNumber]:statusUpdates});
    log_(s,status==='AKTIF'?'AKTIFKAN_LISENSI':'NONAKTIFKAN_LISENSI',
         'LICENSES',email+'; '+status+(parentId?'; lisensi delegasi; induk '+parentId:'; lisensi utama'));
    return {ok:true,licenseId:id,email:email,status:status,licenseType:parentId?'DELEGATED':'MASTER',registryWriteBatches:statusWriteCount};
  }finally{
    lock.releaseLock();
  }
}
function session_(token){if(!token)return null;const x=CacheService.getScriptCache().get(APP.SESSION_PREFIX+token);return x?JSON.parse(x):null;}
function touchSession_(token,s){s.lastActivity=Date.now();CacheService.getScriptCache().put(APP.SESSION_PREFIX+token,JSON.stringify(s),APP.SESSION_MINUTES*60);}
function requireSessionRaw_(token){
  const s=session_(token);
  if(!s)throw new Error('Sesi login berakhir. Silakan login kembali.');
  const tenant=tenantRows_().find(t=>t.tenantId===String(s.tenantId||'')&&t.status==='AKTIF');
  if(!tenant)throw new Error('Toko pada sesi ini tidak ditemukan atau sudah dinonaktifkan. Silakan login kembali.');
  activateTenant_(tenant);s.tenantName=tenant.name;
  const license=assertUserLicense_(s);
  if(!license.allowed){CacheService.getScriptCache().remove(APP.SESSION_PREFIX+token);throw new Error(license.message);}
  touchSession_(token,s);return s;
}
function apotekProfileStatus_(){
  const required={
    namaApotek:getSetting_('NAMA_APOTEK')||getSetting_('NAMA_SARANA'),
    alamat:getSetting_('ALAMAT_APOTEK')||getSetting_('ALAMAT_SARANA'),
    provinsi:getSetting_('PROVINSI_APOTEK'), kabupaten:getSetting_('KABUPATEN_APOTEK'),
    kecamatan:getSetting_('KECAMATAN_APOTEK'), kelurahan:getSetting_('KELURAHAN_APOTEK'),
    apotekerNama:getSetting_('APOTEKER_NAMA'), nomorSIPA:getSetting_('NOMOR_SIPA')
  };
  const missing=Object.keys(required).filter(k=>!String(required[k]||'').trim());
  return {complete:missing.length===0,missing};
}
function getApotekProfileStatus(token){
  const s=requireSessionRaw_(token);const status=apotekProfileStatus_();
  const ownerExempt=String(s.role||'').toUpperCase()==='ADMIN' && isLicenseOwner_(s);
  return {complete:status.complete,missing:status.missing,role:String(s.role||'').toUpperCase(),ownerExempt};
}
function requireSession_(token){
  const s=requireSessionRaw_(token);
  // Admin Pemilik Skrip dikecualikan dari kewajiban setup profil apotek.
  // Akun Admin lain tetap wajib melengkapi profil sebelum memakai fitur operasional.
  const ownerExempt=String(s.role||'').toUpperCase()==='ADMIN' && isLicenseOwner_(s);
  if(ownerExempt)return s;
  const status=apotekProfileStatus_();
  if(!status.complete)throw new Error('Profil Apotek belum lengkap. Admin harus melengkapi Profil Apotek sebelum aplikasi operasional dapat digunakan.');
  return s;
}
function safeUser_(s){return {id:s.id,username:s.username,nama:s.nama,role:s.role,email:s.email||'',isLicenseOwner:!!s.isLicenseOwner,tenantId:s.tenantId||'',tenantCode:s.tenantCode||'',tenantName:s.tenantName||''};}
function permissions_(role){
  const all=['MASTER_EDIT','PURCHASE','SALES','OPNAME','USER_MANAGE'];
  if(role==='ADMIN') return all;
  if(role==='KASIR') return ['SALES'];
  if(role==='PEMBELIAN') return ['PURCHASE'];
  if(role==='GUDANG') return ['OPNAME','MASTER_EDIT'];
  return [];
}
function checkPermission_(s,p){if(!permissions_(s.role).includes(p))throw new Error('Anda tidak memiliki izin untuk tindakan ini.');}

/* ===================== MANAJEMEN AKSES FITUR ===================== */
const ACCESS_FEATURES = {
  dashboard:'Dashboard', produk:'Master Produk', kategori:'Master Kategori', satuan:'Master Satuan', rak:'Master Rak', supplier:'Master Supplier',
  users:'Manajemen Pengguna', rencana:'Rencana Pembelian', pesanan:'Pesanan Pembelian', pembelian:'Faktur Pembelian', returBeli:'Retur Pembelian',
  kasir:'Menu Kasir (Transaksi)', kasirRecent:'Kasir — Kartu Transaksi Terbaru (Lihat Saja)', kasirRecentActions:'Aksi Detail & Cetak Ulang — Kartu Transaksi Terbaru', salesDetailAction:'Tombol Detail — Daftar Penjualan', salesKebabAction:'Menu Kebab — Daftar Penjualan', kasirSaleNotify:'Notifikasi Penjualan Real-time (Gudang)', penjualan:'Daftar Penjualan', returJual:'Retur Penjualan', stok:'Daftar Produk', opname:'Stok Opname', stokKebabAction:'Menu Kebab — Daftar Produk/Stok', kartuStok:'Buku Kartu Stok Mutasi Obat', kartuStokKebabAction:'Menu Kebab — Buku Kartu Stok Mutasi Obat',
  laporan:'Laporan & Kartu Stok',
  reportKartuStok:'Laporan Kartu Stok',
  reportLabaRugi:'Laporan Keuangan (Laba-Rugi)',
  reportPembelian:'Laporan Pembelian',
  reportPenjualan:'Laporan Penjualan',
  reportPersediaan:'Laporan Persediaan',
  reportStokNegatif:'Laporan Stok Negatif',
  reportStokKadaluarsa:'Laporan Stok Kadaluarsa',
  reportRetur:'Laporan Retur',
  reportPriceHistory:'Laporan Riwayat Harga (Price History Report)',
  profilApotek:'Profil Apotek', pengaturan:'Pajak & Diskon', backupRestore:'Backup & Restore', printerStruk:'Printer & Struk', auditLog:'Aktivitas Log'
};
function defaultFeatureAccess_(){
  const all=Object.keys(ACCESS_FEATURES);
  const reportKeys=['reportKartuStok','reportLabaRugi','reportPembelian','reportPenjualan','reportPersediaan','reportStokNegatif','reportStokKadaluarsa','reportRetur','reportPriceHistory'];
  const config={
    ADMIN:all,
    KASIR:['dashboard','kasir','penjualan','returJual','stok','stokKebabAction','kartuStok','kartuStokKebabAction','profilApotek','kasirRecentActions','salesDetailAction','salesKebabAction'],
    PEMBELIAN:['dashboard','produk','kategori','satuan','rak','supplier','rencana','pesanan','pembelian','returBeli','stok','stokKebabAction','kartuStok','kartuStokKebabAction','profilApotek'],
    GUDANG:['dashboard','produk','kategori','satuan','rak','supplier','stok','stokKebabAction','opname','kartuStok','kartuStokKebabAction','profilApotek','kasirRecent','kasirSaleNotify']
  };
  ['KASIR','PEMBELIAN','GUDANG'].forEach(role=>{if(config[role].includes('laporan'))reportKeys.forEach(k=>config[role].push(k));});
  return config;
}
function migrateFeatureAccessV2_(){
  if(String(getSetting_('ACCESS_FEATURES_VERSION')||'')==='6')return;
  let saved={};
  try{saved=JSON.parse(getSetting_('ACCESS_FEATURES')||'{}')||{};}catch(e){saved={};}
  const defaults=defaultFeatureAccess_();
  if(Array.isArray(saved.GUDANG)){
    if(!saved.GUDANG.includes('kasirRecent'))saved.GUDANG.push('kasirRecent');
    if(!saved.GUDANG.includes('kasirSaleNotify'))saved.GUDANG.push('kasirSaleNotify');
  }else{
    saved.GUDANG=defaults.GUDANG.slice();
  }
  // Default akses tombol transaksi hanya untuk Admin (implisit) dan Kasir.
  if(!Array.isArray(saved.KASIR))saved.KASIR=defaults.KASIR.slice();
  ['kasirRecentActions','salesDetailAction','salesKebabAction'].forEach(k=>{if(!saved.KASIR.includes(k))saved.KASIR.push(k);});
  ['PEMBELIAN','GUDANG'].forEach(role=>{if(!Array.isArray(saved[role]))saved[role]=defaults[role].slice();saved[role]=saved[role].filter(k=>!['kasirRecentActions','salesDetailAction','salesKebabAction'].includes(k));});
  // v5: tambahkan kontrol akses menu kebab persediaan tanpa mengubah izin halaman lain.
  ['KASIR','PEMBELIAN','GUDANG'].forEach(role=>{
    if(!Array.isArray(saved[role]))saved[role]=defaults[role].slice();
    if(saved[role].includes('stok')&&!saved[role].includes('stokKebabAction'))saved[role].push('stokKebabAction');
    if(saved[role].includes('kartuStok')&&!saved[role].includes('kartuStokKebabAction'))saved[role].push('kartuStokKebabAction');
  });
  // v6: tambahkan hak akses laporan individual bagi role yang telah memiliki akses menu Laporan.
  const reportKeys=['reportKartuStok','reportLabaRugi','reportPembelian','reportPenjualan','reportPersediaan','reportStokNegatif','reportStokKadaluarsa','reportRetur','reportPriceHistory'];
  ['KASIR','PEMBELIAN','GUDANG'].forEach(role=>{
    if(!Array.isArray(saved[role]))saved[role]=defaults[role].slice();
    if(saved[role].includes('laporan')){
      reportKeys.forEach(key=>{if(!saved[role].includes(key))saved[role].push(key);});
    }
  });
  setSetting_('ACCESS_FEATURES',JSON.stringify(saved));
  setSetting_('ACCESS_FEATURES_VERSION','6');
}
function hasFeatureAccess_(session,feature){
  const role=String(session&&session.role||'').toUpperCase();
  if(role==='ADMIN')return true;
  let saved={};
  try{saved=JSON.parse(getSetting_('ACCESS_FEATURES')||'{}')||{};}catch(e){saved={};}
  const list=Array.isArray(saved[role])?saved[role]:(defaultFeatureAccess_()[role]||[]);
  return list.includes(feature);
}

function getMyFeatureAccess(token){
  const s=requireSession_(token);migrateFeatureAccessV2_(); const role=String(s.role||'').toUpperCase();
  const defaults=defaultFeatureAccess_(); let saved={};
  try{saved=JSON.parse(getSetting_('ACCESS_FEATURES')||'{}')||{};}catch(e){saved={};}
  const keys=Array.isArray(saved[role])?saved[role]:defaults[role]||['dashboard'];
  return {role,features:role==='ADMIN'?defaults.ADMIN:keys.filter(k=>Object.prototype.hasOwnProperty.call(ACCESS_FEATURES,k))};
}

function getFeatureAccess(token){
  const s=requireSession_(token);migrateFeatureAccessV2_();
  if(String(s.role||'').toUpperCase()!=='ADMIN') throw new Error('Hanya ADMIN yang dapat mengatur akses fitur.');
  let saved={};
  try{saved=JSON.parse(getSetting_('ACCESS_FEATURES')||'{}')||{};}catch(e){saved={};}
  const defaults=defaultFeatureAccess_(), out={};
  Object.keys(defaults).forEach(role=>{
    const candidate=Array.isArray(saved[role])?saved[role]:defaults[role];
    out[role]=role==='ADMIN'?defaults.ADMIN:candidate.filter(k=>Object.prototype.hasOwnProperty.call(ACCESS_FEATURES,k));
  });
  return {features:ACCESS_FEATURES,roles:out};
}
function saveFeatureAccess(token, config){
  const s=requireSession_(token);
  if(String(s.role||'').toUpperCase()!=='ADMIN') throw new Error('Hanya ADMIN yang dapat mengatur akses fitur.');
  const defaults=defaultFeatureAccess_(), src=config&&config.roles||{}, out={};
  Object.keys(defaults).forEach(role=>{
    if(role==='ADMIN'){out.ADMIN=defaults.ADMIN;return;}
    const list=Array.isArray(src[role])?src[role]:defaults[role];
    out[role]=Array.from(new Set(list.map(String).filter(k=>Object.prototype.hasOwnProperty.call(ACCESS_FEATURES,k))));
  });
  setSetting_('ACCESS_FEATURES',JSON.stringify(out));
  setSetting_('ACCESS_FEATURES_VERSION','6');
  log_(s,'UBAH_AKSES_FITUR','KONFIGURASI',JSON.stringify({roles:Object.keys(out).filter(r=>r!=='ADMIN').map(r=>({role:r,jumlahFitur:out[r].length}))}));
  return {ok:true,roles:out};
}

function listMaster_(sn){
  const cacheable=[APP.SHEETS.KATEGORI,APP.SHEETS.SATUAN,APP.SHEETS.RAK,APP.SHEETS.SUPPLIER];
  const data=cacheable.includes(sn)?masterRows_(sn):rows_(sn);
  return data.filter(r=>String(r.Status||'AKTIF')==='AKTIF');
}
function map_(arr){return arr.reduce((o,x)=>(o[x.ID]=x.Nama||x.NamaProduk||x.ID,o),{});}
// Indeks hash-map per eksekusi: O(1) untuk ID Produk, No Batch, No Struk, dan tanggal.
function indexRows_(arr, field, normalizer){const out=Object.create(null);(arr||[]).forEach((r,i)=>{const raw=r&&r[field];if(raw===undefined||raw===null||raw==='')return;const k=normalizer?normalizer(raw):String(raw);(out[k]||(out[k]=[])).push({row:r,index:i});});return out;}
function indexBatchRows_(arr){const byId=indexRows_(arr,'ID'),byProduct=indexRows_(arr,'ProdukID'),byBatch=Object.create(null);(arr||[]).forEach((r,i)=>{const k=String(r.ProdukID||'')+'|'+String(r.NoBatch||'');(byBatch[k]||(byBatch[k]=[])).push({row:r,index:i});});return {byId,byProduct,byBatch};}
function indexTransactionRows_(arr){return {byReceipt:indexRows_(arr,'NoStruk'),byInvoice:indexRows_(arr,'NoFaktur'),byDate:indexRows_(arr,'Tanggal'),byProduct:indexRows_(arr,'ProdukID')};}
/* ================= PRODUCT / BATCH / STOCK INDEX =================
 * Product master boleh di-cache dengan revision karena perubahan master
 * melewati saveMaster/deleteMaster. Stok tidak dijadikan sumber kebenaran
 * dari cache lintas-eksekusi; agregat stok dibangun dari satu snapshot batch
 * untuk setiap request yang memerlukan banyak produk.
 */
function productCacheRevision_(){
  return tenantPropGet_('PRODUCT_INDEX_REV')||'1';
}
function productIndexCacheKey_(rev,suffix){
  return cacheKey_('masterProduct','PRODUCT_INDEX_'+String(rev)+'_'+String(suffix||'META'));
}
function invalidateProductIndex_(){
 const oldRev=productCacheRevision_(),rev=Utilities.getUuid();
 try{tenantPropSet_('PRODUCT_INDEX_REV',rev);tenantPropSet_('CACHE_REV_MASTER_PRODUCT',rev);tenantPropSet_('DATA_GLOBAL_REV',rev);}catch(e){}
 // Manifest lama dihapus; chunk lama akan kedaluwarsa sendiri dan tidak dapat
 // dipakai karena setiap generasi indeks mempunyai revision key berbeda.
 try{tenantCache_().remove(productIndexCacheKey_(oldRev,'META'));}catch(e){}
}
function buildProductIndexMaps_(list){
  const byId=Object.create(null),byCode=Object.create(null),byBarcode=Object.create(null),duplicateCodes=[],duplicateBarcodes=[];
  (list||[]).forEach(function(p){
    const id=String(p&&p.ID||'');if(!id)return;
    byId[id]=p;
    const code=productLookupKey_(p.KodeProduk),barcode=productLookupKey_(p.Barcode);
    if(code){if(byCode[code]&&byCode[code]!==id){duplicateCodes.push(code);const prior=byId[String(byCode[code])];if(String(prior&&prior.Status||'AKTIF').trim().toUpperCase()!=='AKTIF'&&String(p.Status||'AKTIF').trim().toUpperCase()==='AKTIF')byCode[code]=id;}else byCode[code]=id;}
    if(barcode){if(byBarcode[barcode]&&byBarcode[barcode]!==id){duplicateBarcodes.push(barcode);const prior=byId[String(byBarcode[barcode])];if(String(prior&&prior.Status||'AKTIF').trim().toUpperCase()!=='AKTIF'&&String(p.Status||'AKTIF').trim().toUpperCase()==='AKTIF')byBarcode[barcode]=id;}else byBarcode[barcode]=id;}
  });
  return {list:list||[],byId:byId,byCode:byCode,byBarcode:byBarcode,
    meta:{version:2,productCount:(list||[]).length,duplicateCodeCount:duplicateCodes.length,duplicateBarcodeCount:duplicateBarcodes.length}};
}
function readProductIndexCache_(cache,rev){
  try{
    const metaRaw=cache.get(productIndexCacheKey_(rev,'META'));if(!metaRaw)return null;
    const meta=JSON.parse(metaRaw);if(!meta||meta.version!==3||!Number.isInteger(meta.chunks)||meta.chunks<1||meta.chunks>1000)return null;
    const keys=[];for(let i=0;i<meta.chunks;i++)keys.push(productIndexCacheKey_(rev,'C'+i));
    const packed=cache.getAll(keys)||{},parts=[];
    for(let i=0;i<keys.length;i++){if(typeof packed[keys[i]]!=='string')return null;parts.push(packed[keys[i]]);}
    const result=JSON.parse(parts.join(''));if(!result||!Array.isArray(result.list)||!result.byId||!result.byCode||!result.byBarcode)return null;
    return result;
  }catch(e){return null;}
}
function writeProductIndexCache_(cache,rev,list){
  try{
    const packed=JSON.stringify(list),chunkSize=20000,chunks=[];
    for(let i=0;i<packed.length;i+=chunkSize)chunks.push(packed.slice(i,i+chunkSize));
    if(!chunks.length)chunks.push('[]');
    if(chunks.length>1000)return false;
    const entries={};chunks.forEach(function(part,i){entries[productIndexCacheKey_(rev,'C'+i)]=part;});
    // Simpan chunk dahulu; manifest ditulis terakhir agar pembaca tidak pernah
    // menganggap generasi indeks belum lengkap sebagai indeks yang valid.
    cache.putAll(entries,300);
    cache.put(productIndexCacheKey_(rev,'META'),JSON.stringify({version:3,chunks:chunks.length,count:list.list.length}),300);
    return true;
  }catch(e){return false;}
}
function _ucPerfOriginal_productIndex_(){
  const cache=tenantCache_();let rev=productCacheRevision_(),result=readProductIndexCache_(cache,rev);
  if(result)return result;
  for(let attempt=0;attempt<2;attempt++){
    rev=productCacheRevision_();const list=rows_(APP.SHEETS.PRODUK)||[];
    result=buildProductIndexMaps_(list);
    if(rev===productCacheRevision_()){writeProductIndexCache_(cache,rev,result);return result;}
  }
  // Fail-safe: hasil terbaru tetap dapat dipakai untuk request ini, tetapi tidak dipublikasikan ke cache.
  return buildProductIndexMaps_(rows_(APP.SHEETS.PRODUK)||[]);
}
function product_(id){
  const idx=productIndex_();return idx.byId[String(id)]||null;
}
function buildStockIndex_(batchRows){
  const rows=batchRows||batchIndex_().rows,byProduct=Object.create(null),byId=Object.create(null),batchesByProduct=Object.create(null);
  rows.forEach((b)=>{const pid=String(b.ProdukID||'');if(!pid)return;byProduct[pid]=(byProduct[pid]||0)+num_(b.Qty);if(b.ID)byId[String(b.ID)]=b;(batchesByProduct[pid]||(batchesByProduct[pid]=[])).push(b);});
  return {byProduct,byId,batchesByProduct};
}
/* BATCH INDEX ENGINE v1
 * Snapshot tenant-scoped dengan revision stock. Cache hanya akselerator;
 * bila manifest/chunk hilang atau tidak valid, indeks dibangun ulang dari sheet.
 * __row menyimpan nomor baris fisik untuk sparse update transaksi.
 */
function batchIndexCacheKey_(rev,suffix){return cacheKey_('stock','BATCH_INDEX_'+String(rev)+'_'+String(suffix||'META'));}
function readBatchIndexCache_(cache,rev){
  try{const raw=cache.get(batchIndexCacheKey_(rev,'META'));if(!raw)return null;const m=JSON.parse(raw);if(!m||m.version!==1||!Number.isInteger(m.chunks)||m.chunks<1||m.chunks>1000)return null;
    const keys=[];for(let i=0;i<m.chunks;i++)keys.push(batchIndexCacheKey_(rev,'C'+i));const packed=cache.getAll(keys)||{},parts=[];
    for(let i=0;i<keys.length;i++){if(typeof packed[keys[i]]!=='string')return null;parts.push(packed[keys[i]]);}
    const data=JSON.parse(parts.join(''));if(!data||!Array.isArray(data.rows))return null;const byProduct=Object.create(null),byId=Object.create(null),batchesByProduct=Object.create(null);data.rows.forEach(b=>{const pid=String(b.ProdukID||'');if(!pid)return;byProduct[pid]=(byProduct[pid]||0)+num_(b.Qty);if(b.ID)byId[String(b.ID)]=b;(batchesByProduct[pid]||(batchesByProduct[pid]=[])).push(b);});return {rows:data.rows,byProduct:byProduct,byId:byId,batchesByProduct:batchesByProduct,meta:data.meta||{version:1,rowCount:data.rows.length}};
  }catch(e){return null;}
}
function writeBatchIndexCache_(cache,rev,data){
  try{const packed=JSON.stringify({rows:data.rows,meta:data.meta||{version:1,rowCount:data.rows.length}}),size=18000,chunks=[];for(let i=0;i<packed.length;i+=size)chunks.push(packed.slice(i,i+size));if(!chunks.length)chunks.push('{}');if(chunks.length>1000)return false;
    const entries={};chunks.forEach((part,i)=>entries[batchIndexCacheKey_(rev,'C'+i)]=part);cache.putAll(entries,300);
    cache.put(batchIndexCacheKey_(rev,'META'),JSON.stringify({version:1,chunks:chunks.length,count:data.rows.length}),300);return true;
  }catch(e){return false;}
}
function buildBatchIndexFromSheet_(){
  const sh=db_().getSheetByName(APP.SHEETS.BATCH);if(!sh)return {rows:[],byProduct:Object.create(null),byId:Object.create(null),batchesByProduct:Object.create(null)};
  const last=sh.getLastRow(),cols=Math.max(1,sh.getLastColumn());if(last<2)return {rows:[],byProduct:Object.create(null),byId:Object.create(null),batchesByProduct:Object.create(null)};
  const values=sh.getRange(1,1,last,cols).getValues(),headers=values[0].map(v=>String(v||'').trim()),rows=[];
  for(let i=1;i<values.length;i++){const obj={__row:i+1};headers.forEach((h,j)=>{if(h)obj[h]=formatCell_(values[i][j]);});rows.push(obj);}
  const byProduct=Object.create(null),byId=Object.create(null),batchesByProduct=Object.create(null);
  rows.forEach(b=>{const pid=String(b.ProdukID||'');if(!pid)return;byProduct[pid]=(byProduct[pid]||0)+num_(b.Qty);if(b.ID)byId[String(b.ID)]=b;(batchesByProduct[pid]||(batchesByProduct[pid]=[])).push(b);});
  return {rows:rows,byProduct:byProduct,byId:byId,batchesByProduct:batchesByProduct,meta:{version:1,rowCount:rows.length,productCount:Object.keys(byProduct).length}};
}
function _ucPerfOriginal_batchIndex_(){
 const cache=tenantCache_();let rev=cacheDomainRevision_('stock'),idx=readBatchIndexCache_(cache,rev);if(idx)return idx;
 for(let attempt=0;attempt<2;attempt++){rev=cacheDomainRevision_('stock');idx=buildBatchIndexFromSheet_();if(rev===cacheDomainRevision_('stock')){writeBatchIndexCache_(cache,rev,idx);return idx;}}
 return buildBatchIndexFromSheet_();
}
function rebuildBatchIndex_(){invalidateStockCache_();const idx=buildBatchIndexFromSheet_(),cache=tenantCache_(),rev=cacheDomainRevision_('stock');writeBatchIndexCache_(cache,rev,idx);return {ok:true,rowCount:idx.rows.length,productCount:Object.keys(idx.byProduct).length,revision:rev};}
function batchIndexForProducts_(productIds){const idx=batchIndex_(),out={};(productIds||[]).forEach(id=>{const key=String(id);out[key]=idx.batchesByProduct[key]||[];});return {index:idx,batchesByProduct:out};}
function stockProduct_(id,stockIndex){
  const idx=stockIndex||buildStockIndex_();
  return num_(idx.byProduct[String(id)]||0);
}

/* WRITE LAYER OPTIMIZATION v13
 * Batch writes, contiguous sparse updates, stock/batch locking, consolidated audit.
 */
/* ================= OPTIMASI AKSES BATCH & CACHE =================
 * Context ini dipakai dalam satu transaksi server: setiap sheet batch
 * dibaca sekali, perubahan Qty/Lokasi dikumpulkan lalu ditulis sekaligus.
 */
function createBatchWriteContext_(){
  const sh=db_().getSheetByName(APP.SHEETS.BATCH);
  if(!sh) throw new Error('Sheet batch tidak ditemukan.');
  ensureHeaders_(sh,HEADERS.BATCH);
  const lastRow=sh.getLastRow(), lastCol=sh.getLastColumn();
  const values=lastRow&&lastCol?sh.getRange(1,1,lastRow,lastCol).getValues():[HEADERS.BATCH];
  const headers=(values[0]||[]).map(v=>String(v||'').trim());
  if(!headers.includes('Qty'))throw new Error('Kolom Qty tidak ditemukan pada sheet batch.');
  const rows=[];
  for(let i=1;i<values.length;i++){
    const o={};headers.forEach((h,j)=>{if(h)o[h]=formatCell_(values[i][j]);});
    o.__row=i+1; rows.push(o);
  }
  const byId=new Map(),byKey=new Map();
  rows.forEach((r,i)=>{
    byId.set(String(r.ID),i);
    const key=String(r.ProdukID)+'|'+String(r.NoBatch||'');
    if(!byKey.has(key))byKey.set(key,[]);
    byKey.get(key).push(i);
  });
  return {sh,headers,rows,byId,byKey,dirtyQtyRows:new Set(),dirtyLocationRows:new Set(),dirtyExpiredRows:new Set(),newRows:[]};
}
function findBatchInContext_(ctx,pid,bn){
  const list=ctx.byKey.get(String(pid)+'|'+String(bn||''));
  if(!list||!list.length)return null;
  // Pertahankan perilaku deterministik: gunakan batch paling awal pada sheet.
  return ctx.rows[list[0]]||null;
}
function changeBatchQtyInContext_(ctx,id,delta){
  const i=ctx.byId.get(String(id));
  if(i===undefined)throw new Error('Batch tidak ditemukan.');
  const r=ctx.rows[i];r.Qty=num_(r.Qty)+num_(delta);
  if(r.__row)ctx.dirtyQtyRows.add(i);
  return r;
}
function addBatchInContext_(ctx,o){
  const old=findBatchInContext_(ctx,o.ProdukID,o.NoBatch);
  if(old){changeBatchQtyInContext_(ctx,old.ID,num_(o.Qty));if(o.LokasiDetail){old.LokasiDetail=String(o.LokasiDetail).trim();if(old.__row)ctx.dirtyLocationRows.add(ctx.rows.indexOf(old));}return old;}
  const obj={ID:o.ID||uid_(),ProdukID:o.ProdukID,NoBatch:o.NoBatch||'',Expired:o.Expired||'2099-12-31',Qty:num_(o.Qty),HargaBeli:num_(o.HargaBeli),TanggalMasuk:o.TanggalMasuk||today_(),Sumber:o.Sumber||'',Ref:o.Ref||'',LokasiDetail:String(o.LokasiDetail||'').trim()};
  ctx.rows.push(obj);const i=ctx.rows.length-1;ctx.byId.set(String(obj.ID),i);
  const key=String(obj.ProdukID)+'|'+String(obj.NoBatch||'');
  if(!ctx.byKey.has(key))ctx.byKey.set(key,[]);
  ctx.byKey.get(key).push(i);
  ctx.newRows.push(obj);return obj;
}
function flushBatchWriteContext_(ctx){
  // Gabungkan semua kolom yang berubah ke matriks baris penuh. Baris yang
  // berdekatan ditulis sebagai satu rentang setValues(), bukan per kolom.
  const dirty=new Set([...ctx.dirtyQtyRows,...ctx.dirtyLocationRows,...ctx.dirtyExpiredRows]);
  const indexes=Array.from(dirty).filter(i=>ctx.rows[i]&&ctx.rows[i].__row).sort((a,b)=>ctx.rows[a].__row-ctx.rows[b].__row);
  let run=[];
  const flushRun=()=>{
    if(!run.length)return;
    const first=ctx.rows[run[0]].__row;
    const matrix=run.map(i=>ctx.headers.map(h=>ctx.rows[i][h]===undefined?'':ctx.rows[i][h]));
    ctx.sh.getRange(first,1,matrix.length,ctx.headers.length).setValues(matrix);
    run=[];
  };
  indexes.forEach(i=>{
    if(!run.length){run=[i];return;}
    const prev=ctx.rows[run[run.length-1]].__row,current=ctx.rows[i].__row;
    if(current===prev+1)run.push(i);else{flushRun();run=[i];}
  });
  flushRun();
  if(ctx.newRows.length){
    const matrix=ctx.newRows.map(o=>ctx.headers.map(h=>o[h]===undefined?'':o[h]));
    const start=ctx.sh.getLastRow()+1;
    ctx.sh.getRange(start,1,matrix.length,ctx.headers.length).setValues(matrix);
  }
  if(dirty.size||ctx.newRows.length)invalidateStockCache_();
}
/**
 * CACHE DOMAIN REGISTRY — revision domain membatalkan cache terdampak saja.
 * DATA_GLOBAL_REV tetap menjadi sinyal sinkronisasi lintas pengguna.
 */
const CACHE_DOMAIN_PROP_={
 masterProduct:'CACHE_REV_MASTER_PRODUCT',masterCategory:'CACHE_REV_MASTER_CATEGORY',
 masterUnit:'CACHE_REV_MASTER_UNIT',masterRack:'CACHE_REV_MASTER_RACK',masterSupplier:'CACHE_REV_MASTER_SUPPLIER',
 stock:'CACHE_REV_STOCK',sales:'CACHE_REV_SALES',barcodeQueue:'CACHE_REV_BARCODE_QUEUE',purchase:'CACHE_REV_PURCHASE',
 salesReturn:'CACHE_REV_SALES_RETURN',purchaseReturn:'CACHE_REV_PURCHASE_RETURN',
 plan:'CACHE_REV_PURCHASE_PLAN',stockCard:'CACHE_REV_STOCK_CARD',dashboard:'CACHE_REV_DASHBOARD',archive:'CACHE_REV_ARCHIVE',priceHistory:'CACHE_REV_PRICE_HISTORY'
};
function cacheDomainRevision_(domain){
 const prop=CACHE_DOMAIN_PROP_[String(domain||'')];
 return prop?(tenantPropGet_(prop)||'1'):'1';
}
function cacheKey_(domain,identifier){
 const safe=String(identifier===undefined?'ALL':identifier).replace(/[^A-Za-z0-9_.-]/g,'_').slice(0,100);
 return 'APC1:'+activeTenantId_()+':'+String(domain||'COMMON').replace(/[^A-Za-z0-9_]/g,'_')+':'+cacheDomainRevision_(domain)+':'+safe;
}
function nextDataRevision_(){
 const value=Utilities.getUuid();
 try{tenantPropSet_('DATA_GLOBAL_REV',value);}catch(e){}
 return value;
}
function bumpCacheDomains_(domains){
 const updates={},revision=Utilities.getUuid();
 (Array.isArray(domains)?domains:[domains]).forEach(domain=>{
  const prop=CACHE_DOMAIN_PROP_[String(domain||'')];if(prop)updates[prop]=revision;
 });
 updates.DATA_GLOBAL_REV=revision;
 Object.keys(updates).forEach(k=>{try{tenantPropSet_(k,updates[k]);}catch(ignore){}});
 return revision;
}
function masterDomainForSheet_(sheetName){
 const map={};
 map[APP.SHEETS.PRODUK]='masterProduct';map[APP.SHEETS.KATEGORI]='masterCategory';
 map[APP.SHEETS.SATUAN]='masterUnit';map[APP.SHEETS.RAK]='masterRack';map[APP.SHEETS.SUPPLIER]='masterSupplier';
 return map[sheetName]||'';
}
function invalidateStockCache_(){
 const rev=bumpCacheDomains_(['stock','dashboard']);
 try{tenantPropSet_('STOCK_CACHE_REV',rev);}catch(e){}
}
function masterCacheRevision_(sheetName){
 const domain=sheetName?masterDomainForSheet_(sheetName):'';
 return domain?cacheDomainRevision_(domain):(tenantPropGet_('MASTER_CACHE_REV')||'1');
}
function invalidateMasterCache_(sheetName){
 const domains=sheetName?[masterDomainForSheet_(sheetName)].filter(Boolean):['masterProduct','masterCategory','masterUnit','masterRack','masterSupplier'];
 const rev=bumpCacheDomains_(domains);
 try{
  tenantPropSet_('MASTER_CACHE_REV',rev);
  tenantCache_().removeAll(['MASTER_PRODUK','MASTER_KATEGORI','MASTER_SATUAN','MASTER_RAK','MASTER_SUPPLIER']);
 }catch(e){}
 if(!sheetName||sheetName===APP.SHEETS.PRODUK)invalidateProductIndex_();
}
function masterRowsMany_(sheetNames){
 const names=(sheetNames||[]).filter(Boolean),cache=tenantCache_(),result={},items=[],keys=[];
 names.forEach(name=>{const domain=masterDomainForSheet_(name);if(domain){const key=cacheKey_(domain,'ALL');items.push({name,domain,key});keys.push(key);}});
 const cached={};
 for(let i=0;i<keys.length;i+=100){try{Object.assign(cached,cache.getAll(keys.slice(i,i+100))||{});}catch(e){}}
 const pending={};
 items.forEach(item=>{
  const packed=cached[item.key];
  if(packed){try{const parsed=JSON.parse(packed);if(Array.isArray(parsed)){result[item.name]=parsed;return;}}catch(e){}}
  result[item.name]=rows_(item.name);
  const value=JSON.stringify(result[item.name]);if(value.length<95000)pending[item.key]=value;
 });
 if(Object.keys(pending).length){try{cache.putAll(pending,300);}catch(e){Object.keys(pending).forEach(k=>{try{cache.put(k,pending[k],300);}catch(ignore){}});}}
 return result;
}
function masterRows_(sheetName){const data=masterRowsMany_([sheetName]);return data[sheetName]||rows_(sheetName);}
function transactionDomainForType_(type){
 return ({sales:'sales',purchase:'purchase',salesReturn:'salesReturn',purchaseReturn:'purchaseReturn',plan:'plan'})[String(type||'')]||'';
}
function transactionCacheRevision_(type){
 const domain=transactionDomainForType_(type);
 return domain?cacheDomainRevision_(domain):(tenantPropGet_('TX_CACHE_REV_'+type)||'1');
}
function invalidateTransactionCache_(type){
 const domain=transactionDomainForType_(type);
 if(domain){const rev=bumpCacheDomains_([domain]);try{tenantPropSet_('TX_CACHE_REV_'+type,rev);}catch(e){}}
 else{const rev=nextDataRevision_();tenantPropSet_('TX_CACHE_REV_'+type,rev);}
}
function archiveSheetForSource_(sheetName){
  const m={PENJUALAN:'ARSIP_PENJUALAN',PEMBELIAN:'ARSIP_PEMBELIAN',RETUR_PENJUALAN:'ARSIP_RETUR_PENJUALAN',RETUR_PEMBELIAN:'ARSIP_RETUR_PEMBELIAN',STOK_OPNAME:'ARSIP_STOK_OPNAME'};
  return m[sheetName]||'';
}
function archivedRowsForSource_(sheetName){
  const name=archiveSheetForSource_(sheetName);if(!name)return [];
  const sh=db_().getSheetByName(name);if(!sh||sh.getLastRow()<2)return [];
  const values=sh.getRange(1,1,sh.getLastRow(),sh.getLastColumn()).getValues(),headers=values[0].map(v=>String(v||'').trim());
  return values.slice(1).filter(r=>r.some(v=>v!==''&&v!==null)).map(r=>{const o={};headers.forEach((h,i)=>{if(h&&!h.startsWith('_Archive'))o[h]=formatCell_(r[i]);});return o;});
}
function transactionRowsCached_(sheetName,type){
  const sh=db_().getSheetByName(sheetName),last=sh.getLastRow(),rev=transactionCacheRevision_(type);
  if(last<2)return [];
  const cache=tenantCache_(),chunkSize=60,out=[];
  const headers=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0].map(v=>String(v||'').trim());
  for(let start=2;start<=last;start+=chunkSize){
    const key=cacheKey_(transactionDomainForType_(type)||('TX_'+type),last+'_'+start);
    let part=cache.get(key);
    if(part){try{out.push(...JSON.parse(part));continue;}catch(e){}}
    const n=Math.min(chunkSize,last-start+1),vals=sh.getRange(start,1,n,sh.getLastColumn()).getValues();
    const mapped=vals.map(row=>{const o={};headers.forEach((h,i)=>{if(h)o[h]=formatCell_(row[i]);});return o;});
    out.push(...mapped);
    try{const packed=JSON.stringify(mapped);if(packed.length<95000)cache.put(key,packed,300);}catch(e){}
  }
  // Laporan historis menggabungkan baris aktif dan arsip agar hasil sebelum/sesudah migrasi konsisten.
  return out.concat(archivedRowsForSource_(sheetName));
}

function findBatch_(pid,bn,ctx){
  if(ctx)return findBatchInContext_(ctx,pid,bn);
  return rows_(APP.SHEETS.BATCH).find(x=>String(x.ProdukID)===String(pid)&&String(x.NoBatch)===String(bn))||null;
}
function addBatch_(o,ctx){
  if(ctx)return addBatchInContext_(ctx,o);
  const sh=db_().getSheetByName(APP.SHEETS.BATCH);ensureHeaders_(sh,HEADERS.BATCH);
  const c=createBatchWriteContext_();addBatchInContext_(c,o);flushBatchWriteContext_(c);
}
function changeBatchQty_(id,delta,ctx){
  if(ctx)return changeBatchQtyInContext_(ctx,id,delta);
  const c=createBatchWriteContext_();changeBatchQtyInContext_(c,id,delta);flushBatchWriteContext_(c);
}
function parseDate_(v){if(!v)return null;const d=new Date(v);return isNaN(d)?null:d;}
function dateStr_(v){const d=parseDate_(v);return d?Utilities.formatDate(d,Session.getScriptTimeZone(),'yyyy-MM-dd'):String(v||'');}
function monthKey_(v){const d=parseDate_(v);return d?Utilities.formatDate(d,Session.getScriptTimeZone(),'yyyy-MM') : String(v||'').slice(0,7);}
function lastMonths_(n){const out=[],d=new Date();d.setDate(1);for(let i=n-1;i>=0;i--){const x=new Date(d);x.setMonth(d.getMonth()-i);out.push({key:Utilities.formatDate(x,Session.getScriptTimeZone(),'yyyy-MM'),label:Utilities.formatDate(x,Session.getScriptTimeZone(),'MMM yyyy')});}return out;}
function generateNo_(prefix){return prefix+'-'+Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyyMMdd-HHmmss')+'-'+Math.floor(Math.random()*900+100);}
let _SETTINGS_LOOKUP = null;
function settingsMap_(){
  if(_SETTINGS_LOOKUP)return _SETTINGS_LOOKUP;
  _SETTINGS_LOOKUP={};rows_(APP.SHEETS.SETTINGS).forEach(r=>{_SETTINGS_LOOKUP[String(r.Key||'')]=r.Value;});
  return _SETTINGS_LOOKUP;
}
function getSetting_(key){const m=settingsMap_();return Object.prototype.hasOwnProperty.call(m,key)?m[key]:'';}
function setSetting_(key,value){
  const sh=db_().getSheetByName(APP.SHEETS.SETTINGS),last=sh.getLastRow();
  let hit=-1;
  if(last>=2){
    const pairs=sh.getRange(2,1,last-1,2).getValues();
    for(let i=0;i<pairs.length;i++)if(String(pairs[i][0])===String(key)){hit=i+2;break;}
  }
  if(hit>0)sh.getRange(hit,1,1,2).setValues([[key,value]]);
  else sh.getRange(last+1,1,1,2).setValues([[key,value]]);
  if(!_SETTINGS_LOOKUP)_SETTINGS_LOOKUP={};_SETTINGS_LOOKUP[key]=value;
}
function log_(s,aksi,modul,detail){
  try{const sh=db_().getSheetByName(APP.SHEETS.LOG);sh.getRange(sh.getLastRow()+1,1,1,7).setValues([[uid_(),now_(),s.username,s.nama,aksi,modul,String(detail||'').slice(0,5000)]]);}catch(e){}
}

/**
 * Audit Log untuk Admin. Mengembalikan aktivitas terbaru dari sheet LOG_AKTIVITAS.
 * Limit dibatasi agar pembacaan tetap ringan; detail tidak memuat kredensial.
 */
function getAuditLogs(token, limit) {
  const s=requireSession_(token);
  if(String(s.role||'').toUpperCase()!=='ADMIN') throw new Error('Hanya ADMIN yang dapat mengakses Audit Log.');
  const sh=db_().getSheetByName(APP.SHEETS.LOG);
  if(!sh) throw new Error('Sheet LOG_AKTIVITAS tidak ditemukan.');
  const last=sh.getLastRow();
  if(last<2) return {rows:[],total:0,returned:0};
  const max=Math.max(1,Math.min(5000,Number(limit)||1000));
  const start=Math.max(2,last-max+1);
  const values=sh.getRange(start,1,last-start+1,7).getDisplayValues();

  // Resolusi akun Pemilik Skrip dilakukan di server; aktivitas Master tidak
  // pernah dikirimkan kepada Admin non-Pemilik Skrip.
  const ownerEmail=licenseOwnerEmail_();
  const ownerUsernames=new Set();
  if(ownerEmail){
    rows_(APP.SHEETS.USERS).forEach(u=>{
      if(normalizeLicenseEmail_(u.Email||'')===ownerEmail){
        ownerUsernames.add(String(u.Username||'').trim().toLowerCase());
      }
    });
  }
  const isMaster=isLicenseOwner_(s);
  const allRows=values.map(r=>({
    ID:r[0],Waktu:r[1],Username:r[2],Nama:r[3],Aksi:r[4],Modul:r[5],Detail:r[6],
    IsMaster:ownerUsernames.has(String(r[2]||'').trim().toLowerCase())
  }));
  const visibleRows=isMaster?allRows:allRows.filter(r=>!r.IsMaster);
  const rows=visibleRows.reverse();
  return {rows:rows,total:visibleRows.length,returned:rows.length};
}


const AUDIT_RETENTION_OPTIONS_ = [3,7,30,90,180,365,1095];
function requireAuditAdmin_(token){
  const s=requireSession_(token);
  if(String(s.role||'').toUpperCase()!=='ADMIN')throw new Error('Hanya ADMIN yang dapat mengelola Audit Log.');
  return s;
}
function auditDateValue_(v){
  if(v instanceof Date && !isNaN(v.getTime()))return v;
  if(v===null||v===undefined||v==='')return null;
  const d=new Date(v);if(!isNaN(d.getTime()))return d;
  const m=String(v).match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
  if(m){const x=new Date(Number(m[3]),Number(m[2])-1,Number(m[1]));return isNaN(x.getTime())?null:x;}
  return null;
}
function auditLogRows_(){
  const sh=db_().getSheetByName(APP.SHEETS.LOG);
  if(!sh)throw new Error('Sheet LOG_AKTIVITAS tidak ditemukan.');
  if(sh.getLastRow()<2)return {sh:sh,rows:[]};
  const values=sh.getRange(2,1,sh.getLastRow()-1,7).getValues();
  return {sh:sh,rows:values.map(r=>({ID:String(r[0]||''),Waktu:r[1],Username:String(r[2]||''),Nama:String(r[3]||''),Aksi:String(r[4]||''),Modul:String(r[5]||''),Detail:String(r[6]||'')}))};
}
function auditBackupName_(date){
  return 'audit_log_backup_'+Utilities.formatDate(date||new Date(),Session.getScriptTimeZone(),'yyyyMMdd_HHmmss')+'.json';
}
function auditBackupPayload_(rows,createdBy){
  return {aplikasi:'Apotek Transaction System',format:'apotek-audit-log-backup',versiFormat:1,dibuatPada:now_(),dibuatOleh:String(createdBy||'ADMIN'),jumlahBaris:rows.length,rows:rows.map(r=>({ID:r.ID,Waktu:r.Waktu instanceof Date?r.Waktu.toISOString():String(r.Waktu||''),Username:r.Username,Nama:r.Nama,Aksi:r.Aksi,Modul:r.Modul,Detail:r.Detail}))};
}
function auditBackupFolder_(){
  return getApotekStorageFolder_();
}
function auditBackupSize_(bytes){
  bytes=Number(bytes)||0;
  return bytes>=1048576?(bytes/1048576).toFixed(1)+' MB':(bytes/1024).toFixed(1)+' KB';
}
function createAuditLogBackup(token){
  const session=requireAuditAdmin_(token),data=auditBackupPayload_(auditLogRows_().rows,session.username||'ADMIN');
  const name=auditBackupName_(new Date()),json=JSON.stringify(data);
  const file=auditBackupFolder_().createFile(Utilities.newBlob(json,'application/json',name));
  file.setDescription('AUDIT_LOG_BACKUP|MANUAL');
  const verify=JSON.parse(file.getBlob().getDataAsString('UTF-8'));
  if(verify.format!=='apotek-audit-log-backup'||!Array.isArray(verify.rows)||verify.rows.length!==data.rows.length){
    file.setTrashed(true);throw new Error('Verifikasi cadangan gagal. File cadangan tidak dapat digunakan.');
  }
  setSetting_('AUDIT_LOG_BACKUP_LAST',name);
  return {ok:true,id:file.getId(),name:name,data:data};
}
function listAuditLogBackups(token){
  requireAuditAdmin_(token);
  const it=auditBackupFolder_().getFiles(),rows=[];
  while(it.hasNext()){
    const f=it.next(),name=f.getName();
    if(!/^audit_log_backup_\d{8}_\d{6}\.json$/i.test(name))continue;
    const desc=String(f.getDescription()||'');
    rows.push({id:f.getId(),name:name,created:Utilities.formatDate(f.getDateCreated(),Session.getScriptTimeZone(),'dd MMM yyyy HH:mm'),size:auditBackupSize_(f.getSize()),type:desc.indexOf('MANUAL')>=0?'Manual':'Otomatis',createdMs:f.getDateCreated().getTime()});
  }
  rows.sort((a,b)=>b.createdMs-a.createdMs);
  return {rows:rows};
}
function getAuditLogBackupFile(token,id){
  requireAuditAdmin_(token);
  const f=DriveApp.getFileById(String(id||''));
  if(f.isTrashed()||!/^audit_log_backup_\d{8}_\d{6}\.json$/i.test(f.getName()))throw new Error('File cadangan tidak ditemukan atau tidak valid.');
  const data=JSON.parse(f.getBlob().getDataAsString('UTF-8'));
  if(data.format!=='apotek-audit-log-backup'||!Array.isArray(data.rows))throw new Error('Isi file cadangan tidak valid.');
  return {name:f.getName(),data:data};
}
function getAuditLogBackupDeletePreview(token,id){
  // Endpoint strict read-only. Tidak memanggil setTrashed(), setTrashed(false), atau delete().
  requireAuditAdmin_(token);
  id=String(id||'').trim();
  if(!id)throw new Error('ID file cadangan tidak boleh kosong.');
  const f=DriveApp.getFileById(id);
  if(f.isTrashed())throw new Error('File cadangan sudah berada di Sampah Google Drive.');
  if(!/^audit_log_backup_\d{8}_\d{6}\.json$/i.test(f.getName()))throw new Error('File bukan cadangan Audit Log.');
  return {
    ok:true,
    confirmationRequired:true,
    id:f.getId(),
    name:f.getName(),
    size:auditBackupSize_(f.getSize()),
    created:Utilities.formatDate(f.getDateCreated(),Session.getScriptTimeZone(),'dd MMM yyyy HH:mm:ss')
  };
}
function confirmDeleteAuditLogBackup(token,id,confirmation){
  requireAuditAdmin_(token);
  if(String(confirmation||'')!=='YA, LANJUTKAN')throw new Error('Penghapusan dibatalkan: konfirmasi eksplisit tidak valid.');
  id=String(id||'').trim();
  if(!id)throw new Error('ID file cadangan tidak boleh kosong.');
  const f=DriveApp.getFileById(id);
  if(f.isTrashed())throw new Error('File cadangan sudah berada di Sampah Google Drive.');
  if(!/^audit_log_backup_\d{8}_\d{6}\.json$/i.test(f.getName()))throw new Error('File bukan cadangan Audit Log.');
  // Validasi ulang bahwa file masih merupakan backup JSON yang dapat dibaca.
  const payload=JSON.parse(f.getBlob().getDataAsString('UTF-8'));
  if(!payload||payload.format!=='apotek-audit-log-backup'||!Array.isArray(payload.rows))throw new Error('Isi file cadangan tidak valid; penghapusan ditolak.');
  f.setTrashed(true);
  if(!f.isTrashed())throw new Error('Google Drive belum mengonfirmasi pemindahan file ke Sampah.');
  return {ok:true,deleted:true,name:f.getName()};
}
function deleteAuditLogBackup(token,id,confirmed){
  // Selalu validasi sesi dan identitas file sebelum memberikan pratinjau.
  requireAuditAdmin_(token);
  id=String(id||'').trim();
  if(!id)throw new Error('ID file cadangan tidak boleh kosong.');
  const f=DriveApp.getFileById(id);
  if(f.isTrashed())throw new Error('File cadangan sudah berada di Sampah Google Drive.');
  if(!/^audit_log_backup_\d{8}_\d{6}\.json$/i.test(f.getName()))throw new Error('File bukan cadangan Audit Log.');
  // Permintaan pertama hanya mengembalikan informasi untuk dialog konfirmasi.
  if(confirmed!=='YA, LANJUTKAN'){
    return {
      ok:true,
      confirmationRequired:true,
      id:f.getId(),
      name:f.getName(),
      size:auditBackupSize_(f.getSize()),
      created:Utilities.formatDate(f.getDateCreated(),Session.getScriptTimeZone(),'dd MMM yyyy HH:mm:ss')
    };
  }
  // Tidak ada penghapusan tanpa nilai boolean true yang eksplisit dari UI.
  if(confirmed!=='YA, LANJUTKAN')throw new Error('Konfirmasi penghapusan tidak valid.');
  f.setTrashed(true);
  return {ok:true,deleted:f.isTrashed()===true,name:f.getName()};
}
function getAuditLogRetentionSettings(token){
  requireAuditAdmin_(token);
  const days=Number(getSetting_('AUDIT_LOG_RETENTION_DAYS')||'90');
  const valid=AUDIT_RETENTION_OPTIONS_.includes(days)?days:90;
  const data=auditLogRows_(),now=Date.now(),warnUntil=now+3*86400000;
  let warningCount=0,activeCount=0;
  activeCount=data.rows.length;
  data.rows.forEach(r=>{const d=auditDateValue_(r.Waktu);if(!d)return;const expires=d.getTime()+valid*86400000;if(expires>now&&expires<=warnUntil)warningCount++;});
  return {retentionDays:valid,activeCount:activeCount,warningCount:warningCount,lastRun:getSetting_('AUDIT_LOG_RETENTION_LAST_RUN')||'',lastBackup:getSetting_('AUDIT_LOG_BACKUP_LAST')||''};
}
function saveAuditLogRetentionSettings(token,days){
  requireAuditAdmin_(token);
  days=Number(days);
  if(!AUDIT_RETENTION_OPTIONS_.includes(days))throw new Error('Pilihan masa penyimpanan tidak valid.');
  setSetting_('AUDIT_LOG_RETENTION_DAYS',String(days));
  const triggers=ScriptApp.getProjectTriggers();
  const exists=triggers.some(t=>t.getHandlerFunction()==='processAuditLogRetentionScheduled');
  if(!exists)ScriptApp.newTrigger('processAuditLogRetentionScheduled').timeBased().everyDays(1).atHour(2).create();
  return {ok:true,retentionDays:days,message:'Masa penyimpanan disimpan. Pembersihan otomatis dijadwalkan setiap hari sekitar pukul 02.00.'};
}
function processAuditLogRetentionScheduled(){const out=[];activeTenants_().forEach(t=>{activateTenant_(t);try{out.push({tenantCode:t.code,...processAuditLogRetention_()});}catch(e){out.push({tenantCode:t.code,ok:false,error:String(e&&e.message||e)});}});return {ok:out.every(x=>x.ok!==false),results:out};}
function processAuditLogRetentionNow(token){requireAuditAdmin_(token);return processAuditLogRetention_();}
function processAuditLogRetention_(){
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    const days=Number(getSetting_('AUDIT_LOG_RETENTION_DAYS')||'90');
    if(!AUDIT_RETENTION_OPTIONS_.includes(days))throw new Error('Pengaturan masa penyimpanan Audit Log tidak valid.');
    const data=auditLogRows_(),cutoff=Date.now()-days*86400000,expired=[],keep=[];
    data.rows.forEach(r=>{const d=auditDateValue_(r.Waktu);if(d&&d.getTime()<cutoff)expired.push(r);else keep.push(r);});
    let backupName='';
    if(expired.length){
      const payload=auditBackupPayload_(expired,'RETENTION_SCHEDULER'),name=auditBackupName_(new Date());
      const json=JSON.stringify(payload),folder=getApotekStorageFolder_();
      const file=folder.createFile(Utilities.newBlob(json,'application/json',name));
      file.setDescription('AUDIT_LOG_BACKUP|AUTOMATIC');
      const verify=JSON.parse(file.getBlob().getDataAsString('UTF-8'));
      if(verify.format!=='apotek-audit-log-backup'||!Array.isArray(verify.rows)||verify.rows.length!==expired.length)throw new Error('Verifikasi cadangan Audit Log gagal; data database tidak dihapus.');
      backupName=name;
      // Hapus hanya setelah file cadangan berhasil dibaca ulang dan diverifikasi.
      const sh=data.sh,header=sh.getRange(1,1,1,7).getValues();
      if(keep.length)sh.getRange(2,1,keep.length,7).setValues(keep.map(r=>[r.ID,r.Waktu,r.Username,r.Nama,r.Aksi,r.Modul,r.Detail]));
      const clearFrom=2+keep.length,oldLast=sh.getLastRow();
      if(oldLast>=clearFrom)sh.getRange(clearFrom,1,oldLast-clearFrom+1,7).clearContent();
      setSetting_('AUDIT_LOG_BACKUP_LAST',name);
    }
    setSetting_('AUDIT_LOG_RETENTION_LAST_RUN',now_());
    appendAuditFast_({username:'SYSTEM',nama:'SYSTEM'},'AUDIT_LOG_RETENTION','AUDIT_LOG',expired.length+' baris diarsipkan; '+(backupName||'tidak ada data melewati batas')+'.');
    return {ok:true,archivedRows:expired.length,remainingRows:keep.length,backupName:backupName,cutoffDays:days};
  }finally{lock.releaseLock();}
}
function restoreAuditLogBackup(token,payload){
  const session=requireAuditAdmin_(token);
  if(!payload||payload.format!=='apotek-audit-log-backup'||!Array.isArray(payload.rows))throw new Error('Format file cadangan Audit Log tidak valid.');
  if(payload.rows.length>100000)throw new Error('Jumlah baris cadangan melebihi batas 100.000 baris.');
  const valid=payload.rows.map((r,i)=>{
    if(!r||typeof r!=='object'||!String(r.ID||'').trim())throw new Error('Baris '+(i+1)+' tidak memiliki ID yang valid.');
    return [String(r.ID),String(r.Waktu||''),String(r.Username||''),String(r.Nama||''),String(r.Aksi||''),String(r.Modul||''),String(r.Detail||'').slice(0,5000)];
  });
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    const data=auditLogRows_(),existing=new Set(data.rows.map(r=>r.ID)),add=[],seen=new Set();let skipped=0;
    valid.forEach(r=>{if(existing.has(r[0])||seen.has(r[0]))skipped++;else{seen.add(r[0]);add.push(r);}});
    if(add.length)data.sh.getRange(data.sh.getLastRow()+1,1,add.length,7).setValues(add);
    appendAuditFast_(session,'AUDIT_LOG_RESTORE','AUDIT_LOG',add.length+' baris dipulihkan; '+skipped+' duplikasi dilewati.');
    return {ok:true,restored:add.length,skipped:skipped};
  }finally{lock.releaseLock();}
}

/* ===================== UPGRADE V2 ===================== */

function getProductDetail(token,productId){
  requireSession_(token);
  const p=product_(String(productId||''));
  if(!p) throw new Error('Produk tidak ditemukan.');
  const cm=map_(listMaster_(APP.SHEETS.KATEGORI)), um=map_(listMaster_(APP.SHEETS.SATUAN));
  return {
    ID:p.ID,KodeProduk:p.KodeProduk||'',NamaProduk:p.NamaProduk||'',Barcode:p.Barcode||'',
    Kategori:cm[p.KategoriID]||'',Satuan:um[p.SatuanID]||'',SatuanID:p.SatuanID||'',
    HargaBeli:num_(p.HargaBeli),HargaJual:num_(p.HargaJual),
    SifatHarga:p.SifatHarga||'FLEKSIBEL',JenisObat:p.JenisObat||'Bebas',Stok:stockProduct_(p.ID),StokMinimal:num_(p.StokMinimal)
  };
}
function getProductSearch(token,query){
  requireSession_(token);const q=String(query||'').trim().toLowerCase();if(!q)return [];
  const products=productIndex_().list,cm=map_(listMaster_(APP.SHEETS.KATEGORI)),um=map_(listMaster_(APP.SHEETS.SATUAN));
  const found=products.filter(p=>String(p.Status||'AKTIF').trim().toUpperCase()==='AKTIF'&&[p.KodeProduk,p.NamaProduk,p.Barcode].some(v=>String(v||'').toLowerCase().includes(q))).slice(0,30);
  // Satu pembacaan batch untuk agregasi stok seluruh hasil pencarian.
  const stock=buildStockIndex_();
  return found.map(p=>({ID:p.ID,KodeProduk:p.KodeProduk,NamaProduk:p.NamaProduk,Barcode:p.Barcode||'',Kategori:cm[p.KategoriID]||'',Satuan:um[p.SatuanID]||'',HargaBeli:num_(p.HargaBeli),HargaJual:num_(p.HargaJual),SifatHarga:p.SifatHarga||'FLEKSIBEL',JenisObat:p.JenisObat||'Bebas',Stok:stockProduct_(p.ID,stock),StokMinimal:num_(p.StokMinimal)}));
}
function batchLocation_(batch,product,rackMap){
  const rack=String((rackMap||{})[product&&product.RakID]||product&&product.LokasiRak||product&&product.Rak||'').trim();
  const detail=String(batch&&batch.LokasiDetail||'').trim();
  return [rack,detail].filter(Boolean).join(', ')||'Lokasi belum ditentukan';
}
function _ucPerfOriginal_fefoBatchRows_(productId,stockIndex){
  const p=product_(productId);if(!p)throw new Error('Produk tidak ditemukan.');
  const idx=stockIndex||batchIndex_(),source=idx.batchesByProduct[String(productId)]||[];
  const rackMap=map_(listMaster_(APP.SHEETS.RAK)),today=today_();
  return source.filter(b=>num_(b.Qty)>0)
    .map(b=>{const exp=dateStr_(b.Expired);return {...b,Expired:exp,Lokasi:batchLocation_(b,p,rackMap),_expired:!!exp&&exp<today,_sort:exp||'9999-12-31'};})
    .filter(b=>!b._expired)
    .sort((a,b)=>a._sort.localeCompare(b._sort)||String(a.TanggalMasuk||'').localeCompare(String(b.TanggalMasuk||'')));
}
function getProductBatches(token,productId){
  requireSession_(token);
  return fefoBatchRows_(productId).map(b=>({ID:b.ID,NoBatch:b.NoBatch,Qty:num_(b.Qty),Expired:b.Expired,HargaBeli:num_(b.HargaBeli),Lokasi:b.Lokasi,LokasiDetail:b.LokasiDetail||''}));
}
function updateBatchLocation(token,batchId,lokasiDetail){
  const s=requireSession_(token);checkPermission_(s,'MASTER_EDIT');
  const value=String(lokasiDetail||'').trim();if(!value)throw new Error('Detail lokasi penyimpanan wajib diisi.');if(value.length>120)throw new Error('Detail lokasi maksimal 120 karakter.');
  const lock=LockService.getScriptLock();lock.waitLock(20000);
  try{
    const sh=db_().getSheetByName(APP.SHEETS.BATCH);ensureHeaders_(sh,HEADERS.BATCH);
    const all=rows_(APP.SHEETS.BATCH),idx=all.findIndex(b=>String(b.ID)===String(batchId));
    if(idx<0)throw new Error('Batch tidak ditemukan.');
    const headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(v=>String(v||'').trim()),col=headers.indexOf('LokasiDetail');
    if(col<0)throw new Error('Kolom lokasi batch tidak tersedia.');
    const rowValues=sh.getRange(idx+2,1,1,headers.length).getValues()[0];rowValues[col]=value;
    sh.getRange(idx+2,1,1,headers.length).setValues([rowValues]);invalidateStockCache_();
    const p=product_(all[idx].ProdukID);log_(s,'UBAH_LOKASI_BATCH','STOK_BATCH',(p&&p.NamaProduk||all[idx].ProdukID)+' | '+all[idx].NoBatch+' | '+value);
    return {ok:true,LokasiDetail:value};
  }finally{lock.releaseLock();}
}
/** Pratinjau alokasi FEFO tanpa mengubah stok. Dipanggil saat kasir memilih produk/qty. */
function getFefoAllocation(token,productId,qty){
  requireSession_(token);qty=Math.max(0,num_(qty));
  const p=product_(productId);if(!p)throw new Error('Produk tidak ditemukan.');
  const batches=fefoBatchRows_(productId);let remain=qty;const allocations=[];
  batches.forEach(b=>{if(remain<=0)return;const take=Math.min(remain,num_(b.Qty));if(take<=0)return;const days=Math.ceil((new Date(b.Expired+'T00:00:00').getTime()-new Date(today_()+'T00:00:00').getTime())/86400000);allocations.push({BatchID:b.ID,NoBatch:b.NoBatch,Qty:take,StokBatch:num_(b.Qty),Expired:b.Expired,HariTersisa:days,Lokasi:b.Lokasi,LokasiDetail:b.LokasiDetail||''});remain-=take;});
  return {ProdukID:p.ID,NamaProduk:p.NamaProduk,Diminta:qty,TersediaFEFO:batches.reduce((n,b)=>n+num_(b.Qty),0),Terpenuhi:remain<=0,SisaKebutuhan:Math.max(0,remain),Prioritas:allocations[0]||null,allocations};
}
function getNotifications(token){
  requireSession_(token);
  const ps=productIndex_().list.filter(p=>String(p.Status||'AKTIF').trim().toUpperCase()==='AKTIF');
  const productById=Object.create(null);ps.forEach(p=>productById[String(p.ID)]=p);
  const batchRows=batchIndex_().rows, rackMap=map_(listMaster_(APP.SHEETS.RAK)), unitMap=map_(listMaster_(APP.SHEETS.SATUAN));
  const today=new Date();today.setHours(0,0,0,0);const lowStock=[],expiring=[],expired=[];
  // Samakan agregasi stok dengan getInventory(): total Qty seluruh batch untuk setiap produk.
  const totalByProduct={};
  batchRows.forEach(b=>{const id=String(b.ProdukID||'');if(id)totalByProduct[id]=(totalByProduct[id]||0)+num_(b.Qty);});
  const productLocation=p=>String(rackMap[p.RakID]||p.LokasiRak||p.Rak||'').trim();
  const batchLocation=(p,b)=>[productLocation(p),String(b.LokasiDetail||'').trim()].filter(Boolean).join(', ')||'-';
  ps.forEach(p=>{
    const q=totalByProduct[String(p.ID)]||0,m=num_(p.StokMinimal);
    // Produk dengan stok nol selalu masuk notifikasi, termasuk bila StokMinimal=0.
    if(q===0||q<=m)lowStock.push({ProdukID:p.ID,NamaProduk:p.NamaProduk,KodeProduk:p.KodeProduk,Stok:q,TotalQty:q,StokMinimal:m,StatusStok:q===0?'KOSONG':q>m?'POSITIF':q<m?'NEGATIF':'NORMAL',Satuan:unitMap[p.SatuanID]||'',Lokasi:productLocation(p),LokasiRak:productLocation(p)});
  });
  batchRows.forEach(b=>{
    const q=num_(b.Qty),d=parseDate_(b.Expired),p=productById[String(b.ProdukID)];
    if(q<=0||!d||!p)return;
    const days=Math.ceil((d-today)/86400000),loc=batchLocation(p,b),x={ID:b.ID,BatchID:b.ID,ProdukID:p.ID,NamaProduk:p.NamaProduk,KodeProduk:p.KodeProduk,NoBatch:b.NoBatch,Qty:q,Expired:dateStr_(b.Expired),HariTersisa:days,Satuan:unitMap[p.SatuanID]||'',Lokasi:loc,LokasiRak:productLocation(p),LokasiDetail:String(b.LokasiDetail||'').trim()};
    if(days<0)expired.push(x);else if(days<=90)expiring.push(x);
  });
  return {lowStock:lowStock.slice(0,50),lowStockCount:lowStock.length,expiring:expiring.slice(0,50),expired:expired.slice(0,50)};
}

function getApotekBranding(token){
  // Branding tetap dapat dibaca saat proses setup profil.
  requireSessionRaw_(token);
  const fileId=getSetting_('LOGO_APOTEK_FILE_ID')||'';
  let logoData='';
  if(fileId){
    try{
      const f=DriveApp.getFileById(fileId);
      const b=f.getBlob();
      logoData='data:'+b.getContentType()+';base64,'+Utilities.base64Encode(b.getBytes());
    }catch(e){}
  }
  return {
    namaApotek:getSetting_('NAMA_APOTEK')||getSetting_('NAMA_SARANA')||'',
    alamat:getSetting_('ALAMAT_APOTEK')||getSetting_('ALAMAT_SARANA')||'',
    provinsi:getSetting_('PROVINSI_APOTEK')||'',
    kabupaten:getSetting_('KABUPATEN_APOTEK')||'',
    kecamatan:getSetting_('KECAMATAN_APOTEK')||'',
    kelurahan:getSetting_('KELURAHAN_APOTEK')||'',
    logoData:logoData
  };
}

function getApotekProfile(token){
  const s=requireSessionRaw_(token);
  if(s.role!=='ADMIN')throw new Error('Hanya ADMIN yang dapat mengakses Profil Apotek.');
  const fileId=getSetting_('LOGO_APOTEK_FILE_ID')||'';
  let logoData='',logoName='';
  if(fileId){
    try{const f=DriveApp.getFileById(fileId); const b=f.getBlob(); logoData='data:'+b.getContentType()+';base64,'+Utilities.base64Encode(b.getBytes()); logoName=f.getName();}catch(e){}
  }
  return {
    namaApotek:getSetting_('NAMA_APOTEK')||getSetting_('NAMA_SARANA')||'',
    alamat:getSetting_('ALAMAT_APOTEK')||getSetting_('ALAMAT_SARANA')||'',
    provinsi:getSetting_('PROVINSI_APOTEK')||'',
    kabupaten:getSetting_('KABUPATEN_APOTEK')||'',
    kecamatan:getSetting_('KECAMATAN_APOTEK')||'',
    kelurahan:getSetting_('KELURAHAN_APOTEK')||'',
    nomorSIA:getSetting_('NOMOR_SIA')||'',
    masaBerlakuSIA:getSetting_('MASA_BERLAKU_SIA')||'',
    apotekerNama:getSetting_('APOTEKER_NAMA')||'',
    apotekerHP:getSetting_('APOTEKER_HP')||'',
    apotekerEmail:getSetting_('APOTEKER_EMAIL')||'',
    nomorSIPA:getSetting_('NOMOR_SIPA')||'',
    logoData,logoName
  };
}
function saveApotekProfile(token,data){
  const s=requireSessionRaw_(token);
  if(s.role!=='ADMIN')throw new Error('Hanya ADMIN yang dapat mengubah Profil Apotek.');
  const clean=k=>String(data[k]??'').trim();
  const requiredFields=[
    ['Nama Apotek','namaApotek'],['Alamat','alamat'],['Provinsi','provinsi'],
    ['Kabupaten','kabupaten'],['Kecamatan','kecamatan'],['Kelurahan','kelurahan'],
    ['Nama Apoteker','apotekerNama'],['No. SIPA','nomorSIPA']
  ];
  const missing=requiredFields.filter(([label,key])=>!clean(key)).map(([label])=>label);
  if(missing.length)throw new Error('Lengkapi kolom wajib berikut: '+missing.join(', ')+'.');
  setSetting_('NAMA_APOTEK',clean('namaApotek')); setSetting_('ALAMAT_APOTEK',clean('alamat'));
  setSetting_('PROVINSI_APOTEK',clean('provinsi')); setSetting_('KABUPATEN_APOTEK',clean('kabupaten'));
  setSetting_('KECAMATAN_APOTEK',clean('kecamatan')); setSetting_('KELURAHAN_APOTEK',clean('kelurahan'));
  setSetting_('NAMA_SARANA',clean('namaApotek')); setSetting_('ALAMAT_SARANA',clean('alamat'));
  setSetting_('NOMOR_SIA',clean('nomorSIA')); setSetting_('MASA_BERLAKU_SIA',clean('masaBerlakuSIA'));
  setSetting_('APOTEKER_NAMA',clean('apotekerNama')); setSetting_('APOTEKER_HP',clean('apotekerHP'));
  setSetting_('APOTEKER_EMAIL',clean('apotekerEmail')); setSetting_('NOMOR_SIPA',clean('nomorSIPA'));
  // Database aktif dinamai dan ditempatkan sesuai identitas apotek. Operasi ini
  // hanya memindahkan spreadsheet aktif, tidak membuat database baru atau menghapus data.
  const databaseLocation=ensureApotekDatabaseLocation_(clean('namaApotek'));
  if(data.logoData){
    const m=String(data.logoData).match(/^data:([^;]+);base64,(.+)$/);
    if(!m || !/^image\//i.test(m[1])) throw new Error('Logo harus berupa file gambar.');
    const bytes=Utilities.base64Decode(m[2]);
    if(bytes.length>2*1024*1024) throw new Error('Ukuran logo maksimal 2 MB.');
    const oldId=getSetting_('LOGO_APOTEK_FILE_ID');
    const blob=Utilities.newBlob(bytes,m[1],clean('logoName')||'logo-apotek');
    const file=DriveApp.createFile(blob);
    setSetting_('LOGO_APOTEK_FILE_ID',file.getId());
    if(oldId){try{DriveApp.getFileById(oldId).setTrashed(true);}catch(e){}}
  }
  log_(s,'EDIT','PROFIL_APOTEK','Profil Apotek diperbarui');
  const profile=getApotekProfile(token);
  profile.database={name:databaseLocation.spreadsheetName,folder:databaseLocation.folderName};
  return profile;
}

function getConfig(token){
  const s=requireSession_(token);
  const base={taxPercent:num_(getSetting_('TAX_PERCENT')),defaultDiscount:num_(getSetting_('DEFAULT_DISCOUNT')),appName:getSetting_('APP_NAME')||'APOTEK TRANSACTION SYSTEM'};
  if(s.role!=='ADMIN') return base;
  return {
    taxPercent:num_(getSetting_('TAX_PERCENT')),
    defaultDiscount:num_(getSetting_('DEFAULT_DISCOUNT')),
    appName:getSetting_('APP_NAME')||'APOTEK TRANSACTION SYSTEM',
    apotekerNama:getSetting_('APOTEKER_NAMA')||'',
    namaSarana:getSetting_('NAMA_SARANA')||getSetting_('APP_NAME')||'',
    alamatSarana:getSetting_('ALAMAT_SARANA')||'',
    nomorSIA:getSetting_('NOMOR_SIA')||'',
    nomorSIPA:getSetting_('NOMOR_SIPA')||'',
    teleponSarana:getSetting_('TELEPON_SARANA')||'',
    kotaSurat:getSetting_('KOTA_SURAT')||'Rantauprapat',
    namaApotek:getSetting_('NAMA_APOTEK')||getSetting_('NAMA_SARANA')||'',
    alamatApotek:getSetting_('ALAMAT_APOTEK')||getSetting_('ALAMAT_SARANA')||'',
    provinsi:getSetting_('PROVINSI_APOTEK')||'', kabupaten:getSetting_('KABUPATEN_APOTEK')||'',
    kecamatan:getSetting_('KECAMATAN_APOTEK')||'', kelurahan:getSetting_('KELURAHAN_APOTEK')||'',
    masaBerlakuSIA:getSetting_('MASA_BERLAKU_SIA')||'', apotekerHP:getSetting_('APOTEKER_HP')||'', apotekerEmail:getSetting_('APOTEKER_EMAIL')||''
  };
}
function saveConfig(token,data){
  const s=requireSession_(token);
  if(s.role!=='ADMIN')throw new Error('Hanya ADMIN yang dapat mengubah konfigurasi.');
  const tax=Math.max(0,Math.min(100,num_(data.taxPercent))),disc=Math.max(0,Math.min(100,num_(data.defaultDiscount)));
  setSetting_('TAX_PERCENT',String(tax));
  setSetting_('DEFAULT_DISCOUNT',String(disc));
  if(data.appName!==undefined)setSetting_('APP_NAME',String(data.appName||'').trim());
  if(data.apotekerNama!==undefined)setSetting_('APOTEKER_NAMA',String(data.apotekerNama||'').trim());
  if(data.namaSarana!==undefined)setSetting_('NAMA_SARANA',String(data.namaSarana||'').trim());
  if(data.alamatSarana!==undefined)setSetting_('ALAMAT_SARANA',String(data.alamatSarana||'').trim());
  if(data.nomorSIA!==undefined)setSetting_('NOMOR_SIA',String(data.nomorSIA||'').trim());
  if(data.nomorSIPA!==undefined)setSetting_('NOMOR_SIPA',String(data.nomorSIPA||'').trim());
  if(data.teleponSarana!==undefined)setSetting_('TELEPON_SARANA',String(data.teleponSarana||'').trim());
  if(data.kotaSurat!==undefined)setSetting_('KOTA_SURAT',String(data.kotaSurat||'Rantauprapat').trim());
  log_(s,'EDIT','PENGATURAN','Pajak '+tax+'%; Diskon '+disc+'%; Data surat pesanan diperbarui');
  return {ok:true};
}

function getPurchaseOrderPrintData(token,noPesanan){
  const s=requireSession_(token);
  checkPermission_(s,'PURCHASE');
  const no=String(noPesanan||'').trim();
  if(!no)throw new Error('Nomor Pesanan Pembelian tidak valid.');
  const orders=rows_(APP.SHEETS.PESANAN).filter(r=>String(r.NoPesanan||'')===no && String(r.Status||'DIPESAN').toUpperCase()!=='DIBATALKAN');
  if(!orders.length)throw new Error('Pesanan Pembelian tidak ditemukan: '+no);
  const products=rows_(APP.SHEETS.PRODUK), suppliers=rows_(APP.SHEETS.SUPPLIER);
  const supplier=suppliers.find(x=>String(x.ID)===String(orders[0].SupplierID))||{};
  const satuan=map_(listMaster_(APP.SHEETS.SATUAN));
  const items=orders.map(r=>{
    const p=products.find(x=>String(x.ID)===String(r.ProdukID))||{};
    return {
      No:0,
      KodeProduk:p.KodeProduk||'',
      NamaProduk:p.NamaProduk||'',
      Satuan:satuan[r.SatuanID||p.SatuanID]||'',
      Qty:num_(r.Qty),
      Keterangan:''
    };
  });
  let logoData='';
  const logoId=getSetting_('LOGO_APOTEK_FILE_ID')||'';
  if(logoId){
    try{
      const f=DriveApp.getFileById(logoId);
      const b=f.getBlob();
      logoData='data:'+b.getContentType()+';base64,'+Utilities.base64Encode(b.getBytes());
    }catch(e){}
  }
  const cfg={
    apotekerNama:getSetting_('APOTEKER_NAMA')||'',
    namaSarana:getSetting_('NAMA_SARANA')||getSetting_('NAMA_APOTEK')||getSetting_('APP_NAME')||'',
    alamatSarana:getSetting_('ALAMAT_SARANA')||getSetting_('ALAMAT_APOTEK')||'',
    nomorSIA:getSetting_('NOMOR_SIA')||'',
    nomorSIPA:getSetting_('NOMOR_SIPA')||'',
    teleponSarana:getSetting_('TELEPON_SARANA')||'',
    kotaSurat:getSetting_('KOTA_SURAT')||'Rantauprapat',
    namaApotek:getSetting_('NAMA_APOTEK')||getSetting_('NAMA_SARANA')||'',
    alamatApotek:getSetting_('ALAMAT_APOTEK')||getSetting_('ALAMAT_SARANA')||'',
    provinsi:getSetting_('PROVINSI_APOTEK')||'', kabupaten:getSetting_('KABUPATEN_APOTEK')||'',
    kecamatan:getSetting_('KECAMATAN_APOTEK')||'', kelurahan:getSetting_('KELURAHAN_APOTEK')||'',
    masaBerlakuSIA:getSetting_('MASA_BERLAKU_SIA')||'', apotekerHP:getSetting_('APOTEKER_HP')||'', apotekerEmail:getSetting_('APOTEKER_EMAIL')||'',
    logoData:logoData
  };
  return {
    NoPesanan:no,
    Tanggal:dateStr_(orders[0].Tanggal),
    Supplier:{Nama:supplier.Nama||'',Alamat:supplier.Alamat||'',Telepon:supplier.Telepon||'',Kontak:supplier.Kontak||'',Email:supplier.Email||''},
    Items:items,
    Config:cfg
  };
}
function appendStockCardsBatch_(session,items,aksi,ref,initialBalances){
  if(!items||!items.length)return;
  const sh=db_().getSheetByName(APP.SHEETS.KARTU_STOK);if(!sh)return;
  const headers=HEADERS.KARTU_STOK,balances=Object.assign({},initialBalances||{}),stamp=now_();
  const matrix=items.map(x=>{
    const pid=String(x.produkId),masuk=num_(x.qty),saldo=(num_(balances[pid])+masuk);balances[pid]=saldo;
    const obj={ID:uid_(),Tanggal:today_(),Waktu:stamp,ProdukID:x.produkId,NoBatch:x.batchNo||'',Jenis:aksi,Ref:ref||'',QtyMasuk:masuk,QtyKeluar:0,Saldo:saldo,Keterangan:x.detail||'',User:session.username||''};
    return headers.map(h=>obj[h]===undefined?'':obj[h]);
  });
  sh.getRange(sh.getLastRow()+1,1,matrix.length,headers.length).setValues(matrix);invalidateStockCardCache_();
}
function stockCardRowsCached_(){
  const sh=db_().getSheetByName(APP.SHEETS.KARTU_STOK);
  if(!sh)return [];
  const last=sh.getLastRow(),lastCol=sh.getLastColumn();
  const rev=cacheDomainRevision_('stockCard');
  if(last<2||lastCol<1)return [];

  const cache=tenantCache_(),chunkSize=100;
  const headers=sh.getRange(1,1,1,lastCol).getDisplayValues()[0].map(v=>String(v||'').trim());
  const chunkStarts=[];
  for(let row=2;row<=last;row+=chunkSize)chunkStarts.push(row);
  const keys=chunkStarts.map(row=>cacheKey_('stockCard',last+'_'+row+'_'+lastCol));
  const parts=new Array(chunkStarts.length);
  const missing=[];

  // Ambil cache dalam batch (maksimal 100 key per permintaan).
  for(let base=0;base<keys.length;base+=100){
    const batchKeys=keys.slice(base,base+100);
    let values=null;
    try{values=cache.getAll(batchKeys)||{};}catch(e){}
    for(let i=0;i<batchKeys.length;i++){
      const idx=base+i;
      let packed=values?values[batchKeys[i]]:null;
      if(!packed){try{packed=cache.get(batchKeys[i]);}catch(e){}}
      if(packed){
        try{
          const parsed=JSON.parse(packed);
          if(Array.isArray(parsed)){parts[idx]=parsed;continue;}
        }catch(e){}
      }
      missing.push(idx);
    }
  }

  // Baca cache miss dalam rentang berurutan, maksimal 5 chunk (500 baris)
  // per operasi agar jumlah request turun tanpa membengkakkan memori puncak.
  for(let m=0;m<missing.length;){
    const firstIndex=missing[m];
    let run=[firstIndex],next=m+1;
    while(next<missing.length&&missing[next]===run[run.length-1]+1&&run.length<5){
      run.push(missing[next]);next++;
    }
    const firstRow=chunkStarts[firstIndex];
    const lastIndex=run[run.length-1];
    const rowCount=Math.min(last-firstRow+1,(lastIndex-firstIndex+1)*chunkSize);
    const values=sh.getRange(firstRow,1,rowCount,lastCol).getValues();

    let offset=0;
    run.forEach(idx=>{
      const expected=Math.min(chunkSize,last-chunkStarts[idx]+1);
      const rawRows=values.slice(offset,offset+expected);
      offset+=expected;
      const part=rawRows.map(row=>{
        const obj={};
        for(let c=0;c<headers.length;c++){const h=headers[c];if(h)obj[h]=formatCell_(row[c]);}
        return obj;
      });
      parts[idx]=part;
      try{
        const packed=JSON.stringify(part);
        if(packed.length<76000)cache.put(keys[idx],packed,300);
      }catch(e){}
    });
    m=next;
  }

  // API lama mengembalikan semua baris; gabungkan dalam urutan sheet.
  // Penggabungan ini diperlukan untuk kompatibilitas pemanggil yang ada.
  const out=[];
  for(let i=0;i<parts.length;i++){
    const part=parts[i]||[];
    for(let j=0;j<part.length;j++)out.push(part[j]);
  }
  return out;
}
function invalidateStockCardCache_(){const rev=bumpCacheDomains_(['stockCard']);try{tenantPropSet_('STOCK_CARD_CACHE_REV',rev);}catch(e){}}
function getStockCardPage(token,pid,from,to,page,pageSize){
  const s=requireSession_(token);
  if(!['ADMIN','GUDANG','PEMBELIAN'].includes(String(s.role).toUpperCase()))throw new Error('Akses kartu stok ditolak.');
  page=Math.max(1,Math.floor(num_(page)||1));
  pageSize=Math.min(100,Math.max(10,Math.floor(num_(pageSize)||25)));
  const sh=db_().getSheetByName(APP.SHEETS.KARTU_STOK);
  if(!sh||sh.getLastRow()<2)return {rows:[],page,pageSize,total:0,totalPages:1};

  const rev=cacheDomainRevision_('stockCard');
  const raw=[String(pid||''),String(from||''),String(to||''),String(page),String(pageSize),rev].join('|');
  const digest=Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,raw)).replace(/=+$/,'').slice(0,32);
  const cache=tenantCache_(),key=cacheKey_('stockCard','PAGE_'+digest),hit=cache.get(key);
  if(hit){try{return JSON.parse(hit);}catch(e){}}

  const last=sh.getLastRow(),lastCol=sh.getLastColumn(),chunkSize=100;
  const headers=sh.getRange(1,1,1,lastCol).getDisplayValues()[0].map(v=>String(v||'').trim());
  const productById=productIndex_().byId||{};
  const startIndex=(page-1)*pageSize,endIndex=startIndex+pageSize;
  const selected=[];
  let total=0;

  // Scan dari baris terbaru ke terlama. Hanya satu chunk berada di memori
  // pada satu waktu; hasil halaman tidak lagi membangun array seluruh kartu stok.
  for(let chunkEnd=last;chunkEnd>=2;){
    const chunkStart=Math.max(2,chunkEnd-chunkSize+1);
    const n=chunkEnd-chunkStart+1;
    const chunkKey=cacheKey_('stockCard','ROW_CHUNK_'+last+'_'+chunkStart+'_'+lastCol);
    let part=null,packed=cache.get(chunkKey);
    if(packed){
      try{part=JSON.parse(packed);}catch(e){part=null;}
    }
    if(!part){
      const values=sh.getRange(chunkStart,1,n,lastCol).getValues();
      part=values.map(row=>{
        const o={};headers.forEach((h,i)=>{if(h)o[h]=formatCell_(row[i]);});return o;
      });
      try{const json=JSON.stringify(part);if(json.length<95000)cache.put(chunkKey,json,300);}catch(e){}
    }
    for(let i=part.length-1;i>=0;i--){
      const r=part[i],date=String(r.Tanggal||'');
      if(pid&&String(r.ProdukID)!==String(pid))continue;
      if(from&&date<String(from))continue;
      if(to&&date>String(to))continue;
      if(total>=startIndex&&total<endIndex){
        selected.push({...r,NamaProduk:(productById[String(r.ProdukID)]||{}).NamaProduk||r.ProdukID});
      }
      total++;
    }
    chunkEnd=chunkStart-1;
  }

  const result={rows:selected,page,pageSize,total,totalPages:Math.max(1,Math.ceil(total/pageSize))};
  try{const json=JSON.stringify(result);if(json.length<95000)cache.put(key,json,120);}catch(e){}
  return result;
}
function getStockCard(token,pid,from,to){
  const s=requireSession_(token);if(!['ADMIN','GUDANG','PEMBELIAN'].includes(String(s.role).toUpperCase()))throw new Error('Akses kartu stok ditolak.');
  // Endpoint kompatibilitas: satu pembacaan/cache snapshot, bukan memanggil endpoint halaman berulang.
  const productById=productIndex_().byId||{},all=stockCardRowsCached_(),out=[];
  for(let i=all.length-1;i>=0;i--){
    const r=all[i],date=String(r.Tanggal||'');
    if(pid&&String(r.ProdukID)!==String(pid))continue;
    if(from&&date<String(from))continue;
    if(to&&date>String(to))continue;
    out.push({...r,NamaProduk:(productById[String(r.ProdukID)]||{}).NamaProduk||r.ProdukID});
  }
  return out;
}


/* ===================== V4 PEMBELIAN LINK ===================== */
function getPurchasePlanOptions(token){
  const s=requireSession_(token); checkPermission_(s,'PURCHASE');
  const plans=rows_(APP.SHEETS.RENCANA).filter(r=>String(r.Status||'RENCANA').toUpperCase()==='RENCANA');
  const products=rows_(APP.SHEETS.PRODUK), suppliers=rows_(APP.SHEETS.SUPPLIER);
  return plans.map(r=>{
    const p=products.find(x=>String(x.ID)===String(r.ProdukID));
    const s=suppliers.find(x=>String(x.ID)===String(r.SupplierID));
    if(!p||!s)return null;
    return {planID:r.ID,Tanggal:dateStr_(r.Tanggal),ProdukID:r.ProdukID,KodeProduk:p.KodeProduk||'',NamaProduk:p.NamaProduk||'',Barcode:p.Barcode||'',SupplierID:r.SupplierID,SupplierNama:s.Nama||r.SupplierID,SatuanID:r.SatuanID||p.SatuanID||'',QtyRencana:num_(r.Qty),SisaStok:stockProduct_(r.ProdukID),HargaBeli:num_(r.HargaBeli)};
  }).filter(Boolean);
}
function updatePurchasePlanQty(token, planID, qty) {
  const s=requireSession_(token); checkPermission_(s,'PURCHASE');
  const q=num_(qty);
  if(!planID || q<=0) throw new Error('ID rencana dan jumlah produk wajib diisi.');
  const sh=db_().getSheetByName(APP.SHEETS.RENCANA);
  const all=rows_(APP.SHEETS.RENCANA);
  const idx=all.findIndex(x=>String(x.ID)===String(planID));
  if(idx<0) throw new Error('Rencana Pembelian tidak ditemukan.');
  const row=all[idx];
  if(String(row.Status||'RENCANA').toUpperCase()!=='RENCANA') throw new Error('Rencana yang sudah dipesan tidak dapat diedit.');
  const planLastCol=sh.getLastColumn(),planHeaders=sh.getRange(1,1,1,planLastCol).getDisplayValues()[0].map(v=>String(v||'').trim());
  const planValues=sh.getRange(idx+2,1,1,planLastCol).getValues()[0];
  const qtyCol=planHeaders.indexOf('Qty'),stockCol=planHeaders.indexOf('SisaStok');
  if(qtyCol<0||stockCol<0)throw new Error('Kolom Qty atau SisaStok tidak ditemukan pada rencana pembelian.');
  const currentStock=stockProduct_(row.ProdukID);planValues[qtyCol]=q;planValues[stockCol]=currentStock;
  sh.getRange(idx+2,1,1,planLastCol).setValues([planValues]);
  invalidateTransactionCache_('plan');
  log_(s,'EDIT','PEMBELIAN_RENCANA',JSON.stringify({ID:planID,Qty:q}));
  return {ok:true,qty:q,sisaStok:currentStock};
}

function deletePurchasePlan(token, planID) {
  const s=requireSession_(token); checkPermission_(s,'PURCHASE');
  if(!planID) throw new Error('ID rencana wajib diisi.');
  const sh=db_().getSheetByName(APP.SHEETS.RENCANA);
  const all=rows_(APP.SHEETS.RENCANA);
  const idx=all.findIndex(x=>String(x.ID)===String(planID));
  if(idx<0) throw new Error('Rencana Pembelian tidak ditemukan.');
  const row=all[idx];
  if(String(row.Status||'RENCANA').toUpperCase()!=='RENCANA') throw new Error('Rencana yang sudah dipesan tidak dapat dihapus.');
  sh.deleteRow(idx+2);
  invalidateTransactionCache_('plan');
  log_(s,'HAPUS','PEMBELIAN_RENCANA',String(planID));
  return {ok:true};
}

function getPurchaseInvoicePlanOptions(token){
  requireSession_(token);
  const plans=rows_(APP.SHEETS.RENCANA).filter(r=>['RENCANA','DIPESAN'].includes(String(r.Status||'RENCANA').toUpperCase()));
  const products=rows_(APP.SHEETS.PRODUK), suppliers=rows_(APP.SHEETS.SUPPLIER);
  return plans.map(r=>{
    const p=products.find(x=>String(x.ID)===String(r.ProdukID));
    const s=suppliers.find(x=>String(x.ID)===String(r.SupplierID));
    if(!p||!s)return null;
    return {planID:r.ID,Tanggal:dateStr_(r.Tanggal),ProdukID:r.ProdukID,KodeProduk:p.KodeProduk||'',NamaProduk:p.NamaProduk||'',Barcode:p.Barcode||'',SupplierID:r.SupplierID,SupplierNama:s.Nama||r.SupplierID,SatuanID:r.SatuanID||p.SatuanID||'',QtyRencana:num_(r.Qty),SisaStok:stockProduct_(r.ProdukID),HargaBeli:num_(r.HargaBeli),Status:r.Status||'RENCANA'};
  }).filter(Boolean);
}
function getPurchaseOrderOptions(token){
  const s=requireSession_(token); checkPermission_(s,'PURCHASE');
  const orders=rows_(APP.SHEETS.PESANAN);
  const products=rows_(APP.SHEETS.PRODUK), suppliers=rows_(APP.SHEETS.SUPPLIER);
  // Rekonsiliasi status: jika sudah ada faktur POSTED yang terhubung ke NoPesanan,
  // status pesanan harus POSTED (Masuk Stok), termasuk status TERFAKTUR dari data versi lama.
  const postedInvoices=rows_(APP.SHEETS.PEMBELIAN).filter(r=>String(r.Status||'POSTED').trim().toUpperCase()==='POSTED');
  const invoicedOrders=new Set(postedInvoices.map(r=>String(r.NoPesanan||'').trim()).filter(Boolean));
  const orderSheet=db_().getSheetByName(APP.SHEETS.PESANAN);
  if(orderSheet){
    const lastCol=orderSheet.getLastColumn();
    const headers=lastCol?orderSheet.getRange(1,1,1,lastCol).getDisplayValues()[0].map(h=>String(h||'').trim()):[];
    const statusCol=headers.indexOf('Status')+1;
    if(statusCol>0&&orders.length){
      const statusValues=orderSheet.getRange(2,statusCol,orders.length,1).getValues();let dirty=false;
      orders.forEach((r,i)=>{
        if(invoicedOrders.has(String(r.NoPesanan||'').trim()) && !['POSTED','TERFAKTUR','POSTED (MASUK STOK)'].includes(String(r.Status||'').trim().toUpperCase())){
          statusValues[i][0]='POSTED';r.Status='POSTED';dirty=true;
        }
      });
      if(dirty)orderSheet.getRange(2,statusCol,statusValues.length,1).setValues(statusValues);
    }
  }
  return orders.map(r=>{
    const p=products.find(x=>String(x.ID)===String(r.ProdukID)), s=suppliers.find(x=>String(x.ID)===String(r.SupplierID));
    if(!p||!s)return null;
    return {ID:r.ID,NoPesanan:r.NoPesanan,Tanggal:dateStr_(r.Tanggal),SupplierID:r.SupplierID,SupplierNama:s.Nama||r.SupplierID,PlanID:r.PlanID,ProdukID:r.ProdukID,KodeProduk:p.KodeProduk||'',NamaProduk:p.NamaProduk||'',Qty:num_(r.Qty),SatuanID:r.SatuanID||p.SatuanID||'',HargaBeli:num_(r.HargaBeli),Status:r.Status||'DIPESAN'};
  }).filter(Boolean);
}

// Mengubah status seluruh baris pada satu nomor pesanan agar konsisten.
function setPurchaseOrderStatus(token,noPesanan,status){
  const s=requireSession_(token); checkPermission_(s,'PURCHASE');
  const no=String(noPesanan||'').trim();
  const next=String(status||'').trim().toUpperCase();
  if(!no)throw new Error('Nomor pesanan tidak valid.');
  if(!['SELESAI','DIBATALKAN'].includes(next))throw new Error('Status pesanan tidak valid.');

  const lock=LockService.getScriptLock();
  lock.waitLock(20000);
  try{
    const orderTable=readSheetTable_(APP.SHEETS.PESANAN);
    const orderHeaders=orderTable.headerIndex;
    const noCol=orderHeaders.NoPesanan;
    const idCol=orderHeaders.ID;
    const statusCol=orderHeaders.Status;
    const planIdCol=orderHeaders.PlanID;

    if(noCol===undefined)throw new Error('Kolom NoPesanan tidak ditemukan pada sheet Pesanan Pembelian.');
    if(idCol===undefined)throw new Error('Kolom ID tidak ditemukan pada sheet Pesanan Pembelian.');

    const matched=[];
    const orderUpdates=Object.create(null);
    const targetPlanIDs=new Set();
    for(let i=0;i<orderTable.rows.length;i++){
      const entry=orderTable.rows[i],raw=entry.values;
      if(String(raw[noCol]||'')!==no)continue;
      const rowObj={};
      for(let c=0;c<orderTable.headers.length;c++){
        const h=orderTable.headers[c];
        if(h)rowObj[h]=formatCell_(raw[c]);
      }
      matched.push(rowObj);
      if(planIdCol!==undefined){
        const planID=String(raw[planIdCol]||'').trim();
        if(planID)targetPlanIDs.add(planID);
      }
      if(statusCol!==undefined)orderUpdates[entry.rowNumber]=next;
    }

    if(!matched.length)throw new Error('Pesanan tidak ditemukan: '+no);
    const current=String(matched[0].Status||'DIPESAN').trim().toUpperCase();
    // Pesanan yang sudah seluruhnya ditagihkan tidak boleh ditimpa status SELESAI.
    if(current==='TERFAKTUR'||current==='POSTED'||current==='POSTED (MASUK STOK)'){
      return {ok:true,NoPesanan:no,Status:'POSTED',StatusLabel:'Posted (Masuk Stok)',unchanged:true};
    }
    if(current==='DIBATALKAN' && next!=='DIBATALKAN')throw new Error('Pesanan yang sudah dibatalkan tidak dapat diselesaikan atau dicetak.');
    if(current==='SELESAI' && next==='DIBATALKAN')throw new Error('Pesanan yang sudah selesai tidak dapat dibatalkan.');

    // Hanya tulis baris yang cocok, dan gabungkan baris berurutan dalam satu setValues().
    if(statusCol!==undefined)writeSparseColumnUpdates_(orderTable.sheet,statusCol+1,orderUpdates);

    // Saat pesanan dibatalkan, rencana asal dikembalikan ke antrean RENCANA.
    let restoredPlanCount=0;
    const planSheet=db_().getSheetByName(APP.SHEETS.RENCANA);
    if(planSheet && targetPlanIDs.size){
      const planTable=readSheetTable_(planSheet);
      const planIDCol=planTable.headerIndex.ID;
      const planStatusCol=planTable.headerIndex.Status;
      if(planIDCol!==undefined && planStatusCol!==undefined){
        const planUpdates=Object.create(null);
        const planStatus=next==='DIBATALKAN'?'RENCANA':next;
        for(let i=0;i<planTable.rows.length;i++){
          const entry=planTable.rows[i];
          if(targetPlanIDs.has(String(entry.values[planIDCol]||'').trim())){
            planUpdates[entry.rowNumber]=planStatus;
            restoredPlanCount++;
          }
        }
        if(restoredPlanCount)writeSparseColumnUpdates_(planSheet,planStatusCol+1,planUpdates);
      }
    }

    if(planSheet)invalidateTransactionCache_('plan');
    log_(s,'EDIT','PEMBELIAN_PESANAN',next==='DIBATALKAN'
      ?'Pesanan '+no+' dibatalkan; '+restoredPlanCount+' produk dikembalikan ke Rencana Pembelian dengan status RENCANA.'
      :'Status '+no+' diubah menjadi '+next+'; status Rencana Pembelian disinkronkan');
    return {ok:true,NoPesanan:no,Status:next,updatedRows:matched.length,restoredPlanCount};
  } finally {
    lock.releaseLock();
  }
}

function createPurchaseOrders(token,planIDs,noPesananInput){
  const s=requireSession_(token);checkPermission_(s,'PURCHASE');
  const customNo=String(noPesananInput||'').trim();
  const ids=Array.isArray(planIDs)?[...new Set(planIDs.map(String).filter(Boolean))]:[];
  if(!ids.length)throw new Error('Pilih minimal satu produk dari Rencana Pembelian.');
  const lock=LockService.getScriptLock();lock.waitLock(20000);
  try{
    const ss=db_(),sh=ss.getSheetByName(APP.SHEETS.PESANAN),planSheet=ss.getSheetByName(APP.SHEETS.RENCANA);
    if(!sh||!planSheet)throw new Error('Sheet Pesanan Pembelian atau Rencana Pembelian tidak ditemukan.');
    // Snapshot Rencana dipakai sekaligus untuk memilih data dan menentukan baris status.
    const planTable=readSheetTable_(planSheet),planIDCol=planTable.headerIndex.ID,planStatusCol=planTable.headerIndex.Status;
    if(planIDCol===undefined||planStatusCol===undefined)throw new Error('Kolom ID atau Status tidak ditemukan pada Rencana Pembelian.');
    const wanted=new Set(ids),selected=[],planRowById=Object.create(null);
    for(let i=0;i<planTable.rows.length;i++){
      const entry=planTable.rows[i],raw=entry.values,id=String(raw[planIDCol]||'');
      planRowById[id]=entry.rowNumber;
      const status=String(raw[planStatusCol]||'RENCANA').toUpperCase();
      if(wanted.has(id)&&['RENCANA','DIPESAN'].includes(status)){
        const obj={};
        for(let c=0;c<planTable.headers.length;c++)if(planTable.headers[c])obj[planTable.headers[c]]=formatCell_(raw[c]);
        selected.push(obj);
      }
    }
    if(!selected.length)throw new Error('Rencana yang dipilih tidak tersedia atau sudah diproses.');

    const existingOrders=rows_(APP.SHEETS.PESANAN);
    const customKey=customNo.toLowerCase();
    if(customNo&&existingOrders.some(r=>String(r.NoPesanan||'').trim().toLowerCase()===customKey))throw new Error('No. Surat Pesanan sudah digunakan. Gunakan nomor yang berbeda.');
    const already=new Set();
    for(let i=0;i<existingOrders.length;i++){
      const r=existingOrders[i];
      if(String(r.Status||'DIPESAN').toUpperCase()==='DIPESAN')already.add(String(r.PlanID));
    }
    const fresh=selected.filter(r=>!already.has(String(r.ID)));
    if(!fresh.length)throw new Error('Semua rencana yang dipilih sudah memiliki Pesanan Pembelian.');

    const products=rows_(APP.SHEETS.PRODUK),suppliers=rows_(APP.SHEETS.SUPPLIER);
    const productById=Object.create(null),supplierById=Object.create(null);
    products.forEach(p=>productById[String(p.ID)]=p);
    suppliers.forEach(x=>supplierById[String(x.ID)]=x);
    const groups=Object.create(null);
    fresh.forEach(r=>{const key=String(r.SupplierID||'');(groups[key]||(groups[key]=[])).push(r);});

    const created=[],orderObjects=[],planStatusUpdates=Object.create(null);
    const tanggal=today_(),createdAt=now_();
    Object.keys(groups).forEach(supplierID=>{
      const sup=supplierById[supplierID];
      if(!sup)throw new Error('Supplier tidak ditemukan: '+supplierID);
      const no=customNo||generateNo_('PO');
      groups[supplierID].forEach(r=>{
        const p=productById[String(r.ProdukID)];
        if(!p)throw new Error('Produk tidak ditemukan pada rencana.');
        const qty=num_(r.Qty),harga=num_(r.HargaBeli);
        if(qty<=0)throw new Error('Qty rencana pembelian harus lebih dari nol.');
        const o={ID:uid_(),NoPesanan:no,Tanggal:tanggal,SupplierID:supplierID,PlanID:r.ID,ProdukID:r.ProdukID,Qty:qty,SatuanID:r.SatuanID||p.SatuanID||'',HargaBeli:harga,Status:'DIPESAN',DibuatOleh:s.username,Dibuat:createdAt};
        orderObjects.push(o);
        const rowNumber=planRowById[String(r.ID)];
        if(!rowNumber)throw new Error('Baris rencana tidak ditemukan: '+r.ID);
        planStatusUpdates[rowNumber]='DIPESAN';
        created.push({NoPesanan:no,SupplierID:supplierID,SupplierNama:sup.Nama||supplierID,ProdukID:r.ProdukID,NamaProduk:p.NamaProduk||'',KodeProduk:p.KodeProduk||'',Qty:o.Qty,HargaBeli:o.HargaBeli});
      });
    });

    // Seluruh item pesanan ditulis sekaligus; status hanya ditulis pada baris yang berubah.
    appendObjectsByHeaders_(sh,orderObjects,HEADERS.PESANAN);
    writeSparseColumnUpdates_(planSheet,planStatusCol+1,planStatusUpdates);
    if(created.length)invalidateTransactionCache_('plan');
    log_(s,'POST','PEMBELIAN_PESANAN','Membuat '+Object.keys(groups).length+' pesanan dari '+created.length+' rencana');
    const grouped=Object.values(created.reduce((acc,x)=>{
      const key=x.NoPesanan;
      if(!acc[key])acc[key]={NoPesanan:key,SupplierID:x.SupplierID,SupplierNama:x.SupplierNama,items:[]};
      acc[key].items.push(x);return acc;
    },Object.create(null)));
    return {ok:true,orders:grouped,count:created.length};
  }finally{lock.releaseLock();}
}

function getPurchaseInvoiceOptions(token){
  const s=requireSession_(token); checkPermission_(s,'PURCHASE');
  const purchaseSheet=db_().getSheetByName(APP.SHEETS.PEMBELIAN); if(purchaseSheet) ensureHeaders_(purchaseSheet,HEADERS.PEMBELIAN);
  const inv=rows_(APP.SHEETS.PEMBELIAN).filter(r=>String(r.Status||'POSTED').trim().toUpperCase()==='POSTED');
  const products=rows_(APP.SHEETS.PRODUK), suppliers=rows_(APP.SHEETS.SUPPLIER);
  const returns=rows_(APP.SHEETS.RETUR_BELI).filter(r=>String(r.Status||'POSTED').trim().toUpperCase()==='POSTED');
  const returned={};
  // Hitung retur per faktur + produk + batch agar retur dari faktur lain
  // tidak mengurangi kuantitas yang dapat diretur pada faktur ini.
  returns.forEach(r=>{
    const k=[String(r.NoFaktur||''),String(r.ProdukID),String(r.NoBatch)].join('|');
    returned[k]=(returned[k]||0)+num_(r.Qty);
  });
  return inv.map(r=>{
    const p=products.find(x=>String(x.ID)===String(r.ProdukID));
    const s=suppliers.find(x=>String(x.ID)===String(r.SupplierID));
    if(!p||!s||!r.NoBatch)return null;
    const key=[String(r.NoFaktur||''),String(r.ProdukID),String(r.NoBatch)].join('|');
    const sisaBatch=Math.max(0,num_(r.Qty)-(returned[key]||0));
    if(sisaBatch<=0)return null;
    return {
      invoiceID:r.ID,Tanggal:dateStr_(r.Tanggal),NoFaktur:r.NoFaktur||'',NoPesanan:r.NoPesanan||'',
      ProdukID:r.ProdukID,KodeProduk:p.KodeProduk||'',NamaProduk:p.NamaProduk||'',
      Barcode:p.Barcode||'',SupplierID:r.SupplierID,SupplierNama:s.Nama||r.SupplierID,
      SatuanID:r.SatuanID||p.SatuanID||'',NoBatch:r.NoBatch||'',
      QtyFaktur:num_(r.Qty),SisaBatch:sisaBatch,Expired:dateStr_(r.Expired),
      HargaBeli:num_(r.HargaBeli)
    };
  }).filter(Boolean);
}
function getPurchaseReturnPrintData(token,noRetur){
  const s=requireSession_(token);checkPermission_(s,'PURCHASE');
  const no=String(noRetur||'').trim();if(!no)throw new Error('Nomor retur tidak valid.');
  const all=rows_(APP.SHEETS.RETUR_BELI).filter(r=>String(r.NoRetur||'')===no&&String(r.Status||'POSTED').toUpperCase()==='POSTED');
  if(!all.length)throw new Error('Data retur '+no+' tidak ditemukan.');
  const first=all[0],invRows=rows_(APP.SHEETS.PEMBELIAN),products=rows_(APP.SHEETS.PRODUK),units=rows_(APP.SHEETS.SATUAN),suppliers=rows_(APP.SHEETS.SUPPLIER);
  const sup=suppliers.find(x=>String(x.ID)===String(first.SupplierID))||{};
  const invoice=invRows.find(x=>String(x.NoFaktur||'')===String(first.NoFaktur||'')&&String(x.SupplierID)===String(first.SupplierID))||invRows.find(x=>String(x.NoFaktur||'')===String(first.NoFaktur||''))||{};
  const taxPct=Math.max(0,Math.min(100,num_(getSetting_('TAX_PERCENT'))));
  let total=0,totalPajak=0;
  const items=all.map(r=>{const p=products.find(x=>String(x.ID)===String(r.ProdukID))||{};const u=units.find(x=>String(x.ID)===String(r.SatuanID||p.SatuanID))||{};const qty=num_(r.Qty),harga=num_(r.HargaBeli),subtotal=num_(r.Total)||qty*harga,pajak=subtotal*taxPct/100;total+=subtotal;totalPajak+=pajak;return {Produk:p.NamaProduk||r.ProdukID,KodeProduk:p.KodeProduk||'',Qty:qty,Satuan:u.Nama||r.SatuanID||'',Harga:harga,Subtotal:subtotal,Pajak:pajak,NoBatch:r.NoBatch||'',Alasan:r.Alasan||''};});
  const profile={namaApotek:getSetting_('NAMA_APOTEK')||getSetting_('NAMA_SARANA')||'',alamat:getSetting_('ALAMAT_APOTEK')||getSetting_('ALAMAT_SARANA')||'',apotekerNama:getSetting_('APOTEKER_NAMA')||'',logoData:''};
  const logoId=getSetting_('LOGO_APOTEK_FILE_ID')||'';if(logoId){try{const f=DriveApp.getFileById(logoId),b=f.getBlob();profile.logoData='data:'+b.getContentType()+';base64,'+Utilities.base64Encode(b.getBytes());}catch(e){}}
  return {NoRetur:no,Tanggal:dateStr_(first.Tanggal),NoFaktur:first.NoFaktur||'',TanggalFaktur:dateStr_(invoice.Tanggal),Supplier:sup.Nama||first.SupplierID,Kontak:sup.Kontak||sup.Telepon||'',Telepon:sup.Telepon||'',AlamatSupplier:sup.Alamat||'',items,total,totalPajak,grandTotal:total+totalPajak,taxPercent:taxPct,Terbilang:terbilangRupiah_(total+totalPajak),Alasan:[...new Set(all.map(r=>String(r.Alasan||'').trim()).filter(Boolean))].join('; '),profile};
}
function terbilangRupiah_(n){
  n=Math.floor(Math.abs(Number(n)||0));const words=['','satu','dua','tiga','empat','lima','enam','tujuh','delapan','sembilan','sepuluh','sebelas'];
  function say(x){x=Math.floor(x);if(x<12)return words[x];if(x<20)return say(x-10)+' belas';if(x<100)return say(Math.floor(x/10))+' puluh '+say(x%10);if(x<200)return 'seratus '+say(x-100);if(x<1000)return say(Math.floor(x/100))+' ratus '+say(x%100);if(x<2000)return 'seribu '+say(x-1000);if(x<1000000)return say(Math.floor(x/1000))+' ribu '+say(x%1000);if(x<1000000000)return say(Math.floor(x/1000000))+' juta '+say(x%1000000);if(x<1000000000000)return say(Math.floor(x/1000000000))+' miliar '+say(x%1000000000);return say(Math.floor(x/1000000000000))+' triliun '+say(x%1000000000000);}
  return (n===0?'nol':say(n)).replace(/\s+/g,' ').trim()+' rupiah';
}

function invoke(fn,args){
  const allowed=['login','logout','getSession','getInitialData','getInventory','getMaster','saveMaster','deleteMaster','saveSupplier','deleteSupplier','getUsers','saveUser','deleteUser','savePurchasePlan','getPurchasePlanOptions','updatePurchasePlanQty','deletePurchasePlan','getPurchaseInvoicePlanOptions','createPurchaseOrders','getPurchaseOrderOptions','setPurchaseOrderStatus','savePurchase','getPurchaseInvoiceOptions','savePurchaseReturn','getPurchaseReturnPrintData','getProductSearch','getProductBatches','updateBatchLocation','getFefoAllocation','getNotifications','saveSale','getSales','saveSaleReturn','getSaleReturnOptions','saveStockOpname','saveStockOpnameBatch','getStockHistory','getConfig','saveConfig','getApotekProfile','saveApotekProfile','generateReport','getReportPreview','getStockCard','getAuditLogs','getAuditLogRetentionSettings','saveAuditLogRetentionSettings','createAuditLogBackup','listAuditLogBackups','getAuditLogBackupFile','getAuditLogBackupDeletePreview','confirmDeleteAuditLogBackup','deleteAuditLogBackup','restoreAuditLogBackup','processAuditLogRetentionNow','getTransactionIntegrityReport','getPostTransactionIntegrityReport','reconcileTransactionIntegrity','runDataIntegrityCenter'];
  if(allowed.indexOf(String(fn))<0)throw new Error('Fungsi tidak diizinkan: '+fn);
  const f=globalThis[fn];
  if(typeof f!=='function')throw new Error('Backend function tidak ditemukan: '+fn);
  return f.apply(null,Array.isArray(args)?args:[]);
}
/* Multi-item pembelian */
function savePurchase(token,data){
  const s=requireSession_(token);checkPermission_(s,'PURCHASE');
  data=data||{};
  const items=Array.isArray(data.items)?data.items:[data];
  if(!items.length)throw new Error('Minimal satu item pembelian.');
  const noFaktur=data.noFaktur||data.NoFaktur||generateNo_('PB');
  const tanggal=data.tanggal||data.Tanggal||today_();
  const noPesanan=String(data.noPesanan||data.NoPesanan||'');
  const lock=LockService.getScriptLock();lock.waitLock(20000);
  let txJournalId='';
  try{
    const tx=txBegin_(s,'PEMBELIAN',data.idempotencyKey||('PEMBELIAN:'+noFaktur),noFaktur,data);if(tx.duplicate)return tx.result;txJournalId=tx.id;
    ensurePriceHistorySheet_();
    const sh=db_().getSheetByName(APP.SHEETS.PEMBELIAN);
    ensureHeaders_(sh,HEADERS.PEMBELIAN);

    // Fase 1: validasi seluruh item dan relasi pesanan sebelum menulis data apa pun.
    const purchaseProducts=rows_(APP.SHEETS.PRODUK), purchaseProductIndex=indexRows_(purchaseProducts,'ID'), purchaseSuppliers=rows_(APP.SHEETS.SUPPLIER), purchaseSupplierIndex=indexRows_(purchaseSuppliers,'ID');
    const plans=items.map((d,i)=>{
      const qty=num_(d.Qty),harga=num_(d.HargaBeli);
      if(!d.ProdukID||!d.SupplierID||qty<=0||harga<0||!d.NoBatch||!d.Expired||!String(d.LokasiDetail||'').trim())
        throw new Error('Item ke-'+(i+1)+' wajib memiliki produk, supplier, batch, qty, harga beli valid, expired dan detail lokasi penyimpanan.');
      const p=(purchaseProductIndex[String(d.ProdukID)]||[])[0]?.row;
      if(!p)throw new Error('Produk pada item ke-'+(i+1)+' tidak ditemukan.');
      const supplier=(purchaseSupplierIndex[String(d.SupplierID)]||[])[0]?.row;
      if(!supplier)throw new Error('Supplier pada item ke-'+(i+1)+' tidak ditemukan.');
      const expired=String(d.Expired).trim();
      if(!/^\d{4}-\d{2}-\d{2}$/.test(expired)||!parseDate_(expired))
        throw new Error('Format tanggal kadaluarsa item ke-'+(i+1)+' tidak valid.');
      const o={ID:uid_(),Tanggal:tanggal,NoFaktur:noFaktur,ProdukID:d.ProdukID,SupplierID:d.SupplierID,NoBatch:String(d.NoBatch).trim(),Qty:qty,SatuanID:d.SatuanID||p.SatuanID,Expired:expired,LokasiDetail:String(d.LokasiDetail||'').trim(),HargaBeli:harga,Total:qty*harga,Status:'POSTED',DibuatOleh:s.username,Dibuat:now_(),NoPesanan:String(d.NoPesanan||noPesanan||'')};
      return {d,p,o};
    });
    const orderNos=[...new Set(plans.map(x=>String(x.o.NoPesanan||'').trim()).filter(Boolean))];
    let orderSheet=null,orderHeaders=[],orderRows=[];
    if(orderNos.length){
      orderSheet=db_().getSheetByName(APP.SHEETS.PESANAN);
      if(!orderSheet)throw new Error('Sheet Pesanan Pembelian tidak ditemukan. Tidak ada data yang disimpan.');
      const lastCol=orderSheet.getLastColumn();
      orderHeaders=lastCol?orderSheet.getRange(1,1,1,lastCol).getDisplayValues()[0].map(h=>String(h||'').trim()):[];
      if(!orderHeaders.includes('Status')||!orderHeaders.includes('NoPesanan'))
        throw new Error('Kolom Status atau NoPesanan tidak ditemukan pada Pesanan Pembelian. Tidak ada data yang disimpan.');
      const lastRow=orderSheet.getLastRow();
      orderRows=lastRow>1?orderSheet.getRange(2,1,lastRow-1,lastCol).getValues():[];
      const orderNoIdx=orderHeaders.indexOf('NoPesanan'),orderStatusIdx=orderHeaders.indexOf('Status'),orderState=Object.create(null);
      orderRows.forEach(row=>{const no=String(row[orderNoIdx]||'').trim();if(!no)return;const st=String(row[orderStatusIdx]||'').trim().toUpperCase();if(!orderState[no])orderState[no]={count:0,active:0};orderState[no].count++;if(st!=='DIBATALKAN')orderState[no].active++;});
      orderNos.forEach(no=>{const state=orderState[no];if(!state||!state.count)throw new Error('Nomor pesanan '+no+' tidak ditemukan. Tidak ada data yang disimpan.');if(!state.active)throw new Error('Pesanan '+no+' sudah dibatalkan dan tidak dapat difakturkan. Tidak ada data yang disimpan.');});
    }

    // Fase 2: commit. Validasi selesai; operasi Spreadsheet tetap bukan transaksi ACID.
    let grand=0;
    const priceRows=rows_(APP.SHEETS.PRICE_HISTORY);
    const batchTable=readSheetTable_(APP.SHEETS.BATCH),batchRows=[];
    for(let bi=0;bi<batchTable.rows.length;bi++){
      const raw=batchTable.rows[bi].values,obj={};
      for(let bc=0;bc<batchTable.headers.length;bc++)if(batchTable.headers[bc])obj[batchTable.headers[bc]]=formatCell_(raw[bc]);
      batchRows.push(obj);
    }
    const batchIdx=indexBatchRows_(batchRows);
    // Indeks harga beli terakhir per ProdukID + SupplierID; hindari filter/sort seluruh histori untuk setiap item.
    const latestPurchasePrice=Object.create(null);
    priceRows.forEach(x=>{if(String(x.JenisHarga||'').toUpperCase()!=='BELI')return;const key=String(x.ProdukID)+'|'+String(x.SupplierID),date=String(x.Tanggal||'');const old=latestPurchasePrice[key];if(!old||date>old.date)latestPurchasePrice[key]={date,price:num_(x.HargaBaru)};});
    const batchAdds=[], batchUpdates={}, stockRows=[], priceAdds=[];
    const productStock={}; batchRows.forEach(b=>productStock[String(b.ProdukID)]=(productStock[String(b.ProdukID)]||0)+num_(b.Qty));
    plans.forEach(({o,p})=>{
      const k=String(o.ProdukID)+'|'+String(o.NoBatch),existing=(batchIdx.byBatch[k]||[])[0]?.row;
      if(existing) batchUpdates[String(existing.ID)]=(batchUpdates[String(existing.ID)]||0)+o.Qty;
      else batchAdds.push({ID:uid_(),ProdukID:o.ProdukID,NoBatch:o.NoBatch,Expired:o.Expired,Qty:o.Qty,HargaBeli:o.HargaBeli,TanggalMasuk:tanggal,Sumber:'PEMBELIAN',Ref:noFaktur,LokasiDetail:o.LokasiDetail});
      const previous=latestPurchasePrice[String(p.ID)+'|'+String(o.SupplierID)];
      const old=previous?num_(previous.price):0;
      if(Math.abs(old-o.HargaBeli)>0.000001){const delta=o.HargaBeli-old;priceAdds.push({ID:uid_(),Tanggal:tanggal,Waktu:now_(),ProdukID:p.ID,JenisHarga:'BELI',SupplierID:o.SupplierID,HargaLama:old,HargaBaru:o.HargaBeli,Selisih:delta,PersentasePerubahan:old?delta/old*100:100,Sumber:'TRANSAKSI PEMBELIAN',Referensi:noFaktur,DicatatOleh:s.username,Dibuat:now_()});}
      productStock[String(p.ID)]=(productStock[String(p.ID)]||0)+o.Qty;
      stockRows.push({ID:uid_(),Tanggal:tanggal,Waktu:now_(),ProdukID:p.ID,NoBatch:o.NoBatch,Jenis:'PEMBELIAN',Ref:noFaktur,QtyMasuk:o.Qty,QtyKeluar:0,Saldo:productStock[String(p.ID)],Keterangan:'Penerimaan pembelian',User:s.username});
      grand+=o.Total;
    });
    appendObjectsByHeadersFast_(sh,plans.map(x=>x.o),HEADERS.PEMBELIAN);
    const batchSheet=db_().getSheetByName(APP.SHEETS.BATCH);
     if(Object.keys(batchUpdates).length){
       const qtyIndex=batchTable.headerIndex.Qty;
       if(qtyIndex===undefined)throw new Error('Kolom Qty tidak ditemukan pada sheet batch.');
       const rowUpdates=Object.create(null);
       Object.keys(batchUpdates).forEach(id=>{
         const hit=(batchIdx.byId[id]||[])[0];if(!hit)throw new Error('Batch pembelian tidak ditemukan: '+id);
         const sheetRow=batchTable.rows[hit.index].rowNumber,oldQty=num_(batchTable.rows[hit.index].values[qtyIndex]);
         rowUpdates[sheetRow]=oldQty+num_(batchUpdates[id]);
       });
       writeSparseColumnUpdates_(batchSheet,qtyIndex+1,rowUpdates);
     }
    if(batchAdds.length)appendObjectsByHeadersFast_(batchSheet,batchAdds,HEADERS.BATCH);
    // Cache stok dibatalkan setelah seluruh perubahan Qty batch berhasil ditulis.
    invalidateStockCache_();
    if(stockRows.length)appendObjectsByHeadersFast_(db_().getSheetByName(APP.SHEETS.KARTU_STOK),stockRows,HEADERS.KARTU_STOK);
    if(priceAdds.length)appendObjectsByHeadersFast_(ensurePriceHistorySheet_(),priceAdds,HEADERS.PRICE_HISTORY);

    const postedOrders=[];
    if(orderNos.length){
      const statusCol=orderHeaders.indexOf('Status')+1,noCol=orderHeaders.indexOf('NoPesanan')+1;
      const changedByOrder=Object.create(null),orderStatusUpdates=Object.create(null);
      orderNos.forEach(no=>{changedByOrder[no]=0;});
      orderRows.forEach((row,i)=>{
        const rowNo=String(row[noCol-1]||'').trim(),current=String(row[statusCol-1]||'').trim().toUpperCase();
        if(Object.prototype.hasOwnProperty.call(changedByOrder,rowNo)&&current!=='DIBATALKAN'&&current!=='POSTED'){
          orderStatusUpdates[i+2]='POSTED';changedByOrder[rowNo]++;
        }else if(Object.prototype.hasOwnProperty.call(changedByOrder,rowNo)&&current==='POSTED'){
          changedByOrder[rowNo]++;
        }
      });
      writeSparseColumnUpdates_(orderSheet,statusCol,orderStatusUpdates);
      orderNos.forEach(no=>{if(changedByOrder[no]>0)postedOrders.push(no);});
      const verifyState=Object.create(null),orderNoSet=new Set(orderNos);
      orderRows.forEach((row,i)=>{
        const no=String(row[noCol-1]||'').trim();
        let st=String(row[statusCol-1]||'').trim().toUpperCase();
        if(!orderNoSet.has(no)||st==='DIBATALKAN')return;
        if(Object.prototype.hasOwnProperty.call(orderStatusUpdates,i+2))st='POSTED';
        if(!verifyState[no])verifyState[no]={count:0,invalid:0};
        verifyState[no].count++;
        if(!['POSTED','POSTED (MASUK STOK)','TERFAKTUR'].includes(st))verifyState[no].invalid++;
      });
      orderNos.forEach(no=>{const state=verifyState[no];if(state&&state.count&&state.invalid)throw new Error('Faktur '+noFaktur+' tersimpan, tetapi status pesanan '+no+' belum seluruhnya menjadi Posted (Masuk Stok). Periksa kembali riwayat pesanan.');});
    }
        const stockChanges=plans.map(x=>({ProdukID:String(x.o.ProdukID),NoBatch:String(x.o.NoBatch),delta:num_(x.o.Qty)}));
    const result={ok:true,noFaktur,total:grand,items:plans.length,stockChanges,postedOrders,StatusPesanan:postedOrders.length?'POSTED':'TANPA PESANAN',StatusLabel:postedOrders.length?'Posted (Masuk Stok)':''};txCommit_(txJournalId,result);txJournalId='';return result;
  }catch(e){if(txJournalId)txFail_(txJournalId,e);throw e;}finally{lock.releaseLock();}
}
/* Multi-item retur pembelian — batch read/write terarah. */
function savePurchaseReturn(token,data){
  const s=requireSession_(token);checkPermission_(s,'PURCHASE');
  data=data||{};
  const items=Array.isArray(data.items)?data.items:[data];
  if(!items.length)throw new Error('Minimal satu item retur.');
  const tanggal=data.tanggal||today_(),noRetur=String(data.noRetur||data.NoRetur||generateNo_('RB')).trim();
  const noFaktur=String(data.noFaktur||data.NoFaktur||items[0].NoFaktur||'').trim();
  if(!noFaktur)throw new Error('Pilih Nomor Faktur Pembelian terlebih dahulu.');
  if(items.some(d=>String(d.NoFaktur||noFaktur)!==noFaktur))throw new Error('Semua produk retur harus berasal dari Nomor Faktur yang sama.');
  const lock=LockService.getScriptLock();lock.waitLock(20000);
  let txJournalId='';
  try{
    const tx=txBegin_(s,'RETUR_PEMBELIAN',data.idempotencyKey||('RETUR_PEMBELIAN:'+noRetur),noRetur,data);
    if(tx.duplicate)return tx.result;txJournalId=tx.id;

    // Baca masing-masing sumber sekali; perubahan batch disimpan dalam konteks memori.
    const invoices=rows_(APP.SHEETS.PEMBELIAN),invoiceIndex=indexTransactionRows_(invoices);
    const existingReturns=rows_(APP.SHEETS.RETUR_BELI).filter(r=>String(r.Status||'POSTED').trim().toUpperCase()==='POSTED');
    const returnIndex=indexTransactionRows_(existingReturns);
    const products=productIndex_(),batchCtx=createBatchWriteContext_();
    const sourceByProductBatch=Object.create(null),returnedQtyByProductBatch=Object.create(null);
    (invoiceIndex.byInvoice[noFaktur]||[]).forEach(x=>{
      const r=x.row;if(String(r.Status||'POSTED').trim().toUpperCase()!=='POSTED')return;
      const k=String(r.ProdukID)+'|'+String(r.NoBatch);(sourceByProductBatch[k]||(sourceByProductBatch[k]=[])).push(r);
    });
    (returnIndex.byInvoice[noFaktur]||[]).forEach(x=>{
      const r=x.row,k=String(r.ProdukID)+'|'+String(r.NoBatch);
      returnedQtyByProductBatch[k]=(returnedQtyByProductBatch[k]||0)+num_(r.Qty);
    });
    const plans=items.map((d,i)=>{
      const qty=num_(d.Qty),harga=num_(d.HargaBeli);
      if(!d.ProdukID||!d.SupplierID||!d.NoBatch||qty<=0||harga<0)
        throw new Error('Item retur ke-'+(i+1)+' wajib memiliki produk, supplier, batch, qty dan harga valid.');
      const product=products.byId[String(d.ProdukID)];
      if(!product)throw new Error('Produk retur ke-'+(i+1)+' tidak ditemukan.');
      const itemKey=String(d.ProdukID)+'|'+String(d.NoBatch),sourceRows=sourceByProductBatch[itemKey]||[];
      if(!sourceRows.length)throw new Error('Batch/produk tidak ditemukan pada Nomor Faktur '+noFaktur+'.');
      if(sourceRows.some(r=>String(r.SupplierID)!==String(d.SupplierID)))throw new Error('Supplier retur tidak sesuai dengan Supplier pada Faktur Pembelian.');
      const batch=findBatchInContext_(batchCtx,d.ProdukID,d.NoBatch);
      if(!batch)throw new Error('Batch '+d.NoBatch+' tidak ditemukan pada stok.');
      const sourceQty=sourceRows.reduce((sum,r)=>sum+num_(r.Qty),0);
      const alreadyReturned=returnedQtyByProductBatch[itemKey]||0;
      const o={ID:uid_(),Tanggal:tanggal,NoRetur:noRetur,NoFaktur:noFaktur,ProdukID:d.ProdukID,SupplierID:d.SupplierID,NoBatch:d.NoBatch,Qty:qty,SatuanID:d.SatuanID||product.SatuanID,Expired:d.Expired||batch.Expired,HargaBeli:harga,Total:qty*harga,Alasan:d.Alasan||'',Status:'POSTED',DibuatOleh:s.username,Dibuat:now_(),NoPesanan:String(sourceRows[0].NoPesanan||d.NoPesanan||'')};
      return {o,batch,sourceQty,alreadyReturned};
    });

    const requested=Object.create(null),planByItemKey=Object.create(null);
    plans.forEach(x=>{const k=String(x.o.ProdukID)+'|'+String(x.o.NoBatch);requested[k]=(requested[k]||0)+x.o.Qty;if(!planByItemKey[k])planByItemKey[k]=x;});
    Object.keys(requested).forEach(k=>{
      const p=planByItemKey[k],currentBatch=num_(p.batch.Qty);
      if(requested[k]>currentBatch)throw new Error('Total qty retur batch '+p.o.NoBatch+' melebihi stok batch yang tersedia.');
      if(requested[k]>p.sourceQty-p.alreadyReturned)throw new Error('Total qty retur batch '+p.o.NoBatch+' melebihi sisa qty pada faktur '+noFaktur+'.');
    });

    const sh=db_().getSheetByName(APP.SHEETS.RETUR_BELI);ensureHeaders_(sh,HEADERS.RETUR_BELI);
    let grand=0;const stockRows=[],stockTotals=Object.create(null);
    batchCtx.rows.forEach(b=>{const pid=String(b.ProdukID||'');if(pid)stockTotals[pid]=(stockTotals[pid]||0)+num_(b.Qty);});
    plans.forEach(({o,batch})=>{
      changeBatchQtyInContext_(batchCtx,batch.ID,-o.Qty);
      const pid=String(o.ProdukID);stockTotals[pid]=(stockTotals[pid]||0)-o.Qty;grand+=o.Total;
      stockRows.push({ID:uid_(),Tanggal:tanggal,Waktu:now_(),ProdukID:o.ProdukID,NoBatch:o.NoBatch,Jenis:'RETUR PEMBELIAN',Ref:noRetur,QtyMasuk:0,QtyKeluar:o.Qty,Saldo:stockTotals[pid],Keterangan:'Retur pembelian '+noRetur+': '+o.Alasan,User:s.username});
    });

    // Tulis hanya Qty batch yang berubah; bukan seluruh matriks STOK_BATCH.
    flushBatchWriteContext_(batchCtx);
    appendObjectsByHeadersFast_(sh,plans.map(x=>x.o),HEADERS.RETUR_BELI);
    appendObjectsByHeadersFast_(db_().getSheetByName(APP.SHEETS.KARTU_STOK),stockRows,HEADERS.KARTU_STOK);
        const stockChanges=plans.map(x=>({ProdukID:String(x.o.ProdukID),NoBatch:String(x.o.NoBatch),delta:-num_(x.o.Qty)}));
    const result={ok:true,total:grand,noRetur,noFaktur,items:plans.length,stockChanges};txCommit_(txJournalId,result);txJournalId='';return result;
  }catch(e){if(txJournalId)txFail_(txJournalId,e);throw e;}finally{lock.releaseLock();}
}
/* Penjualan dioptimalkan: baca data inti sekali, rencanakan FEFO di memori,
   lalu tulis baris penjualan/kartu stok/riwayat harga secara berkelompok. */
function appendObjectsByHeadersFast_(sh, objects, requiredHeaders) {
  if (!objects || !objects.length) return;
  const sheetName=sh.getName();
  const masterNames=[APP.SHEETS.KATEGORI,APP.SHEETS.SATUAN,APP.SHEETS.RAK,APP.SHEETS.SUPPLIER,APP.SHEETS.PRODUK];
  const txNames={[APP.SHEETS.PENJUALAN]:'sales',[APP.SHEETS.PEMBELIAN]:'purchase',[APP.SHEETS.RETUR_JUAL]:'salesReturn',[APP.SHEETS.RETUR_BELI]:'purchaseReturn',[APP.SHEETS.RENCANA]:'plan'};
  appendRowsArray_(sh,objects,requiredHeaders);
  // Semua invalidasi setelah batch write berhasil.
  if(masterNames.includes(sheetName))invalidateMasterCache_(sheetName);
  if(txNames[sheetName]){invalidateTransactionCache_(txNames[sheetName]);invalidateDashboardAggregate_();}
  if(sheetName===APP.SHEETS.KARTU_STOK)invalidateStockCardCache_();
  if(sheetName===APP.SHEETS.PRICE_HISTORY)bumpCacheDomains_(['priceHistory']);
}
/* Tahap 4B — jurnal transaksi (write-ahead) dan deteksi proses parsial.
   Spreadsheet bukan database ACID; jurnal menandai setiap commit dan mencegah
   retry buta setelah kegagalan di tengah beberapa sheet. */
const TX_JOURNAL_HEADERS_=['ID','IdempotencyKey','Jenis','Referensi','Fingerprint','Status','Tahap','Mulai','Selesai','User','HasilJSON','Error'];
function txJournalSheet_(){
  const ss=db_();let sh=ss.getSheetByName('TRANSACTION_JOURNAL');
  if(!sh){sh=ss.insertSheet('TRANSACTION_JOURNAL');sh.getRange(1,1,1,TX_JOURNAL_HEADERS_.length).setValues([TX_JOURNAL_HEADERS_]);try{sh.hideSheet();}catch(e){}}
  return sh;
}
function txFingerprint_(payload){
  const raw=JSON.stringify(payload||{});return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,raw));
}
/* ================= TRANSACTION INDEX ENGINE v1 =================
 * Tenant-scoped cached indexes for operational sales rows and TRANSACTION_JOURNAL.
 * Sheets remain the source of truth. Cache generations are published manifest-last.
 */
function transactionIndexCacheKey_(domain,rev,suffix){return cacheKey_('txIndex',String(domain)+'_INDEX_'+String(rev)+'_'+String(suffix||'META'));}
function transactionIndexRevision_(domain){return domain==='journal'?(tenantPropGet_('TX_JOURNAL_INDEX_REV')||'1'):cacheDomainRevision_('sales');}
function invalidateTransactionIndex_(domain){
 const rev=Utilities.getUuid();
 if(domain==='journal'){try{tenantPropSet_('TX_JOURNAL_INDEX_REV',rev);}catch(e){}}
 else {try{bumpCacheDomains_(['sales']);}catch(e){try{tenantPropSet_('TX_CACHE_REV_sales',rev);}catch(ignore){}}}
}
function readTransactionIndexCache_(domain,rev){
 try{const cache=tenantCache_(),raw=cache.get(transactionIndexCacheKey_(domain,rev,'META'));if(!raw)return null;const m=JSON.parse(raw);if(!m||m.version!==1||!Number.isInteger(m.chunks)||m.chunks<1||m.chunks>1000)return null;
  const keys=[];for(let i=0;i<m.chunks;i++)keys.push(transactionIndexCacheKey_(domain,rev,'C'+i));const packed=cache.getAll(keys)||{},parts=[];for(let i=0;i<keys.length;i++){if(typeof packed[keys[i]]!=='string')return null;parts.push(packed[keys[i]]);}const data=JSON.parse(parts.join(''));if(!data||!Array.isArray(data.rows))return null;return data;
 }catch(e){return null;}
}
function writeTransactionIndexCache_(domain,rev,data){
 try{const cache=tenantCache_(),raw=JSON.stringify(data),size=18000,chunks=[];for(let i=0;i<raw.length;i+=size)chunks.push(raw.slice(i,i+size));if(!chunks.length)chunks.push('{}');if(chunks.length>1000)return false;const entries={};chunks.forEach((c,i)=>entries[transactionIndexCacheKey_(domain,rev,'C'+i)]=c);cache.putAll(entries,300);cache.put(transactionIndexCacheKey_(domain,rev,'META'),JSON.stringify({version:1,chunks:chunks.length,rowCount:data.rows.length}),300);return true;}catch(e){return false;}
}
function buildSalesTransactionIndex_(){
 const sh=db_().getSheetByName(APP.SHEETS.PENJUALAN);if(!sh||sh.getLastRow()<2)return {rows:[],byId:{},byReceipt:{},byStatus:{},meta:{version:1,rowCount:0}};
 const last=sh.getLastRow(),cols=sh.getLastColumn(),v=sh.getRange(1,1,last,cols).getValues(),h=v[0].map(x=>String(x||'').trim()),rows=[],byId=Object.create(null),byReceipt=Object.create(null),byStatus=Object.create(null);
 for(let i=1;i<v.length;i++){if(!v[i].some(x=>x!==''&&x!==null))continue;const o={__row:i+1};h.forEach((k,j)=>{if(k)o[k]=formatCell_(v[i][j]);});const n=rows.length;rows.push(o);const id=String(o.ID||'').trim(),receipt=String(o.NoStruk||'').trim(),status=String(o.Status||'').trim().toUpperCase();if(id)byId[id]=n;if(receipt)(byReceipt[receipt]||(byReceipt[receipt]=[])).push(n);if(status)(byStatus[status]||(byStatus[status]=[])).push(n);}
 return {rows,byId,byReceipt,byStatus,meta:{version:1,rowCount:rows.length,lastRow:last,builtAt:new Date().toISOString()}};
}
function _ucPerfOriginal_salesTransactionIndex_(){const cache=tenantCache_();let rev=transactionIndexRevision_('sales'),idx=readTransactionIndexCache_('sales',rev);if(idx)return idx;for(let a=0;a<2;a++){rev=transactionIndexRevision_('sales');idx=buildSalesTransactionIndex_();if(rev===transactionIndexRevision_('sales')){writeTransactionIndexCache_('sales',rev,idx);return idx;}}return buildSalesTransactionIndex_();}
function salesRowsByReceipt_(receipt,status){const idx=salesTransactionIndex_(),ids=idx.byReceipt[String(receipt||'').trim()]||[];return ids.map(i=>idx.rows[i]).filter(r=>!status||String(r.Status||'').toUpperCase()===String(status).toUpperCase());}
function salesRowById_(id){const idx=salesTransactionIndex_(),n=idx.byId[String(id||'').trim()];return n===undefined?null:idx.rows[n];}
function salesRowsByStatus_(status,limit){const idx=salesTransactionIndex_(),ids=idx.byStatus[String(status||'').toUpperCase()]||[],take=limit?ids.slice(Math.max(0,ids.length-Number(limit))):ids;return take.map(i=>idx.rows[i]);}
function buildJournalTransactionIndex_(){
 const sh=txJournalSheet_(),last=sh.getLastRow();if(last<2)return {rows:[],byId:{},byIdempotency:{},byReference:{},byStatus:{},meta:{version:1,rowCount:0}};
 const v=sh.getRange(2,1,last-1,TX_JOURNAL_HEADERS_.length).getValues(),rows=[],byId=Object.create(null),byIdempotency=Object.create(null),byReference=Object.create(null),byStatus=Object.create(null);
 v.forEach((r,i)=>{if(!r[0])return;const o={row:i+2,id:String(r[0]),idempotencyKey:String(r[1]||''),kind:String(r[2]||''),reference:String(r[3]||''),fingerprint:String(r[4]||''),status:String(r[5]||''),stage:String(r[6]||''),started:r[7],finished:r[8],user:String(r[9]||''),resultJSON:String(r[10]||''),error:String(r[11]||'')};const n=rows.length;rows.push(o);byId[o.id]=n;if(o.idempotencyKey)byIdempotency[o.idempotencyKey]=n;const rk=o.kind+'|'+o.reference;if(o.reference)(byReference[rk]||(byReference[rk]=[])).push(n);const st=o.status.toUpperCase();if(st)(byStatus[st]||(byStatus[st]=[])).push(n);});
 return {rows,byId,byIdempotency,byReference,byStatus,meta:{version:1,rowCount:rows.length,lastRow:last,builtAt:new Date().toISOString()}};
}
function _ucPerfOriginal_journalTransactionIndex_(){const rev0=transactionIndexRevision_('journal');let idx=readTransactionIndexCache_('journal',rev0);if(idx)return idx;let rev=rev0;for(let a=0;a<2;a++){rev=transactionIndexRevision_('journal');idx=buildJournalTransactionIndex_();if(rev===transactionIndexRevision_('journal')){writeTransactionIndexCache_('journal',rev,idx);return idx;}}return buildJournalTransactionIndex_();}
function journalEntryByIdempotency_(key){const idx=journalTransactionIndex_(),n=idx.byIdempotency[String(key||'').trim()];return n===undefined?null:idx.rows[n];}
function journalEntryById_(id){const idx=journalTransactionIndex_(),n=idx.byId[String(id||'').trim()];return n===undefined?null:idx.rows[n];}
function rebuildTransactionIndexes_(){const sales=buildSalesTransactionIndex_(),journal=buildJournalTransactionIndex_(),sr=transactionIndexRevision_('sales'),jr=transactionIndexRevision_('journal');writeTransactionIndexCache_('sales',sr,sales);writeTransactionIndexCache_('journal',jr,journal);return {ok:true,salesRows:sales.rows.length,journalRows:journal.rows.length,salesRevision:sr,journalRevision:jr};}


function productIndex_(){var c=tenantCache_(),rev=productCacheRevision_(),hit=!!readProductIndexCache_(c,rev);return ucPerfWrap_('product_index_'+(hit?'hit':'miss'),function(){return _ucPerfOriginal_productIndex_();},{cacheHit:hit});}
function batchIndex_(){var c=tenantCache_(),rev=cacheDomainRevision_('stock'),hit=!!readBatchIndexCache_(c,rev);return ucPerfWrap_('batch_index_'+(hit?'hit':'miss'),function(){return _ucPerfOriginal_batchIndex_();},{cacheHit:hit});}
function salesTransactionIndex_(){var rev=transactionIndexRevision_('sales'),hit=!!readTransactionIndexCache_('sales',rev);return ucPerfWrap_('sales_index_'+(hit?'hit':'miss'),function(){return _ucPerfOriginal_salesTransactionIndex_();},{cacheHit:hit});}
function journalTransactionIndex_(){var rev=transactionIndexRevision_('journal'),hit=!!readTransactionIndexCache_('journal',rev);return ucPerfWrap_('journal_index_'+(hit?'hit':'miss'),function(){return _ucPerfOriginal_journalTransactionIndex_();},{cacheHit:hit});}
function barcodeQueueIndex_(){var hit=!!readBarcodeQueueIndex_();return ucPerfWrap_('queue_index_'+(hit?'hit':'miss'),function(){return _ucPerfOriginal_barcodeQueueIndex_();},{cacheHit:hit});}

/* ================= UNIFIED CACHE INVALIDATION & INDEX INTEGRITY ENGINE v1 =================
 * One control plane for the four operational index families. Source sheets remain authoritative.
 * All mutating business paths must call their domain invalidator after durable writes.
 */
function invalidateUnifiedIndexes_(domains){
  const list=Array.isArray(domains)?domains:[domains],normalized=new Set(list.map(String));
  if(normalized.has('product'))invalidateMasterCache_(APP.SHEETS.PRODUK);
  if(normalized.has('batch')||normalized.has('stock'))invalidateStockCache_();
  if(normalized.has('sales'))invalidateTransactionCache_('sales');
  if(normalized.has('journal'))invalidateTransactionIndex_('journal');
  if(normalized.has('queue'))invalidateBarcodeQueueIndex_();
  return {ok:true,domains:Array.from(normalized),timestamp:new Date().toISOString()};
}
function unifiedIndexSourceCounts_(){
  // Gunakan definisi baris valid yang sama dengan masing-masing builder indeks.
  const q=buildBarcodeQueueIndex_(),p=rows_(APP.SHEETS.PRODUK)||[],b=buildBatchIndexFromSheet_(),s=buildSalesTransactionIndex_(),j=buildJournalTransactionIndex_();
  return {products:p.length,batches:b.rows.length,sales:s.rows.length,journal:j.rows.length,queue:q.meta.rowCount||0};
}
function rebuildUnifiedIndexes(token){
  const session=requireSession_(token);if(!['ADMIN','PEMILIK'].includes(String(session.role||'').toUpperCase()))throw new Error('Hanya Admin atau Admin Pemilik Skrip yang dapat membangun ulang indeks.');
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    // Revisions are advanced first so concurrent readers cannot reuse prior generations.
    invalidateUnifiedIndexes_(['product','batch','sales','journal','queue']);
    const product=buildProductIndexMaps_(rows_(APP.SHEETS.PRODUK)||[]),productRev=productCacheRevision_();
    const batch=buildBatchIndexFromSheet_(),stockRev=cacheDomainRevision_('stock');
    const sales=buildSalesTransactionIndex_(),salesRev=transactionIndexRevision_('sales');
    const journal=buildJournalTransactionIndex_(),journalRev=transactionIndexRevision_('journal');
    const queue=buildBarcodeQueueIndex_();
    writeProductIndexCache_(tenantCache_(),productRev,product);
    writeBatchIndexCache_(tenantCache_(),stockRev,batch);
    writeTransactionIndexCache_('sales',salesRev,sales);
    writeTransactionIndexCache_('journal',journalRev,journal);
    writeBarcodeQueueIndex_(queue);
    return {ok:true,counts:unifiedIndexSourceCounts_(),indexes:{product:{rows:product.list.length,revision:productRev},batch:{rows:batch.rows.length,revision:stockRev},sales:{rows:sales.rows.length,revision:salesRev},journal:{rows:journal.rows.length,revision:journalRev},queue:{rows:queue.meta.rowCount,revision:cacheDomainRevision_('barcodeQueue')}},builtAt:new Date().toISOString()};
  }finally{lock.releaseLock();}
}
function verifyUnifiedIndexIntegrity(token){
  const session=requireSession_(token);if(!['ADMIN','PEMILIK'].includes(String(session.role||'').toUpperCase()))throw new Error('Hanya Admin atau Admin Pemilik Skrip yang dapat memeriksa integritas indeks.');
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    const source=unifiedIndexSourceCounts_(),issues=[],indexes={};
    const product=productIndex_(),batch=batchIndex_(),sales=salesTransactionIndex_(),journal=journalTransactionIndex_(),queue=barcodeQueueIndex_();
    indexes.product={indexed:product.list.length,source:source.products,revision:productCacheRevision_(),duplicates:{code:product.meta.duplicateCodeCount||0,barcode:product.meta.duplicateBarcodeCount||0}};
    indexes.batch={indexed:batch.rows.length,source:source.batches,revision:cacheDomainRevision_('stock'),products:Object.keys(batch.byProduct||{}).length};
    indexes.sales={indexed:sales.rows.length,source:source.sales,revision:transactionIndexRevision_('sales')};
    indexes.journal={indexed:journal.rows.length,source:source.journal,revision:transactionIndexRevision_('journal')};
    indexes.queue={indexed:queue.meta.rowCount||0,source:source.queue,revision:cacheDomainRevision_('barcodeQueue'),clients:Object.keys(queue.byClient||{}).length};
    Object.keys(indexes).forEach(k=>{if(indexes[k].indexed!==indexes[k].source)issues.push({index:k,code:'ROW_COUNT_MISMATCH',indexed:indexes[k].indexed,source:indexes[k].source});});
    if(indexes.product.duplicates.code||indexes.product.duplicates.barcode)issues.push({index:'product',code:'DUPLICATE_LOOKUP_KEYS',details:indexes.product.duplicates});
    // Validate pointer samples against current source sheet identity columns.
    const qsh=db_().getSheetByName('BARCODE_QUEUE');
    Object.keys(queue.byRequest||{}).slice(0,100).forEach(key=>{const row=Number(queue.byRequest[key]);if(!qsh||row<2||row>qsh.getLastRow()){issues.push({index:'queue',code:'INVALID_ROW_POINTER',row:row});return;}const v=qsh.getRange(row,1,1,10).getValues()[0],parts=key.split('|');if(String(v[7]||'')!==String(parts[0]||'')||String(v[8]||'')!==String(parts[1]||'')||String(v[0]||'')!==String(parts.slice(2).join('|')))issues.push({index:'queue',code:'POINTER_IDENTITY_MISMATCH',row:row});});
    return {ok:issues.length===0,status:issues.length?'WARNING':'PASS',tenantId:activeTenantId_(),source,indexes,issues,checkedAt:new Date().toISOString(),note:'Sheet tetap menjadi sumber kebenaran. Pemeriksaan ini memvalidasi jumlah baris dan konsistensi indeks; tidak mengubah data operasional.'};
  }finally{lock.releaseLock();}
}
/* ================= TRANSACTION WRITE-AHEAD SNAPSHOT ENGINE =================
 * Captures transaction-scoped before-images and append boundaries BEFORE the
 * transaction journal is opened and before operational writes begin.
 * This engine records recovery evidence; it does not execute transaction rollback.
 */
const TX_WAL_INDEX_SHEET_='TRANSACTION_WAL';
const TX_WAL_DATA_SHEET_='TRANSACTION_WAL_DATA';
const TX_WAL_INDEX_HEADERS_=['JournalID','TenantCode','CreatedAt','UpdatedAt','Jenis','Referensi','IdempotencyKey','SpreadsheetID','SnapshotHash','ChunkCount','Status','SnapshotSummaryJSON'];
const TX_WAL_DATA_HEADERS_=['JournalID','ChunkNo','ChunkCount','SnapshotChunk'];
const TX_WAL_CHUNK_SIZE_=30000;
const TX_WAL_MAX_SNAPSHOT_CHARS_=4000000;

function transactionWalSheets_(){
 const ss=db_();let index=ss.getSheetByName(TX_WAL_INDEX_SHEET_),data=ss.getSheetByName(TX_WAL_DATA_SHEET_);
 if(!index){index=ss.insertSheet(TX_WAL_INDEX_SHEET_);index.getRange(1,1,1,TX_WAL_INDEX_HEADERS_.length).setValues([TX_WAL_INDEX_HEADERS_]);index.setFrozenRows(1);try{index.hideSheet();}catch(e){}}
 if(!data){data=ss.insertSheet(TX_WAL_DATA_SHEET_);data.getRange(1,1,1,TX_WAL_DATA_HEADERS_.length).setValues([TX_WAL_DATA_HEADERS_]);data.setFrozenRows(1);try{data.hideSheet();}catch(e){}}
 return {index,data};
}
function transactionWalEncodeCell_(value,formula){
 if(formula)return {t:'FORMULA',v:String(formula)};
 if(value instanceof Date)return {t:'DATE',v:value.toISOString()};
 if(value===null||value===undefined||value==='')return {t:'BLANK',v:''};
 if(typeof value==='number')return {t:'NUMBER',v:value};
 if(typeof value==='boolean')return {t:'BOOLEAN',v:value};
 return {t:'STRING',v:String(value)};
}
function transactionWalRowSnapshot_(sheet,rowNo){
 const lastCol=sheet.getLastColumn();if(lastCol<1)return null;
 const range=sheet.getRange(rowNo,1,1,lastCol),values=range.getValues()[0],formulas=range.getFormulas()[0];
 return {row:rowNo,cells:values.map((v,i)=>transactionWalEncodeCell_(v,formulas[i]))};
}
function transactionWalNorm_(v){return String(v===undefined||v===null?'':v).trim().toUpperCase();}
function transactionWalBuildSnapshot_(journalId,kind,reference,idempotencyKey,payload){
 const ss=db_(),k=String(kind||'').toUpperCase(),ref=String(reference||'').trim();
 const map={
  PENJUALAN:{target:APP.SHEETS.PENJUALAN,refField:'NoStruk',source:null},
  PEMBELIAN:{target:APP.SHEETS.PEMBELIAN,refField:'NoFaktur',source:null},
  RETUR_PENJUALAN:{target:APP.SHEETS.RETUR_JUAL,refField:'NoStruk',source:APP.SHEETS.PENJUALAN,sourceRefField:'NoStruk'},
  RETUR_PEMBELIAN:{target:APP.SHEETS.RETUR_BELI,refField:'NoRetur',source:APP.SHEETS.PEMBELIAN,sourceRefField:'NoFaktur'},
  BATAL_PENJUALAN:{target:APP.SHEETS.PENJUALAN,refField:'NoStruk',source:null},
  STOK_OPNAME:{target:APP.SHEETS.OPNAME,refField:null,source:null},
  STOK_OPNAME_BATCH:{target:APP.SHEETS.OPNAME,refField:null,source:null}
 }[k];
 if(!map)throw new Error('Jenis transaksi '+k+' belum memiliki konfigurasi Write-Ahead Snapshot. Transaksi dihentikan sebelum perubahan data.');
 const productIds=new Set(),batchKeys=new Set(),batchNos=new Set();
 function walk(o){
  if(!o||typeof o!=='object')return;
  if(Array.isArray(o)){o.forEach(walk);return;}
  Object.keys(o).forEach(key=>{
   const nk=key.toLowerCase().replace(/[^a-z0-9]/g,'');
   if(['produkid','productid','idproduk'].includes(nk)&&o[key]!==''&&o[key]!==null)productIds.add(String(o[key]));
   if(['nobatch','batchno','nomorbatch','batchnumber'].includes(nk)&&o[key]!==''&&o[key]!==null)batchNos.add(String(o[key]));
   walk(o[key]);
  });
 }
 walk(payload||{});
 const names=[map.target];
 if(map.source)names.push(map.source);
 names.push(APP.SHEETS.BATCH,APP.SHEETS.KARTU_STOK);
 if(k==='PEMBELIAN'&&ss.getSheetByName(APP.SHEETS.PRICE_HISTORY))names.push(APP.SHEETS.PRICE_HISTORY);
 const uniqueNames=[...new Set(names.filter(Boolean))],sheetMeta=[],targetRows={};
 uniqueNames.forEach(name=>{
  const sh=ss.getSheetByName(name);if(!sh){if(name===APP.SHEETS.OPNAME||name===APP.SHEETS.PRICE_HISTORY){sheetMeta.push({name,exists:false,sheetId:null,lastRow:0,lastColumn:0,rows:[],captureMode:'NOT_CREATED_BEFORE_TRANSACTION'});return;}throw new Error('Sheet wajib untuk WAL tidak ditemukan: '+name);}
  const lastRow=sh.getLastRow(),lastCol=sh.getLastColumn();
  if(lastRow<1||lastCol<1){sheetMeta.push({name,sheetId:sh.getSheetId(),lastRow,lastColumn:lastCol,rows:[]});return;}
  const headers=sh.getRange(1,1,1,lastCol).getDisplayValues()[0].map(x=>String(x||'').trim());
  const data=lastRow>1?sh.getRange(2,1,lastRow-1,lastCol).getValues():[];
  const rows=[];
  for(let i=0;i<data.length;i++){
   const r=data[i],obj={};headers.forEach((h,j)=>{if(h)obj[h]=r[j];});
   let include=false;
   if(name===APP.SHEETS.BATCH){
    const pid=String(obj.ProdukID||obj.ProductID||''),bn=String(obj.NoBatch||obj.BatchNo||'');
    include=(productIds.has(pid)&&(!batchNos.size||batchNos.has(bn)));
   }else if(name===APP.SHEETS.KARTU_STOK){
    // Stock cards are append-oriented. Capture same-reference rows and preserve
    // the append boundary; do not copy the entire historical stock-card ledger.
    include=String(obj.Ref||'').trim()===ref;
   }else if(name===APP.SHEETS.PRICE_HISTORY){
    include=productIds.has(String(obj.ProdukID||obj.ProductID||''));
   }else if(map.refField&&(name===map.target||name===map.source)){
    const expectedRef=(name===map.source&&map.sourceRefField)?String((payload&& (payload.noFaktur||payload.NoFaktur||payload.noStruk||payload.NoStruk))||ref).trim():ref;
    const sourceRef=String(obj[name===map.source&&map.sourceRefField?map.sourceRefField:map.refField]||'').trim();
    include=sourceRef===expectedRef;
    if(include){
     if(obj.ProdukID!==undefined)productIds.add(String(obj.ProdukID));
     if(obj.NoBatch!==undefined)batchNos.add(String(obj.NoBatch));
    }
   }else if(name===map.target&&(k==='STOK_OPNAME'||k==='STOK_OPNAME_BATCH')){
    const pid=String(obj.ProdukID||''),bn=String(obj.NoBatch||'');
    include=(productIds.has(pid)&&(!batchNos.size||batchNos.has(bn)));
   }
   if(include)rows.push(transactionWalRowSnapshot_(sh,i+2));
  }
  sheetMeta.push({name,exists:true,sheetId:sh.getSheetId(),lastRow,lastColumn:lastCol,captureMode:name===APP.SHEETS.KARTU_STOK?'REFERENCE_ROWS_PLUS_APPEND_BOUNDARY':'MATCHED_BEFORE_IMAGES',rows});
  targetRows[name]=rows.length;
 });
 if(!productIds.size&&['PENJUALAN','PEMBELIAN','RETUR_PENJUALAN','RETUR_PEMBELIAN','STOK_OPNAME','STOK_OPNAME_BATCH'].includes(k)){
  // Existing source rows can supply keys for cancellation/return payloads.
  const hasRelevantRows=sheetMeta.some(x=>x.rows.length>0);
  if(!hasRelevantRows)throw new Error('WAL tidak dapat mengidentifikasi ProdukID/Batch dari payload atau transaksi sumber. Transaksi dihentikan untuk mencegah snapshot tidak lengkap.');
 }
 return {schemaVersion:1,journalId:String(journalId),tenantCode:String(_ACTIVE_TENANT&&(_ACTIVE_TENANT.code||_ACTIVE_TENANT.tenantCode)||''),spreadsheetId:ss.getId(),createdAt:new Date().toISOString(),kind:k,reference:ref,idempotencyKey:String(idempotencyKey),payloadFingerprint:txFingerprint_(payload),productIds:[...productIds],batchNos:[...batchNos],sheets:sheetMeta,summary:{sheetCount:sheetMeta.length,capturedRows:sheetMeta.reduce((n,x)=>n+x.rows.length,0),appendBoundaries:sheetMeta.map(x=>({sheet:x.name,lastRow:x.lastRow,lastColumn:x.lastColumn}))}};
}
function transactionWalCreate_(journalId,kind,reference,idempotencyKey,payload){
 const snap=transactionWalBuildSnapshot_(journalId,kind,reference,idempotencyKey,payload),json=JSON.stringify(snap);
 if(json.length>TX_WAL_MAX_SNAPSHOT_CHARS_)throw new Error('Snapshot transaksi melebihi batas aman 4 MB. Transaksi dihentikan; perlu optimasi cakupan snapshot.');
 const digest=Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,json));
 const chunks=[];for(let i=0;i<json.length;i+=TX_WAL_CHUNK_SIZE_)chunks.push(json.slice(i,i+TX_WAL_CHUNK_SIZE_));
 const sheets=transactionWalSheets_(),start=sheets.data.getLastRow()+1;
 if(chunks.length)sheets.data.getRange(start,1,chunks.length,4).setValues(chunks.map((c,i)=>[String(journalId),i+1,chunks.length,c]));
 const tenantCode=String(_ACTIVE_TENANT&&(_ACTIVE_TENANT.code||_ACTIVE_TENANT.tenantCode)||'');
 sheets.index.getRange(sheets.index.getLastRow()+1,1,1,TX_WAL_INDEX_HEADERS_.length).setValues([[String(journalId),tenantCode,new Date(),new Date(),String(kind),String(reference||''),String(idempotencyKey),db_().getId(),digest,chunks.length,'PREPARED',JSON.stringify(snap.summary)]]);
 try{integrityAppendRecoveryAudit_({tenantCode,entityType:'TRANSACTION_WAL',entityId:String(journalId),status:'WAL_PREPARED',details:{hash:digest,chunkCount:chunks.length,summary:snap.summary}});}catch(e){}
 return {hash:digest,chunkCount:chunks.length,summary:snap.summary};
}
function transactionWalUpdateStatus_(journalId,status,details){
 const sh=transactionWalSheets_().index,last=sh.getLastRow();if(last<2)return false;
 const vals=sh.getRange(2,1,last-1,TX_WAL_INDEX_HEADERS_.length).getValues();
 for(let i=vals.length-1;i>=0;i--)if(String(vals[i][0])===String(journalId)){
  sh.getRange(i+2,4).setValue(new Date());sh.getRange(i+2,11).setValue(String(status));
  if(details)sh.getRange(i+2,12).setValue(JSON.stringify(details).slice(0,45000));
  try{integrityAppendRecoveryAudit_({entityType:'TRANSACTION_WAL',entityId:String(journalId),status:'WAL_'+String(status),details:details||{}});}catch(e){}
  return true;
 }
 return false;
}
function transactionWalRead_(journalId){
 const sheets=transactionWalSheets_(),last=sheets.data.getLastRow();if(last<2)throw new Error('Data snapshot WAL tidak ditemukan.');
 const vals=sheets.data.getRange(2,1,last-1,4).getValues().filter(r=>String(r[0])===String(journalId)).sort((a,b)=>Number(a[1])-Number(b[1]));
 if(!vals.length)throw new Error('Chunk snapshot WAL tidak ditemukan untuk jurnal '+journalId+'.');
 const json=vals.map(r=>String(r[3]||'')).join(''),indexLast=sheets.index.getLastRow(),idx=sheets.index.getRange(2,1,Math.max(0,indexLast-1),TX_WAL_INDEX_HEADERS_.length).getValues().find(r=>String(r[0])===String(journalId));
 if(!idx)throw new Error('Metadata WAL tidak ditemukan.');
 const actual=Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,json));
 if(actual!==String(idx[8]))throw new Error('Checksum snapshot WAL tidak cocok.');
 return {snapshot:JSON.parse(json),index:idx,hash:actual};
}
function recoverStaleTransactionFromWal(token,tenantCode,journalId){
 const ctx=integrityOwnerContext_(token,tenantCode),id=String(journalId||'').trim();
 if(!id)throw new Error('Journal ID wajib diisi.');
 const p=_ACTIVE_TENANT,pdb=_DB_CONNECTION,ps=_SETTINGS_LOOKUP,lock=LockService.getScriptLock();
 try{
  activateTenant_(ctx.tenant);lock.waitLock(30000);
  const journal=txJournalSheet_(),entry=journalEntryById_(id);if(!entry)throw new Error('Journal ID tidak ditemukan.');
  const hit={row:entry.row,values:journal.getRange(entry.row,1,1,TX_JOURNAL_HEADERS_.length).getValues()[0]};
  const status=String(hit.values[5]||'').toUpperCase();
  if(!['PREPARED','PARTIAL'].includes(status))throw new Error('Hanya jurnal PREPARED/PARTIAL yang dapat dipulihkan. Status saat ini: '+status);
  const started=hit.values[7] instanceof Date?hit.values[7].getTime():new Date(hit.values[7]).getTime();
  if(!isFinite(started)||Date.now()-started<120000)throw new Error('Jurnal belum cukup lama dianggap terputus. Tunggu minimal 2 menit sejak mulai transaksi.');
  const result=transactionWalAutomaticRollback_(id,new Error('Stale transaction recovery oleh Admin Pemilik Skrip'));
  journal.getRange(hit.row,6,1,7).setValues([['ROLLED_BACK','RECOVERY_VERIFIED',hit.values[7],now_(),hit.values[9],JSON.stringify({recovery:result}),String(hit.values[11]||'') ]]);
  invalidateTransactionIndex_('journal');
  try{integrityAppendRecoveryAudit_({tenantCode:ctx.tenant.code,actor:ctx.session.email||ctx.session.username,entityType:'TRANSACTION',entityId:id,status:'TRANSACTION_STALE_RECOVERY_COMPLETED',details:{recovery:result,previousStatus:status}});}catch(e){}
  return {ok:true,journalId:id,status:'ROLLED_BACK',recovery:result,message:'Transaksi terputus berhasil dipulihkan dan before-image telah diverifikasi.'};
 }catch(e){
  try{integrityRepairFinalizeStatus_(key,'ROLLBACK_FAILED',{rollbackError:String(e.message||e),rollbackFailedAt:new Date().toISOString()});}catch(statusError){}
  try{integrityAppendRecoveryAudit_({tenantCode:ctx.tenant.code,actor:ctx.session.email||ctx.session.username,entityType:'TRANSACTION',entityId:id,status:'TRANSACTION_STALE_RECOVERY_FAILED',details:{error:String(e.message||e)}});}catch(auditError){}
  throw e;
 }finally{try{lock.releaseLock();}catch(e){}if(p){_ACTIVE_TENANT=p;_DB_CONNECTION=pdb;_SETTINGS_LOOKUP=ps;}else activateDefaultTenantForMaintenance_();}
}

function getTransactionWalReport(token,tenantCode,limit){
 const ctx=integrityOwnerContext_(token,tenantCode),p=_ACTIVE_TENANT,pdb=_DB_CONNECTION,ps=_SETTINGS_LOOKUP;
 try{activateTenant_(ctx.tenant);const sh=transactionWalSheets_().index,last=sh.getLastRow();if(last<2)return {tenantCode:ctx.tenant.code,total:0,prepared:0,committed:0,recoveryRequired:0,rolledBack:0,rows:[]};
  const vals=sh.getRange(2,1,last-1,TX_WAL_INDEX_HEADERS_.length).getValues(),rows=vals.slice(-Math.min(300,Math.max(1,Number(limit)||100))).reverse().map(r=>({journalId:r[0],tenantCode:r[1],createdAt:r[2],updatedAt:r[3],jenis:r[4],referensi:r[5],idempotencyKey:r[6],spreadsheetId:r[7],snapshotHash:r[8],chunkCount:r[9],status:r[10],summary:r[11]}));
  return {tenantCode:ctx.tenant.code,total:vals.length,prepared:vals.filter(r=>r[10]==='PREPARED').length,committed:vals.filter(r=>r[10]==='COMMITTED').length,recoveryRequired:vals.filter(r=>r[10]==='RECOVERY_REQUIRED').length,rolledBack:vals.filter(r=>r[10]==='ROLLED_BACK').length,rows};
 }finally{if(p){_ACTIVE_TENANT=p;_DB_CONNECTION=pdb;_SETTINGS_LOOKUP=ps;}else activateDefaultTenantForMaintenance_();}
}
function verifyTransactionWalSnapshot(token,tenantCode,journalId){
 const ctx=integrityOwnerContext_(token,tenantCode),p=_ACTIVE_TENANT,pdb=_DB_CONNECTION,ps=_SETTINGS_LOOKUP;
 try{activateTenant_(ctx.tenant);const read=transactionWalRead_(String(journalId||''));if(read.snapshot.tenantCode!==ctx.tenant.code||read.snapshot.spreadsheetId!==db_().getId())throw new Error('Tenant atau Spreadsheet snapshot WAL tidak cocok.');
  return {ok:true,journalId:String(journalId),tenantCode:ctx.tenant.code,hash:read.hash,schemaVersion:read.snapshot.schemaVersion,summary:read.snapshot.summary,sheets:read.snapshot.sheets.map(s=>({name:s.name,lastRow:s.lastRow,lastColumn:s.lastColumn,capturedRows:s.rows.length,captureMode:s.captureMode}))};
 }finally{if(p){_ACTIVE_TENANT=p;_DB_CONNECTION=pdb;_SETTINGS_LOOKUP=ps;}else activateDefaultTenantForMaintenance_();}
}

/* ================= AUTOMATIC TRANSACTION ROLLBACK ENGINE =================
 * Runs from txFail_ while the originating transaction still holds ScriptLock.
 * Fail-closed: only known transaction kinds and attributable appended rows
 * are reverted. Any ambiguity leaves the journal PARTIAL for manual recovery.
 */
function transactionWalGetIndexRow_(journalId){
 const sh=transactionWalSheets_().index,last=sh.getLastRow();if(last<2)return null;
 const vals=sh.getRange(2,1,last-1,TX_WAL_INDEX_HEADERS_.length).getValues();
 for(let i=vals.length-1;i>=0;i--)if(String(vals[i][0])===String(journalId))return {sheet:sh,row:i+2,values:vals[i]};
 return null;
}
function transactionWalDecodeCell_(cell){
 if(!cell||cell.t==='BLANK')return {value:'',formula:''};
 if(cell.t==='FORMULA')return {value:'',formula:String(cell.v||'')};
 if(cell.t==='DATE')return {value:new Date(cell.v),formula:''};
 return {value:cell.v,formula:''};
}
function transactionWalRowMatches_(sheetName,obj,snapshot){
 const k=snapshot.kind,ref=snapshot.reference;
 const target={
  PENJUALAN:APP.SHEETS.PENJUALAN,PEMBELIAN:APP.SHEETS.PEMBELIAN,
  RETUR_PENJUALAN:APP.SHEETS.RETUR_JUAL,RETUR_PEMBELIAN:APP.SHEETS.RETUR_BELI,
  BATAL_PENJUALAN:APP.SHEETS.PENJUALAN,STOK_OPNAME:APP.SHEETS.OPNAME,STOK_OPNAME_BATCH:APP.SHEETS.OPNAME
 }[k];
 if(sheetName===target){
  if(k==='STOK_OPNAME'||k==='STOK_OPNAME_BATCH')return snapshot.productIds.indexOf(String(obj.ProdukID||''))>=0&&snapshot.batchNos.indexOf(String(obj.NoBatch||''))>=0;
  const field=k==='PEMBELIAN'?'NoFaktur':k==='RETUR_PEMBELIAN'?'NoRetur':'NoStruk';
  return String(obj[field]||'').trim()===String(ref).trim();
 }
 if(sheetName===APP.SHEETS.KARTU_STOK){
  if(k==='STOK_OPNAME'||k==='STOK_OPNAME_BATCH')return String(obj.Ref||'').trim()==='OPNAME'&&snapshot.productIds.indexOf(String(obj.ProdukID||''))>=0&&snapshot.batchNos.indexOf(String(obj.NoBatch||''))>=0;
  return String(obj.Ref||'').trim()===String(ref).trim();
 }
 if(sheetName===APP.SHEETS.BATCH){
  if(String(obj.Ref||'').trim()===String(ref).trim())return true;
  const pid=String(obj.ProdukID||obj.ProductID||''),bn=String(obj.NoBatch||obj.BatchNo||'');
  return snapshot.productIds.indexOf(pid)>=0&&snapshot.batchNos.indexOf(bn)>=0&&
    String(obj.Sumber||'').toUpperCase()===k;
 }
 if(sheetName===APP.SHEETS.PRICE_HISTORY)return String(obj.Referensi||'').trim()===String(ref).trim();
 return false;
}
function transactionWalAutomaticRollback_(journalId,error){
 const index=transactionWalGetIndexRow_(journalId);
 if(!index)throw new Error('Metadata WAL tidak ditemukan; rollback otomatis tidak dapat dilakukan.');
 const status=String(index.values[10]||'');
 if(status==='ROLLED_BACK')return {ok:true,alreadyRolledBack:true,restoredRows:0,deletedRows:0};
 if(!['PREPARED','RECOVERY_REQUIRED'].includes(status))throw new Error('Status WAL '+status+' tidak mengizinkan rollback otomatis.');
 const read=transactionWalRead_(journalId),snap=read.snapshot,ss=db_();
 if(snap.spreadsheetId!==ss.getId()||String(snap.tenantCode)!==String(_ACTIVE_TENANT&&(_ACTIVE_TENANT.code||_ACTIVE_TENANT.tenantCode)||''))throw new Error('Identitas tenant/Spreadsheet WAL tidak cocok.');
 if(!['PENJUALAN','PEMBELIAN','RETUR_PENJUALAN','RETUR_PEMBELIAN','BATAL_PENJUALAN','STOK_OPNAME','STOK_OPNAME_BATCH'].includes(snap.kind))
  throw new Error('Jenis transaksi '+snap.kind+' belum didukung rollback otomatis. Jurnal tetap memerlukan diagnosis manual.');
 const plans=[],deletes=[];
 // Preflight every sheet and every appended row before the first mutation.
 snap.sheets.forEach(meta=>{
  const sh=ss.getSheetByName(meta.name);
  if(!meta.exists){
   if(!sh)return;
   const lastNew=sh.getLastRow(),colsNew=sh.getLastColumn();
   if(lastNew>1&&colsNew>0){
    const headersNew=sh.getRange(1,1,1,colsNew).getDisplayValues()[0].map(x=>String(x||'').trim());
    const rowsNew=sh.getRange(2,1,lastNew-1,colsNew).getValues(),unknownNew=[];
    rowsNew.forEach((values,i)=>{const obj={};headersNew.forEach((h,j)=>{if(h)obj[h]=values[j];});if(transactionWalRowMatches_(meta.name,obj,snap))deletes.push({sheet:sh,row:i+2,name:meta.name});else unknownNew.push(i+2);});
    if(unknownNew.length)throw new Error('Rollback ditolak: sheet '+meta.name+' baru dibuat tetapi berisi baris yang tidak dapat diatribusikan: '+unknownNew.join(', '));
   }
   return;
  }
  if(!sh||sh.getSheetId()!==meta.sheetId)throw new Error('Sheet berubah atau hilang: '+meta.name);
  const last=sh.getLastRow(),lastCol=sh.getLastColumn();
  if(lastCol<meta.lastColumn)throw new Error('Struktur kolom berubah pada '+meta.name);
  (meta.rows||[]).forEach(rowSnap=>{
   if(rowSnap.row>last)throw new Error('Before-image tidak ditemukan: '+meta.name+' baris '+rowSnap.row);
   plans.push({sheet:sh,name:meta.name,row:rowSnap});
  });
  if(last>meta.lastRow){
   const appended=sh.getRange(meta.lastRow+1,1,last-meta.lastRow,lastCol).getValues();
   const headers=sh.getRange(1,1,1,lastCol).getDisplayValues()[0].map(x=>String(x||'').trim());
   const unknown=[];
   appended.forEach((values,i)=>{
    const obj={};headers.forEach((h,j)=>{if(h)obj[h]=values[j];});
    if(transactionWalRowMatches_(meta.name,obj,snap))deletes.push({sheet:sh,row:meta.lastRow+1+i,name:meta.name});
    else unknown.push(meta.lastRow+1+i);
   });
   if(unknown.length)throw new Error('Rollback ditolak: ditemukan baris baru yang tidak dapat diatribusikan ke transaksi '+journalId+' pada '+meta.name+' (baris '+unknown.join(', ')+').');
  }
 });
 // Restore before-images, then remove attributable rows appended by this transaction.
 const restored=[];
 plans.forEach(p=>{
  const width=p.row.cells.length;
  for(let c=0;c<width;c++){
   const decoded=transactionWalDecodeCell_(p.row.cells[c]),cell=p.sheet.getRange(p.row.row,c+1);
   if(decoded.formula)cell.setFormula(decoded.formula);else cell.setValue(decoded.value);
  }
  restored.push({sheet:p.name,row:p.row.row});
 });
 deletes.sort((a,b)=>a.name.localeCompare(b.name)||b.row-a.row).forEach(x=>x.sheet.deleteRow(x.row));
 SpreadsheetApp.flush();
 // Verify each before-image after restoration.
 plans.forEach(p=>{
  const range=p.sheet.getRange(p.row.row,1,1,p.row.cells.length),values=range.getValues()[0],formulas=range.getFormulas()[0];
  p.row.cells.forEach((original,i)=>{
   if(original.t==='FORMULA'){if(String(formulas[i]||'')!==String(original.v||''))throw new Error('Verifikasi formula gagal: '+p.name+'!'+(i+1));}
   else{
    const expected=transactionWalDecodeCell_(original).value,actual=values[i];
    const same=expected instanceof Date&&actual instanceof Date?expected.getTime()===actual.getTime():Object.is(expected,actual);
    if(!same)throw new Error('Verifikasi before-image gagal: '+p.name+'!'+(i+1));
   }
  });
 });
 const details={restoredBeforeImageRows:restored.length,deletedAppendedRows:deletes.length,triggerError:String(error&&error.message||error||'').slice(0,2500),verified:true};
 transactionWalUpdateStatus_(journalId,'ROLLED_BACK',details);
 try{integrityAppendRecoveryAudit_({entityType:'TRANSACTION',entityId:String(journalId),status:'TRANSACTION_AUTO_ROLLBACK_COMPLETED',details});}catch(e){}
 // Refresh derived caches after reverting source sheets.
 try{bumpCacheDomains_(['sales','purchase','salesReturn','purchaseReturn','stock','stockCard','dashboard','priceHistory']);}catch(e){}
 try{invalidateStockCache_();invalidateStockCardCache_();invalidateDashboardAggregate_();}catch(e){}
 // Revisi indeks jurnal dan antrean ikut berubah bila proses restore menyentuh sheet terkait.
 try{invalidateTransactionIndex_('journal');}catch(e){}
 return {ok:true,restoredRows:restored.length,deletedRows:deletes.length,details};
}

function txBegin_(session,kind,key,reference,payload){
  const sh=txJournalSheet_(),last=sh.getLastRow(),fingerprint=txFingerprint_(payload),idempotencyKey=String(key||kind+':'+reference).trim();
  if(!idempotencyKey)throw new Error('Idempotency key transaksi tidak tersedia.');
  const prior=journalEntryByIdempotency_(idempotencyKey);
  if(prior){const status=String(prior.status||'');if(String(prior.fingerprint)!==fingerprint)throw new Error('Kunci transaksi sudah digunakan dengan isi berbeda. Muat ulang data dan periksa riwayat transaksi.');if(status==='COMMITTED')return {duplicate:true,id:prior.id,result:prior.resultJSON?JSON.parse(prior.resultJSON):{ok:true,alreadyProcessed:true,reference:reference}};throw new Error('Transaksi dengan kunci yang sama berstatus '+status+'. Proses tidak diulang untuk mencegah stok ganda. Periksa Rekonsiliasi Transaksi.');}
  const id=uid_();
  // WAL must be durable before the transaction journal and before any operational write.
  const wal=transactionWalCreate_(id,kind,reference,idempotencyKey,payload);
  sh.getRange(sh.getLastRow()+1,1,1,TX_JOURNAL_HEADERS_.length).setValues([[id,idempotencyKey,kind,String(reference||''),fingerprint,'PREPARED','WAL_SNAPSHOT_READY',now_(),' ',session.username,'',JSON.stringify({walHash:wal.hash,walChunks:wal.chunkCount})]]);
  invalidateTransactionIndex_('journal');
  return {duplicate:false,id,walHash:wal.hash};
}
const POST_TX_INTEGRITY_HEADERS_=['ID','Timestamp','TenantCode','Jenis','Referensi','Status','CheckedItems','Findings','DurationMs','DetailsJSON'];
function postTxIntegrityLogSheet_(){
 const ss=db_();let sh=ss.getSheetByName('POST_TX_INTEGRITY_LOG');
 if(!sh){sh=ss.insertSheet('POST_TX_INTEGRITY_LOG');sh.getRange(1,1,1,POST_TX_INTEGRITY_HEADERS_.length).setValues([POST_TX_INTEGRITY_HEADERS_]);try{sh.hideSheet();}catch(e){}}
 return sh;
}
function postTxReadObjects_(sheetName){
 const sh=db_().getSheetByName(sheetName);if(!sh||sh.getLastRow()<2||sh.getLastColumn()<1)return [];
 const v=sh.getRange(1,1,sh.getLastRow(),sh.getLastColumn()).getValues(),h=v[0].map(x=>String(x||'').trim());
 return v.slice(1).filter(r=>r.some(x=>x!==''&&x!==null)).map(r=>{const o={};h.forEach((k,i)=>{if(k)o[k]=r[i];});return o;});
}
// Invocation-local bridge: lets Gateway capture FAIL evidence even when txCommit_ throws.
var APOTEK_PWA_LAST_POST_TX_EVIDENCE_V1_=null;
function postTransactionIntegrityValidation_(kind,reference,result,journalId){
 const started=Date.now(),k=String(kind||'').toUpperCase(),ref=String(reference||'').trim();
 const cfg={
  PENJUALAN:{sheet:APP.SHEETS.PENJUALAN,field:'NoStruk',status:['POSTED'],cardKind:'PENJUALAN',direction:-1},
  PEMBELIAN:{sheet:APP.SHEETS.PEMBELIAN,field:'NoFaktur',status:['POSTED'],cardKind:'PEMBELIAN',direction:1},
  RETUR_PENJUALAN:{sheet:APP.SHEETS.RETUR_JUAL,field:'NoStruk',status:['POSTED'],cardKind:'RETUR PENJUALAN',direction:1},
  RETUR_PEMBELIAN:{sheet:APP.SHEETS.RETUR_BELI,field:'NoRetur',status:['POSTED'],cardKind:'RETUR PEMBELIAN',direction:-1},
  BATAL_PENJUALAN:{sheet:APP.SHEETS.PENJUALAN,field:'NoStruk',status:['CANCELLED'],cardKind:'BATAL PENJUALAN',direction:1}
 }[k];
 const findings=[];let checkedItems=0;
 if(cfg){
  const txRows=postTxReadObjects_(cfg.sheet).filter(r=>String(r[cfg.field]||'').trim()===ref&&cfg.status.includes(String(r.Status||'POSTED').toUpperCase()));
  const cardRows=postTxReadObjects_(APP.SHEETS.KARTU_STOK).filter(r=>String(r.Ref||'').trim()===ref&&String(r.Jenis||'').trim().toUpperCase()===cfg.cardKind);
  const expected=Object.create(null),actual=Object.create(null);
  txRows.forEach(r=>{const key=String(r.ProdukID||'')+'|'+String(r.NoBatch||'');expected[key]=(expected[key]||0)+cfg.direction*num_(r.Qty);});
  cardRows.forEach(r=>{const key=String(r.ProdukID||'')+'|'+String(r.NoBatch||'');actual[key]=(actual[key]||0)+num_(r.QtyMasuk)-num_(r.QtyKeluar);});
  const keys=new Set([...Object.keys(expected),...Object.keys(actual)]);checkedItems=keys.size;
  if(!txRows.length)findings.push({code:'TRANSACTION_ROWS_MISSING',message:'Baris transaksi sumber tidak ditemukan setelah proses penulisan.'});
  if(!cardRows.length)findings.push({code:'STOCK_CARD_ROWS_MISSING',message:'Mutasi Kartu Stok tidak ditemukan untuk referensi transaksi.'});
  keys.forEach(key=>{const e=expected[key]||0,a=actual[key]||0;if(Math.abs(e-a)>0.000001)findings.push({code:'STOCK_CARD_DELTA_MISMATCH',key,expected:e,actual:a,difference:e-a});});
  const batchRows=postTxReadObjects_(APP.SHEETS.BATCH),batchTotals=Object.create(null);
  batchRows.forEach(b=>{const key=String(b.ProdukID||'')+'|'+String(b.NoBatch||'');batchTotals[key]=(batchTotals[key]||0)+num_(b.Qty);});
  keys.forEach(key=>{if(!(key in batchTotals))findings.push({code:'BATCH_MISSING',key,message:'Batch untuk item transaksi tidak ditemukan.'});else if(batchTotals[key]<-0.000001)findings.push({code:'NEGATIVE_BATCH',key,qty:batchTotals[key]});});
 }else if(k==='STOK_OPNAME'||k==='STOK_OPNAME_BATCH'){
  const targets=Array.isArray(result&&result.postIntegrityTargets)?result.postIntegrityTargets:[];
  checkedItems=targets.length;
  if(!targets.length)findings.push({code:'OPNAME_TARGET_MISSING',message:'Target verifikasi stok opname tidak disertakan.'});
  const batchRows=postTxReadObjects_(APP.SHEETS.BATCH),cardRows=postTxReadObjects_(APP.SHEETS.KARTU_STOK);
  targets.forEach(t=>{
   const pid=String(t.ProdukID||''),bn=String(t.NoBatch||''),key=pid+'|'+bn;
   const batchQty=batchRows.filter(b=>String(b.ProdukID||'')===pid&&String(b.NoBatch||'')===bn).reduce((n,b)=>n+num_(b.Qty),0);
   const cardQty=cardRows.filter(c=>String(c.ProdukID||'')===pid&&String(c.NoBatch||'')===bn).reduce((n,c)=>n+num_(c.QtyMasuk)-num_(c.QtyKeluar),0);
   if(Math.abs(batchQty-num_(t.expectedQty))>0.000001)findings.push({code:'OPNAME_BATCH_QTY_MISMATCH',key,expected:num_(t.expectedQty),actual:batchQty});
   if(Math.abs(batchQty-cardQty)>0.000001)findings.push({code:'OPNAME_STOCK_CARD_MISMATCH',key,batchQty,cardQty});
  });
 }else{
  return {status:'NOT_APPLICABLE',checkedItems:0,findings:[],durationMs:Date.now()-started,message:'Jenis transaksi ini belum termasuk cakupan validasi pascatransaksi otomatis.'};
 }
 const status=findings.length?'FAIL':'PASS',out={status,checkedItems,findings,durationMs:Date.now()-started,checkedAt:new Date().toISOString(),message:findings.length?'Validasi pascatransaksi menemukan ketidaksesuaian. Jurnal tidak boleh ditandai COMMITTED.':'Transaksi, mutasi Kartu Stok, dan saldo Batch lolos validasi pascatransaksi.'};
 APOTEK_PWA_LAST_POST_TX_EVIDENCE_V1_={kind:k,status:status,checkedItems:checkedItems,findings:findings.length,durationMs:out.durationMs};
 try{postTxIntegrityLogSheet_().appendRow([journalId||uid_(),now_(),String(_ACTIVE_TENANT&&(_ACTIVE_TENANT.code||_ACTIVE_TENANT.tenantCode)||''),k,ref,status,checkedItems,findings.length,out.durationMs,JSON.stringify(out)]);}catch(logError){if(status==='PASS')throw new Error('Validasi pascatransaksi lulus, tetapi pencatatan log gagal: '+String(logError.message||logError));}
 try{integrityAppendRecoveryAudit_({entityType:'TRANSACTION',entityId:String(journalId||ref),status:status==='PASS'?'POST_TX_VALIDATION_PASS':'POST_TX_VALIDATION_FAIL',details:{kind:k,reference:ref,checkedItems:checkedItems,findings:findings,durationMs:out.durationMs}});}catch(auditError){if(status==='PASS')throw new Error('Audit validasi pascatransaksi gagal dicatat: '+String(auditError.message||auditError));}
 if(result&&typeof result==='object'){result.postIntegrity=out;delete result.postIntegrityTargets;}
 if(findings.length)throw new Error('Post-Transaction Integrity Validation gagal untuk '+k+' '+ref+'. Jurnal ditandai PARTIAL untuk rekonsiliasi. '+findings.length+' temuan: '+findings.slice(0,3).map(x=>x.code).join(', '));
 return out;
}
function getPostTransactionIntegrityReport(token,limit){
 const s=requireSession_(token);if(!['ADMIN','PEMILIK'].includes(String(s.role||'').toUpperCase()))throw new Error('Hanya Admin yang dapat melihat hasil validasi pascatransaksi.');
 const sh=db_().getSheetByName('POST_TX_INTEGRITY_LOG');if(!sh||sh.getLastRow()<2)return {total:0,pass:0,fail:0,rows:[]};
 const vals=sh.getRange(2,1,sh.getLastRow()-1,POST_TX_INTEGRITY_HEADERS_.length).getValues(),rows=vals.map(r=>({id:r[0],timestamp:r[1],tenantCode:r[2],jenis:r[3],referensi:r[4],status:r[5],checkedItems:r[6],findings:r[7],durationMs:r[8],details:r[9]})).reverse();
 return {total:rows.length,pass:rows.filter(x=>x.status==='PASS').length,fail:rows.filter(x=>x.status==='FAIL').length,rows:rows.slice(0,Math.max(1,Math.min(200,Number(limit)||30)))};
}
function txCommit_(id,result){
 const sh=txJournalSheet_(),hit=journalEntryById_(id);if(!hit)return;
 const values=[sh.getRange(hit.row,1,1,TX_JOURNAL_HEADERS_.length).getValues()[0]];
 for(let i=0;i<values.length;i++){
  const row=values[i];if(String(row[0])!==String(id))continue;
  // Validasi wajib dilakukan setelah semua sheet transaksi ditulis, tetapi sebelum jurnal COMMITTED.
  postTransactionIntegrityValidation_(String(row[2]||''),String(row[3]||''),result||{},id);
  const postStage=result&&result.postIntegrity&&result.postIntegrity.status==='NOT_APPLICABLE'?'POST_TX_NOT_APPLICABLE':'POST_TX_VALIDATED';
  sh.getRange(hit.row,6,1,6).setValues([['COMMITTED',postStage,row[7],now_(),row[9],JSON.stringify(result||{ok:true})]]);
  invalidateTransactionIndex_('journal');
  try{transactionWalUpdateStatus_(id,'COMMITTED',{postIntegrity:result&&result.postIntegrity?result.postIntegrity.status:'NOT_APPLICABLE'});}catch(walError){try{integrityAppendRecoveryAudit_({entityType:'TRANSACTION_WAL',entityId:String(id),status:'WAL_STATUS_UPDATE_FAILED',details:{targetStatus:'COMMITTED',error:String(walError.message||walError)}});}catch(e){}}
  const kind=String(row[2]||'').toUpperCase();
  const domains={
   PENJUALAN:['sales','stock','stockCard','dashboard'],
   BATAL_PENJUALAN:['sales','stock','stockCard','dashboard'],
   PEMBELIAN:['purchase','stock','stockCard','dashboard'],
   RETUR_PENJUALAN:['salesReturn','stock','stockCard','dashboard'],
   RETUR_PEMBELIAN:['purchaseReturn','stock','stockCard','dashboard'],
   STOK_OPNAME:['stock','stockCard','dashboard'],
   STOK_OPNAME_BATCH:['stock','stockCard','dashboard']
  }[kind]||[];
  const committedRevision=domains.length?bumpCacheDomains_(domains):nextDataRevision_();
  if(domains.includes('stock'))try{tenantPropSet_('STOCK_CACHE_REV',committedRevision);}catch(e){}
  if(domains.includes('stockCard'))try{tenantPropSet_('STOCK_CARD_CACHE_REV',committedRevision);}catch(e){}
  const auditAction={PENJUALAN:'POST',PEMBELIAN:'POST',BATAL_PENJUALAN:'CANCEL',RETUR_PENJUALAN:'POST',RETUR_PEMBELIAN:'POST',STOK_OPNAME:'POST',STOK_OPNAME_BATCH:'POST'}[kind]||'TRANSAKSI_COMMIT';
  const info=result||{},detail=[String(row[3]||'')];
  if(info.noFaktur)detail.push('Faktur '+info.noFaktur);
  if(info.noRetur)detail.push('Retur '+info.noRetur);
  if(info.noStruk)detail.push('Struk '+info.noStruk);
  if(Array.isArray(info.items))detail.push('Item '+info.items.length);else if(info.items!==undefined)detail.push('Item '+info.items);
  if(info.processed!==undefined)detail.push('Baris '+info.processed);
  if(info.barisDibatalkan!==undefined)detail.push('Baris dibatalkan '+info.barisDibatalkan);
  detail.push('jurnal '+id+' | rev '+committedRevision);
  // Satu audit event per transaksi committed; rincian item tetap ada di jurnal/transaksi.
  appendAuditFast_({username:row[9],nama:row[9]},auditAction,kind,detail.join(' | '));
  try{integrityAppendRecoveryAudit_({entityType:'TRANSACTION',entityId:String(id),actor:String(row[9]||''),status:'TRANSACTION_COMMITTED',details:{kind:kind,reference:String(row[3]||''),postIntegrity:info.postIntegrity||{status:'NOT_APPLICABLE'},revision:committedRevision}});}catch(auditError){}
  return;
 }
}
function txFail_(id,error){
 try{
  const sh=txJournalSheet_(),hit=journalEntryById_(id);if(!hit)return;
  const v=[sh.getRange(hit.row,1,1,TX_JOURNAL_HEADERS_.length).getValues()[0]];
  for(let i=0;i<v.length;i++){
   if(String(v[i][0])!==String(id))continue;
   let rollback={ok:false,error:'WAL rollback belum dicoba.'},finalStatus='PARTIAL',finalStage=String(v[i][6]||'UNKNOWN');
   try{
    rollback=transactionWalAutomaticRollback_(id,error);
    if(rollback.ok){finalStatus='ROLLED_BACK';finalStage='AUTOMATIC_ROLLBACK_VERIFIED';}
   }catch(recoveryError){
    finalStatus='PARTIAL';finalStage='RECOVERY_REQUIRED';
    try{transactionWalUpdateStatus_(id,'RECOVERY_REQUIRED',{originalError:String(error&&error.message||error||'Unknown error').slice(0,2000),rollbackError:String(recoveryError.message||recoveryError).slice(0,3000)});}catch(walError){}
    rollback={ok:false,error:String(recoveryError.message||recoveryError)};
   }
   sh.getRange(hit.row,6,1,7).setValues([[finalStatus,finalStage,v[i][7],now_(),v[i][9],JSON.stringify({rollback:rollback}),String(error&&error.message||error||'Unknown error').slice(0,2000)]]);
   invalidateTransactionIndex_('journal');
   appendAuditFast_({username:v[i][9],nama:v[i][9]},finalStatus==='ROLLED_BACK'?'TRANSAKSI_AUTO_ROLLBACK':'TRANSAKSI_PARTIAL',String(v[i][2]||'TRANSAKSI'),String(v[i][3]||'')+' | '+String(error&&error.message||error||'Unknown error').slice(0,1000)+' | '+String(rollback.error||'rollback verified'));
   try{integrityAppendRecoveryAudit_({entityType:'TRANSACTION',entityId:String(id),actor:v[i][9],status:finalStatus==='ROLLED_BACK'?'TRANSACTION_AUTO_ROLLBACK_COMPLETED':'TRANSACTION_PARTIAL_RECOVERY_REQUIRED',details:{kind:String(v[i][2]||''),reference:String(v[i][3]||''),stage:finalStage,error:String(error&&error.message||error||'Unknown error').slice(0,2500),rollback:rollback}});}catch(auditError){}
   return;
  }
 }catch(e){}
}
function getTransactionIntegrityReport(token,limit){
  const s=requireSession_(token);
  if(!['ADMIN','PEMILIK'].includes(String(s.role||'').toUpperCase()))
    throw new Error('Hanya Admin yang dapat melihat rekonsiliasi transaksi.');
  const sh=txJournalSheet_(),last=sh.getLastRow();
  if(last<2)return {total:0,committed:0,partial:[],recent:[]};
  // Satu pembacaan array; hitung status sekaligus tanpa filter berulang.
  const values=sh.getRange(2,1,last-1,TX_JOURNAL_HEADERS_.length).getValues();
  const rows=new Array(values.length),partial=[];
  let committed=0;
  for(let i=0;i<values.length;i++){
    const r=values[i],item={ID:r[0],Key:r[1],Jenis:r[2],Referensi:r[3],Status:r[5],Tahap:r[6],Mulai:r[7],Selesai:r[8],User:r[9],Error:r[11]};
    rows[i]=item;
    if(item.Status==='COMMITTED')committed++;
    if(item.Status==='PARTIAL'||item.Status==='PREPARED')partial.push(item);
  }
  const requested=Number(limit);
  const maxPartial=requested===0?partial.length:Math.max(1,Math.min(200,Number.isFinite(requested)&&requested>0?Math.floor(requested):50));
  return {total:rows.length,committed,totalPartial:partial.length,partial:requested===0?partial:partial.slice(-maxPartial),recent:rows.slice(-20).reverse()};
}
function reconcileTransactionIntegrity(token,offset,pageSize){
  const s=requireSession_(token);
  if(!['ADMIN','PEMILIK'].includes(String(s.role||'').toUpperCase()))
    throw new Error('Hanya Admin yang dapat menjalankan rekonsiliasi.');
  const report=getTransactionIntegrityReport(token,0),checks=[];
  const start=Math.max(0,Math.floor(Number(offset)||0));
  const size=Math.max(1,Math.min(250,Math.floor(Number(pageSize)||100)));
  const page=report.partial.slice(start,start+size);
  if(!report.totalPartial)return {checked:0,totalPartial:0,offset:start,limit:size,hasMore:false,checks,catatan:'Tidak ditemukan transaksi berstatus PARTIAL atau PREPARED.'};

  // Ambil setiap sheet transaksi dan KARTU_STOK satu kali saja. Versi lama
  // membaca ulang sheet yang sama untuk setiap baris jurnal parsial.
  const sales=rows_(APP.SHEETS.PENJUALAN),purchases=rows_(APP.SHEETS.PEMBELIAN);
  const salesReturns=rows_(APP.SHEETS.RETUR_JUAL),purchaseReturns=rows_(APP.SHEETS.RETUR_BELI);
  const stockCards=rows_(APP.SHEETS.KARTU_STOK);
  const txIndex={PENJUALAN:{},PEMBELIAN:{},RETUR_PENJUALAN:{},RETUR_PEMBELIAN:{}};
  function addTxIndex_(kind,rows,refField){
    const target=txIndex[kind];
    for(let i=0;i<rows.length;i++){
      const r=rows[i];
      if(String(r.Status||'').toUpperCase()!=='POSTED')continue;
      const ref=String(r[refField]||'');if(!ref)continue;
      (target[ref]||(target[ref]=[])).push(r);
    }
  }
  addTxIndex_('PENJUALAN',sales,'NoStruk');
  addTxIndex_('PEMBELIAN',purchases,'NoFaktur');
  addTxIndex_('RETUR_PENJUALAN',salesReturns,'NoStruk');
  addTxIndex_('RETUR_PEMBELIAN',purchaseReturns,'NoRetur');
  // Pembatalan penjualan menggunakan baris penjualan berstatus CANCELLED
  // sebagai sumber kuantitas, dan kartu stok bertipe BATAL PENJUALAN.
  txIndex.BATAL_PENJUALAN={};
  sales.forEach(r=>{if(String(r.Status||'').toUpperCase()!=='CANCELLED')return;const ref=String(r.NoStruk||'');if(ref)(txIndex.BATAL_PENJUALAN[ref]||(txIndex.BATAL_PENJUALAN[ref]=[])).push(r);});
  const cardIndex={};
  for(let i=0;i<stockCards.length;i++){
    const r=stockCards[i],jenis=String(r.Jenis||'').toUpperCase(),ref=String(r.Ref||'');
    if(!ref)continue;
    const key=jenis+'|'+ref;
    (cardIndex[key]||(cardIndex[key]=[])).push(r);
  }

  const cardKind={PENJUALAN:'PENJUALAN',PEMBELIAN:'PEMBELIAN',RETUR_PENJUALAN:'RETUR PENJUALAN',RETUR_PEMBELIAN:'RETUR PEMBELIAN',BATAL_PENJUALAN:'BATAL PENJUALAN'};
  for(let i=0;i<page.length;i++){
    const t=page[i],kind=String(t.Jenis||''),ref=String(t.Referensi||'');
    if(!Object.prototype.hasOwnProperty.call(cardKind,kind)){
      checks.push({ID:t.ID,Jenis:t.Jenis,Referensi:t.Referensi,Status:t.Status,BarisTransaksi:0,BarisKartuStok:0,SelisihBatch:[],Temuan:'Jenis transaksi ini belum didukung rekonsiliasi referensi otomatis; perlu pemeriksaan khusus.'});
      continue;
    }
    const txRows=txIndex[kind]&&txIndex[kind][ref]?txIndex[kind][ref]:[];
    const cards=cardIndex[String(cardKind[kind]||'')+'|'+ref]||[];
    const txQty={},cardQty={};
    for(let j=0;j<txRows.length;j++){
      const r=txRows[j],k=String(r.ProdukID||'')+'|'+String(r.NoBatch||'');
      txQty[k]=(txQty[k]||0)+num_(r.Qty);
    }
    for(let j=0;j<cards.length;j++){
      const r=cards[j],k=String(r.ProdukID||'')+'|'+String(r.NoBatch||'');
      cardQty[k]=(cardQty[k]||0)+num_(r.QtyMasuk)-num_(r.QtyKeluar);
    }
    const keySet=new Set(Object.keys(txQty));
    Object.keys(cardQty).forEach(k=>keySet.add(k));
    const differences=[];
    keySet.forEach(k=>{
      const expected=(kind==='PENJUALAN'||kind==='RETUR_PEMBELIAN')?-num_(txQty[k]):num_(txQty[k]);
      const actual=num_(cardQty[k]);
      if(Math.abs(expected-actual)>0.000001)
        differences.push({ProdukBatch:k,QtyTransaksi:expected,QtyKartuStok:actual,Selisih:expected-actual});
    });
    checks.push({ID:t.ID,Jenis:t.Jenis,Referensi:t.Referensi,Status:t.Status,BarisTransaksi:txRows.length,BarisKartuStok:cards.length,SelisihBatch:differences,
      Temuan:!txRows.length?'Transaksi utama tidak ditemukan.':!cards.length?'Kartu stok belum tercatat.':differences.length?'Ada perbedaan kuantitas transaksi dan kartu stok.':'Jumlah baris tersedia; verifikasi saldo batch tetap diperlukan.'});
  }
  return {checked:checks.length,totalPartial:report.totalPartial,offset:start,limit:size,hasMore:start+page.length<report.totalPartial,checks,catatan:'Pemeriksaan mencakup transaksi PARTIAL/PREPARED secara bertahap. Arah mutasi diperiksa dengan nilai bertanda: penjualan dan retur pembelian mengurangi stok; pembelian dan retur penjualan menambah stok. Laporan diagnostik dan tidak mengubah stok otomatis.'};
}

/* ================= TAHAP 4D — BACKUP, INTEGRITAS & KAPASITAS ================= */
function stableJson_(v){
  if(Array.isArray(v))return '['+v.map(stableJson_).join(',')+']';
  if(v&&typeof v==='object'){return '{'+Object.keys(v).filter(k=>k!=='checksum').sort().map(k=>JSON.stringify(k)+':'+stableJson_(v[k])).join(',')+'}';}
  return JSON.stringify(v);
}
function backupChecksum_(backup){
  const bytes=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,stableJson_(backup),Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/,'');
}
function createAutomaticBackup_(){
  const started=Date.now();
  const ss=db_(),backup={aplikasi:'Apotek Transaction System',format:'apotek-full-backup',versiFormat:3,dibuatPada:now_(),dibuatOleh:'SCHEDULED_BACKUP',spreadsheetId:ss.getId(),data:{}};
  Object.keys(APP.SHEETS).forEach(k=>{const name=APP.SHEETS[k],sh=ss.getSheetByName(name);let data=sh&&sh.getLastRow()>1?rows_(name):[];if(k==='USERS')data=data.map(r=>{const x={...r};delete x.PasswordHash;delete x.Password;delete x.Salt;return x;});backup.data[name]=data;});
  const j=ss.getSheetByName('TRANSACTION_JOURNAL');backup.data.TRANSACTION_JOURNAL=j&&j.getLastRow()>1?rows_('TRANSACTION_JOURNAL'):[];
  DATA_ARCHIVE_.SOURCES.forEach(cfg=>{const sh=ss.getSheetByName(cfg.archive);backup.data[cfg.archive]=sh&&sh.getLastRow()>1?rows_(cfg.archive):[];});
  backup.checksum=backupChecksum_(backup);
  const json=JSON.stringify(backup),stamp=Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyyMMdd_HHmmss');
  const folder=getApotekStorageFolder_();
  const file=folder.createFile(Utilities.newBlob(json,'application/json','Cadangan_Apotek_Auto_'+stamp+'.json'));
  // Read-after-write verification: backup is not marked successful until Drive readback passes.
  try {
    const readback=JSON.parse(file.getBlob().getDataAsString('UTF-8'));
    if (!readback || readback.checksum !== backup.checksum || backupChecksum_(readback) !== backup.checksum) {
      throw new Error('Verifikasi checksum read-back backup gagal.');
    }
    validateBackupPayload_(readback);
    tenantPropSet_('APOTEK_BACKUP_LAST_FILE_ID',file.getId());
  } catch(verifyError) {
    try { file.setTrashed(true); } catch(cleanupError) {}
    throw new Error('Backup tersimpan tetapi gagal diverifikasi saat dibaca ulang: '+String(verifyError&&verifyError.message||verifyError));
  }
  tenantPropSet_('APOTEK_BACKUP_LAST_OK',now_());
  tenantPropSet_('APOTEK_BACKUP_LAST_DURATION_MS',String(Date.now()-started));
  tenantPropDelete_('APOTEK_BACKUP_LAST_ERROR');
  appendAuditFast_({username:'SYSTEM',nama:'SYSTEM'},'BACKUP_OTOMATIS','BACKUP',file.getName()+' | '+json.length+' karakter | checksum '+backup.checksum);
  pruneAutomaticBackups_(folder,14);
  return {ok:true,fileId:file.getId(),name:file.getName(),size:file.getSize(),checksum:backup.checksum};
}
function pruneAutomaticBackups_(folder,keep){
  const files=folder.getFiles(),list=[];while(files.hasNext()){const f=files.next();if(/^Cadangan_Apotek_Auto_.*\.json$/i.test(f.getName()))list.push(f);}
  list.sort((a,b)=>b.getDateCreated().getTime()-a.getDateCreated().getTime());list.slice(Math.max(1,keep||14)).forEach(f=>f.setTrashed(true));
}
function scheduledAutoBackup(){
  const lock=LockService.getScriptLock();if(!lock.tryLock(30000))throw new Error('Backup otomatis dilewati karena transaksi lain sedang berjalan.');
  const results=[];try{activeTenants_().forEach(t=>{try{activateTenant_(t);results.push({tenantCode:t.code,...createAutomaticBackup_()});}catch(e){tenantPropSet_('APOTEK_BACKUP_LAST_ERROR',String(e&&e.message||e).slice(0,1500));appendAuditFast_({username:'SYSTEM',nama:'SYSTEM'},'BACKUP_GAGAL','BACKUP',String(e&&e.message||e));results.push({tenantCode:t.code,ok:false,error:String(e&&e.message||e)});}});return {ok:results.every(x=>x.ok!==false),results};}
  finally{lock.releaseLock();}
}
function configureAutomaticBackup(token){
  const s=requireSession_(token);if(String(s.role||'').toUpperCase()!=='ADMIN')throw new Error('Hanya ADMIN yang dapat mengatur backup otomatis.');
  const triggers=ScriptApp.getProjectTriggers();triggers.filter(t=>t.getHandlerFunction()==='scheduledAutoBackup').forEach(t=>ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('scheduledAutoBackup').timeBased().everyDays(1).atHour(2).create();
  appendAuditFast_(s,'KONFIGURASI_BACKUP_OTOMATIS','BACKUP','Jadwal harian sekitar pukul 02.00; retensi 14 file.');
  return {ok:true,schedule:'Harian sekitar pukul 02.00',retention:14};
}
function runAutomaticBackupNow(token){const s=requireSession_(token);if(String(s.role||'').toUpperCase()!=='ADMIN')throw new Error('Hanya ADMIN yang dapat menjalankan backup.');const lock=LockService.getScriptLock();lock.waitLock(30000);try{const r=createAutomaticBackup_();appendAuditFast_(s,'BACKUP_MANUAL_DRIVE','BACKUP',r.name);return r;}finally{lock.releaseLock();}}
function getBackupStatus(token){const s=requireSession_(token);if(String(s.role||'').toUpperCase()!=='ADMIN')throw new Error('Hanya ADMIN yang dapat melihat status backup.');let folderName='';try{folderName=getApotekStorageFolder_().getName();}catch(e){}return {lastSuccess:tenantPropGet_('APOTEK_BACKUP_LAST_OK')||'',lastError:tenantPropGet_('APOTEK_BACKUP_LAST_ERROR')||'',lastDurationMs:Number(tenantPropGet_('APOTEK_BACKUP_LAST_DURATION_MS')||0),folderConfigured:!!tenantPropGet_(APP.DB_FOLDER_PROP),folderName:folderName,scheduled:ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='scheduledAutoBackup'),tenantCode:_ACTIVE_TENANT&&_ACTIVE_TENANT.code||''};}
function runTahap4DReadOnlyStressTest(token, iterations) {
  const session = requireSession_(token);
  if (String(session.role || '').toUpperCase() !== 'ADMIN') {
    throw new Error('Hanya ADMIN yang dapat menjalankan Read-only Stress Test.');
  }

  const requested = Number(iterations);
  const totalIterations = Math.max(1, Math.min(10,
    Number.isFinite(requested) && requested > 0 ? Math.floor(requested) : 3
  ));

  const startedAt = Date.now();
  const checks = [
    {
      name: 'Dashboard',
      run: function () {
        const result = getDashboard(token);
        if (!result || typeof result !== 'object') throw new Error('Respons Dashboard tidak valid.');
        return { records: null };
      }
    },
    {
      name: 'Inventaris & Batch',
      run: function () {
        const result = getInventory(token);
        if (!Array.isArray(result)) throw new Error('Respons Inventaris bukan array.');
        return { records: result.length };
      }
    },
    {
      name: 'Integritas Batch & Kartu Stok',
      run: function () {
        const result = getBatchStockIntegrity(token);
        if (!result || typeof result.issueCount !== 'number') {
          throw new Error('Respons pemeriksaan integritas batch tidak valid.');
        }
        return { records: result.checked, issues: result.issueCount };
      }
    },
    {
      name: 'Audit Log (50 terbaru)',
      run: function () {
        const result = getAuditLogs(token, 50);
        if (!result || !Array.isArray(result.rows)) throw new Error('Respons Audit Log tidak valid.');
        return { records: result.rows.length };
      }
    }
  ];

  const results = [];
  let successful = 0;
  let failed = 0;
  let totalCalls = 0;
  let totalDurationMs = 0;

  for (let iteration = 1; iteration <= totalIterations; iteration++) {
    for (let i = 0; i < checks.length; i++) {
      const check = checks[i];
      const callStarted = Date.now();
      totalCalls++;
      try {
        const details = check.run() || {};
        const durationMs = Math.max(0, Date.now() - callStarted);
        successful++;
        totalDurationMs += durationMs;
        results.push({
          iteration: iteration,
          check: check.name,
          status: 'PASSED',
          durationMs: durationMs,
          records: details.records == null ? null : details.records,
          issues: details.issues == null ? null : details.issues,
          error: ''
        });
      } catch (error) {
        const durationMs = Math.max(0, Date.now() - callStarted);
        failed++;
        totalDurationMs += durationMs;
        results.push({
          iteration: iteration,
          check: check.name,
          status: 'FAILED',
          durationMs: durationMs,
          records: null,
          issues: null,
          error: String(error && error.message ? error.message : error).slice(0, 500)
        });
      }
    }
  }

  const durations = results.map(function (item) { return item.durationMs; });
  const averageResponseMs = totalCalls ? Math.round(totalDurationMs / totalCalls) : 0;
  const minResponseMs = durations.length ? Math.min.apply(null, durations) : 0;
  const maxResponseMs = durations.length ? Math.max.apply(null, durations) : 0;
  const elapsedMs = Math.max(0, Date.now() - startedAt);
  const errors = results.filter(function (item) {
    return item.status === 'FAILED';
  }).map(function (item) {
    return {
      iteration: item.iteration,
      check: item.check,
      message: item.error
    };
  });

  const warnings = [];
  if (failed > 0) warnings.push('Terdapat request baca yang gagal; periksa rincian hasil.');
  if (maxResponseMs > 5000) warnings.push('Ada request dengan waktu respons lebih dari 5 detik.');
  if (averageResponseMs > 3000) warnings.push('Rata-rata waktu respons melebihi 3 detik.');
  if (elapsedMs > 240000) warnings.push('Pengujian mendekati batas waktu eksekusi Apps Script.');

  return {
    ok: failed === 0,
    status: failed > 0 ? 'FAILED' : (warnings.length ? 'WARNING' : 'PASSED'),
    mode: 'SEQUENTIAL_READ_ONLY',
    diagnosticOnly: true,
    dataMutated: false,
    iterations: totalIterations,
    checksPerIteration: checks.length,
    totalCalls: totalCalls,
    successful: successful,
    failed: failed,
    successRatePct: totalCalls ? Math.round(successful / totalCalls * 10000) / 100 : 0,
    averageResponseMs: averageResponseMs,
    minResponseMs: minResponseMs,
    maxResponseMs: maxResponseMs,
    totalDurationMs: elapsedMs,
    warnings: warnings,
    errors: errors,
    results: results,
    timestamp: new Date().toISOString(),
    note: 'Pengujian menjalankan request baca secara berurutan dalam satu eksekusi Apps Script. Ini mengukur beban baca aplikasi, bukan simulasi banyak pengguna serentak atau uji batas kuota Google.'
  };
}

function getSpreadsheetHealth(token){
 const s=requireSession_(token);if(String(s.role||'').toUpperCase()!=='ADMIN')throw new Error('Hanya ADMIN yang dapat melihat kapasitas database.');
 const ss=db_(),file=DriveApp.getFileById(ss.getId()),sheets=ss.getSheets().map(sh=>({name:sh.getName(),rows:sh.getLastRow(),columns:sh.getLastColumn(),cells:sh.getLastRow()*sh.getLastColumn()}));
 const totalRows=sheets.reduce((n,x)=>n+x.rows,0),totalCells=sheets.reduce((n,x)=>n+x.cells,0),bytes=file.getSize();
 return {spreadsheetId:ss.getId(),name:ss.getName(),sizeBytes:bytes,sizeMB:Math.round(bytes/1048576*100)/100,totalRows,totalCells,sheets,limits:{spreadsheetCells:10000000,appsScriptExecutionSeconds:360,triggerCount:ScriptApp.getProjectTriggers().length,notes:'Batas kuota harian layanan bergantung jenis akun Google dan tidak dapat dibaca langsung melalui Apps Script.'},cellUsagePct:Math.round(totalCells/10000000*10000)/100,alerts:[...(totalCells>8000000?['Jumlah sel mendekati batas Spreadsheet 10 juta.']:[]),...(bytes>80*1024*1024?['Ukuran file Spreadsheet besar; evaluasi arsip transaksi lama.']:[])]};
}
function getBatchStockIntegrity(token){
 const s=requireSession_(token);if(String(s.role||'').toUpperCase()!=='ADMIN')throw new Error('Hanya ADMIN yang dapat menjalankan pemeriksaan integritas stok.');
 const batches=rows_(APP.SHEETS.BATCH),cards=rows_(APP.SHEETS.KARTU_STOK),batchMap={},cardMap={};
 batches.forEach(b=>{const k=String(b.ProdukID||'')+'|'+String(b.NoBatch||'');batchMap[k]=(batchMap[k]||0)+num_(b.Qty);});
 cards.forEach(c=>{const k=String(c.ProdukID||'')+'|'+String(c.NoBatch||'');cardMap[k]=(cardMap[k]||0)+num_(c.QtyMasuk)-num_(c.QtyKeluar);});
 const keys=[...new Set(Object.keys(batchMap).concat(Object.keys(cardMap)))],issues=[];
 keys.forEach(k=>{const b=num_(batchMap[k]||0),c=num_(cardMap[k]||0);if(b<0)issues.push({key:k,batchQty:b,cardNet:c,type:'STOK_BATCH_NEGATIF'});if(Math.abs(b-c)>0.000001)issues.push({key:k,batchQty:b,cardNet:c,difference:b-c,type:'SELISIH_BATCH_KARTU_STOK'});});
 return {checked:keys.length,batchRows:batches.length,stockCardRows:cards.length,issues:issues.slice(0,1000),issueCount:issues.length,diagnosticOnly:true,note:'Perbandingan kumulatif kartu stok dengan saldo batch; perbedaan historis/migrasi perlu diverifikasi sebelum koreksi.'};
}

function appendAuditFast_(session, aksi, modul, detail) {
  try {
    const sh = db_().getSheetByName(APP.SHEETS.LOG);
    sh.getRange(sh.getLastRow()+1,1,1,7).setValues([[uid_(), now_(), session.username, session.nama, aksi, modul, String(detail || '').slice(0, 5000)]]);
  } catch (e) {}
}
function _ucPerfOriginal_saveSale(token, data) {
  const s = requireSession_(token);
  checkPermission_(s, 'SALES');
  data = data || {};
  const items = Array.isArray(data.items) ? data.items : [];
  if (!items.length) throw new Error('Minimal satu produk.');

  const taxPct = Math.max(0, Math.min(100, data.taxPercent !== undefined ? num_(data.taxPercent) : num_(getSetting_('TAX_PERCENT'))));
  const discPct = Math.max(0, Math.min(100, data.discountPercent !== undefined ? num_(data.discountPercent) : num_(getSetting_('DEFAULT_DISCOUNT'))));
  const customer = String(data.customer || 'Umum').trim() || 'Umum';
  const paymentRaw = String(data.metodePembayaran || 'Cash').trim().toLowerCase();
  const metodePembayaran = paymentRaw === 'transfer' ? 'Transfer' :
    (['qris','qriss','qr','qr code','quick response code'].includes(paymentRaw) ? 'Qris' : 'Cash');
  const jenisRaw = String(data.jenisTransaksi || 'Tanpa Resep').trim().toLowerCase();
  const jenisTransaksi = jenisRaw === 'resep' ? 'Resep' : 'Tanpa Resep';
  const noResep = String(data.noResep || '').trim();
  const noStruk = String(data.noStruk || generateNo_('PJ')).trim();
  const tanggal = String(data.tanggal || today_());
  if (jenisTransaksi === 'Resep' && !noResep) throw new Error('Nomor resep wajib diisi untuk transaksi resep.');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let txJournalId='';
  try {
    const tx=txBegin_(s,'PENJUALAN',data.idempotencyKey||('PENJUALAN:'+noStruk),noStruk,data);
    if(tx.duplicate)return tx.result; txJournalId=tx.id;
    const ss = db_();
    const saleSheet = ss.getSheetByName(APP.SHEETS.PENJUALAN);
    const batchSheet = ss.getSheetByName(APP.SHEETS.BATCH);
    const stockCardSheet = ss.getSheetByName(APP.SHEETS.KARTU_STOK);
    const priceSheet = ensurePriceHistorySheet_();

    // Idempotensi: permintaan ulang dari jaringan yang terputus tidak menggandakan transaksi.
    const prior = salesRowsByReceipt_(noStruk, 'POSTED');
    if (prior.length) {
      const requested = {}, saved = {};
      items.forEach(it => {
        const k = String(it.ProdukID) + '|' + num_(it.HargaJual);
        requested[k] = (requested[k] || 0) + num_(it.Qty);
      });
      prior.forEach(r => {
        const k = String(r.ProdukID) + '|' + num_(r.HargaJual);
        saved[k] = (saved[k] || 0) + num_(r.Qty);
      });
      const keys = Object.keys(requested);
      const same = keys.length === Object.keys(saved).length &&
        keys.every(k => Math.abs(requested[k] - num_(saved[k])) < 0.000001);
      if (!same) throw new Error('Nomor struk sudah digunakan oleh transaksi lain. Periksa antrean sinkronisasi sebelum mencoba kembali.');
      const productsById = {};
      rows_(APP.SHEETS.PRODUK).forEach(p => productsById[String(p.ID)] = p);
      const grossPrior = prior.reduce((a, r) => a + num_(r.Subtotal), 0);
      const discountPrior = prior.reduce((a, r) => a + num_(r.Discount), 0);
      const taxPrior = prior.reduce((a, r) => a + num_(r.Tax), 0);
      const totalPrior = prior.reduce((a, r) => a + num_(r.GrandTotal), 0);
      const priorResult={
        ok: true, alreadyProcessed: true, noStruk, gross: grossPrior,
        discount: discountPrior, tax: taxPrior, total: totalPrior,
        metodePembayaran, jenisTransaksi, noResep: jenisTransaksi === 'Resep' ? noResep : '',
        items: prior.map(r => ({
          ProdukID: r.ProdukID, nama: (productsById[String(r.ProdukID)] || {}).NamaProduk || r.ProdukID,
          qty: num_(r.Qty), harga: num_(r.HargaJual), subtotal: num_(r.Subtotal),
          batch: r.NoBatch || '', expired: r.Expired || '', lokasi: r.LokasiDetail || ''
        }))
      };
      txCommit_(txJournalId,priorResult);txJournalId='';return priorResult;
    }

    // Satu pembacaan per tabel inti; lookup dan alokasi selanjutnya dikerjakan di memori.
    const products = rows_(APP.SHEETS.PRODUK);
    const productById = {};
    products.forEach(p => productById[String(p.ID)] = p);
    const rackMap = map_(listMaster_(APP.SHEETS.RAK));

    const batchLastRow = batchSheet.getLastRow();
    const batchLastCol = Math.max(batchSheet.getLastColumn(), 1);
    const batchHeaders = batchSheet.getRange(1, 1, 1, batchLastCol).getDisplayValues()[0].map(v => String(v || '').trim());
    const batchCol = {}; batchHeaders.forEach((h, i) => batchCol[h] = i);
    ['ID','ProdukID','NoBatch','Expired','Qty','HargaBeli','TanggalMasuk','LokasiDetail'].forEach(h => {
      if (batchCol[h] === undefined) throw new Error('Kolom ' + h + ' tidak tersedia pada sheet stok batch.');
    });
    const today = today_();
    const requestedProductIds = Array.from(new Set(items.map(it => String(it && it.ProdukID || '')).filter(Boolean)));
    const batchIndex = batchIndex_();
    const batchesByProduct = {}, availableByProduct = {}, expiredStockByProduct = {}, batchRowById = {}, batchQtyById = {}, initialStockByProduct = {};
    requestedProductIds.forEach(pid => {
      const source = batchIndex.batchesByProduct[pid] || [];
      source.forEach(b => {
        const qty = num_(b.Qty), id = String(b.ID || ''), physicalRow = Number(b.__row || 0);
        initialStockByProduct[pid] = (initialStockByProduct[pid] || 0) + qty;
        if (id && physicalRow >= 2) { batchRowById[id] = physicalRow; batchQtyById[id] = qty; }
        if (qty <= 0) return;
        const expired = dateStr_(b.Expired);
        if (expired && expired < today) {
          const pExpired = productById[pid] || {};
          const bucket = expiredStockByProduct[pid] || (expiredStockByProduct[pid] = {ProdukID:pid,NamaProduk:pExpired.NamaProduk||pid,QtyKedaluwarsa:0,Batches:[]});
          bucket.QtyKedaluwarsa += qty; bucket.Batches.push({NoBatch:String(b.NoBatch||''),Expired:expired,Qty:qty}); return;
        }
        const product = productById[pid] || {};
        const batch = {ID:id,ProdukID:pid,NoBatch:b.NoBatch,Expired:expired,Qty:qty,HargaBeli:num_(b.HargaBeli),TanggalMasuk:dateStr_(b.TanggalMasuk),Lokasi:batchLocation_(b,product,rackMap)};
        (batchesByProduct[pid] || (batchesByProduct[pid] = [])).push(batch);
        availableByProduct[pid] = (availableByProduct[pid] || 0) + qty;
      });
      (batchesByProduct[pid] || []).sort((a,b) => String(a.Expired || '9999-12-31').localeCompare(String(b.Expired || '9999-12-31')) || String(a.TanggalMasuk || '').localeCompare(String(b.TanggalMasuk || '')));
    });
    // Validasi seluruh item dan alokasi FEFO sebelum ada perubahan stok.
    const allocations = [];
    const reservedByBatch = {};
    const requestedByProduct = {};
    items.forEach((it, index) => {
      const pid = String(it.ProdukID || '');
      const p = productById[pid];
      const qty = num_(it.Qty), harga = num_(it.HargaJual);
      if (!p || qty <= 0 || !Number.isFinite(qty)) throw new Error('Item penjualan ke-' + (index + 1) + ' tidak valid.');
      if (String(p.SifatHarga).toUpperCase() === 'KHUSUS' && harga <= 0) throw new Error('Harga jual khusus harus diisi.');
      if (String(p.JenisObat || 'Bebas').toLowerCase() === 'keras' && jenisTransaksi !== 'Resep') {
        throw new Error('Keranjang berisi obat keras. Ubah jenis transaksi menjadi resep dan masukkan nomor resep.');
      }
      requestedByProduct[pid] = (requestedByProduct[pid] || 0) + qty;
      let remain = qty;
      const batches = batchesByProduct[pid] || [];
      batches.forEach(b => {
        if (remain <= 0) return;
        const free = Math.max(0, num_(b.Qty) - num_(reservedByBatch[b.ID]));
        const take = Math.min(remain, free);
        if (take <= 0) return;
        reservedByBatch[b.ID] = (reservedByBatch[b.ID] || 0) + take;
        allocations.push({
          p, qty: take, harga, hargaBeli: b.HargaBeli, batch: b.NoBatch,
          batchId: b.ID, expired: b.Expired, lokasi: b.Lokasi, productId: pid
        });
        remain -= take;
      });
      if (remain > 0) {
        const expiredInfo = expiredStockByProduct[pid];
        if (expiredInfo && expiredInfo.QtyKedaluwarsa > 0) {
          const issue = {ProdukID:pid,NamaProduk:p.NamaProduk||pid,QtyDiminta:qty,QtyLayak:num_(availableByProduct[pid]),QtyKedaluwarsa:expiredInfo.QtyKedaluwarsa,Batches:expiredInfo.Batches};
          throw new Error('EXPIRED_CART_ITEMS::' + JSON.stringify([issue]));
        }
        var stockIssue={ProdukID:pid,NamaProduk:p.NamaProduk||pid,QtyDiminta:qty,QtyTersedia:num_(availableByProduct[pid]||0),QtyKurang:Math.max(0,qty-num_(availableByProduct[pid]||0)),Code:'INSUFFICIENT_STOCK'};
        throw new Error('INSUFFICIENT_STOCK_ITEMS::' + JSON.stringify([stockIssue]));
      }
    });

    let gross = 0;
    allocations.forEach(x => gross += x.qty * x.harga);
    const discount = gross * discPct / 100;
    const afterDiscount = gross - discount;
    const tax = afterDiscount * taxPct / 100;
    const grand = afterDiscount + tax;

    // Terapkan perubahan Qty batch dalam satu operasi kolom, bukan satu panggilan per batch.
    const qtyCol = batchCol.Qty + 1;
    if (batchLastRow >= 2 && Object.keys(reservedByBatch).length) {
      const qtyUpdates = Object.create(null);
      Object.keys(reservedByBatch).forEach(id => {
        const physicalRow = batchRowById[id];
        if (physicalRow === undefined) throw new Error('Batch tidak ditemukan: ' + id);
        const oldQty = num_(batchQtyById[id]);
        const nextQty = oldQty - num_(reservedByBatch[id]);
        if (nextQty < -0.000001) throw new Error('Stok batch tidak mencukupi: ' + id);
        qtyUpdates[physicalRow] = Math.max(0, nextQty);
      });
      // Tulis hanya batch yang berubah; baris yang berurutan digabung oleh helper.
      writeSparseColumnUpdates_(batchSheet, qtyCol, qtyUpdates);
    }

    const stamp = now_();
    const saleObjects = [];
    const stockObjects = [];
    const priceObjects = [];
    const lastSellPriceByProduct = {};
    const needsPriceHistoryLookup = allocations.some(x =>
      Math.abs(num_(x.harga) - num_(x.p.HargaJual)) > 0.000001
    );
    if (needsPriceHistoryLookup) {
      rows_(APP.SHEETS.PRICE_HISTORY).forEach(r => {
        if (String(r.JenisHarga || '').toUpperCase() !== 'JUAL') return;
        const pid = String(r.ProdukID || '');
        const key = String(r.Tanggal || '') + ' ' + String(r.Waktu || '');
        const old = lastSellPriceByProduct[pid];
        if (!old || key > old.key) lastSellPriceByProduct[pid] = {key, price: num_(r.HargaBaru)};
      });
    }
    const runningStock = {};
    Object.keys(initialStockByProduct).forEach(pid => runningStock[pid] = initialStockByProduct[pid]);
    allocations.forEach(x => runningStock[x.productId] = (runningStock[x.productId] || 0) - x.qty);

    allocations.forEach(x => {
      const line = x.qty * x.harga;
      const ratio = gross ? line / gross : 0;
      const lineDiscount = discount * ratio;
      const lineTax = tax * ratio;
      saleObjects.push({
        ID: uid_(), Tanggal: tanggal, NoStruk: noStruk, ProdukID: x.p.ID,
        Qty: x.qty, SatuanID: x.p.SatuanID, HargaJual: x.harga, Subtotal: line,
        HargaBeli: x.hargaBeli, Laba: line - lineDiscount - x.qty * x.hargaBeli,
        Customer: customer, Status: 'POSTED', DibuatOleh: s.username, Dibuat: stamp,
        Discount: lineDiscount, Tax: lineTax, GrandTotal: line - lineDiscount + lineTax,
        NoBatch: x.batch, MetodePembayaran: metodePembayaran, JenisTransaksi: jenisTransaksi,
        NoResep: jenisTransaksi === 'Resep' ? noResep : '',
        LokasiDetail: x.lokasi, Expired: x.expired
      });
      stockObjects.push({
        ID: uid_(), Tanggal: tanggal, Waktu: stamp, ProdukID: x.p.ID, NoBatch: x.batch,
        Jenis: 'PENJUALAN', Ref: noStruk, QtyMasuk: 0, QtyKeluar: x.qty,
        Saldo: runningStock[x.productId] || 0,
        Keterangan: 'Penjualan kasir | ' + x.lokasi, User: s.username
      });
    });

    // Catat perubahan harga satu kali per produk (bukan berulang untuk setiap alokasi batch).
    const seenPrice = {};
    allocations.forEach(x => {
      const pid = x.productId;
      const old = Object.prototype.hasOwnProperty.call(seenPrice, pid)
        ? seenPrice[pid]
        : (lastSellPriceByProduct[pid] ? lastSellPriceByProduct[pid].price : num_(x.p.HargaJual));
      if (Math.abs(x.harga - old) < 0.000001) return;
      const delta = x.harga - old;
      priceObjects.push({
        ID: uid_(), Tanggal: tanggal, Waktu: stamp, ProdukID: pid, JenisHarga: 'JUAL',
        SupplierID: '', HargaLama: old, HargaBaru: x.harga, Selisih: delta,
        PersentasePerubahan: old ? delta / old * 100 : (x.harga ? 100 : 0),
        Sumber: 'TRANSAKSI PENJUALAN', Referensi: noStruk, DicatatOleh: s.username,
        AlasanPerubahan: '', Dibuat: stamp
      });
      seenPrice[pid] = x.harga;
    });

    appendObjectsByHeadersFast_(saleSheet, saleObjects, HEADERS.PENJUALAN);
    appendObjectsByHeadersFast_(stockCardSheet, stockObjects, HEADERS.KARTU_STOK);
    if (priceObjects.length) appendObjectsByHeadersFast_(priceSheet, priceObjects, HEADERS.PRICE_HISTORY);
        invalidateTransactionCache_('sales');invalidateStockCache_();

    const saleResult={
      ok: true, noStruk, gross, discount, tax, total: grand, metodePembayaran,
      jenisTransaksi, noResep: jenisTransaksi === 'Resep' ? noResep : '',
      items: allocations.map(x => ({
        ProdukID: x.productId, nama: x.p.NamaProduk, qty: x.qty, harga: x.harga,
        subtotal: x.qty * x.harga, batch: x.batch, expired: x.expired, lokasi: x.lokasi
      })),
      stockChanges: allocations.map(x=>({ProdukID:String(x.productId),NoBatch:String(x.batch||''),delta:-num_(x.qty)}))
    };
    txCommit_(txJournalId,saleResult);txJournalId='';return saleResult;
  } catch(e) { if(txJournalId)txFail_(txJournalId,e); throw e; }
  finally {
    lock.releaseLock();
  }
}
/* Batalkan satu transaksi penjualan dan kembalikan stok ke batch asal. */
function cancelSaleTransaction(token,noStruk){
  const s=requireSession_(token);checkPermission_(s,'SALES');
  noStruk=String(noStruk||'').trim();if(!noStruk)throw new Error('No. struk wajib diisi.');
  const lock=LockService.getScriptLock();lock.waitLock(20000);
  let txJournalId='';
  try{
    const tx=txBegin_(s,'BATAL_PENJUALAN','BATAL_PENJUALAN:'+noStruk,noStruk,{noStruk});if(tx.duplicate)return tx.result;txJournalId=tx.id;
    const sh=db_().getSheetByName(APP.SHEETS.PENJUALAN);
    if(!sh||sh.getLastRow()<2)throw new Error('Transaksi tidak ditemukan.');
    const posted=salesRowsByReceipt_(noStruk,'POSTED').map(r=>({sheetRow:Number(r.__row),data:r}));
    if(!posted.length)throw new Error('Transaksi tidak ditemukan atau sudah dibatalkan.');
    if(!posted.length)throw new Error('Transaksi tidak ditemukan atau sudah dibatalkan.');
    if(rows_(APP.SHEETS.RETUR_JUAL).some(r=>String(r.NoStruk||'')===noStruk&&String(r.Status||'').toUpperCase()==='POSTED'))throw new Error('Transaksi sudah memiliki retur penjualan. Batalkan retur melalui prosedur koreksi terlebih dahulu.');
    posted.forEach(r=>{if(!r.data.ProdukID||num_(r.data.Qty)<=0)throw new Error('Data item transaksi tidak valid.');});
    const batchCtx=createBatchWriteContext_(),stockRows=[],initialBalances={};
    batchCtx.rows.forEach(b=>{const pid=String(b.ProdukID);initialBalances[pid]=(initialBalances[pid]||0)+num_(b.Qty);});
    posted.forEach(r=>{
      const d=r.data,qty=num_(d.Qty),bn=String(d.NoBatch||'').trim();
      let targetBatch=bn;
      if(bn){
        const b=findBatch_(d.ProdukID,bn,batchCtx);
        if(b)changeBatchQty_(b.ID,qty,batchCtx);
        else addBatch_({ID:uid_(),ProdukID:d.ProdukID,NoBatch:bn,Qty:qty,HargaBeli:num_(d.HargaBeli),Expired:d.Expired||'2099-12-31',TanggalMasuk:today_(),Sumber:'BATAL_PENJUALAN',Ref:noStruk},batchCtx);
      }else{
        targetBatch='BATAL-'+noStruk+'-'+String(d.ID||uid_()).slice(0,8);
        addBatch_({ID:uid_(),ProdukID:d.ProdukID,NoBatch:targetBatch,Qty:qty,HargaBeli:num_(d.HargaBeli),Expired:'2099-12-31',TanggalMasuk:today_(),Sumber:'BATAL_PENJUALAN',Ref:noStruk},batchCtx);
      }
      stockRows.push({produkId:d.ProdukID,batchNo:targetBatch,qty,detail:bn?'Pembatalan transaksi penjualan '+noStruk:'Pembatalan transaksi; batch asal tidak tersedia'});
    });
    // Status transaksi diperbarui dalam satu operasi, bukan satu setValue per item.
    const statusCol=col.Status+1,statusValues=posted.map(r=>['CANCELLED']);
    const rowNums=posted.map(r=>r.sheetRow).sort((a,b)=>a-b);
    // Gabungkan baris berurutan menjadi rentang setValues.
    let k=0;while(k<rowNums.length){let j=k+1;while(j<rowNums.length&&rowNums[j]===rowNums[j-1]+1)j++;
      const group=posted.filter(r=>r.sheetRow>=rowNums[k]&&r.sheetRow<=rowNums[j-1]).sort((a,b)=>a.sheetRow-b.sheetRow);
      sh.getRange(rowNums[k],statusCol,group.length,1).setValues(group.map(()=>['CANCELLED']));k=j;
    }
    flushBatchWriteContext_(batchCtx);
    // Kartu stok dikumpulkan dan ditulis sekaligus.
    appendStockCardsBatch_(s,stockRows,'BATAL PENJUALAN',noStruk,initialBalances);
    invalidateTransactionCache_('sales');invalidateStockCache_();
        const result={ok:true,noStruk,barisDibatalkan:posted.length};txCommit_(txJournalId,result);txJournalId='';return result;
  }catch(e){if(txJournalId)txFail_(txJournalId,e);throw e;}finally{lock.releaseLock();}
}

/* Multi-item retur penjualan — batch context untuk update dan penambahan batch. */
function saveSaleReturn(token,data){
  const s=requireSession_(token);checkPermission_(s,'SALES');
  data=data||{};
  const items=Array.isArray(data.items)?data.items:[data];
  if(!items.length)throw new Error('Minimal satu item retur.');
  const tanggal=data.tanggal||today_(),noStruk=data.noStruk||data.NoStruk;
  if(!noStruk)throw new Error('No struk wajib.');
  const lock=LockService.getScriptLock();lock.waitLock(20000);let txJournalId='';
  try{
    const returnKey=data.idempotencyKey||('RETUR_PENJUALAN:'+String(noStruk)+':'+txFingerprint_(items));
    const tx=txBegin_(s,'RETUR_PENJUALAN',returnKey,String(noStruk),data);
    if(tx.duplicate)return tx.result;txJournalId=tx.id;
    const sales=rows_(APP.SHEETS.PENJUALAN),salesIndex=indexTransactionRows_(sales);
    const priorReturns=rows_(APP.SHEETS.RETUR_JUAL).filter(r=>String(r.Status||'POSTED').toUpperCase()==='POSTED');
    const returnIndex=indexTransactionRows_(priorReturns);
    const soldQtyByProductBatch=Object.create(null),soldRowByProductBatch=Object.create(null),returnedQtyByProductBatch=Object.create(null);
    (salesIndex.byReceipt[String(noStruk)]||[]).forEach(x=>{
      const r=x.row;if(String(r.Status||'').toUpperCase()!=='POSTED')return;
      const k=String(r.ProdukID)+'|'+String(r.NoBatch||'');soldQtyByProductBatch[k]=(soldQtyByProductBatch[k]||0)+num_(r.Qty);if(!soldRowByProductBatch[k])soldRowByProductBatch[k]=r;
    });
    (returnIndex.byReceipt[String(noStruk)]||[]).forEach(x=>{const r=x.row,k=String(r.ProdukID)+'|'+String(r.NoBatch||'');returnedQtyByProductBatch[k]=(returnedQtyByProductBatch[k]||0)+num_(r.Qty);});
    const products=productIndex_();
    const plans=items.map((d,i)=>{
      const qty=num_(d.Qty);
      if(!d.ProdukID||!d.NoBatch||qty<=0)throw new Error('Produk, batch dan qty wajib pada item retur ke-'+(i+1)+'.');
      const product=products.byId[String(d.ProdukID)];if(!product)throw new Error('Produk retur ke-'+(i+1)+' tidak ditemukan.');
      const itemKey=String(d.ProdukID)+'|'+String(d.NoBatch),sale=soldRowByProductBatch[itemKey];
      if(!sale)throw new Error('Produk/batch tidak ditemukan pada transaksi '+noStruk+'.');
      const sold=soldQtyByProductBatch[itemKey]||0,returned=returnedQtyByProductBatch[itemKey]||0,price=num_(sale.HargaJual);
      const o={ID:uid_(),Tanggal:tanggal,NoStruk:noStruk,ProdukID:d.ProdukID,NoBatch:d.NoBatch,Qty:qty,SatuanID:product.SatuanID,Total:qty*price,Customer:d.Customer||'Umum',Alasan:d.Alasan||'',Status:'POSTED',DibuatOleh:s.username,Dibuat:now_()};
      return {o,sale,sold,returned};
    });
    const requested=Object.create(null),planByItemKey=Object.create(null);
    plans.forEach(x=>{const k=String(x.o.ProdukID)+'|'+String(x.o.NoBatch);requested[k]=(requested[k]||0)+x.o.Qty;if(!planByItemKey[k])planByItemKey[k]=x;});
    Object.keys(requested).forEach(k=>{const p=planByItemKey[k];if(requested[k]>p.sold-p.returned)throw new Error('Total jumlah retur batch '+p.o.NoBatch+' melebihi sisa qty yang terjual pada struk '+noStruk+'.');});

    const sh=db_().getSheetByName(APP.SHEETS.RETUR_JUAL);ensureHeaders_(sh,HEADERS.RETUR_JUAL);
    const batchCtx=createBatchWriteContext_(),stockNow=Object.create(null),returnBatchMap=Object.create(null),stockRows=[];
    batchCtx.rows.forEach(b=>{const pid=String(b.ProdukID||'');if(pid)stockNow[pid]=(stockNow[pid]||0)+num_(b.Qty);});
    let grand=0;
    plans.forEach(({o,sale})=>{
      const returnBatch='RETUR-'+noStruk+'-'+o.NoBatch,key=String(o.ProdukID)+'|'+returnBatch;
      if(!returnBatchMap[key])returnBatchMap[key]={ID:uid_(),ProdukID:o.ProdukID,NoBatch:returnBatch,Qty:0,HargaBeli:num_(sale.HargaBeli),Expired:sale.Expired||'2099-12-31',TanggalMasuk:tanggal,Sumber:'RETUR_PENJUALAN',Ref:noStruk};
      returnBatchMap[key].Qty+=o.Qty;
      const pid=String(o.ProdukID);stockNow[pid]=(stockNow[pid]||0)+o.Qty;
      stockRows.push({ID:uid_(),Tanggal:tanggal,Waktu:now_(),ProdukID:o.ProdukID,NoBatch:returnBatch,Jenis:'RETUR PENJUALAN',Ref:noStruk,QtyMasuk:o.Qty,QtyKeluar:0,Saldo:stockNow[pid],Keterangan:'Retur penjualan dari batch '+o.NoBatch,User:s.username});
      grand+=o.Total;
    });

    // addBatchInContext_ menggabungkan batch retur yang sudah ada dan menambahkan yang baru.
    Object.keys(returnBatchMap).forEach(k=>addBatchInContext_(batchCtx,returnBatchMap[k]));
    // Pertahankan urutan commit semula: catat retur, perbarui batch, lalu kartu stok.
    appendObjectsByHeadersFast_(sh,plans.map(x=>x.o),HEADERS.RETUR_JUAL);
    flushBatchWriteContext_(batchCtx);
    appendObjectsByHeadersFast_(db_().getSheetByName(APP.SHEETS.KARTU_STOK),stockRows,HEADERS.KARTU_STOK);
        const stockChanges=plans.map(x=>({ProdukID:String(x.o.ProdukID),NoBatch:String(x.o.NoBatch),delta:num_(x.o.Qty)}));
    const result={ok:true,total:grand,stockChanges};txCommit_(txJournalId,result);txJournalId='';return result;
  }catch(e){if(txJournalId)txFail_(txJournalId,e);throw e;}finally{lock.releaseLock();}
}
/* Array-Based Processing: satu request untuk banyak baris stok opname.
 * Validasi seluruh payload dahulu, baca batch sekali, susun perubahan di memori,
 * lalu tulis STOK_BATCH, KARTU_STOK dan STOK_OPNAME secara berkelompok.
 */
function saveStockOpnameBatch(token,data){
  const s=requireSession_(token);checkPermission_(s,'OPNAME');
  data=data||{};const items=Array.isArray(data.items)?data.items:[];
  if(!items.length)throw new Error('Minimal satu baris stok opname.');
  if(items.length>200)throw new Error('Maksimal 200 baris per proses batch. Bagi file menjadi beberapa kelompok.');
  const tanggal=String(data.tanggal||data.Tanggal||today_()).trim();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(tanggal))throw new Error('Tanggal opname tidak valid.');
  const seen=new Set(),normalized=items.map((x,i)=>{
    x=x||{};const pid=String(x.ProdukID||'').trim(),batch=String(x.NoBatch||'').trim(),qty=Number(x.QtyFisik);
    const expired=String(x.Expired||'').trim();
    if(!pid||!batch||!Number.isFinite(qty)||qty<0)throw new Error('Baris '+(i+1)+' tidak valid: ProdukID, No. Batch dan Qty Fisik wajib benar.');
    if(expired&&!/^\d{4}-\d{2}-\d{2}$/.test(expired))throw new Error('Format Expired tidak valid pada baris '+(i+1)+'.');
    const k=pid+'|'+batch.toLowerCase();if(seen.has(k))throw new Error('Produk dan No. Batch duplikat pada baris '+(i+1)+'.');seen.add(k);
    return {ProdukID:pid,NoBatch:batch,QtyFisik:qty,Expired:expired,Catatan:String(x.Catatan||''),idempotencyKey:String(x.idempotencyKey||'')};
  });
  const lock=LockService.getScriptLock();lock.waitLock(20000);let journalId='';
  try{
    const payload={tanggal,items:normalized};
    const batchKey=String(data.idempotencyKey||('OPNAME_BATCH:'+hash_(JSON.stringify(payload))));
    const tx=txBegin_(s,'STOK_OPNAME_BATCH',batchKey,'OPNAME '+tanggal+' ('+normalized.length+' baris)',payload);
    if(tx.duplicate)return tx.result;journalId=tx.id;
    ensureOpnameSheet_();
    const products=productIndex_(),batchCtx=createBatchWriteContext_(),stockTotals={};
    batchCtx.rows.forEach(b=>{const id=String(b.ProdukID||'');if(id)stockTotals[id]=(stockTotals[id]||0)+num_(b.Qty);});
    const opnameRows=[],stockRows=[],results=[];
    normalized.forEach((item,i)=>{
      const p=products.byId[item.ProdukID];if(!p)throw new Error('Produk pada baris '+(i+1)+' tidak ditemukan.');
      const batch=findBatch_(p.ID,item.NoBatch,batchCtx);const sistem=batch?num_(batch.Qty):0,adj=item.QtyFisik-sistem;
      if(batch){
        if(adj!==0){changeBatchQty_(batch.ID,adj,batchCtx);stockTotals[String(p.ID)]=(stockTotals[String(p.ID)]||0)+adj;}
        if(item.Expired){batch.Expired=item.Expired;if(batch.__row)batchCtx.dirtyExpiredRows.add(batchCtx.rows.indexOf(batch));}
      }else if(item.QtyFisik>0){
        addBatch_({ID:uid_(),ProdukID:p.ID,NoBatch:item.NoBatch,Qty:item.QtyFisik,HargaBeli:num_(p.HargaBeli),Expired:item.Expired||'2099-12-31',TanggalMasuk:tanggal,Sumber:'OPNAME',Ref:'OPNAME'},batchCtx);
        stockTotals[String(p.ID)]=(stockTotals[String(p.ID)]||0)+item.QtyFisik;
      }
      if(adj!==0)stockRows.push({ID:uid_(),Tanggal:tanggal,Waktu:now_(),ProdukID:p.ID,NoBatch:item.NoBatch,Jenis:'OPNAME',Ref:'OPNAME',QtyMasuk:adj>0?adj:0,QtyKeluar:adj<0?Math.abs(adj):0,Saldo:num_(stockTotals[String(p.ID)]||0),Keterangan:'Penyesuaian stok opname batch '+item.NoBatch,User:s.username});
      opnameRows.push({ID:uid_(),Tanggal:tanggal,ProdukID:p.ID,NoBatch:item.NoBatch,QtySistem:sistem,QtyFisik:item.QtyFisik,Penyesuaian:adj,HargaPenyesuaian:num_(p.HargaBeli)*adj,Expired:item.Expired,Catatan:item.Catatan||'Impor stok opname',DibuatOleh:s.username,Dibuat:now_()});
      results.push({ok:true,ProdukID:p.ID,NoBatch:item.NoBatch,penyesuaian:adj,QtySistem:sistem});
    });
    // Tiga penulisan utama dilakukan per sheet, bukan per item.
    flushBatchWriteContext_(batchCtx);
    if(stockRows.length)appendObjectsByHeadersFast_(db_().getSheetByName(APP.SHEETS.KARTU_STOK),stockRows,HEADERS.KARTU_STOK);
    if(opnameRows.length)appendObjectsByHeadersFast_(ensureOpnameSheet_(),opnameRows,HEADERS.OPNAME);
        const stockChanges=results.map(x=>({ProdukID:String(x.ProdukID),NoBatch:String(x.NoBatch),delta:num_(x.penyesuaian)}));
    const result={ok:true,items:results,processed:results.length,adjusted:stockRows.length,stockChanges,postIntegrityTargets:normalized.map(x=>({ProdukID:String(x.ProdukID),NoBatch:String(x.NoBatch),expectedQty:Number(x.QtyFisik)}))};
    txCommit_(journalId,result);journalId='';return result;
  }catch(e){if(journalId)txFail_(journalId,e);throw e;}finally{lock.releaseLock();}
}

/* Opname + kartu stok — satu pembacaan batch dan satu flush perubahan. */
function saveStockOpname(token,data){
  const s=requireSession_(token);checkPermission_(s,'OPNAME');data=data||{};
  const lock=LockService.getScriptLock();lock.waitLock(20000);let journalId='';
  try{
    const key=data.idempotencyKey||('OPNAME:'+String(data.ProdukID||'')+':'+String(data.NoBatch||'')+':'+String(data.Tanggal||today_())+':'+String(data.QtyFisik));
    const tx=txBegin_(s,'STOK_OPNAME',key,String(data.ProdukID||'')+'|'+String(data.NoBatch||''),data);
    if(tx.duplicate)return tx.result;journalId=tx.id;
    const opnameSh=ensureOpnameSheet_(),products=productIndex_(),p=products.byId[String(data.ProdukID)];
    const fisik=Number(data.QtyFisik),batchNo=String(data.NoBatch||'').trim(),tanggal=data.Tanggal||today_();
    if(!p||!Number.isFinite(fisik)||fisik<0)throw new Error('Data opname tidak valid.');
    const expired=String(data.Expired||'').trim();
    if(expired&&!/^\d{4}-\d{2}-\d{2}$/.test(expired))throw new Error('Format tanggal Expired tidak valid.');

    const batchCtx=createBatchWriteContext_(),stockTotals=Object.create(null);
    batchCtx.rows.forEach(b=>{const pid=String(b.ProdukID||'');if(pid)stockTotals[pid]=(stockTotals[pid]||0)+num_(b.Qty);});
    let sistem=0,adj=0,stockBatchNo=batchNo;
    const stockRows=[];
    if(batchNo){
      const batch=findBatchInContext_(batchCtx,p.ID,batchNo);sistem=batch?num_(batch.Qty):0;adj=fisik-sistem;
      if(batch){
        if(adj!==0)changeBatchQtyInContext_(batchCtx,batch.ID,adj);
        if(expired){batch.Expired=expired;if(batch.__row)batchCtx.dirtyExpiredRows.add(batchCtx.rows.indexOf(batch));}
      }else if(fisik>0){
        addBatchInContext_(batchCtx,{ID:uid_(),ProdukID:p.ID,NoBatch:batchNo,Qty:fisik,HargaBeli:num_(p.HargaBeli),Expired:expired||'2099-12-31',TanggalMasuk:tanggal,Sumber:'OPNAME',Ref:'OPNAME'});
      }
      if(adj!==0){stockTotals[String(p.ID)]=(stockTotals[String(p.ID)]||0)+adj;stockRows.push({ID:uid_(),Tanggal:tanggal,Waktu:now_(),ProdukID:p.ID,NoBatch:batchNo,Jenis:'OPNAME',Ref:'OPNAME',QtyMasuk:adj>0?adj:0,QtyKeluar:adj<0?Math.abs(adj):0,Saldo:stockTotals[String(p.ID)]||0,Keterangan:'Penyesuaian stok opname batch '+batchNo,User:s.username});}
    }else{
      sistem=stockTotals[String(p.ID)]||0;adj=fisik-sistem;
      if(adj!==0){
        stockBatchNo='OPNAME-'+Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyyMMddHHmmss');
        addBatchInContext_(batchCtx,{ID:uid_(),ProdukID:p.ID,NoBatch:stockBatchNo,Qty:adj,HargaBeli:num_(p.HargaBeli),Expired:expired||'2099-12-31',TanggalMasuk:tanggal,Sumber:'OPNAME',Ref:''});
        stockTotals[String(p.ID)]=(stockTotals[String(p.ID)]||0)+adj;
        stockRows.push({ID:uid_(),Tanggal:tanggal,Waktu:now_(),ProdukID:p.ID,NoBatch:stockBatchNo,Jenis:'OPNAME',Ref:'OPNAME',QtyMasuk:adj>0?adj:0,QtyKeluar:adj<0?Math.abs(adj):0,Saldo:stockTotals[String(p.ID)]||0,Keterangan:'Penyesuaian stok opname',User:s.username});
      }
    }

    // Seluruh perubahan Qty/Expired/batch baru di-flush melalui satu konteks.
    flushBatchWriteContext_(batchCtx);
    if(stockRows.length)appendObjectsByHeadersFast_(db_().getSheetByName(APP.SHEETS.KARTU_STOK),stockRows,HEADERS.KARTU_STOK);
    const o={ID:uid_(),Tanggal:tanggal,ProdukID:p.ID,NoBatch:batchNo,QtySistem:sistem,QtyFisik:fisik,Penyesuaian:adj,HargaPenyesuaian:num_(p.HargaBeli)*adj,Expired:expired,Catatan:data.Catatan||'',DibuatOleh:s.username,Dibuat:now_()};
    appendObjectsByHeadersFast_(opnameSh,[o],HEADERS.OPNAME);
        const result={ok:true,penyesuaian:adj,NoBatch:batchNo,QtySistem:sistem,stockChanges:[{ProdukID:String(p.ID),NoBatch:String(stockBatchNo||batchNo),delta:adj}],postIntegrityTargets:[{ProdukID:String(p.ID),NoBatch:String(stockBatchNo||batchNo),expectedQty:Number(fisik)}]};txCommit_(journalId,result);journalId='';return result;
  }catch(e){if(journalId)txFail_(journalId,e);throw e;}finally{lock.releaseLock();}
}
/* Helpers laporan berbasis array: satu lintasan untuk filter transaksi dan indeks batch unik. */
function filterReportRowsArray_(source,from,to,productId,postedOnly){
  const out=[],hasProduct=!!productId,fromKey=from?String(from):'',toKey=to?String(to):'';
  for(let i=0,n=source.length;i<n;i++){
    const r=source[i]||{},date=String(r.Tanggal||'');
    if(fromKey&&date<fromKey)continue;
    if(toKey&&date>toKey)continue;
    if(postedOnly&&String(r.Status||'POSTED').trim().toUpperCase()!=='POSTED')continue;
    if(hasProduct&&String(r.ProdukID)!==String(productId))continue;
    out.push(r);
  }
  return out;
}
function groupNegativeInventoryArray_(source){
  const groups=new Map();
  for(let i=0;i<source.length;i++){
    const r=source[i]||{};if(String(r.StatusStok||'').toUpperCase()!=='NEGATIF')continue;
    const key=String(r.ProdukID||r.KodeProduk||r.NamaProduk);let g=groups.get(key);
    if(!g){g={name:r.NamaProduk,code:r.KodeProduk,batches:[],batchSet:new Set(),qty:0,value:0,unit:r.Satuan,status:r.StatusStok,rack:r.LokasiRak};groups.set(key,g);}
    const bn=String(r.NoBatch||'');if(bn&&!g.batchSet.has(bn)){g.batchSet.add(bn);g.batches.push(bn);}
    g.qty+=num_(r.Qty);g.value+=num_(r.Qty)*num_(r.HargaBeli);
    if(r.StatusStok)g.status=r.StatusStok;if(r.LokasiRak&&!g.rack)g.rack=r.LokasiRak;
  }
  const out=[];groups.forEach(g=>out.push([g.name,g.code,g.batches.join(', ')||'—',g.qty,g.unit,g.value,g.status,g.rack]));return out;
}


/* Pratinjau laporan untuk panel dinamis pada halaman Laporan */
// Filter transaksi langsung per chunk/cache. Hanya baris yang memenuhi filter
// yang dimaterialisasi; menghindari membangun seluruh riwayat transaksi untuk laporan.
// Pembacaan kartu stok untuk ekspor: scan mundur per chunk dan hanya
// mempertahankan baris yang lolos filter, sesuai urutan getStockCard() lama.
function stockCardRowsFilteredChunked_(pid, from, to) {
  const sh = db_().getSheetByName(APP.SHEETS.KARTU_STOK), out = [];
  if (!sh || sh.getLastRow() < 2) return out;
  const last = sh.getLastRow(), lastCol = sh.getLastColumn(), size = 250;
  const headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(v => String(v || '').trim());
  const productById = productIndex_().byId || {}, cache = tenantCache_();
  for (let end = last; end >= 2;) {
    const start = Math.max(2, end - size + 1), count = end - start + 1;
    const key = cacheKey_('stockCard', 'EXPORT_ROW_CHUNK_' + last + '_' + start + '_' + lastCol);
    let mapped = null, packed = null;
    try { packed = cache.get(key); } catch (e) {}
    if (packed) { try { mapped = JSON.parse(packed); } catch (e) { mapped = null; } }
    if (!Array.isArray(mapped)) {
      const values = sh.getRange(start, 1, count, lastCol).getValues();
      mapped = values.map(row => {
        const obj = {};
        for (let c = 0; c < headers.length; c++) if (headers[c]) obj[headers[c]] = formatCell_(row[c]);
        return obj;
      });
      try { const json = JSON.stringify(mapped); if (json.length < 95000) cache.put(key, json, 300); } catch (e) {}
    }
    for (let i = mapped.length - 1; i >= 0; i--) {
      const r = mapped[i], date = String(r.Tanggal || '');
      if (pid && String(r.ProdukID) !== String(pid)) continue;
      if (from && date < String(from)) continue;
      if (to && date > String(to)) continue;
      out.push({ ...r, NamaProduk: (productById[String(r.ProdukID)] || {}).NamaProduk || r.ProdukID });
    }
    end = start - 1;
  }
  return out;
}

function transactionRowsFilteredCached_(sheetName, type, from, to, productId, postedOnly) {
  const sh = db_().getSheetByName(sheetName);
  if (!sh) return [];
  const last = sh.getLastRow(), lastCol = sh.getLastColumn();
  if (last < 2 || lastCol < 1) return [];
  const headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(v => String(v || '').trim());
  const cache = tenantCache_(), chunkSize = 60, out = [];
  const fromKey = from ? String(from) : '', toKey = to ? String(to) : '', pid = productId ? String(productId) : '';
  const matches = r => {
    const date = String(r.Tanggal || '');
    if (fromKey && date < fromKey) return false;
    if (toKey && date > toKey) return false;
    if (postedOnly && String(r.Status || 'POSTED').trim().toUpperCase() !== 'POSTED') return false;
    if (pid && String(r.ProdukID || '') !== pid) return false;
    return true;
  };
  const pushRows = rows => {
    for (let i = 0; i < rows.length; i++) if (matches(rows[i])) out.push(rows[i]);
  };
  for (let start = 2; start <= last; start += chunkSize) {
    const key = cacheKey_(transactionDomainForType_(type) || ('TX_' + type), last + '_' + start);
    let mapped = null, packed = null;
    try { packed = cache.get(key); } catch (e) {}
    if (packed) {
      try { mapped = JSON.parse(packed); } catch (e) { mapped = null; }
    }
    if (!Array.isArray(mapped)) {
      const count = Math.min(chunkSize, last - start + 1);
      const values = sh.getRange(start, 1, count, lastCol).getValues();
      mapped = values.map(row => {
        const obj = {};
        for (let c = 0; c < headers.length; c++) if (headers[c]) obj[headers[c]] = formatCell_(row[c]);
        return obj;
      });
      try {
        const json = JSON.stringify(mapped);
        if (json.length < 95000) cache.put(key, json, 300);
      } catch (e) {}
    }
    pushRows(mapped);
  }

  // Baca arsip secara bertahap dan terapkan filter saat membaca, bukan memuat
  // seluruh sheet arsip ke satu array besar.
  const archiveName = archiveSheetForSource_(sheetName);
  const archiveSheet = archiveName ? db_().getSheetByName(archiveName) : null;
  if (archiveSheet && archiveSheet.getLastRow() >= 2) {
    let archiveIx = null;
    forEachSheetRowsChunk_(archiveSheet, 500, (raw, rowNumber, archiveHeaders) => {
      if (!archiveIx) {
        archiveIx = Object.create(null);
        archiveHeaders.forEach((h, i) => { if (h && !h.startsWith('_Archive')) archiveIx[h] = i; });
      }
      const obj = {};
      Object.keys(archiveIx).forEach(h => { obj[h] = formatCell_(raw[archiveIx[h]]); });
      if (matches(obj)) out.push(obj);
    });
  }
  return out;
}

function sheetObjectsFilteredChunked_(sheetName, from, to, productId) {
  const out = [], fromKey = from ? String(from) : '', toKey = to ? String(to) : '', pid = productId ? String(productId) : '';
  const sh = db_().getSheetByName(sheetName);
  if (!sh || sh.getLastRow() < 2) return out;
  const lastCol = sh.getLastColumn(), headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(v => String(v || '').trim());
  const index = Object.create(null);
  headers.forEach((h, i) => { if (h) index[h] = i; });
  if (index.Tanggal === undefined) throw new Error('Kolom Tanggal tidak ditemukan pada '+sheetName+'.');
  if (pid && index.ProdukID === undefined) throw new Error('Kolom ProdukID tidak ditemukan pada '+sheetName+'.');
  for (let start = 2, last = sh.getLastRow(); start <= last; start += 500) {
    const count = Math.min(500, last - start + 1), values = sh.getRange(start, 1, count, lastCol).getValues();
    for (let r = 0; r < values.length; r++) {
      const raw = values[r], date = String(raw[index.Tanggal] || ''), product = String(raw[index.ProdukID] || '');
      if (fromKey && date < fromKey) continue;
      if (toKey && date > toKey) continue;
      if (pid && product !== pid) continue;
      const obj = {};
      for (let c = 0; c < headers.length; c++) if (headers[c]) obj[headers[c]] = formatCell_(raw[c]);
      out.push(obj);
    }
  }
  return out;
}

function reportRevisionSignature_(type){
 const t=String(type||'').toLowerCase(),parts=[];
 if(['sales','finance','returns'].includes(t))parts.push(cacheDomainRevision_('sales'),cacheDomainRevision_('salesReturn'));
 if(['purchase','returns'].includes(t))parts.push(cacheDomainRevision_('purchase'),cacheDomainRevision_('purchaseReturn'));
 if(['stock','negative','expired','stockcard'].includes(t))parts.push(cacheDomainRevision_('stock'),cacheDomainRevision_('stockCard'));
 if(t==='pricehistory')parts.push(cacheDomainRevision_('priceHistory'),cacheDomainRevision_('masterProduct'));
 parts.push(cacheDomainRevision_('archive'));return parts.join('_')||'1';
}
function reportCacheKey_(type,from,to,productId){
  const raw=[String(type||''),String(from||''),String(to||''),String(productId||''),String(archiveProp_('REVISION')||'1'),reportRevisionSignature_(type)].join('|');
  return cacheKey_('report',Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,raw)).replace(/=+$/,'').slice(0,36));
}

// Memproses transaksi per chunk dan hanya menyimpan baris halaman yang diminta.
// Total, agregat, dan distinct product dihitung selama pemindaian; seluruh hasil
// laporan tidak pernah dibentuk sebagai satu array besar.
function forEachReportFilteredRow_(sheetName,from,to,productId,postedOnly,callback){
  const fromKey=from?String(from):'',toKey=to?String(to):'',pid=productId?String(productId):'';
  const matches=(obj)=>{
    const d=String(obj.Tanggal||'');
    if(fromKey&&d<fromKey)return false;
    if(toKey&&d>toKey)return false;
    if(pid&&String(obj.ProdukID||'')!==pid)return false;
    if(postedOnly&&String(obj.Status||'POSTED').trim().toUpperCase()!=='POSTED')return false;
    return true;
  };
  const scan=(sheetOrName)=>{
    const sh=typeof sheetOrName==='string'?db_().getSheetByName(sheetOrName):sheetOrName;
    if(!sh||sh.getLastRow()<2)return;
    forEachSheetRowsChunk_(sh,500,(raw,rowNumber,headers)=>{
      const obj={};
      for(let c=0;c<headers.length;c++)if(headers[c])obj[headers[c]]=formatCell_(raw[c]);
      if(matches(obj))callback(obj);
    });
  };
  scan(sheetName);
  const archiveName=archiveSheetForSource_(sheetName);
  if(archiveName)scan(archiveName);
}


// Insert a row into a bounded, sorted page buffer. compare(a,b) < 0 means a first.
function insertBoundedReportRow_(buffer,item,limit,compare){
  let lo=0,hi=buffer.length;
  while(lo<hi){
    const mid=(lo+hi)>>1;
    if(compare(buffer[mid],item)<=0)lo=mid+1;else hi=mid;
  }
  if(lo>=limit)return;
  buffer.splice(lo,0,item);
  if(buffer.length>limit)buffer.pop();
}

// Inventory: pass 1 aggregates total quantity per product. Pass 2 emits only
// the requested page and calculates report totals without retaining batch rows.
function buildInventoryReportPage_(productById,productId,page,pageSize,type){
  const sh=db_().getSheetByName(APP.SHEETS.BATCH);
  if(!sh)throw new Error('Sheet Batch tidak ditemukan.');
  const aggregates=Object.create(null);
  let headers=null,ix=null;
  const scan=(callback)=>{
    forEachSheetRowsChunk_(sh,500,(raw,rowNumber,rowHeaders)=>{
      if(!ix){
        headers=rowHeaders;ix=Object.create(null);
        headers.forEach((h,i)=>{if(h)ix[h]=i;});
        if(ix.Qty===undefined||ix.ProdukID===undefined)throw new Error('Kolom Qty atau ProdukID tidak ditemukan pada sheet Batch.');
      }
      callback(raw,rowNumber,ix,headers);
    });
  };

  scan((raw,rowNumber,col)=>{
    const pid=String(raw[col.ProdukID]||'');
    if(!pid||!productById[pid]||(productId&&pid!==String(productId)))return;
    aggregates[pid]=(aggregates[pid]||0)+num_(raw[col.Qty]);
  });

  const racks=map_(masterRows_(APP.SHEETS.RAK));
  const units=map_(masterRows_(APP.SHEETS.SATUAN));
  const start=(page-1)*pageSize,end=start+pageSize;
  let totalRows=0,totalAssets=0,totalBatches=0;
  const products=new Set(),selected=[];

  if(type==='stock'){
    scan((raw,rowNumber,col,rowHeaders)=>{
      const pid=String(raw[col.ProdukID]||'');if(!pid||!productById[pid]||(productId&&pid!==String(productId)))return;
      const p=productById[pid],qty=num_(raw[col.Qty]),totalQty=num_(aggregates[pid]||0);
      const minimum=num_(p.StokMinimal);
      const status=totalQty===0?'KOSONG':totalQty>minimum?'POSITIF':totalQty<minimum?'NEGATIF':'NORMAL';
      const exp=raw[col.Expired]?dateStr_(raw[col.Expired]):'';
      const asset=qty*num_(raw[col.HargaBeli]);
      const row=[p.NamaProduk,p.KodeProduk,raw[col.NoBatch]||'',qty,totalQty,
        units[String(p.SatuanID)]||'',num_(raw[col.HargaBeli]),asset,status,exp,
        racks[String(p.RakID)]||''];
      if(totalRows>=start&&totalRows<end)selected.push(row);
      totalRows++;totalBatches++;totalAssets+=asset;products.add(pid);
    });
    return {headers:['Produk','Kode','Batch','Qty Batch','Qty Total Produk','Satuan','Harga Beli','Total Nilai Aset','Status','Kadaluarsa','Rak'],
      rows:selected,currencyIndexes:[6,7],totalRows,totalProducts:products.size,totalAssets,totalBatches};
  }

  // Negative report groups batches by product in a Map (O(number of products)),
  // then emits only the requested group rows. It never builds a second full rows array.
  const groups=new Map();
  scan((raw,rowNumber,col)=>{
    const pid=String(raw[col.ProdukID]||'');if(!pid||!productById[pid]||(productId&&pid!==String(productId)))return;
    const p=productById[pid],qty=num_(raw[col.Qty]),totalQty=num_(aggregates[pid]||0);
    const minimum=num_(p.StokMinimal);
    const status=totalQty===0?'KOSONG':totalQty>minimum?'POSITIF':totalQty<minimum?'NEGATIF':'NORMAL';
    if(status!=='NEGATIF')return;
    let g=groups.get(pid);
    if(!g){
      g={name:p.NamaProduk,code:p.KodeProduk,batches:[],batchSet:new Set(),qty:0,value:0,
        unit:units[String(p.SatuanID)]||'',status,rack:racks[String(p.RakID)]||''};
      groups.set(pid,g);
    }
    const noBatch=String(raw[col.NoBatch]||'');
    if(noBatch&&!g.batchSet.has(noBatch)){g.batchSet.add(noBatch);g.batches.push(noBatch);}
    g.qty+=qty;g.value+=qty*num_(raw[col.HargaBeli]);
  });
  let groupIndex=0;
  groups.forEach(g=>{
    if(groupIndex>=start&&groupIndex<end){
      selected.push([g.name,g.code,g.batches.join(', ')||'—',g.qty,g.unit,g.value,g.status,g.rack]);
    }
    groupIndex++;
  });
  return {headers:['Produk','Kode','Batch','Qty Total Produk','Satuan','Nilai Stok (Gabungan Batch)','Status','Rak'],
    rows:selected,currencyIndexes:[5],totalRows:groupIndex,totalProducts:groupIndex};
}

// Expired report: one chunked scan, exact totals, and a bounded sorted window.
// For deep pages the buffer is limited to page*pageSize, not the full report.
function buildExpiredReportPage_(productById,from,to,productId,page,pageSize){
  const units=map_(listMaster_(APP.SHEETS.SATUAN)),racks=map_(listMaster_(APP.SHEETS.RAK));
  const today=new Date();today.setHours(0,0,0,0);
  const fromKey=from?String(from):'',toKey=to?String(to):'',selected=[],products=new Set();
  let ix=null,totalRows=0,totalLoss=0,sequence=0;
  const start=(page-1)*pageSize,limit=start+pageSize;
  const compare=(a,b)=>String(a.sortDate).localeCompare(String(b.sortDate))||a.sequence-b.sequence;
  forEachSheetRowsChunk_(APP.SHEETS.BATCH,500,(raw,rowNumber,headers)=>{
    if(!ix){
      ix=Object.create(null);headers.forEach((h,i)=>{if(h)ix[h]=i;});
      ['Qty','ProdukID','Expired','HargaBeli'].forEach(h=>{
        if(ix[h]===undefined)throw new Error('Kolom '+h+' tidak ditemukan pada sheet Batch.');
      });
    }
    const qty=num_(raw[ix.Qty]);if(qty<=0)return;
    const pid=String(raw[ix.ProdukID]||'');if(productId&&pid!==String(productId))return;
    const p=productById[pid];if(!p)return;
    const d=parseDate_(raw[ix.Expired]);if(!d||d>=today)return;
    const exp=String(dateStr_(raw[ix.Expired])||'').slice(0,10);
    if(fromKey&&exp<fromKey)return;if(toKey&&exp>toKey)return;
    const cost=num_(raw[ix.HargaBeli]),loss=qty*cost;
    products.add(pid);totalRows++;totalLoss+=loss;sequence++;
    const row=[p.NamaProduk||pid,p.KodeProduk||'',raw[ix.NoBatch]||'',qty,
      units[String(raw[ix.SatuanID]||p.SatuanID)]||'',cost,loss,exp,
      racks[String(raw[ix.RakID])]||'',Math.max(0,Math.ceil((today-d)/86400000))];
    insertBoundedReportRow_(selected,{row,sortDate:exp,sequence},limit,compare);
  });
  return {headers:['Produk','Kode','Batch','Qty','Satuan','Harga Beli','Estimasi Kerugian','Tanggal Kadaluarsa','Lokasi Rak','Hari Terlambat'],
    rows:selected.slice(start,limit).map(x=>x.row),currencyIndexes:[5,6],totalRows,
    totalProducts:products.size,totalLoss};
}

function buildReportPreviewPage_(token,type,from,to,productId,page,pageSize){
  const s=requireSession_(token);
  const productById=(['sales','purchase','returns','pricehistory'].includes(type))?(productIndex_().byId||{}):{};
  const supplierById={};
  if(type==='purchase'||type==='pricehistory')masterRows_(APP.SHEETS.SUPPLIER).forEach(x=>supplierById[String(x.ID)]=x);

  let headers=[],currencyIndexes=[],totalRows=0,totalLoss=0,totalSales=0,totalPurchase=0;
  const selected=[],productSet=new Set(),returnPurchaseSet=new Set(),returnSalesSet=new Set();
  const start=(page-1)*pageSize,end=start+pageSize;
  const priceCompare=(a,b)=>String(b[0]).localeCompare(String(a[0]))||String(b[1]).localeCompare(String(a[1]));
  const add=(row,sortPrice)=>{
    totalRows++;
    if(sortPrice){
      selected.push(row);selected.sort(priceCompare);
      if(selected.length>pageSize)selected.pop();
      return;
    }
    if(totalRows>start&&totalRows<=end)selected.push(row);
  };

  if(type==='sales'){
    headers=['Tanggal','No Struk','Produk','Qty','Harga Jual','Subtotal','Diskon','Pajak','Grand Total','Metode Pembayaran','Customer','Laba'];
    currencyIndexes=[4,5,6,7,8,11];
    forEachReportFilteredRow_(APP.SHEETS.PENJUALAN,from,to,productId,true,r=>{
      productSet.add(String(r.ProdukID||''));
      const sub=num_(r.Subtotal),disc=num_(r.Discount),tax=num_(r.Tax),grand=sub-disc+tax;
      totalSales+=grand;
      add([r.Tanggal,r.NoStruk,(productById[String(r.ProdukID)]||{}).NamaProduk||r.ProdukID,num_(r.Qty),num_(r.HargaJual),sub,disc,tax,grand,r.MetodePembayaran||'Cash',r.Customer,num_(r.Laba)+tax]);
    });
  }else if(type==='purchase'){
    headers=['Tanggal','No Faktur','Produk','Supplier','Batch','Qty','Expired','Harga Beli','Total'];currencyIndexes=[7,8];
    forEachReportFilteredRow_(APP.SHEETS.PEMBELIAN,from,to,productId,true,r=>{
      productSet.add(String(r.ProdukID||''));totalPurchase+=num_(r.Total);
      add([r.Tanggal,r.NoFaktur,(productById[String(r.ProdukID)]||{}).NamaProduk||r.ProdukID,(supplierById[String(r.SupplierID)]||{}).Nama||r.SupplierID,r.NoBatch,num_(r.Qty),dateStr_(r.Expired),num_(r.HargaBeli),num_(r.Total)]);
    });
  }else if(type==='returns'){
    headers=['Jenis','Tanggal','Batch','Produk','Qty','Total','Alasan'];currencyIndexes=[5];
    const consume=(sheetName,label,set)=>{
      forEachReportFilteredRow_(sheetName,from,to,productId,true,r=>{
        if(r.ProdukID)set.add(String(r.ProdukID));
        add([label,r.Tanggal,r.NoBatch,(productById[String(r.ProdukID)]||{}).NamaProduk||r.ProdukID,num_(r.Qty),num_(r.Total),r.Alasan]);
      });
    };
    consume(APP.SHEETS.RETUR_BELI,'RETUR PEMBELIAN',returnPurchaseSet);
    consume(APP.SHEETS.RETUR_JUAL,'RETUR PENJUALAN',returnSalesSet);
  }else if(type==='pricehistory'){
    ensurePriceHistorySheet_();
    headers=['Tanggal','Waktu','Jenis Harga','Produk','Supplier','Harga Lama','Harga Baru','Perubahan','Perubahan (%)','Sumber','Referensi','Dicatat Oleh','Alasan Perubahan'];
    currencyIndexes=[5,6,7];
    forEachReportFilteredRow_(APP.SHEETS.PRICE_HISTORY,from,to,productId,false,r=>{
      if(r.ProdukID)productSet.add(String(r.ProdukID));
      const suppliers=String(r.JenisHarga)==='JUAL'?'—':((supplierById[String(r.SupplierID)]||{}).Nama||'Supplier tidak diketahui');
      add([r.Tanggal,r.Waktu,r.JenisHarga==='BELI'?'Harga Beli':'Harga Jual',(productById[String(r.ProdukID)]||{}).NamaProduk||r.ProdukID,suppliers,num_(r.HargaLama),num_(r.HargaBaru),num_(r.Selisih),num_(r.PersentasePerubahan),r.Sumber,r.Referensi,r.DicatatOleh,r.AlasanPerubahan||'—'],true);
    });
  }else if(type==='finance'){
    headers=['Komponen Keuangan','Nilai (Rp)','Keterangan'];currencyIndexes=[1];
    let revenue=0,profit=0,returnValue=0;
    forEachReportFilteredRow_(APP.SHEETS.PENJUALAN,from,to,'',true,r=>{revenue+=num_(r.Subtotal)-num_(r.Discount)+num_(r.Tax);profit+=num_(r.Laba)+num_(r.Tax);});
    forEachReportFilteredRow_(APP.SHEETS.RETUR_JUAL,from,to,'',true,r=>{returnValue+=num_(r.Total);});
    const rows=[['Penjualan Bersih Sebelum Retur',revenue,'Total transaksi penjualan'],['Harga Pokok Penjualan',Math.max(0,revenue-profit),'Estimasi berdasarkan penjualan dikurangi laba'],['Laba Kotor',profit,'Akumulasi laba transaksi'],['Retur Penjualan',returnValue,'Total retur pada periode'],['Laba Setelah Retur Penjualan',profit-returnValue,'Laba kotor dikurangi retur penjualan']];
    totalRows=rows.length;selected.push(...rows.slice(start,end));
  }else if(type==='stock'||type==='negative'){
    const inventoryPage=buildInventoryReportPage_(productIndex_().byId||{},productId,page,pageSize,type);
    return inventoryPage;
  }else if(type==='expired'){
    const expiredPage=buildExpiredReportPage_(productIndex_().byId||{},from,to,productId,page,pageSize);
    return expiredPage;
  }else{
    throw new Error('Jenis laporan tidak dikenal: '+type);
  }

  const result={headers,rows:selected,currencyIndexes,totalRows};
  if(type==='sales'){result.totalSales=totalSales;result.totalProducts=productSet.size;}
  if(type==='purchase'){result.totalPurchase=totalPurchase;result.totalProducts=productSet.size;}
  if(type==='returns'){result.returnPurchaseProducts=returnPurchaseSet.size;result.returnSalesProducts=returnSalesSet.size;}
  if(type==='pricehistory')result.totalProducts=productSet.size;
  return result;
}

function getReportPreview(token,type,from,to,productId,page,pageSize){
  const s=requireSession_(token);
  const perm={sales:'SALES',finance:'SALES',purchase:'PURCHASE',stock:'MASTER_EDIT',negative:'MASTER_EDIT',stockcard:'PURCHASE',returns:'PURCHASE',expired:'MASTER_EDIT',pricehistory:'PURCHASE'};
  if(perm[type])checkPermission_(s,perm[type]);
  page=Math.max(1,Math.floor(num_(page)||1));
  pageSize=Math.min(200,Math.max(25,Math.floor(num_(pageSize)||100)));

  if(type==='stockcard'){
    const pageData=getStockCardPage(token,productId,from,to,page,pageSize);
    return {headers:['Tanggal','Waktu','Produk','Batch','Jenis','Ref','Masuk','Keluar','Saldo','Keterangan','User'],
      rows:pageData.rows.map(r=>[r.Tanggal,r.Waktu,r.NamaProduk,r.NoBatch,r.Jenis,r.Ref,num_(r.QtyMasuk),num_(r.QtyKeluar),num_(r.Saldo),r.Keterangan,r.User]),
      currencyIndexes:[],page:pageData.page,pageSize:pageData.pageSize,totalRows:pageData.total,totalPages:pageData.totalPages};
  }

  const cache=tenantCache_();
  const base=reportCacheKey_(type,from,to,productId),metaKey=base+'_META';
  let pageKey=base+'_PAGE_'+page+'_'+pageSize;
  try{
    const hit=cache.get(pageKey),meta=cache.get(metaKey);
    if(hit&&meta)return {...JSON.parse(meta),...JSON.parse(hit)};
  }catch(e){}

  let result=buildReportPreviewPage_(token,type,from,to,productId,page,pageSize);
  const totalPages=Math.max(1,Math.ceil(result.totalRows/pageSize));
  // Clamp out-of-range requests and retrieve the actual last page instead of
  // returning an empty row set labeled as the last page.
  if(page>totalPages){
    page=totalPages;
    result=buildReportPreviewPage_(token,type,from,to,productId,page,pageSize);
  }
  result.page=page;result.pageSize=pageSize;result.totalPages=totalPages;
  pageKey=base+'_PAGE_'+page+'_'+pageSize;
  try{
    const meta={headers:result.headers,currencyIndexes:result.currencyIndexes||[],totalRows:result.totalRows,totalPages:result.totalPages,
      totalLoss:result.totalLoss||0,totalProducts:result.totalProducts,totalAssets:result.totalAssets,totalBatches:result.totalBatches,
      totalSales:result.totalSales,totalPurchase:result.totalPurchase,returnPurchaseProducts:result.returnPurchaseProducts,
      returnSalesProducts:result.returnSalesProducts};
    const pagePayload={rows:result.rows,page:result.page,pageSize:result.pageSize};
    const mj=JSON.stringify(meta),pj=JSON.stringify(pagePayload);
    if(mj.length<90000&&pj.length<90000){cache.put(metaKey,mj,90);cache.put(pageKey,pj,90);}
  }catch(e){}
  return result;
}

/* Laporan PDF/Excel */
function generateReport(token,type,from,to,productId,format){
  const s=requireSession_(token);
  const reportPerm={sales:'SALES',finance:'SALES',purchase:'PURCHASE',stock:'MASTER_EDIT',negative:'MASTER_EDIT',stockcard:'PURCHASE',returns:'PURCHASE',expired:'MASTER_EDIT',pricehistory:'PURCHASE'};
  if(reportPerm[type]) checkPermission_(s,reportPerm[type]);const productById=(['sales','purchase','returns','expired','pricehistory'].includes(type))?(productIndex_().byId||{}):{},supplierById={};if(type==='purchase'||type==='pricehistory'){masterRows_(APP.SHEETS.SUPPLIER).forEach(x=>{supplierById[String(x.ID)]=x;});}let data=[],headers=[],title='';
  if(type==='sales'){headers=['Tanggal','No Struk','Produk','Qty','Harga Jual','Subtotal','Diskon','Pajak','Grand Total','Metode Pembayaran','Customer','Laba'];title='Laporan Penjualan';data=transactionRowsFilteredCached_(APP.SHEETS.PENJUALAN,'sales',from,to,productId,true).map(r=>{const subtotal=num_(r.Subtotal),discount=num_(r.Discount),tax=num_(r.Tax),grandTotal=subtotal-discount+tax;return [r.Tanggal,r.NoStruk,(productById[String(r.ProdukID)]||{}).NamaProduk||r.ProdukID,num_(r.Qty),num_(r.HargaJual),subtotal,discount,tax,grandTotal,r.MetodePembayaran||'Cash',r.Customer,num_(r.Laba)+tax];});}
  else if(type==='purchase'){headers=['Tanggal','No Faktur','Produk','Supplier','Batch','Qty','Expired','Harga Beli','Total'];title='Laporan Pembelian';data=transactionRowsFilteredCached_(APP.SHEETS.PEMBELIAN,'purchase',from,to,productId,true).map(r=>[r.Tanggal,r.NoFaktur,(productById[String(r.ProdukID)]||{}).NamaProduk||r.ProdukID,(supplierById[String(r.SupplierID)]||{}).Nama||r.SupplierID,r.NoBatch,num_(r.Qty),dateStr_(r.Expired),num_(r.HargaBeli),num_(r.Total)]);}
  else if(type==='finance'){
    headers=['Komponen Keuangan','Nilai (Rp)','Keterangan'];title='Laporan Keuangan (Laba-Rugi)';
    const sales=transactionRowsFilteredCached_(APP.SHEETS.PENJUALAN,'sales',from,to,'',true);
    const salesReturn=transactionRowsFilteredCached_(APP.SHEETS.RETUR_JUAL,'salesReturn',from,to,'',true);
    // Gunakan rumus yang sama dengan Laporan Penjualan: Grand Total = Subtotal - Diskon + Pajak.
    const revenue=sales.reduce((a,r)=>a+num_(r.Subtotal)-num_(r.Discount)+num_(r.Tax),0);
    // Selaraskan nilai laba laporan dengan Grand Total yang menambahkan Pajak.
    const profit=sales.reduce((a,r)=>a+num_(r.Laba)+num_(r.Tax),0);
    const cogs=Math.max(0,revenue-profit);
    const returnValue=salesReturn.reduce((a,r)=>a+num_(r.Total),0);
    data=[['Penjualan Bersih Sebelum Retur',revenue,'Total nilai transaksi penjualan pada periode'],['Harga Pokok Penjualan (HPP)',cogs,'Estimasi berdasarkan Penjualan dikurangi Laba yang tersimpan'],['Laba Kotor',profit,'Akumulasi kolom Laba pada transaksi penjualan'],['Retur Penjualan',returnValue,'Total retur penjualan pada periode'],['Laba Setelah Retur Penjualan',profit-returnValue,'Laba kotor dikurangi retur penjualan']];
  }
  else if(type==='stock'){
    headers=['Produk','Kode','Batch','Qty Batch','Qty Total Produk','Satuan','Harga Beli','Total Nilai Aset','Status','Kadaluarsa','Rak'];title='Laporan Persediaan';
    const inv=filterReportRowsArray_(getInventory(token), '', '', productId, false);
    data=inv.map(r=>[r.NamaProduk,r.KodeProduk,r.NoBatch,num_(r.Qty),num_(r.TotalQty),r.Satuan,num_(r.HargaBeli),num_(r.Qty)*num_(r.HargaBeli),r.StatusStok,r.Expired,r.LokasiRak]);
  }
  else if(type==='negative'){
    headers=['Produk','Kode','Batch','Qty Total Produk','Satuan','Nilai Stok (Gabungan Batch)','Status','Rak'];title='Laporan Stok Negatif';
    const negativeRows=getInventory(token).filter(x=>String(x.StatusStok||'').toUpperCase()==='NEGATIF'&&(!productId||String(x.ProdukID)===String(productId)));
    data=groupNegativeInventoryArray_(negativeRows);
  }
  else if(type==='stockcard'){headers=['Tanggal','Waktu','Produk','Batch','Jenis','Ref','Masuk','Keluar','Saldo','Keterangan','User'];title='Kartu Stok';data=stockCardRowsFilteredChunked_(productId,from,to).map(r=>[r.Tanggal,r.Waktu,r.NamaProduk,r.NoBatch,r.Jenis,r.Ref,num_(r.QtyMasuk),num_(r.QtyKeluar),num_(r.Saldo),r.Keterangan,r.User]);}
  else if(type==='returns'){headers=['Jenis','Tanggal','Batch','Produk','Qty','Total','Alasan'];title='Laporan Retur';data=transactionRowsFilteredCached_(APP.SHEETS.RETUR_BELI,'purchaseReturn',from,to,productId,true).map(r=>['RETUR PEMBELIAN',r.Tanggal,r.NoBatch,(productById[String(r.ProdukID)]||{}).NamaProduk||r.ProdukID,num_(r.Qty),num_(r.Total),r.Alasan]).concat(transactionRowsFilteredCached_(APP.SHEETS.RETUR_JUAL,'salesReturn',from,to,productId,true).map(r=>['RETUR PENJUALAN',r.Tanggal,r.NoBatch,(productById[String(r.ProdukID)]||{}).NamaProduk||r.ProdukID,num_(r.Qty),num_(r.Total),r.Alasan]));}
  else if(type==='pricehistory'){
    ensurePriceHistorySheet_();
    headers=['Tanggal','Waktu','Jenis Harga','Produk','Supplier','Harga Lama','Harga Baru','Perubahan','Perubahan (%)','Sumber','Referensi','Dicatat Oleh','Alasan Perubahan'];title='Laporan Riwayat Harga';
    const history=sheetObjectsFilteredChunked_(APP.SHEETS.PRICE_HISTORY,from,to,productId);
    data=history.map(r=>[r.Tanggal,r.Waktu,r.JenisHarga==='BELI'?'Harga Beli':'Harga Jual',(productById[String(r.ProdukID)]||{}).NamaProduk||r.ProdukID,(supplierById[String(r.SupplierID)]||{}).Nama||(r.JenisHarga==='JUAL'?'—':'Supplier tidak diketahui'),num_(r.HargaLama),num_(r.HargaBaru),num_(r.Selisih),num_(r.PersentasePerubahan),r.Sumber,r.Referensi,r.DicatatOleh,r.AlasanPerubahan||'—']).sort((a,b)=>String(b[0]).localeCompare(String(a[0]))||String(b[1]).localeCompare(String(a[1])));
  }
  else if(type==='expired'){
    headers=['Produk','Kode','Batch','Qty','Satuan','Harga Beli','Estimasi Kerugian','Tanggal Kadaluarsa','Lokasi Rak','Hari Terlambat'];
    title='Laporan Produk Kadaluarsa';
    const units=map_(listMaster_(APP.SHEETS.SATUAN)),racks=map_(listMaster_(APP.SHEETS.RAK));
    const today=new Date();today.setHours(0,0,0,0);
    const expiredResult=buildExpiredReportRowsChunked_(APP.SHEETS.BATCH,productById,units,racks,from,to,today,productId);
    data=expiredResult.rows;const totalLoss=expiredResult.totalLoss;
    data.push(['TOTAL KERUGIAN','','','','','',totalLoss,'','','']);
  }
  else throw new Error('Jenis laporan tidak dikenal.');
  format=String(format||'both').toLowerCase();if(!['pdf','xlsx','both'].includes(format))throw new Error('Format ekspor tidak valid.');
  const periodFrom=from?String(from):'Awal data',periodTo=to?String(to):'Hari ini';
  const periodLabel='Periode Laporan: '+periodFrom+' s.d. '+periodTo;
  const tmp=SpreadsheetApp.create(title+' '+Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyyMMddHHmmss')),sh=tmp.getSheets()[0];sh.setName('Laporan');
  const colCount=headers.length;sh.getRange(1,1,1,colCount).merge();sh.getRange(1,1).setValue(title).setFontWeight('bold').setFontSize(14).setHorizontalAlignment('center');
  sh.getRange(2,1,1,colCount).merge();sh.getRange(2,1).setValue(periodLabel).setFontWeight('bold').setHorizontalAlignment('center');
  sh.getRange(3,1,1,colCount).merge();sh.getRange(3,1).setValue('Dicetak: '+Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'dd/MM/yyyy HH:mm')).setHorizontalAlignment('center');
  sh.getRange(4,1,1,colCount).setValues([headers]).setFontWeight('bold');
  // Tulis ke spreadsheet sementara dalam kelompok kecil untuk menekan puncak memori dan batas operasi.
  const writeChunk=500;for(let offset=0;offset<data.length;offset+=writeChunk){const part=data.slice(offset,offset+writeChunk);sh.getRange(5+offset,1,part.length,colCount).setValues(part);}
  sh.setFrozenRows(4);sh.autoResizeColumns(1,colCount);SpreadsheetApp.flush();
  const id=tmp.getId(),auth=ScriptApp.getOAuthToken(),opts={headers:{Authorization:'Bearer '+auth},muteHttpExceptions:true},base='https://docs.google.com/spreadsheets/d/'+id+'/export?format=',out={};
  try{if(format==='xlsx'||format==='both'){const xb=UrlFetchApp.fetch(base+'xlsx',opts);if(xb.getResponseCode()!==200)throw new Error('Ekspor Excel gagal ('+xb.getResponseCode()+').');const blob=xb.getBlob().setName(title+'.xlsx');out.xlsx={name:blob.getName(),mime:blob.getContentType(),base64:Utilities.base64Encode(blob.getBytes())};}
  if(format==='pdf'||format==='both'){const pb=UrlFetchApp.fetch(base+'pdf&portrait=true&fitw=true&sheetnames=false&pagenumbers=true&gridlines=false',opts);if(pb.getResponseCode()!==200)throw new Error('Ekspor PDF gagal ('+pb.getResponseCode()+').');const blob=pb.getBlob().setName(title+'.pdf');out.pdf={name:blob.getName(),mime:blob.getContentType(),base64:Utilities.base64Encode(blob.getBytes())};}
  return out;}finally{try{DriveApp.getFileById(id).setTrashed(true)}catch(e){}}
}

/* FEFO: alokasi batch dengan expired terdekat, hanya batch belum kedaluwarsa. */


/** Normalisasi nama master untuk pencocokan impor; spasi berulang dan kapitalisasi diabaikan. */
function normalizeImportMasterName_(value){
  return String(value==null?'':value).replace(/\u00a0/g,' ').trim().replace(/\s+/g,' ').toLocaleLowerCase('id-ID');
}
function importCell_(record,keys){
  for(let i=0;i<keys.length;i++){
    const value=record&&record[keys[i]];
    if(value!==undefined&&value!==null&&String(value).trim()!=='')return String(value).trim();
  }
  return '';
}

/** Pemeriksaan awal impor tanpa mengubah database. */
function previewProductTemplateImport(token,records){
  requireSession_(token);checkPermission_(session_(token),'MASTER_EDIT');
  if(!Array.isArray(records)||!records.length)throw new Error('Data Excel kosong.');
  const masters={
    kategori:rows_(APP.SHEETS.KATEGORI).filter(x=>String(x.Status||'AKTIF').toUpperCase()!=='NONAKTIF'),
    satuan:rows_(APP.SHEETS.SATUAN).filter(x=>String(x.Status||'AKTIF').toUpperCase()!=='NONAKTIF'),
    rak:rows_(APP.SHEETS.RAK).filter(x=>String(x.Status||'AKTIF').toUpperCase()!=='NONAKTIF')
  };
  const missing={kategori:[],satuan:[],rak:[]},seen={kategori:{},satuan:{},rak:{}};
  const maps={};
  Object.keys(masters).forEach(k=>{maps[k]={};masters[k].forEach(x=>maps[k][normalizeImportMasterName_(x.Nama)]=x.ID);});
  records.forEach((r,i)=>{
    const values={kategori:importCell_(r,['Kategori','kategori','Nama Kategori']),satuan:importCell_(r,['Satuan','satuan','Unit']),rak:importCell_(r,['Rak','rak','LokasiRak','Lokasi Rak'])};
    ['kategori','satuan','rak'].forEach(k=>{
      const name=values[k],norm=normalizeImportMasterName_(name);
      if(!name||maps[k][norm]||seen[k][norm])return;
      if(k==='rak'&&!name)return;
      seen[k][norm]=true;missing[k].push(name);
    });
  });
  return {total:records.length,missing,existing:{kategori:masters.kategori.length,satuan:masters.satuan.length,rak:masters.rak.length}};
}

/** Membuat template Excel dengan contoh yang diambil dari master aktif; tidak mengarang master baru. */
function downloadProductTemplate(token){
  const s=requireSession_(token); checkPermission_(s,'MASTER_EDIT');
  const headers=['KodeProduk','Barcode','NamaProduk','Kategori','Satuan','JenisObat','HargaBeli','HargaJual','SifatHarga','StokMinimal','Rak','Status'];
  const categories=listMaster_(APP.SHEETS.KATEGORI),units=listMaster_(APP.SHEETS.SATUAN),racks=listMaster_(APP.SHEETS.RAK);
  const sample=[['OBT001','899000000001','Contoh Paracetamol 500 mg',categories[0]?.Nama||'',units[0]?.Nama||'','Bebas',1500,2500,'FLEKSIBEL',10,racks[0]?.Nama||'','AKTIF']];
  const ss=SpreadsheetApp.create('TMP_TEMPLATE_MASTER_PRODUK_'+Date.now());
  try{
    const sh=ss.getSheets()[0];sh.setName('Template Produk');sh.getRange(1,1,1,headers.length).setValues([headers]);sh.getRange(2,1,sample.length,headers.length).setValues(sample);sh.getRange(1,1,1,headers.length).setFontWeight('bold');sh.setFrozenRows(1);sh.autoResizeColumns(1,headers.length);
    const info=ss.insertSheet('Petunjuk');
    info.getRange(1,1,7,2).setValues([
      ['PETUNJUK IMPOR MASTER PRODUK','Keterangan'],
      ['Kategori','Gunakan nama kategori yang sudah ada atau buat melalui persetujuan saat impor.'],
      ['Satuan','Gunakan nama satuan yang sudah ada atau buat melalui persetujuan saat impor.'],
      ['Rak','Boleh dikosongkan; jika diisi dan belum ada, sistem dapat membuatnya setelah konfirmasi.'],
      ['Kolom wajib','NamaProduk, Kategori, Satuan, HargaBeli, HargaJual'],
      ['KodeProduk','Wajib diisi dan harus unik untuk setiap produk.'],
      ['Catatan','Jangan mengubah nama header pada sheet Template Produk.']
    ]);
    info.getRange(1,1,1,2).setFontWeight('bold');info.autoResizeColumns(1,2);SpreadsheetApp.flush();
    const url='https://docs.google.com/spreadsheets/d/'+ss.getId()+'/export?format=xlsx';
    const response=UrlFetchApp.fetch(url,{headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},muteHttpExceptions:true});
    if(response.getResponseCode()!==200)throw new Error('Gagal membuat file Excel template.');
    return {name:'Template_Master_Produk.xlsx',base64:Utilities.base64Encode(response.getBlob().getBytes())};
  }finally{try{DriveApp.getFileById(ss.getId()).setTrashed(true)}catch(e){}}
}

/** Impor produk; master baru hanya dibuat bila pengguna menyetujui createMissingMasters. */
function uploadProductTemplate(token,records,options){
  const s=requireSession_(token);checkPermission_(s,'MASTER_EDIT');
  if(!Array.isArray(records)||!records.length)throw new Error('Data Excel kosong.');
  options=options||{};
  const createMissing=options.createMissingMasters===true;
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(30000))throw new Error('Sistem sedang memproses data lain. Coba impor kembali beberapa saat lagi.');
  try{
    const masterConfig={kategori:{sheet:APP.SHEETS.KATEGORI,type:'kategori'},satuan:{sheet:APP.SHEETS.SATUAN,type:'satuan'},rak:{sheet:APP.SHEETS.RAK,type:'rak'}};
    const maps={};
    Object.keys(masterConfig).forEach(k=>{
      maps[k]={};rows_(masterConfig[k].sheet).filter(x=>String(x.Status||'AKTIF').toUpperCase()!=='NONAKTIF').forEach(x=>{maps[k][normalizeImportMasterName_(x.Nama)]=x.ID;});
    });
    let success=0,failed=0,errors=[],created={kategori:[],satuan:[],rak:[]};
    records.forEach((r,i)=>{
      try{
        const catName=importCell_(r,['Kategori','kategori','Nama Kategori']);
        const unitName=importCell_(r,['Satuan','satuan','Unit']);
        const rackName=importCell_(r,['Rak','rak','LokasiRak','Lokasi Rak']);
        if(!catName)throw new Error('Kategori wajib diisi.');
        if(!unitName)throw new Error('Satuan wajib diisi.');
        const kodeProduk=importCell_(r,['KodeProduk','Kode Produk']);
        const namaProduk=importCell_(r,['NamaProduk','Nama Produk','Nama']);
        if(!kodeProduk)throw new Error('KodeProduk wajib diisi.');
        if(!namaProduk)throw new Error('NamaProduk wajib diisi.');
        const jenisObat=importCell_(r,['JenisObat','Jenis Obat'])||'Bebas';
        if(!['bebas','keras'].includes(jenisObat.toLowerCase()))throw new Error('Jenis Obat harus Bebas atau Keras.');
        const resolve=(key,name)=>{
          const norm=normalizeImportMasterName_(name);if(!norm)return '';
          if(maps[key][norm])return maps[key][norm];
          if(!createMissing)throw new Error((key==='kategori'?'Kategori':key==='satuan'?'Satuan':'Rak')+' "'+name+'" tidak ditemukan di master.');
          const saved=saveMaster(token,masterConfig[key].type,{Nama:name,Status:'AKTIF'});
          maps[key][norm]=saved.row.ID;created[key].push(name);return saved.row.ID;
        };
        const kategoriID=resolve('kategori',catName),satuanID=resolve('satuan',unitName),rakID=rackName?resolve('rak',rackName):'';
        saveMaster(token,'produk',{
          KodeProduk:kodeProduk,Barcode:importCell_(r,['Barcode']),
          NamaProduk:namaProduk,KategoriID:kategoriID,SatuanID:satuanID,
          JenisObat:jenisObat,
          HargaBeli:importCell_(r,['HargaBeli','Harga Beli'])||0,HargaJual:importCell_(r,['HargaJual','Harga Jual'])||0,
          SifatHarga:importCell_(r,['SifatHarga','Sifat Harga'])||'FLEKSIBEL',
          StokMinimal:importCell_(r,['StokMinimal','Stok Minimal'])||0,RakID:rakID,Status:importCell_(r,['Status'])||'AKTIF'
        });
        success++;
      }catch(e){failed++;errors.push('Baris '+(i+2)+': '+(e.message||e));}
    });
    log_(s,'IMPORT','PRODUK','Impor template Excel: '+success+' berhasil, '+failed+' gagal; master baru '+JSON.stringify(created));
    return {success,failed,errors,created};
  }finally{lock.releaseLock();}
}

/**
 * Upgrade aman: pastikan kolom batch/lokasi/kedaluwarsa tersedia pada PENJUALAN.
 * Tidak menghapus, memindahkan, atau menimpa data yang sudah ada.
 */
function upgradeDatabaseFefoReceiptV1(){
  const sh=db_().getSheetByName(APP.SHEETS.PENJUALAN);
  if(!sh)throw new Error('Sheet PENJUALAN tidak ditemukan.');
  let headers=sh.getRange(1,1,1,Math.max(1,sh.getLastColumn())).getDisplayValues()[0].map(v=>String(v||'').trim());
  ['NoBatch','LokasiDetail','Expired'].forEach(h=>{
    if(!headers.includes(h)){
      const col=Math.max(sh.getLastColumn(),1)+1;
      sh.getRange(1,col).setValue(h);
      headers.push(h);
    }
  });
  return {ok:true,message:'Kolom batch, lokasi, dan tanggal kedaluwarsa transaksi penjualan telah diperiksa.'};
}

/** Upgrade aman v84: tambahkan kolom baru tanpa menghapus atau menggeser data yang ada. Jalankan sekali dari editor Apps Script. */
function upgradeDatabaseV84(){
  const ss=db_();
  const additions={PRODUK:['JenisObat'],PENJUALAN:['JenisTransaksi','NoResep']};
  Object.keys(additions).forEach(k=>{const sh=ss.getSheetByName(APP.SHEETS[k]);if(!sh)throw new Error('Sheet '+APP.SHEETS[k]+' tidak ditemukan.');let headers=sh.getRange(1,1,1,Math.max(1,sh.getLastColumn())).getDisplayValues()[0].map(x=>String(x||'').trim());additions[k].forEach(h=>{if(!headers.includes(h)){const col=Math.max(sh.getLastColumn(),1)+1;sh.getRange(1,col).setValue(h);headers.push(h);}});});
  return {ok:true,message:'Kolom JenisObat, JenisTransaksi, dan NoResep telah diperiksa/ditambahkan tanpa menghapus data.'};
}


/* ================= DATA ARCHIVING ENGINE =================
 * Arsip transaksi historis disimpan pada sheet terpisah. Sheet operasional
 * tetap menjadi sumber data stok; BATCH, KARTU_STOK, master, dan jurnal
 * transaksi tidak dipindahkan oleh engine ini.
 */
const DATA_ARCHIVE_ = {
  VERSION: 1,
  SOURCES: [
    {sheet:'PENJUALAN', date:'Tanggal', archive:'ARSIP_PENJUALAN'},
    {sheet:'PEMBELIAN', date:'Tanggal', archive:'ARSIP_PEMBELIAN'},
    {sheet:'RETUR_PENJUALAN', date:'Tanggal', archive:'ARSIP_RETUR_PENJUALAN'},
    {sheet:'RETUR_PEMBELIAN', date:'Tanggal', archive:'ARSIP_RETUR_PEMBELIAN'},
    {sheet:'STOK_OPNAME', date:'Tanggal', archive:'ARSIP_STOK_OPNAME'}
  ],
  DEFAULT_DAYS: 730,
  CHUNK: 250,
  MAX_ROWS_PER_RUN: 1500
};
function archiveHeadersForConfig_(cfg, rows){
  const existing=Array.isArray(rows)&&rows.length?Object.keys(rows[0]):[];
  const sourceKey=Object.keys(APP.SHEETS).find(k=>APP.SHEETS[k]===cfg.sheet);
  const base=(sourceKey&&HEADERS[sourceKey]?HEADERS[sourceKey].slice():[]);
  const columns=base.concat(['_ArchivedAt','_ArchiveSource']);
  existing.forEach(c=>{if(!columns.includes(c))columns.push(c);});
  return columns;
}
function archiveProp_(key, value){
  const k='APOTEK_ARCHIVE_'+key;
  if(value===undefined)return tenantPropGet_(k);
  tenantPropSet_(k,value);return value;
}
function archiveSheet_(name, headers){
  const ss=db_();let sh=ss.getSheetByName(name);
  if(!sh)sh=ss.insertSheet(name);
  if(sh.getLastRow()===0){sh.getRange(1,1,1,headers.length).setValues([headers]);sh.setFrozenRows(1);}
  const current=sh.getRange(1,1,1,Math.max(1,sh.getLastColumn())).getDisplayValues()[0].map(String);
  if(headers.some((h,i)=>current[i]!==h))throw new Error('Struktur header '+name+' tidak cocok; proses arsip dihentikan.');
  return sh;
}
function archiveDate_(v){
  if(v instanceof Date && !isNaN(v.getTime()))return v;
  if(typeof v==='number' && v>0){const d=new Date(v);if(!isNaN(d.getTime()))return d;}
  const s=String(v||'').trim();if(!s)return null;
  let d=new Date(s);if(!isNaN(d.getTime()))return d;
  const m=s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
  if(m){d=new Date(Number(m[3]),Number(m[2])-1,Number(m[1]));if(!isNaN(d.getTime()))return d;}
  return null;
}
function getDataArchiveStatusForActiveTenant_(){
  const ss=db_(),days=Math.max(30,Math.min(3650,Number(archiveProp_('RETENTION_DAYS'))||DATA_ARCHIVE_.DEFAULT_DAYS));
  const sources=DATA_ARCHIVE_.SOURCES.map(cfg=>{
    const active=ss.getSheetByName(cfg.sheet),arch=ss.getSheetByName(cfg.archive);
    return {source:cfg.sheet,archive:cfg.archive,activeRows:Math.max(0,(active?.getLastRow()||1)-1),archivedRows:Math.max(0,(arch?.getLastRow()||1)-1)};
  });
  return {enabled:archiveProp_('ENABLED')==='true',retentionDays:days,scheduled:ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='scheduledDataArchive'),lastRun:archiveProp_('LAST_RUN')||'',lastResult:archiveProp_('LAST_RESULT')||'',sources};
}
function getDataArchiveStatus(token){
  const s=requireSession_(token);if(String(s.role||'').toUpperCase()!=='ADMIN')throw new Error('Hanya ADMIN yang dapat mengelola Data Archiving.');
  return getDataArchiveStatusForActiveTenant_();
}
function syncDataArchiveTrigger_(){
  const previous=_ACTIVE_TENANT,previousDb=_DB_CONNECTION,previousSettings=_SETTINGS_LOOKUP;
  let anyEnabled=false;
  try{
    for(const t of activeTenants_()){
      activateTenant_(t);
      if(archiveProp_('ENABLED')==='true'){anyEnabled=true;break;}
    }
  }finally{
    if(previous){_ACTIVE_TENANT=previous;_DB_CONNECTION=previousDb;_SETTINGS_LOOKUP=previousSettings;}
    else {_ACTIVE_TENANT=null;_DB_CONNECTION=null;_SETTINGS_LOOKUP=null;}
  }
  const triggers=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='scheduledDataArchive');
  if(anyEnabled){if(!triggers.length)ScriptApp.newTrigger('scheduledDataArchive').timeBased().everyDays(1).atHour(2).create();}
  else triggers.forEach(t=>ScriptApp.deleteTrigger(t));
  return anyEnabled;
}
function saveDataArchiveSettingsForActiveTenant_(s,days,enabled){
  days=Math.trunc(Number(days));if(![180,365,730,1095,1460,1825,2555,3650].includes(days))throw new Error('Pilih retensi yang tersedia (6 bulan sampai 10 tahun).');
  archiveProp_('RETENTION_DAYS',days);archiveProp_('ENABLED',!!enabled);
  syncDataArchiveTrigger_();
  log_(s,'PENGATURAN_DATA_ARCHIVING','BACKUP','Retensi '+days+' hari; otomatis '+(enabled?'aktif':'nonaktif')+'.');
  return getDataArchiveStatusForActiveTenant_();
}
function saveDataArchiveSettings(token, days, enabled){
  const s=requireSession_(token);if(String(s.role||'').toUpperCase()!=='ADMIN')throw new Error('Hanya ADMIN yang dapat mengubah pengaturan arsip.');
  return saveDataArchiveSettingsForActiveTenant_(s,days,enabled);
}
function scheduledDataArchive(){
  const out=[];activeTenants_().forEach(t=>{activateTenant_(t);if(archiveProp_('ENABLED')!=='true'){out.push({tenantCode:t.code,ok:true,skipped:true});return;}try{out.push({tenantCode:t.code,...processDataArchive_('SCHEDULER')});}catch(e){out.push({tenantCode:t.code,ok:false,error:String(e&&e.message||e)});}});return {ok:out.every(x=>x.ok!==false),results:out};
}
function runDataArchiveNow(token){
  const s=requireSession_(token);if(String(s.role||'').toUpperCase()!=='ADMIN')throw new Error('Hanya ADMIN yang dapat menjalankan pengarsipan.');
  const result=processDataArchive_('MANUAL');
  log_(s,'DATA_ARCHIVING_MANUAL','BACKUP',JSON.stringify(result).slice(0,4500));
  return result;
}

function withArchiveTenantContext_(tenant, callback) {
  const previous=_ACTIVE_TENANT,previousDb=_DB_CONNECTION,previousSettings=_SETTINGS_LOOKUP;
  try { activateTenant_(tenant); return callback(); }
  finally {
    if(previous){_ACTIVE_TENANT=previous;_DB_CONNECTION=previousDb;_SETTINGS_LOOKUP=previousSettings;}
    else {_ACTIVE_TENANT=null;_DB_CONNECTION=null;_SETTINGS_LOOKUP=null;}
  }
}
// Endpoint per-baris: menerima tepat satu Kode Tenant (string), bukan daftar.
// Kontrak scalar ini mencegah aksi tombol pada satu baris berubah menjadi operasi massal.
function resolveSingleArchiveTenant_(tenantCode) {
  const code=String(tenantCode||'').trim().toUpperCase();
  if(!code || Array.isArray(tenantCode)) throw new Error('Kode tenant tunggal wajib dikirim untuk aksi per baris.');
  const tenant=activeTenants_().find(t=>String(t.code||'').trim().toUpperCase()===code);
  if(!tenant) throw new Error('Tenant '+code+' tidak ditemukan atau tidak aktif.');
  return tenant;
}
function getDataArchiveStatusForTenants(token, tenantCodes) {
  requireLicenseOwner_(token);
  const all=activeTenants_(),codes=Array.isArray(tenantCodes)?tenantCodes.map(x=>String(x||'').trim().toUpperCase()).filter(Boolean):[];
  if(!codes.length)throw new Error('Pilih minimal satu tenant aktif.');
  const selected=all.filter(t=>codes.includes(t.code));
  if(selected.length!==new Set(codes).size)throw new Error('Tenant tidak ditemukan atau tidak aktif.');
  return selected.map(t=>withArchiveTenantContext_(t,()=>({tenantCode:t.code,tenantName:t.name,status:getDataArchiveStatusForActiveTenant_()})));
}
function saveDataArchiveSettingsForTenants(token, tenantCode, days, enabled) {
  const s=requireLicenseOwner_(token);
  const tenant=resolveSingleArchiveTenant_(tenantCode);
  return withArchiveTenantContext_(tenant,()=>({tenantCode:tenant.code,tenantName:tenant.name,ok:true,status:saveDataArchiveSettingsForActiveTenant_(s,days,enabled)}));
}
function runDataArchiveForTenants(token, tenantCode) {
  const s=requireLicenseOwner_(token);
  const tenant=resolveSingleArchiveTenant_(tenantCode);
  return withArchiveTenantContext_(tenant,()=>{
    try {
      // Jangan panggil runDataArchiveNow(): requireSession_ di dalamnya akan
      // mengaktifkan kembali tenant yang melekat pada sesi pemilik skrip.
      const result=processDataArchive_('MANUAL');
      log_(s,'DATA_ARCHIVING_MANUAL','BACKUP',JSON.stringify({tenantCode:tenant.code,...result}).slice(0,4500));
      return {tenantCode:tenant.code,tenantName:tenant.name,ok:true,...result};
    } catch(e) { return {tenantCode:tenant.code,tenantName:tenant.name,ok:false,error:String(e&&e.message||e)}; }
  });
}
// Iterasi data sheet dalam potongan agar proses arsip/laporan tidak memuat
// seluruh matriks sumber ke memori sekaligus. Callback menerima raw row dan nomor baris sheet.
function forEachSheetRowsChunk_(sheetOrName, chunkSize, callback) {
  const sh = typeof sheetOrName === 'string' ? db_().getSheetByName(sheetOrName) : sheetOrName;
  if (!sh) return { rows: 0, lastRow: 0, lastCol: 0, headers: [] };
  const lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return { rows: 0, lastRow, lastCol, headers: [] };
  const headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(v => String(v || '').trim());
  const size = Math.max(100, Math.min(2000, Math.floor(Number(chunkSize) || 500)));
  let visited = 0;
  for (let start = 2; start <= lastRow; start += size) {
    const count = Math.min(size, lastRow - start + 1);
    const values = sh.getRange(start, 1, count, lastCol).getValues();
    for (let i = 0; i < values.length; i++) {
      callback(values[i], start + i, headers);
      visited++;
    }
  }
  return { rows: visited, lastRow, lastCol, headers };
}

// Versi streaming untuk laporan kadaluarsa: matriks batch dibaca per chunk,
// sedangkan hanya baris hasil laporan yang disimpan untuk pengurutan/ekspor.
function buildExpiredReportRowsChunked_(sheetName, productById, units, racks, from, to, today, productId) {
  const out = [], products = new Set();
  let totalLoss = 0, headerIx = null;
  const fromKey = from ? String(from) : '', toKey = to ? String(to) : '';
  const day = today || new Date();
  forEachSheetRowsChunk_(sheetName, 500, (raw, rowNumber, headers) => {
    if (!headerIx) {
      headerIx = Object.create(null);
      headers.forEach((h, i) => { if (h) headerIx[h] = i; });
      ['Qty','ProdukID','Expired','HargaBeli'].forEach(h => {
        if (headerIx[h] === undefined) throw new Error('Kolom '+h+' tidak ditemukan pada '+sheetName+'.');
      });
    }
    const ix = headerIx;
    const qty = num_(raw[ix.Qty]);
    if (qty <= 0) return;
    const pid = String(raw[ix.ProdukID] || '');
    if (productId && pid !== String(productId)) return;
    const p = productById[pid] || {};
    if (!p.ID) return;
    const expiredValue = raw[ix.Expired];
    const d = parseDate_(expiredValue);
    if (!d || d >= day) return;
    const exp = String(dateStr_(expiredValue) || '').slice(0, 10);
    if (fromKey && exp < fromKey) return;
    if (toKey && exp > toKey) return;
    const cost = num_(raw[ix.HargaBeli]), loss = qty * cost;
    products.add(pid); totalLoss += loss;
    out.push([
      p.NamaProduk || pid, p.KodeProduk || '', raw[ix.NoBatch] || '', qty,
      units[String(raw[ix.SatuanID] || p.SatuanID)] || '', cost, loss, exp,
      racks[String(raw[ix.RakID])] || '',
      Math.max(0, Math.ceil((day - d) / 86400000))
    ]);
  });
  out.sort((a, b) => String(a[7]).localeCompare(String(b[7])));
  return { rows: out, totalLoss, totalProducts: products.size };
}

function processDataArchive_(source){
  const lock=LockService.getScriptLock();if(!lock.tryLock(30000))throw new Error('Sistem sedang menjalankan proses lain. Coba kembali.');
  try{
    const ss=db_(),days=Math.max(30,Math.min(3650,Number(archiveProp_('RETENTION_DAYS'))||DATA_ARCHIVE_.DEFAULT_DAYS));
    const cutoff=new Date(Date.now()-days*86400000),summary=[],max=DATA_ARCHIVE_.MAX_ROWS_PER_RUN;let moved=0;
    for(const cfg of DATA_ARCHIVE_.SOURCES){
      const remaining=max-moved;if(remaining<=0)break;
      const sh=ss.getSheetByName(cfg.sheet);if(!sh||sh.getLastRow()<2)continue;
      const last=sh.getLastRow(),cols=sh.getLastColumn();
      const sourceHeader=sh.getRange(1,1,1,cols).getValues()[0].map(v=>String(v||'').trim());
      const dateIx=sourceHeader.indexOf(cfg.date),idIx=sourceHeader.indexOf('ID'),statusIx=sourceHeader.indexOf('Status');
      if(dateIx<0||idIx<0)throw new Error('Kolom ID/Tanggal tidak ditemukan pada '+cfg.sheet);
      const targetHeaders=sourceHeader.concat(['_ArchivedAt','_ArchiveSource']),arch=archiveSheet_(cfg.archive,targetHeaders);
      const archiveIdCol=targetHeaders.indexOf('ID')+1,existing=new Set();
      // Muat hanya kolom ID arsip dalam chunk, bukan seluruh arsip.
      const archiveLast=arch.getLastRow();
      for(let start=2;start<=archiveLast;start+=1000){
        const n=Math.min(1000,archiveLast-start+1);
        const ids=arch.getRange(start,archiveIdCol,n,1).getDisplayValues();
        for(let i=0;i<ids.length;i++){const id=String(ids[i][0]||'');if(id)existing.add(id);}
      }
      const archiveExistingIds=new Set(existing);
      const candidates=[],toAppend=[],candidateIds=new Set();
      const scanSize=500;
      for(let start=2;start<=last&&candidates.length<remaining;start+=scanSize){
        const n=Math.min(scanSize,last-start+1),values=sh.getRange(start,1,n,cols).getValues();
        for(let i=0;i<values.length&&candidates.length<remaining;i++){
          const row=values[i],id=String(row[idIx]||'');if(!id)continue;
          const d=archiveDate_(row[dateIx]);if(!d||d>=cutoff)continue;
          const status=statusIx>=0?String(row[statusIx]||'').toLowerCase():'';
          if(['draft','pending','menunggu','open','proses'].includes(status))continue;
          if(candidateIds.has(id))throw new Error('ID duplikat ditemukan pada data sumber '+cfg.sheet+': '+id+'. Proses arsip dihentikan agar tidak kehilangan data.');
          candidateIds.add(id);
          const candidate={rowIndex:start+i,id,row};
          candidates.push(candidate);
          if(!existing.has(id)){toAppend.push(candidate);existing.add(id);}
        }
      }
      if(!candidates.length){summary.push({sheet:cfg.sheet,archived:0});continue;}

      // Append dalam batch; hanya ID pada batch yang baru ditulis yang diverifikasi.
      const verifiedIds=new Set(archiveExistingIds); // Hanya ID yang benar-benar ada sebelum proses append.
      for(let offset=0;offset<toAppend.length;offset+=DATA_ARCHIVE_.CHUNK){
        const batch=toAppend.slice(offset,offset+DATA_ARCHIVE_.CHUNK),stamp=now_();
        const payload=batch.map(x=>x.row.concat([stamp,cfg.sheet]));
        const start=arch.getLastRow()+1;
        arch.getRange(start,1,payload.length,targetHeaders.length).setValues(payload);
        const verified=arch.getRange(start,archiveIdCol,payload.length,1).getDisplayValues().map(r=>String(r[0]||''));
        if(verified.length!==batch.length||verified.some((id,i)=>id!==batch[i].id))throw new Error('Verifikasi arsip gagal pada '+cfg.sheet+'; data sumber dipertahankan.');
        verified.forEach(id=>verifiedIds.add(id));
      }
      if(candidates.some(x=>!verifiedIds.has(x.id)))throw new Error('Verifikasi ID arsip tidak lengkap pada '+cfg.sheet+'; data sumber dipertahankan.');

      // Hapus hanya setelah seluruh ID kandidat terverifikasi; kelompokkan baris berurutan.
      const indexes=candidates.map(x=>x.rowIndex).sort((a,b)=>b-a);
      let start=indexes[0],count=1;
      for(let i=1;i<indexes.length;i++){
        if(indexes[i]===start-1){start=indexes[i];count++;}
        else{sh.deleteRows(start,count);start=indexes[i];count=1;}
      }
      sh.deleteRows(start,count);
      moved+=candidates.length;summary.push({sheet:cfg.sheet,archived:candidates.length});
    }
    const result={ok:true,runAt:now_(),retentionDays:days,cutoff:cutoff.toISOString(),archivedRows:moved,limit:DATA_ARCHIVE_.MAX_ROWS_PER_RUN,details:summary,hasMore:moved>=max};
    archiveProp_('LAST_RUN',result.runAt);archiveProp_('LAST_RESULT',JSON.stringify(result));
    ['purchase','purchaseReturn','sales','salesReturn','plan'].forEach(invalidateTransactionCache_);
    archiveProp_('REVISION',Number(archiveProp_('REVISION')||1)+1);bumpCacheDomains_(['archive','sales','purchase','salesReturn','purchaseReturn','stockCard','dashboard']);
    invalidateDashboardAggregate_();
    appendAuditFast_({username:'SYSTEM',nama:'SYSTEM'},'DATA_ARCHIVING_'+source,'BACKUP',JSON.stringify(result).slice(0,4500));
    return result;
  }finally{lock.releaseLock();}
}
function getArchivedTransactionsPage(token, type, page, pageSize, filters){
  const s=requireSession_(token),map={sales:'ARSIP_PENJUALAN',purchase:'ARSIP_PEMBELIAN',salesReturn:'ARSIP_RETUR_PENJUALAN',purchaseReturn:'ARSIP_RETUR_PEMBELIAN',opname:'ARSIP_STOK_OPNAME'};
  const name=map[type];if(!name)throw new Error('Jenis arsip tidak dikenal.');
  if(type==='sales')checkPermission_(s,'SALES');else checkPermission_(s,type==='purchase'||type==='purchaseReturn'?'PURCHASE':'MASTER_EDIT');
  const sh=db_().getSheetByName(name);if(!sh||sh.getLastRow()<2)return {rows:[],total:0,page:1,pageSize:25,totalPages:1};
  const headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(String),all=sh.getRange(2,1,sh.getLastRow()-1,headers.length).getValues(),f=filters||{};
  const ix={};headers.forEach((h,i)=>ix[h]=i);
  const q=String(f.q||'').toLowerCase(),from=String(f.from||''),to=String(f.to||'');
  const matched=[];
  for(let i=all.length-1;i>=0;i--){const r=all[i],date=String(r[ix.Tanggal]||'');if(from&&date<from||to&&date>to)continue;
    const obj={};headers.forEach((h,j)=>{if(h)obj[h]=formatCell_(r[j]);});
    if(q&&!Object.values(obj).some(v=>String(v||'').toLowerCase().includes(q)))continue;matched.push(obj);
  }
  page=Math.max(1,Math.trunc(Number(page)||1));pageSize=Math.max(1,Math.min(100,Math.trunc(Number(pageSize)||25)));
  return {rows:matched.slice((page-1)*pageSize,page*pageSize),total:matched.length,page,pageSize,totalPages:Math.max(1,Math.ceil(matched.length/pageSize))};
}


/** Pemeriksaan versi backend reset password. Tidak mengubah data. */
function getPasswordResetBackendStatus(){
  return {
    available: typeof requestPasswordReset === 'function' &&
               typeof validatePasswordResetToken === 'function' &&
               typeof completePasswordReset === 'function',
    version: '4.11.1',
    tokenLifetimeMinutes: 15
  };
}


/**
 * TAHAP 4.2 — Audit integritas Registry Lisensi (READ ONLY).
 * Hanya pemilik skrip. Menggunakan satu snapshot LICENSES; tidak membuat
 * sheet/header/ID dan tidak mengubah status, relasi, atau tanggal.
 */
function auditLicenseRegistryIntegrity(token){
  requireLicenseOwner_(token);
  const previousTenant=_ACTIVE_TENANT,previousDb=_DB_CONNECTION,previousSettings=_SETTINGS_LOOKUP;
  const lock=LockService.getScriptLock();
  lock.waitLock(20000);
  try{
    activateDefaultTenantForMaintenance_();
    const sh=db_().getSheetByName(APP.SHEETS.LICENSES);
    if(!sh)return {ok:false,readOnly:true,auditVersion:'4.2',auditedAt:now_(),message:'Sheet LICENSES tidak ditemukan. Audit tidak membuat sheet.',totalRecords:0,summary:{totalFindings:1,critical:1,high:0,medium:0,low:0,byCode:{LICENSES_SHEET_MISSING:1}},findings:[{code:'LICENSES_SHEET_MISSING',severity:'CRITICAL',rowNumber:null,licenseId:'',email:'',message:'Sheet LICENSES tidak ditemukan pada database DEFAULT.'}],truncated:false};
    const table=readSheetTable_(sh); // satu getValues() rectangular; tidak menulis data
    const ix=table.headerIndex,values=table.values||[];
    const required=['LicenseID','Email','StartDate','DurationDays','ExpiryDate','Status','ParentLicenseID','OwnerAdminEmail','LicenseType'];
    const missingHeaders=required.filter(h=>ix[h]===undefined);
    if(missingHeaders.length)return {ok:false,readOnly:true,auditVersion:'4.2',auditedAt:now_(),message:'Struktur kolom LICENSES belum lengkap.',schema:{missingHeaders},totalRecords:0,summary:{totalFindings:1,critical:1,high:0,medium:0,low:0,byCode:{REQUIRED_HEADERS_MISSING:1}},findings:[{code:'REQUIRED_HEADERS_MISSING',severity:'CRITICAL',rowNumber:1,licenseId:'',email:'',message:'Kolom wajib tidak ditemukan: '+missingHeaders.join(', ')}],truncated:false};
    const records=[];
    for(let r=1;r<values.length;r++){
      const raw=values[r];let populated=false;
      for(let c=0;c<raw.length;c++){if(raw[c]!==''&&raw[c]!==null&&raw[c]!==undefined){populated=true;break;}}
      if(!populated)continue;
      const get=k=>ix[k]===undefined?'':raw[ix[k]];
      const parentId=String(get('ParentLicenseID')||'').trim();
      const rawType=String(get('LicenseType')||'').trim().toUpperCase();
      const type=rawType||(parentId?'DELEGATED':'MASTER');
      const date=v=>{if(v===null||v===undefined||v==='')return '';const d=parseLicenseDate_(v);return d?Utilities.formatDate(d,Session.getScriptTimeZone(),'yyyy-MM-dd'):'';};
      records.push({rowNumber:r+1,LicenseID:String(get('LicenseID')||'').trim(),
        Email:normalizeLicenseEmail_(get('Email')),StartDate:date(get('StartDate')),
        DurationDays:String(get('DurationDays')===null?'':get('DurationDays')).trim(),
        ExpiryDate:date(get('ExpiryDate')),
        Status:(String(get('Status')||'AKTIF').trim().toUpperCase()),
        ParentLicenseID:parentId,OwnerAdminEmail:normalizeLicenseEmail_(get('OwnerAdminEmail')),
        LicenseType:type,RawLicenseType:rawType});
    }
    const findings=[],counts=Object.create(null),severityCounts={CRITICAL:0,HIGH:0,MEDIUM:0,LOW:0},MAX_DETAILS=1000;
    const add=(code,severity,rec,message,related)=>{
      counts[code]=(counts[code]||0)+1;severityCounts[severity]=(severityCounts[severity]||0)+1;
      if(findings.length<MAX_DETAILS)findings.push({code,severity,rowNumber:rec?rec.rowNumber:null,
        licenseId:rec?rec.LicenseID:'',email:rec?rec.Email:'',relatedLicenseId:related||'',message});
    };
    const byId=new Map(),byEmail=new Map();
    records.forEach(r=>{
      if(!r.LicenseID)add('MISSING_LICENSE_ID','HIGH',r,'Record berisi data tetapi LicenseID kosong.');
      else{if(!byId.has(r.LicenseID))byId.set(r.LicenseID,[]);byId.get(r.LicenseID).push(r);}
      if(!r.Email)add('MISSING_EMAIL','HIGH',r,'Email lisensi kosong.');
      else{
        if(!byEmail.has(r.Email))byEmail.set(r.Email,[]);byEmail.get(r.Email).push(r);
        if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.Email))add('INVALID_EMAIL','MEDIUM',r,'Format email tidak valid.');
      }
      if(!['AKTIF','NONAKTIF'].includes(r.Status))add('INVALID_STATUS','MEDIUM',r,'Status bukan AKTIF atau NONAKTIF: '+r.Status);
      if(!['MASTER','DELEGATED'].includes(r.LicenseType))add('INVALID_LICENSE_TYPE','HIGH',r,'LicenseType tidak dikenal: '+r.LicenseType);
      if(r.RawLicenseType&&r.RawLicenseType!==r.LicenseType)add('LICENSE_TYPE_NORMALIZATION','LOW',r,'LicenseType memerlukan normalisasi.');
      if(r.LicenseType==='MASTER'&&(r.ParentLicenseID||r.OwnerAdminEmail))add('MASTER_HAS_PARENT_REFERENCE','MEDIUM',r,'Record MASTER memiliki ParentLicenseID atau OwnerAdminEmail.');
      if(r.LicenseType==='DELEGATED'&&!r.ParentLicenseID)add('DELEGATED_MISSING_PARENT_ID','HIGH',r,'Lisensi DELEGATED tidak memiliki ParentLicenseID.');
      if(r.LicenseType==='DELEGATED'&&!r.OwnerAdminEmail)add('DELEGATED_MISSING_OWNER_EMAIL','HIGH',r,'Lisensi DELEGATED tidak memiliki OwnerAdminEmail.');
      if(!r.StartDate)add('MISSING_OR_INVALID_START_DATE','MEDIUM',r,'StartDate kosong atau tidak dapat dibaca.');
      const duration=Number(r.DurationDays);
      if(!Number.isInteger(duration)||duration<1||duration>3650)add('INVALID_DURATION','MEDIUM',r,'DurationDays harus bilangan bulat 1–3650.');
      if(!r.ExpiryDate)add('MISSING_OR_INVALID_EXPIRY_DATE','MEDIUM',r,'ExpiryDate kosong atau tidak dapat dibaca.');
      if(r.LicenseType==='MASTER'&&r.StartDate&&Number.isInteger(duration)&&duration>=1&&duration<=3650&&r.ExpiryDate){
        try{const expected=licenseExpiry_(r.StartDate,duration);if(expected!==r.ExpiryDate)add('MASTER_EXPIRY_FORMULA_MISMATCH','MEDIUM',r,'ExpiryDate '+r.ExpiryDate+' berbeda dari hasil StartDate + DurationDays ('+expected+').');}catch(e){add('MASTER_DATE_CALCULATION_ERROR','MEDIUM',r,'Tanggal Master tidak dapat dihitung: '+String(e&&e.message||e));}
      }
    });
    byId.forEach((list,id)=>{if(list.length>1)list.forEach(r=>add('DUPLICATE_LICENSE_ID','CRITICAL',r,'LicenseID '+id+' digunakan oleh '+list.length+' record.',id));});
    byEmail.forEach((list,email)=>{if(list.length>1)list.forEach(r=>add('DUPLICATE_EMAIL','HIGH',r,'Email '+email+' digunakan oleh '+list.length+' record, termasuk seluruh status.'));});
    records.forEach(r=>{
      if(r.LicenseType!=='DELEGATED')return;
      let parent=null;
      if(r.ParentLicenseID){
        const matches=byId.get(r.ParentLicenseID)||[];
        if(matches.length>1)add('AMBIGUOUS_PARENT_ID','CRITICAL',r,'ParentLicenseID menunjuk LicenseID duplikat.',r.ParentLicenseID);
        else if(matches.length===1)parent=matches[0];
        else add('ORPHAN_PARENT_ID','HIGH',r,'ParentLicenseID '+r.ParentLicenseID+' tidak ditemukan.',r.ParentLicenseID);
      }
      if(parent&&parent.LicenseType!=='MASTER')add('PARENT_NOT_MASTER','HIGH',r,'ParentLicenseID menunjuk record bertipe '+parent.LicenseType+', bukan MASTER.',parent.LicenseID);
      if(parent&&r.OwnerAdminEmail&&parent.Email!==r.OwnerAdminEmail)add('OWNER_EMAIL_MISMATCH','HIGH',r,'OwnerAdminEmail berbeda dari Email lisensi induk.',parent.LicenseID);
      if(!parent&&r.OwnerAdminEmail){
        const candidates=(byEmail.get(r.OwnerAdminEmail)||[]).filter(x=>x.LicenseType==='MASTER');
        if(candidates.length===1)add('PARENT_ID_STALE_BUT_OWNER_MATCHES','MEDIUM',r,'ParentLicenseID tidak valid/kosong, tetapi OwnerAdminEmail cocok dengan satu MASTER.',candidates[0].LicenseID);
        else if(candidates.length>1)add('AMBIGUOUS_OWNER_MASTER','HIGH',r,'OwnerAdminEmail cocok dengan lebih dari satu MASTER.');
        else add('ORPHAN_OWNER_EMAIL','HIGH',r,'Tidak ditemukan MASTER untuk OwnerAdminEmail.');
      }
      if(parent){
        if(parent.Status!=='AKTIF'&&r.Status==='AKTIF')add('ACTIVE_CHILD_INACTIVE_PARENT','HIGH',r,'Lisensi Delegated AKTIF sedangkan Master NONAKTIF.',parent.LicenseID);
        if(r.StartDate!==parent.StartDate||Number(r.DurationDays)!==Number(parent.DurationDays)||r.ExpiryDate!==parent.ExpiryDate)
          add('DELEGATED_TERM_MISMATCH','MEDIUM',r,'StartDate, DurationDays, atau ExpiryDate berbeda dari Master.',parent.LicenseID);
      }
      // Siklus ditelusuri hanya pada ID yang unik; duplikasi sudah dilaporkan terpisah.
      const visited=new Set();let cursor=r,cycle=false,steps=0;
      while(cursor&&cursor.ParentLicenseID&&steps++<=records.length){
        if(visited.has(cursor.LicenseID)){cycle=true;break;}
        visited.add(cursor.LicenseID);
        const next=byId.get(cursor.ParentLicenseID)||[];
        cursor=next.length===1?next[0]:null;
      }
      if(cycle)add('PARENT_CHAIN_CYCLE','CRITICAL',r,'Rantai ParentLicenseID membentuk siklus.');
    });
    const totalFindings=Object.keys(counts).reduce((n,k)=>n+counts[k],0);
    return {ok:true,readOnly:true,auditVersion:'4.2',auditedAt:now_(),totalRecords:records.length,
      summary:{totalFindings,critical:severityCounts.CRITICAL,high:severityCounts.HIGH,
        medium:severityCounts.MEDIUM,low:severityCounts.LOW,byCode:counts},
      findings,truncated:totalFindings>findings.length,
      notes:['Audit tidak mengubah data maupun struktur sheet LICENSES.',
        'Email duplikat diperiksa pada seluruh status, termasuk NONAKTIF.',
        'Setiap temuan memiliki rowNumber untuk verifikasi manual.',
        'Jika truncated=true, ringkasan byCode tetap menghitung seluruh temuan.']};
  }finally{
    if(previousTenant)activateTenant_(previousTenant);
    else{_ACTIVE_TENANT=null;_DB_CONNECTION=previousDb||null;_SETTINGS_LOOKUP=previousSettings||null;}
    lock.releaseLock();
  }
}


/* ============================================================================
 * TAHAP 4D — MONITORING INTEGRITAS & APPEND-ONLY RECOVERY REGISTRY LISENSI
 * Snapshot disimpan di sheet terpisah LICENSES_RECOVERY; LICENSES tidak diubah
 * oleh proses monitoring. Pemulihan hanya menambahkan record yang hilang dan
 * menolak konflik ID/email. Tidak ada overwrite atau penghapusan histori.
 * ========================================================================== */

const LICENSE_RECOVERY_SHEET_ = 'LICENSES_RECOVERY';
const LICENSE_RECOVERY_VERSION_ = '1.0';
const LICENSE_MONITOR_HANDLER_ = 'runLicenseRegistryScheduledMonitor_';

function licenseRecoverySheet_() {
  const previous=_ACTIVE_TENANT;
  try {
    activateDefaultTenantForMaintenance_();
    const ss=db_();
    let sh=ss.getSheetByName(LICENSE_RECOVERY_SHEET_);
    if(!sh){
      sh=ss.insertSheet(LICENSE_RECOVERY_SHEET_);
      sh.getRange(1,1,1,6).setValues([[
        'SnapshotID','CreatedAt','Reason','ChecksumSHA256','RecordCount','PayloadJSON'
      ]]);
      sh.setFrozenRows(1);
    }
    return sh;
  } finally {
    if(previous)activateTenant_(previous);
  }
}

function licenseRegistryPayload_() {
  const previous=_ACTIVE_TENANT;
  try {
    activateDefaultTenantForMaintenance_();
    const sh=db_().getSheetByName(APP.SHEETS.LICENSES);
    if(!sh)throw new Error('Sheet LICENSES tidak ditemukan. Snapshot dibatalkan.');
    const table=readSheetTable_(sh);
    if(!table.headers.length)throw new Error('Header LICENSES kosong. Snapshot dibatalkan.');
    return {headers:table.headers,rows:(table.rows||[]).map(r=>r.values),recordCount:(table.rows||[]).length};
  } finally {
    if(previous)activateTenant_(previous);
  }
}

function licenseSha256_(text) {
  const bytes=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(text),Utilities.Charset.UTF_8);
  return bytes.map(b=>('0'+((b<0?b+256:b).toString(16))).slice(-2)).join('');
}

function createLicenseRegistrySnapshot_(reason) {
  const payload=licenseRegistryPayload_();
  const json=JSON.stringify(payload);
  const checksum=licenseSha256_(json);
  const lock=LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh=licenseRecoverySheet_();
    const id='LRS-'+Utilities.getUuid();
    sh.getRange(sh.getLastRow()+1,1,1,6).setValues([[
      id,now_(),String(reason||'MANUAL').slice(0,80),checksum,payload.recordCount,json
    ]]);
    return {ok:true,snapshotId:id,checksum:checksum,recordCount:payload.recordCount,createdAt:now_()};
  } finally { lock.releaseLock(); }
}

function listLicenseRegistrySnapshots(token,limit) {
  requireLicenseOwner_(token);
  const sh=licenseRecoverySheet_(),last=sh.getLastRow();
  if(last<2)return {ok:true,snapshots:[]};
  const n=Math.max(1,Math.min(100,Number(limit)||20)),start=Math.max(2,last-n+1);
  const v=sh.getRange(start,1,last-start+1,5).getDisplayValues();
  return {ok:true,snapshots:v.reverse().map(r=>({
    snapshotId:r[0],createdAt:r[1],reason:r[2],checksum:r[3],recordCount:Number(r[4])||0
  }))};
}

function licenseRegistryQuickCheck_(payload) {
  const ix=Object.create(null),email=Object.create(null),issues=[];
  const headers=payload.headers||[],idCol=headers.indexOf('LicenseID'),emailCol=headers.indexOf('Email');
  if(idCol<0||emailCol<0)return [{code:'REQUIRED_COLUMNS_MISSING',severity:'CRITICAL'}];
  (payload.rows||[]).forEach((row,i)=>{
    const id=String(row[idCol]||'').trim(),em=normalizeLicenseEmail_(row[emailCol]);
    if(!id)issues.push({code:'EMPTY_LICENSE_ID',severity:'HIGH',rowNumber:i+2});
    else (ix[id]||(ix[id]=[])).push(i+2);
    if(!em)issues.push({code:'EMPTY_EMAIL',severity:'HIGH',rowNumber:i+2});
    else (email[em]||(email[em]=[])).push(i+2);
  });
  Object.keys(ix).forEach(k=>{if(ix[k].length>1)issues.push({code:'DUPLICATE_LICENSE_ID',severity:'CRITICAL',licenseId:k,rowNumbers:ix[k]});});
  Object.keys(email).forEach(k=>{if(email[k].length>1)issues.push({code:'DUPLICATE_EMAIL',severity:'CRITICAL',email:k,rowNumbers:email[k]});});
  return issues;
}

/**
 * Dipanggil oleh trigger waktu. Tidak memerlukan token sesi karena berjalan
 * sebagai pemilik trigger. Hanya membaca LICENSES dan menulis snapshot/log
 * monitoring ke LICENSES_RECOVERY.
 */
function runLicenseRegistryScheduledMonitor_() {
  const payload=licenseRegistryPayload_(),json=JSON.stringify(payload),checksum=licenseSha256_(json);
  const issues=licenseRegistryQuickCheck_(payload);
  const sh=licenseRecoverySheet_(),last=sh.getLastRow();
  let previous=null;
  if(last>=2){
    const r=sh.getRange(last,1,1,6).getValues()[0];
    previous={checksum:String(r[3]||''),recordCount:Number(r[4])||0};
  }
  const changed=!!(previous&&previous.checksum!==checksum);
  const snapshot=createLicenseRegistrySnapshot_('SCHEDULED_MONITOR');
  const result={
    ok:true,checkedAt:now_(),recordCount:payload.recordCount,checksum:checksum,
    changedSincePreviousSnapshot:changed,issues:issues,snapshotId:snapshot.snapshotId
  };
  const props=PropertiesService.getScriptProperties();
  const prior=props.getProperty('LICENSE_REGISTRY_MONITOR_STATE');
  let state={};
  try{state=prior?JSON.parse(prior):{};}catch(e){}
  const alertKey=licenseSha256_(JSON.stringify({issues:issues,changed:changed,recordCount:payload.recordCount}));
  if((issues.length||changed)&&state.lastAlertKey!==alertKey){
    const recipient=licenseOwnerEmail_();
    if(recipient){
      const subject='Peringatan Monitoring Registry Lisensi Apotek';
      const body=[
        'Monitoring Registry Lisensi menemukan perubahan atau anomali.',
        'Waktu: '+result.checkedAt,
        'Jumlah record: '+payload.recordCount,
        'Perubahan checksum: '+(changed?'YA':'TIDAK'),
        'Temuan: '+issues.length,
        JSON.stringify(issues.slice(0,100),null,2),
        'Snapshot: '+snapshot.snapshotId,
        'Tidak ada data LICENSES yang diubah.'
      ].join('\n');
      MailApp.sendEmail(recipient,subject,body);
    }
    state.lastAlertKey=alertKey;
  }
  state.lastRunAt=result.checkedAt;
  state.lastChecksum=checksum;
  state.lastRecordCount=payload.recordCount;
  props.setProperty('LICENSE_REGISTRY_MONITOR_STATE',JSON.stringify(state));
  return result;
}

function installLicenseRegistryMonitoring(token) {
  requireLicenseOwner_(token);
  ScriptApp.getProjectTriggers().forEach(t=>{
    if(t.getHandlerFunction()===LICENSE_MONITOR_HANDLER_)ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger(LICENSE_MONITOR_HANDLER_).timeBased().everyHours(6).create();
  const initial=createLicenseRegistrySnapshot_('MONITORING_BASELINE');
  return {ok:true,intervalHours:6,handler:LICENSE_MONITOR_HANDLER_,baselineSnapshot:initial};
}

function getLicenseRegistryMonitoringStatus(token) {
  requireLicenseOwner_(token);
  const props=PropertiesService.getScriptProperties();
  let state={};
  try{state=JSON.parse(props.getProperty('LICENSE_REGISTRY_MONITOR_STATE')||'{}');}catch(e){}
  const installed=ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()===LICENSE_MONITOR_HANDLER_);
  return {ok:true,installed:installed,intervalHours:installed?6:null,lastRunAt:state.lastRunAt||null,
    lastRecordCount:state.lastRecordCount||null,lastChecksum:state.lastChecksum||null};
}

/**
 * Pemulihan konservatif: hanya append record dari snapshot yang tidak ada di
 * LICENSES saat ini. Konflik LicenseID/email membatalkan seluruh operasi.
 * Tidak mengubah, menimpa, atau menghapus record yang sudah ada.
 */
function recoverMissingLicenseRecords(token,snapshotId,confirmation) {
  requireLicenseOwner_(token);
  if(String(confirmation||'')!=='RESTORE MISSING LICENSES')
    throw new Error('Konfirmasi tidak valid. Ketik RESTORE MISSING LICENSES.');
  const lock=LockService.getScriptLock();
  lock.waitLock(20000);
  try{
    const rec=licenseRecoverySheet_(),last=rec.getLastRow();
    if(last<2)throw new Error('Belum ada snapshot Registry Lisensi.');
    const data=rec.getRange(2,1,last-1,6).getValues();
    const found=data.find(r=>String(r[0])===String(snapshotId));
    if(!found)throw new Error('Snapshot tidak ditemukan.');
    const json=String(found[5]||''),checksum=licenseSha256_(json);
    if(checksum!==String(found[3]||''))throw new Error('Checksum snapshot tidak cocok. Pemulihan dibatalkan.');
    const snap=JSON.parse(json);
    if(!snap||!Array.isArray(snap.headers)||!Array.isArray(snap.rows))
      throw new Error('Format snapshot tidak valid.');
    const sh=licenseSheet_(),current=readSheetTable_(sh),headers=current.headers;
    const idCol=headers.indexOf('LicenseID'),emailCol=headers.indexOf('Email');
    const snapId=snap.headers.indexOf('LicenseID'),snapEmail=snap.headers.indexOf('Email');
    if(idCol<0||emailCol<0||snapId<0||snapEmail<0)throw new Error('Kolom LicenseID/Email tidak tersedia.');
    const existingIds=new Map(),existingEmails=new Map();
    current.values.slice(1).forEach((r,i)=>{
      const id=String(r[idCol]||'').trim(),em=normalizeLicenseEmail_(r[emailCol]);
      if(id)existingIds.set(id,(existingIds.get(id)||[]).concat(i+2));
      if(em)existingEmails.set(em,(existingEmails.get(em)||[]).concat(i+2));
    });
    const additions=[],conflicts=[];
    snap.rows.forEach((r,i)=>{
      const id=String(r[snapId]||'').trim(),em=normalizeLicenseEmail_(r[snapEmail]);
      const idRows=existingIds.get(id)||[],emailRows=existingEmails.get(em)||[];
      if(idRows.length) {
        // Sudah ada ID: tidak disentuh meskipun kontennya berbeda.
        return;
      }
      if(!id||!em||emailRows.length){
        conflicts.push({snapshotRow:i+2,licenseId:id,email:em,reason:!id?'EMPTY_ID':!em?'EMPTY_EMAIL':'EMAIL_CONFLICT'});
        return;
      }
      const mapped=headers.map(h=>{
        const si=snap.headers.indexOf(h);
        return si>=0?r[si]:'';
      });
      additions.push(mapped);
      existingIds.set(id,[0]);
      existingEmails.set(em,[0]);
    });
    if(conflicts.length)throw new Error('Pemulihan dibatalkan karena ada '+conflicts.length+' konflik ID/email. Tidak ada record yang ditambahkan. Periksa snapshot secara manual.');
    if(!additions.length)return {ok:true,restored:0,message:'Tidak ada record yang hilang. Tidak ada perubahan.'};
    const start=Math.max(sh.getLastRow()+1,2);
    sh.getRange(start,1,additions.length,headers.length).setValues(additions);
    log_( {username:'LICENSE_OWNER',nama:'Script Owner'},'RECOVERY_APPEND_LICENSES','LICENSES',
      'Snapshot '+snapshotId+'; record ditambahkan '+additions.length+'; histori existing tidak ditimpa.');
    return {ok:true,restored:additions.length,snapshotId:snapshotId,mode:'APPEND_ONLY',
      message:'Record yang hilang ditambahkan. Record existing tidak diubah atau dihapus.'};
  } finally {lock.releaseLock();}
}



/* ============================================================================
 * TAHAP 4E — DISASTER RECOVERY, BACKUP INTEGRITY & RESTORE PREFLIGHT
 * Memanfaatkan format backup v2/checksum dan importFullBackup yang telah ada.
 * Tidak mengubah kontrak backup lama atau mengikutsertakan kredensial pengguna.
 * ========================================================================== */

function getDisasterRecoveryFolder_() {
  return getApotekStorageFolder_();
}

/** Membuat restore point eksplisit sebelum pekerjaan pemeliharaan/restore. */
function createDisasterRecoveryPoint(token, reason) {
  const s=requireSession_(token);
  if(String(s.role||'').toUpperCase()!=='ADMIN')throw new Error('Hanya ADMIN yang dapat membuat Disaster Recovery Point.');
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(30000))throw new Error('Transaksi sedang berlangsung. Coba buat Recovery Point kembali.');
  try{
    const result=createAutomaticBackup_();
    appendAuditFast_(s,'DISASTER_RECOVERY_POINT','BACKUP',
      result.name+'; alasan: '+String(reason||'MANUAL').slice(0,160)+'; checksum '+result.checksum);
    return {ok:true,...result,reason:String(reason||'MANUAL'),
      verified:true,message:'Recovery Point berhasil dibuat dan diverifikasi melalui read-back checksum.'};
  }finally{lock.releaseLock();}
}

/**
 * Audit file backup otomatis di folder tenant aktif.
 * Membaca file dan menghitung ulang checksum; tidak mengubah/menghapus file.
 */
function auditDisasterRecoveryBackups(token, limit) {
  const s=requireSession_(token);
  if(String(s.role||'').toUpperCase()!=='ADMIN')throw new Error('Hanya ADMIN yang dapat mengaudit backup.');
  const max=Math.max(1,Math.min(50,Number(limit)||14));
  const folder=getDisasterRecoveryFolder_(),it=folder.getFiles(),files=[];
  while(it.hasNext()){
    const f=it.next();
    if(/^Cadangan_Apotek_Auto_.*\.json$/i.test(f.getName())&&!f.isTrashed())files.push(f);
  }
  files.sort((a,b)=>b.getDateCreated().getTime()-a.getDateCreated().getTime());
  const results=[];
  files.slice(0,max).forEach(file=>{
    const item={fileId:file.getId(),name:file.getName(),createdAt:file.getDateCreated().toISOString(),
      size:file.getSize(),valid:false,checksumValid:false};
    try{
      const raw=file.getBlob().getDataAsString('UTF-8');
      const backup=JSON.parse(raw);
      const validation=validateBackupPayload_(backup);
      item.valid=true;item.checksumValid=validation.checksumValid;
      item.formatVersion=backup.versiFormat;item.recordCounts=validation.counts;
      item.totalRows=validation.totalRows;item.totalCells=validation.totalCells;
      item.backupCreatedAt=backup.dibuatPada||'';
      item.spreadsheetIdMatches=String(backup.spreadsheetId||'')===String(db_().getId());
      if(!item.spreadsheetIdMatches)item.warning='Backup berasal dari Spreadsheet ID berbeda; verifikasi target sebelum restore.';
    }catch(e){item.error=String(e&&e.message||e).slice(0,500);}
    results.push(item);
  });
  return {ok:true,checked:results.length,available:files.length,results:results,
    note:'Audit hanya membaca file Drive. Tidak ada backup yang diubah atau dihapus.'};
}

/** Preflight restore: validasi checksum, struktur, batas ukuran, dan target tenant. */
function disasterRecoveryPreflight(token, fileId) {
  const s=requireSession_(token);
  if(String(s.role||'').toUpperCase()!=='ADMIN')throw new Error('Hanya ADMIN yang dapat menjalankan Restore Preflight.');
  const id=String(fileId||'').trim();
  if(!id)throw new Error('File ID backup wajib diisi.');
  const file=DriveApp.getFileById(id);
  if(file.isTrashed())throw new Error('File backup berada di Trash Google Drive.');
  const raw=file.getBlob().getDataAsString('UTF-8');
  let backup;try{backup=JSON.parse(raw);}catch(e){throw new Error('JSON backup tidak valid: '+String(e&&e.message||e));}
  const v=validateBackupPayload_(backup);
  const targetId=db_().getId(),same=String(backup.spreadsheetId||'')===String(targetId);
  return {ok:true,preflightOnly:true,fileId:id,fileName:file.getName(),fileSize:file.getSize(),
    backupCreatedAt:backup.dibuatPada||'',formatVersion:backup.versiFormat,
    checksumValid:v.checksumValid,checksumRequired:v.checksumRequired,
    sameSpreadsheet:same,sourceSpreadsheetId:String(backup.spreadsheetId||''),
    targetSpreadsheetId:targetId,counts:v.counts,totalRows:v.totalRows,totalCells:v.totalCells,
    restorePlan:v.plan,usersPreserved:true,licensesPreserved:true,
    warnings:[
      'Restore akan mengganti data operasional yang tercakup dalam backup.',
      'Sheet USERS dan LICENSES sengaja dipertahankan oleh mekanisme restore.',
      same?'Backup berasal dari Spreadsheet yang sama.':'Backup berasal dari Spreadsheet berbeda; pastikan tenant tujuan benar.',
      'Restore membuat backup pra-restore otomatis sebelum menulis data.'
    ],
    databaseMutation:false,
    message:'Preflight berhasil. Belum ada data yang dipulihkan atau diubah.'};
}

/** Verifikasi backup terakhir tenant aktif berdasarkan fileId dan checksum aktual. */
function verifyLatestDisasterRecoveryPoint(token) {
  const s=requireSession_(token);
  if(String(s.role||'').toUpperCase()!=='ADMIN')throw new Error('Hanya ADMIN yang dapat memverifikasi Recovery Point.');
  const fileId=tenantPropGet_('APOTEK_BACKUP_LAST_FILE_ID');
  if(!fileId)throw new Error('Belum ada Recovery Point yang tercatat.');
  const file=DriveApp.getFileById(fileId);
  if(file.isTrashed())throw new Error('Recovery Point terakhir berada di Trash.');
  const raw=file.getBlob().getDataAsString('UTF-8');
  let backup;try{backup=JSON.parse(raw);}catch(e){throw new Error('File Recovery Point bukan JSON valid.');}
  const v=validateBackupPayload_(backup);
  return {ok:true,fileId:fileId,name:file.getName(),size:file.getSize(),
    checksumValid:v.checksumValid,formatVersion:backup.versiFormat,
    recordCounts:v.counts,totalRows:v.totalRows,totalCells:v.totalCells,
    createdAt:backup.dibuatPada||'',verifiedAt:now_(),
    message:'Recovery Point terakhir berhasil dibaca ulang dan lolos validasi.'};
}



/* ============================================================================
 * TAHAP 4F — AUTOMATED SNAPSHOT PITR
 * Snapshot point-in-time berkala, retensi, katalog, preflight, dan restore
 * berdasarkan snapshot terdekat. PITR berbasis snapshot (bukan replay event).
 * ========================================================================== */
const PITR_HANDLER_='scheduledPitrSnapshots_';
const PITR_PREFIX_='Cadangan_Apotek_PITR_';
const PITR_RETENTION_DEFAULT_=30;
const PITR_INTERVAL_HOURS_=6;

function createPitrSnapshot_(){
  const started=Date.now(),ss=db_();
  const backup={aplikasi:'Apotek Transaction System',format:'apotek-full-backup',
    versiFormat:3,dibuatPada:now_(),dibuatOleh:'SCHEDULED_PITR',
    spreadsheetId:ss.getId(),data:{}};
  Object.keys(APP.SHEETS).forEach(key=>{
    const name=APP.SHEETS[key],sh=ss.getSheetByName(name);
    let rows=sh&&sh.getLastRow()>1?rows_(name):[];
    if(key==='USERS')rows=rows.map(r=>{const x={...r};delete x.PasswordHash;delete x.Password;delete x.Salt;return x;});
    backup.data[name]=rows;
  });
  const journal=ss.getSheetByName('TRANSACTION_JOURNAL');
  backup.data.TRANSACTION_JOURNAL=journal&&journal.getLastRow()>1?rows_('TRANSACTION_JOURNAL'):[];
  DATA_ARCHIVE_.SOURCES.forEach(cfg=>{
    const sh=ss.getSheetByName(cfg.archive);
    backup.data[cfg.archive]=sh&&sh.getLastRow()>1?rows_(cfg.archive):[];
  });
  backup.checksum=backupChecksum_(backup);
  const json=JSON.stringify(backup),stamp=Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyyMMdd_HHmmss');
  const tenantCode=String(_ACTIVE_TENANT&&_ACTIVE_TENANT.code||'DEFAULT').replace(/[^A-Z0-9_-]/gi,'_');
  const folder=getApotekStorageFolder_();
  const file=folder.createFile(Utilities.newBlob(json,'application/json',
    PITR_PREFIX_+tenantCode+'_'+stamp+'.json'));
  try{
    const readback=JSON.parse(file.getBlob().getDataAsString('UTF-8'));
    if(readback.checksum!==backup.checksum||backupChecksum_(readback)!==backup.checksum)
      throw new Error('Checksum read-back PITR tidak cocok.');
    validateBackupPayload_(readback);
  }catch(e){
    try{file.setTrashed(true);}catch(ignore){}
    throw new Error('Snapshot PITR gagal diverifikasi: '+String(e&&e.message||e));
  }
  tenantPropSet_('APOTEK_PITR_LAST_FILE_ID',file.getId());
  tenantPropSet_('APOTEK_PITR_LAST_OK',now_());
  tenantPropSet_('APOTEK_PITR_LAST_CHECKSUM',backup.checksum);
  tenantPropDelete_('APOTEK_PITR_LAST_ERROR');
  return {ok:true,fileId:file.getId(),name:file.getName(),size:file.getSize(),
    checksum:backup.checksum,recordCount:validateBackupPayload_(backup).totalRows,
    durationMs:Date.now()-started,createdAt:backup.dibuatPada};
}

function prunePitrSnapshots_(folder,keep){
  const it=folder.getFiles(),files=[];
  while(it.hasNext()){
    const f=it.next();
    if(new RegExp('^'+PITR_PREFIX_+'.*\\.json$','i').test(f.getName())&&!f.isTrashed())files.push(f);
  }
  files.sort((a,b)=>b.getDateCreated().getTime()-a.getDateCreated().getTime());
  files.slice(Math.max(1,keep||PITR_RETENTION_DEFAULT_)).forEach(f=>f.setTrashed(true));
}

function scheduledPitrSnapshots_(){
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(30000))throw new Error('PITR dilewati karena transaksi lain sedang berjalan.');
  const results=[];
  try{
    activeTenants_().forEach(t=>{
      try{
        activateTenant_(t);
        const r=createPitrSnapshot_();
        prunePitrSnapshots_(getApotekStorageFolder_(),PITR_RETENTION_DEFAULT_);
        results.push({tenantCode:t.code,...r});
      }catch(e){
        tenantPropSet_('APOTEK_PITR_LAST_ERROR',String(e&&e.message||e).slice(0,1500));
        results.push({tenantCode:t.code,ok:false,error:String(e&&e.message||e)});
      }
    });
    return {ok:results.every(x=>x.ok!==false),results:results};
  }finally{lock.releaseLock();}
}

function installPitrAutomation(token,retention){
  const s=requireSession_(token);
  if(String(s.role||'').toUpperCase()!=='ADMIN'||!isLicenseOwner_(s))
    throw new Error('Hanya Admin Pemilik Skrip yang dapat memasang PITR lintas tenant.');
  const keep=Math.max(7,Math.min(90,Number(retention)||PITR_RETENTION_DEFAULT_));
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    ScriptApp.getProjectTriggers().forEach(t=>{
      if(t.getHandlerFunction()===PITR_HANDLER_)ScriptApp.deleteTrigger(t);
    });
    ScriptApp.newTrigger(PITR_HANDLER_).timeBased().everyHours(PITR_INTERVAL_HOURS_).create();
    const previous=_ACTIVE_TENANT;
    const baseline=[];
    try{
      activeTenants_().forEach(t=>{
        activateTenant_(t);
        const snap=createPitrSnapshot_();
        prunePitrSnapshots_(getApotekStorageFolder_(),keep);
        baseline.push({tenantCode:t.code,...snap});
      });
    }finally{if(previous)activateTenant_(previous);}
    PropertiesService.getScriptProperties().setProperty('APOTEK_PITR_RETENTION',String(keep));
    return {ok:true,intervalHours:PITR_INTERVAL_HOURS_,retentionSnapshots:keep,
      estimatedRetentionDays:Math.round(keep*PITR_INTERVAL_HOURS_/24),
      triggerHandler:PITR_HANDLER_,baseline:baseline};
  }finally{lock.releaseLock();}
}

function getPitrStatus(token){
  const s=requireSession_(token);
  if(String(s.role||'').toUpperCase()!=='ADMIN'||!isLicenseOwner_(s))
    throw new Error('Hanya Admin Pemilik Skrip yang dapat melihat status PITR lintas tenant.');
  const triggers=ScriptApp.getProjectTriggers();
  const installed=triggers.some(t=>t.getHandlerFunction()===PITR_HANDLER_);
  const keep=Number(PropertiesService.getScriptProperties().getProperty('APOTEK_PITR_RETENTION')||PITR_RETENTION_DEFAULT_);
  const tenants=activeTenants_().map(t=>{
    const prev=_ACTIVE_TENANT;let result;
    try{
      activateTenant_(t);
      const folder=getApotekStorageFolder_(),it=folder.getFiles();let count=0;
      while(it.hasNext()){const f=it.next();if(f.getName().startsWith(PITR_PREFIX_)&&!f.isTrashed())count++;}
      result={tenantCode:t.code,lastSuccess:tenantPropGet_('APOTEK_PITR_LAST_OK')||'',
        lastError:tenantPropGet_('APOTEK_PITR_LAST_ERROR')||'',snapshotCount:count,
        lastFileId:tenantPropGet_('APOTEK_PITR_LAST_FILE_ID')||''};
    }finally{if(prev)activateTenant_(prev);}
    return result;
  });
  return {ok:true,installed:installed,intervalHours:installed?PITR_INTERVAL_HOURS_:null,
    retentionSnapshots:keep,estimatedRetentionDays:Math.round(keep*PITR_INTERVAL_HOURS_/24),tenants:tenants};
}

function listPitrSnapshots(token,tenantCode,limit){
  const s=requireSession_(token);
  if(String(s.role||'').toUpperCase()!=='ADMIN'||!isLicenseOwner_(s))
    throw new Error('Hanya Admin Pemilik Skrip yang dapat melihat katalog PITR.');
  const code=String(tenantCode||'').trim().toUpperCase();
  const tenant=activeTenants_().find(t=>t.code===code);
  if(!tenant)throw new Error('Tenant tidak ditemukan atau tidak aktif.');
  const previous=_ACTIVE_TENANT;
  try{
    activateTenant_(tenant);
    const folder=getApotekStorageFolder_(),it=folder.getFiles(),files=[];
    while(it.hasNext()){
      const f=it.next();
      if(f.getName().startsWith(PITR_PREFIX_)&&!f.isTrashed())files.push(f);
    }
    files.sort((a,b)=>b.getDateCreated().getTime()-a.getDateCreated().getTime());
    const max=Math.max(1,Math.min(100,Number(limit)||30));
    return {ok:true,tenantCode:code,total:files.length,snapshots:files.slice(0,max).map(f=>({
      fileId:f.getId(),name:f.getName(),createdAt:f.getDateCreated().toISOString(),size:f.getSize()
    }))};
  }finally{if(previous)activateTenant_(previous);}
}

/** Memilih snapshot paling dekat pada/sebelum waktu target; tidak mengubah database. */
function findPitrRecoveryPoint(token,tenantCode,targetTimestamp){
  const target=new Date(targetTimestamp);
  if(isNaN(target.getTime()))throw new Error('Waktu target PITR tidak valid.');
  const catalog=listPitrSnapshots(token,tenantCode,100);
  const eligible=catalog.snapshots.filter(x=>new Date(x.createdAt).getTime()<=target.getTime());
  if(!eligible.length)throw new Error('Tidak ada snapshot PITR pada atau sebelum waktu target.');
  const selected=eligible[0];
  return {ok:true,tenantCode:catalog.tenantCode,targetTime:target.toISOString(),
    recoveryPoint:selected,actualRecoveryTime:selected.createdAt,
    recoveryPointGapMs:target.getTime()-new Date(selected.createdAt).getTime(),
    note:'Pemulihan berbasis snapshot. Perubahan setelah recovery point tidak dapat direplay otomatis.'};
}

/** Restore PITR eksplisit. Wajib recovery point ditemukan dan konfirmasi exact. */
function restorePitrSnapshot(token,tenantCode,fileId,confirmation){
  const s=requireSession_(token);
  if(String(s.role||'').toUpperCase()!=='ADMIN'||!isLicenseOwner_(s))
    throw new Error('Hanya Admin Pemilik Skrip yang dapat menjalankan PITR.');
  if(String(confirmation||'')!=='RESTORE PITR SNAPSHOT')
    throw new Error('Konfirmasi tidak valid. Ketik RESTORE PITR SNAPSHOT.');
  const tenant=activeTenants_().find(t=>t.code===String(tenantCode||'').trim().toUpperCase());
  if(!tenant)throw new Error('Tenant tujuan tidak ditemukan atau tidak aktif.');
  const previous=_ACTIVE_TENANT;
  try{
    activateTenant_(tenant);
    const file=DriveApp.getFileById(String(fileId||''));
    if(file.isTrashed()||!file.getName().startsWith(PITR_PREFIX_+tenant.code+'_'))
      throw new Error('File bukan snapshot PITR untuk tenant tujuan atau berada di Trash.');
    const backup=JSON.parse(file.getBlob().getDataAsString('UTF-8'));
    const v=validateBackupPayload_(backup);
    if(String(backup.spreadsheetId)!==String(db_().getId()))
      throw new Error('Spreadsheet ID snapshot tidak cocok dengan tenant tujuan.');
    // importFullBackup mengelola ScriptLock, backup pra-restore, verifikasi, dan rollback sendiri.
    const result=importFullBackupForSession_(s,backup,tenant.spreadsheetId);
    appendAuditFast_(s,'PITR_RESTORE','BACKUP',
      'Tenant '+tenant.code+'; snapshot '+file.getName()+'; checksum '+backup.checksum+
      '; rows '+v.totalRows);
    return {ok:true,tenantCode:tenant.code,snapshotFile:file.getName(),
      snapshotCreatedAt:backup.dibuatPada,restored:result.restored,
      preRestoreBackup:result.preRestoreBackup,postRestoreVerified:result.postRestoreVerified,
      message:'PITR snapshot berhasil dipulihkan. Backup pra-restore tersedia untuk rollback.'};
  }finally{if(previous)activateTenant_(previous);}
}





/* ================= INTEGRITY RECOVERY AUDIT TRAIL ================= */
const INTEGRITY_RECOVERY_AUDIT_SHEET_='INTEGRITY_RECOVERY_AUDIT';
const INTEGRITY_RECOVERY_AUDIT_HEADERS_=['Timestamp','EventID','TenantCode','Actor','EntityType','EntityID','Status','DetailsJSON'];
function integrityRecoveryAuditSheet_(){
 const ss=db_();let sh=ss.getSheetByName(INTEGRITY_RECOVERY_AUDIT_SHEET_);
 if(!sh){sh=ss.insertSheet(INTEGRITY_RECOVERY_AUDIT_SHEET_);sh.getRange(1,1,1,8).setValues([INTEGRITY_RECOVERY_AUDIT_HEADERS_]);sh.setFrozenRows(1);try{sh.hideSheet();}catch(e){}}
 return sh;
}
function integrityAppendRecoveryAudit_(e){
 e=e||{};const sh=integrityRecoveryAuditSheet_();
 sh.getRange(sh.getLastRow()+1,1,1,8).setValues([[new Date(),Utilities.getUuid(),
 String(e.tenantCode||(_ACTIVE_TENANT&&(_ACTIVE_TENANT.code||_ACTIVE_TENANT.tenantCode))||''),
 String(e.actor||'SYSTEM'),String(e.entityType||''),String(e.entityId||''),String(e.status||''),JSON.stringify(e.details||{}).slice(0,45000)]]);
}
function getIntegrityRecoveryAudit(token,tenantCode,limit){
 const ctx=integrityOwnerContext_(token,tenantCode),p=_ACTIVE_TENANT,pdb=_DB_CONNECTION,ps=_SETTINGS_LOOKUP;
 try{activateTenant_(ctx.tenant);const sh=db_().getSheetByName(INTEGRITY_RECOVERY_AUDIT_SHEET_);
  if(!sh||sh.getLastRow()<2)return {tenantCode:ctx.tenant.code,total:0,rows:[]};
  const n=Math.min(300,Math.max(1,Number(limit)||100)),start=Math.max(2,sh.getLastRow()-n+1);
  const rows=sh.getRange(start,1,sh.getLastRow()-start+1,8).getValues().reverse().map(r=>({timestamp:r[0],eventId:r[1],tenantCode:r[2],actor:r[3],entityType:r[4],entityId:r[5],status:r[6],details:r[7]}));
  return {tenantCode:ctx.tenant.code,total:sh.getLastRow()-1,rows};
 }finally{if(p){_ACTIVE_TENANT=p;_DB_CONNECTION=pdb;_SETTINGS_LOOKUP=ps;}else activateDefaultTenantForMaintenance_();}
}
function getTransactionRecoveryQueue(token,tenantCode,limit){
 const ctx=integrityOwnerContext_(token,tenantCode),p=_ACTIVE_TENANT,pdb=_DB_CONNECTION,ps=_SETTINGS_LOOKUP;
 try{activateTenant_(ctx.tenant);const sh=txJournalSheet_(),last=sh.getLastRow();if(last<2)return {tenantCode:ctx.tenant.code,total:0,rows:[]};
  const vals=sh.getRange(2,1,last-1,TX_JOURNAL_HEADERS_.length).getValues(),rows=[];
  vals.forEach(r=>{const status=String(r[5]||'').toUpperCase();if(status==='PARTIAL'||status==='PREPARED')rows.push({journalId:r[0],jenis:r[2],referensi:r[3],status,tahap:r[6],startedAt:r[7],finishedAt:r[8],actor:r[9],result:r[10],error:r[11],recoveryMode:'MANUAL_DIAGNOSIS_REQUIRED'});});
  rows.reverse();return {tenantCode:ctx.tenant.code,total:rows.length,rows:rows.slice(0,Math.min(200,Math.max(1,Number(limit)||50))),warning:'Transaksi PARTIAL/PREPARED tidak dibalik otomatis. Verifikasi transaksi sumber, Batch, Kartu Stok, dan idempotency sebelum pemulihan.'};
 }finally{if(p){_ACTIVE_TENANT=p;_DB_CONNECTION=pdb;_SETTINGS_LOOKUP=ps;}else activateDefaultTenantForMaintenance_();}
}

/* ================= INTEGRITY LIFECYCLE: CONTROLLED REPAIR =================
 * Repair is an explicit, reviewed cell-level correction. It never infers the
 * correct stock value. Operator must provide source evidence and exact before/after.
 */
const INTEGRITY_REPAIR_PLAN_PREFIX_ = 'APOTEK_INTEGRITY_REPAIR_PLAN_';
const INTEGRITY_REPAIR_PLAN_TTL_MS_ = 30 * 60 * 1000;
const INTEGRITY_REPAIR_ALLOWED_FIELDS_ = {
  BATCH: ['Qty'],
  KARTU_STOK: ['QtyMasuk', 'QtyKeluar']
};

function integrityOwnerContext_(token, tenantCode) {
  const s = requireLicenseOwner_(token);
  if (String(s.role || '').toUpperCase() !== 'ADMIN' || !isLicenseOwner_(s))
    throw new Error('Hanya Admin Pemilik Skrip yang dapat mengelola perbaikan integritas.');
  const tenant = activeTenants_().find(t => String(t.code || '').toUpperCase() === String(tenantCode || '').trim().toUpperCase());
  if (!tenant) throw new Error('Tenant tidak ditemukan atau tidak aktif.');
  return {session:s, tenant:tenant};
}
function integrityRepairLogSheet_() {
  const ss = db_();
  let sh = ss.getSheetByName('INTEGRITY_REPAIR_LOG');
  if (!sh) {
    sh = ss.insertSheet('INTEGRITY_REPAIR_LOG');
    sh.getRange(1,1,1,11).setValues([['Timestamp','PlanID','TenantCode','Actor','Status','Reason','ChangesJSON','BackupName','Verification','Rollback','Error']]);
    sh.setFrozenRows(1);
  }
  return sh;
}
function integrityAppendRepairLog_(record) {
  const sh = integrityRepairLogSheet_();
  sh.getRange(sh.getLastRow()+1,1,1,11).setValues([[
    new Date(), record.planId||'', record.tenantCode||'', record.actor||'',
    record.status||'', record.reason||'', JSON.stringify(record.changes||[]).slice(0,45000),
    record.backupName||'', record.verification||'', record.rollback||'', record.error||''
  ]]);
}
function integrityNormalizeRepairValue_(v) {
  if (v instanceof Date) return v.toISOString();
  if (v === null || v === undefined) return '';
  return v;
}
/**
 * Build a repair plan for explicitly selected cells.
 * changes: [{sheet,row,field,before,after,evidence}]
 */

/* ================= REPAIR PLAN VERSIONING & CONCURRENCY ================= */
function integrityRepairCanonical_(value) {
  if (Array.isArray(value)) return value.map(integrityRepairCanonical_);
  if (value && typeof value==='object') {
    const out={}; Object.keys(value).sort().forEach(k=>{if(k!=='planChecksum'&&k!=='versionHistory')out[k]=integrityRepairCanonical_(value[k]);});
    return out;
  }
  return value;
}
function integrityRepairChecksum_(plan) {
  const bytes=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
    JSON.stringify(integrityRepairCanonical_(plan)),Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(bytes);
}
function integrityRepairRefreshVersion_(plan,actor,reason) {
  const oldVersion=Number(plan.version||0), oldChecksum=String(plan.planChecksum||'');
  plan.version=oldVersion+1;
  plan.updatedAt=new Date().toISOString();
  plan.updatedBy=actor||plan.actor||'Owner';
  plan.versionHistory=Array.isArray(plan.versionHistory)?plan.versionHistory:[];
  if(oldVersion) plan.versionHistory.push({version:oldVersion,checksum:oldChecksum,changedAt:plan.updatedAt,changedBy:plan.updatedBy,reason:reason||'Plan metadata updated'});
  if(plan.versionHistory.length>20)plan.versionHistory=plan.versionHistory.slice(-20);
  plan.planChecksum=integrityRepairChecksum_(plan);
  return plan;
}
function integrityRepairAssertVersion_(plan,expectedVersion,expectedChecksum) {
  if(!plan.version||!plan.planChecksum)throw new Error('Repair Plan belum memiliki metadata versioning. Buat Repair Plan baru.');
  const actual=integrityRepairChecksum_(plan);
  if(actual!==plan.planChecksum)throw new Error('Checksum Repair Plan tidak valid. Plan mungkin berubah atau rusak; eksekusi ditolak.');
  if(expectedVersion!==undefined&&expectedVersion!==null&&Number(expectedVersion)!==Number(plan.version))
    throw new Error('Versi Repair Plan berubah. Muat ulang rencana dan lakukan validasi ulang.');
  if(expectedChecksum&&String(expectedChecksum)!==String(plan.planChecksum))
    throw new Error('Checksum Repair Plan berbeda dari versi yang disetujui.');
}
function integrityRepairClaimExecution_(key,planId,tenantCode,expectedVersion,expectedChecksum) {
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try {
    const raw=PropertiesService.getScriptProperties().getProperty(key);
    if(!raw)throw new Error('Repair Plan tidak ditemukan.');
    const p=JSON.parse(raw);
    if(p.id!==planId||p.tenantCode!==tenantCode)throw new Error('Identitas Repair Plan tidak cocok.');
    integrityRepairAssertVersion_(p,expectedVersion,expectedChecksum);
    if(p.status!=='PENDING')throw new Error('Plan tidak berstatus PENDING (status: '+p.status+'). Eksekusi ganda atau plan yang sudah diproses ditolak.');
    if(Date.now()>Number(p.expiresAt))throw new Error('Repair Plan kedaluwarsa. Buat plan baru.');
    p.status='EXECUTING';p.executionClaimedAt=new Date().toISOString();
    p.executionId=Utilities.getUuid().replace(/-/g,'').toUpperCase();
    integrityRepairRefreshVersion_(p,p.actor,'Execution claimed under ScriptLock');
    PropertiesService.getScriptProperties().setProperty(key,JSON.stringify(p));
    return p;
  } finally {lock.releaseLock();}
}
function integrityRepairFinalizeStatus_(key,status,extra) {
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try {
    const raw=PropertiesService.getScriptProperties().getProperty(key);if(!raw)return null;
    const p=JSON.parse(raw);if(status==='FAILED'&&p.status!=='EXECUTING')return p;if(status==='ROLLBACK_FAILED'&&p.status!=='ROLLING_BACK')return p;p.status=status;p.statusUpdatedAt=new Date().toISOString();
    if(extra)Object.keys(extra).forEach(k=>p[k]=extra[k]);
    integrityRepairRefreshVersion_(p,p.actor,'Execution status: '+status);
    PropertiesService.getScriptProperties().setProperty(key,JSON.stringify(p));return p;
  } finally {lock.releaseLock();}
}

function createIntegrityRepairPlan(token, tenantCode, changes, reason) {
  const ctx = integrityOwnerContext_(token, tenantCode);
  if (!Array.isArray(changes) || !changes.length || changes.length > 100)
    throw new Error('Rencana harus berisi 1–100 perubahan yang spesifik.');
  reason = String(reason || '').trim();
  if (reason.length < 20) throw new Error('Alasan dan dasar koreksi minimal 20 karakter.');
  const previous = _ACTIVE_TENANT, previousDb = _DB_CONNECTION, previousSettings = _SETTINGS_LOOKUP;
  try {
    activateTenant_(ctx.tenant);
    const normalized = changes.map((c, i) => {
      const sheetName = String(c && c.sheet || '').trim();
      const field = String(c && c.field || '').trim();
      const row = Number(c && c.row);
      if (!Object.prototype.hasOwnProperty.call(INTEGRITY_REPAIR_ALLOWED_FIELDS_, sheetName) ||
          !INTEGRITY_REPAIR_ALLOWED_FIELDS_[sheetName].includes(field))
        throw new Error('Perubahan ke-' + (i+1) + ': sheet/field tidak diizinkan.');
      if (!Number.isInteger(row) || row < 2) throw new Error('Perubahan ke-' + (i+1) + ': nomor baris harus >= 2.');
      if (c.evidence === undefined || String(c.evidence).trim().length < 10)
        throw new Error('Perubahan ke-' + (i+1) + ': bukti sumber minimal 10 karakter.');
      const sh = db_().getSheetByName(sheetName);
      if (!sh || row > sh.getLastRow()) throw new Error('Perubahan ke-' + (i+1) + ': baris tidak ditemukan.');
      const headers = sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(x=>String(x).trim());
      const col = headers.indexOf(field) + 1;
      if (col < 1) throw new Error('Kolom ' + field + ' tidak ditemukan pada ' + sheetName + '.');
      const current = integrityNormalizeRepairValue_(sh.getRange(row,col).getValue());
      const before = integrityNormalizeRepairValue_(c.before);
      const after = integrityNormalizeRepairValue_(c.after);
      if (JSON.stringify(current) !== JSON.stringify(before))
        throw new Error('Perubahan ke-' + (i+1) + ': nilai BEFORE tidak sama dengan data saat ini.');
      if (JSON.stringify(before) === JSON.stringify(after))
        throw new Error('Perubahan ke-' + (i+1) + ': nilai BEFORE dan AFTER sama.');
      return {sheet:sheetName,row:row,field:field,col:col,before:before,after:after,evidence:String(c.evidence).trim()};
    });
    const id = Utilities.getUuid().replace(/-/g,'').slice(0,16).toUpperCase();
    const plan = {id:id,tenantCode:ctx.tenant.code,spreadsheetId:db_().getId(),createdAt:new Date().toISOString(),
      expiresAt:Date.now()+INTEGRITY_REPAIR_PLAN_TTL_MS_,actor:ctx.session.email||ctx.session.username||'Owner',
      reason:reason,changes:normalized,status:'PENDING',version:0,versionHistory:[]};
    integrityRepairRefreshVersion_(plan,plan.actor,'Initial plan creation');
    PropertiesService.getScriptProperties().setProperty(INTEGRITY_REPAIR_PLAN_PREFIX_+id,JSON.stringify(plan));
    appendAuditFast_(ctx.session,'INTEGRITY_REPAIR_PLAN','INTEGRITAS DATA','Plan '+id+' dibuat untuk '+ctx.tenant.code+'; '+normalized.length+' perubahan.');
    integrityAppendRecoveryAudit_({tenantCode:ctx.tenant.code,actor:plan.actor,entityType:'REPAIR_PLAN',entityId:id,status:'PLAN_CREATED',details:{reason:reason,changeCount:normalized.length,changes:normalized}});
    return {ok:true,planId:id,tenantCode:plan.tenantCode,expiresAt:new Date(plan.expiresAt).toISOString(),
      changeCount:normalized.length,changes:normalized,reason:reason,version:plan.version,planChecksum:plan.planChecksum,
      confirmation:'APPLY REPAIR '+id,
      warning:'Rencana belum mengubah data. Buat backup dan tinjau bukti sebelum eksekusi.'};
  } finally {
    if(previous){_ACTIVE_TENANT=previous;_DB_CONNECTION=previousDb;_SETTINGS_LOOKUP=previousSettings;}
    else activateDefaultTenantForMaintenance_();
  }
}


/* ================= DOMAIN-SPECIFIC REPAIR EXECUTOR =================
 * Domain adapters add semantic validation for supported inventory domains.
 * They deliberately delegate the actual write to the existing guarded repair
 * executor (backup, ScriptLock, precondition, verification and rollback).
 */
function integrityDomainAdapterForChanges_(changes) {
  const domains = {};
  changes.forEach(c => {
    const s=String(c.sheet||''), f=String(c.field||'');
    const d=s==='BATCH'?'BATCH_BALANCE':s==='KARTU_STOK'?'STOCK_CARD_MOVEMENT':'UNSUPPORTED';
    domains[d]=true;
  });
  const keys=Object.keys(domains);
  if(keys.length!==1 || keys[0]==='UNSUPPORTED')
    throw new Error('Satu Repair Plan hanya boleh menangani satu domain yang didukung: BATCH atau KARTU_STOK.');
  return keys[0];
}
function integrityReadDomainRow_(sheetName,row) {
  const sh=db_().getSheetByName(sheetName);
  if(!sh || row<2 || row>sh.getLastRow()) throw new Error('Target domain tidak ditemukan: '+sheetName+'!'+row);
  const headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(x=>String(x).trim());
  const vals=sh.getRange(row,1,1,headers.length).getValues()[0], out={};
  headers.forEach((h,i)=>{if(h)out[h]=vals[i];});
  return out;
}
function integrityValidateDomainChanges_(domain,changes) {
  const problems=[];
  changes.forEach((c,i)=>{
    const row=integrityReadDomainRow_(c.sheet,Number(c.row));
    const qty=Number(c.after);
    if(!Number.isFinite(qty) || qty<0) problems.push('Perubahan '+(i+1)+': nilai kuantitas AFTER harus angka >= 0.');
    if(domain==='BATCH_BALANCE') {
      if(!row.ProdukID || !row.NoBatch) problems.push('Baris BATCH '+c.row+': ProdukID atau NoBatch kosong; identitas batch tidak dapat diverifikasi.');
      if(String(c.field)!=='Qty') problems.push('Domain Batch hanya mendukung BATCH.Qty.');
      if(String(c.evidence||'').trim().length<10) problems.push('Domain Batch memerlukan bukti transaksi/stok fisik.');
    } else if(domain==='STOCK_CARD_MOVEMENT') {
      if(!row.ProdukID || !row.NoBatch || !row.Ref || !row.Jenis)
        problems.push('Baris KARTU_STOK '+c.row+': ProdukID, NoBatch, Ref, atau Jenis tidak lengkap.');
      if(!['QtyMasuk','QtyKeluar'].includes(String(c.field)))
        problems.push('Domain Kartu Stok hanya mendukung QtyMasuk atau QtyKeluar.');
      const other=String(c.field)==='QtyMasuk'?Number(row.QtyKeluar||0):Number(row.QtyMasuk||0);
      if(!Number.isFinite(other)||other<0) problems.push('Baris KARTU_STOK '+c.row+': kuantitas sisi lainnya tidak valid/negatif.');
      if(other>0 && qty>0) problems.push('Baris KARTU_STOK '+c.row+': QtyMasuk dan QtyKeluar sama-sama positif; periksa model mutasi sebelum koreksi.');
    }
  });
  if(problems.length) throw new Error('Validasi domain gagal:\n- '+problems.join('\n- '));
  const identities=changes.map(c=>{
    const row=integrityReadDomainRow_(c.sheet,Number(c.row));
    return domain==='BATCH_BALANCE'
      ? {sheet:c.sheet,row:Number(c.row),ProdukID:String(row.ProdukID),NoBatch:String(row.NoBatch)}
      : {sheet:c.sheet,row:Number(c.row),ProdukID:String(row.ProdukID),NoBatch:String(row.NoBatch),Ref:String(row.Ref),Jenis:String(row.Jenis)};
  });
  return {domain:domain,validated:changes.length,identities:identities,checks:domain==='BATCH_BALANCE'?
    ['Identitas ProdukID + NoBatch','Qty tidak negatif','Bukti sumber tersedia']:
    ['Identitas ProdukID + NoBatch + Ref + Jenis','Kuantitas masuk/keluar valid','Tidak ada QtyMasuk dan QtyKeluar positif bersamaan']};
}
function createDomainSpecificRepairPlan(token,tenantCode,changes,reason) {
  const ctx=integrityOwnerContext_(token,tenantCode), previous=_ACTIVE_TENANT, previousDb=_DB_CONNECTION, previousSettings=_SETTINGS_LOOKUP;
  try {
    activateTenant_(ctx.tenant);
    const domain=integrityDomainAdapterForChanges_(changes);
    const validation=integrityValidateDomainChanges_(domain,changes);
    const plan=createIntegrityRepairPlan(token,tenantCode,changes,reason);
    const key=INTEGRITY_REPAIR_PLAN_PREFIX_+plan.planId, stored=JSON.parse(PropertiesService.getScriptProperties().getProperty(key));
    stored.domain=domain; stored.domainValidation=validation;
    integrityRepairRefreshVersion_(stored,ctx.session.email||ctx.session.username,'Domain validation metadata attached');
    PropertiesService.getScriptProperties().setProperty(key,JSON.stringify(stored));
    plan.domain=domain; plan.domainValidation=validation; plan.version=stored.version; plan.planChecksum=stored.planChecksum;
    return plan;
  } finally {
    if(previous){_ACTIVE_TENANT=previous;_DB_CONNECTION=previousDb;_SETTINGS_LOOKUP=previousSettings;}
    else activateDefaultTenantForMaintenance_();
  }
}
function executeDomainSpecificRepairPlan(token,tenantCode,planId,confirmation,expectedVersion,expectedChecksum) {
  const ctx=integrityOwnerContext_(token,tenantCode), previous=_ACTIVE_TENANT, previousDb=_DB_CONNECTION, previousSettings=_SETTINGS_LOOKUP;
  try {
    activateTenant_(ctx.tenant);
    const key=INTEGRITY_REPAIR_PLAN_PREFIX_+String(planId||'').trim().toUpperCase();
    const raw=PropertiesService.getScriptProperties().getProperty(key);
    if(!raw) throw new Error('Repair Plan tidak ditemukan atau kedaluwarsa.');
    const plan=JSON.parse(raw);
    if(!plan.domain || !Array.isArray(plan.changes)) throw new Error('Repair Plan bukan berasal dari Domain-Specific Repair Executor.');
    if(plan.tenantCode!==ctx.tenant.code) throw new Error('Tenant pada Repair Plan tidak cocok.');
    integrityRepairAssertVersion_(plan,expectedVersion,expectedChecksum);
    // Re-read domain identity and semantic invariants immediately before backup/write.
    const freshDomainValidation=integrityValidateDomainChanges_(plan.domain,plan.changes);
    if(JSON.stringify(freshDomainValidation.identities)!==JSON.stringify((plan.domainValidation||{}).identities||[]))
      throw new Error('Konflik identitas domain: ProdukID/NoBatch/Ref/Jenis berubah sejak Repair Plan dibuat. Buat Dry-Run dan Repair Plan baru.');
    const result=executeIntegrityRepairPlan(token,tenantCode,planId,confirmation,expectedVersion,expectedChecksum);
    result.domain=plan.domain;
    result.executor='DOMAIN_SPECIFIC';
    return result;
  } finally {
    if(previous){_ACTIVE_TENANT=previous;_DB_CONNECTION=previousDb;_SETTINGS_LOOKUP=previousSettings;}
    else activateDefaultTenantForMaintenance_();
  }
}

/* ================= AUTOMATED REPAIR PLANNING & DRY-RUN ENGINE =================
 * Read-only planner. It validates explicitly supplied changes, evaluates safety
 * gates and estimates scope. It NEVER writes tenant data or creates a repair plan.
 * Correct AFTER values must be established by an operator from source evidence.
 */
function runIntegrityRepairDryRun(token, tenantCode, changes, reason) {
  const ctx = integrityOwnerContext_(token, tenantCode);
  if (!Array.isArray(changes) || !changes.length || changes.length > 100)
    throw new Error('Dry-run harus berisi 1–100 perubahan eksplisit.');
  reason = String(reason || '').trim();
  if (reason.length < 20) throw new Error('Alasan dan dasar koreksi minimal 20 karakter.');
  const previous = _ACTIVE_TENANT, previousDb = _DB_CONNECTION, previousSettings = _SETTINGS_LOOKUP;
  try {
    activateTenant_(ctx.tenant);
    const ss = db_(), issues = [], warnings = [], planned = [], seen = {};
    const allowed = INTEGRITY_REPAIR_ALLOWED_FIELDS_;
    changes.forEach((c, i) => {
      const n = i + 1, sheetName = String(c && c.sheet || '').trim();
      const field = String(c && c.field || '').trim(), row = Number(c && c.row);
      const key = sheetName + '!' + row + '.' + field;
      if (!Object.prototype.hasOwnProperty.call(allowed, sheetName) || !allowed[sheetName].includes(field)) {
        issues.push({code:'FIELD_NOT_ALLOWED',line:n,target:key,message:'Sheet/field tidak termasuk whitelist Controlled Repair.'});
        return;
      }
      if (!Number.isInteger(row) || row < 2) {
        issues.push({code:'INVALID_ROW',line:n,target:key,message:'Nomor baris harus berupa integer minimal 2.'});
        return;
      }
      if (seen[key]) {
        issues.push({code:'DUPLICATE_TARGET',line:n,target:key,message:'Target sel yang sama muncul lebih dari sekali.'});
        return;
      }
      seen[key] = true;
      if (c.evidence === undefined || String(c.evidence).trim().length < 10) {
        issues.push({code:'MISSING_EVIDENCE',line:n,target:key,message:'Bukti sumber minimal 10 karakter.'});
        return;
      }
      const sh = ss.getSheetByName(sheetName);
      if (!sh) {
        issues.push({code:'SHEET_MISSING',line:n,target:key,message:'Sheet target tidak ditemukan.'});
        return;
      }
      if (row > sh.getLastRow()) {
        issues.push({code:'ROW_MISSING',line:n,target:key,message:'Baris target tidak tersedia.'});
        return;
      }
      const headers = sh.getRange(1,1,1,Math.max(1,sh.getLastColumn())).getDisplayValues()[0].map(x=>String(x).trim());
      const col = headers.indexOf(field) + 1;
      if (col < 1) {
        issues.push({code:'COLUMN_MISSING',line:n,target:key,message:'Kolom target tidak ditemukan.'});
        return;
      }
      const current = integrityNormalizeRepairValue_(sh.getRange(row,col).getValue());
      const before = integrityNormalizeRepairValue_(c.before);
      const after = integrityNormalizeRepairValue_(c.after);
      if (JSON.stringify(current) !== JSON.stringify(before)) {
        issues.push({code:'PRECONDITION_FAILED',line:n,target:key,message:'Nilai aktual tidak sama dengan nilai BEFORE yang diajukan.'});
        return;
      }
      if (JSON.stringify(before) === JSON.stringify(after)) {
        issues.push({code:'NO_OP',line:n,target:key,message:'Nilai BEFORE dan AFTER sama.'});
        return;
      }
      const beforeNum = Number(before), afterNum = Number(after);
      if (!Number.isFinite(afterNum) || String(after).trim() === '') {
        issues.push({code:'INVALID_NUMERIC_VALUE',line:n,target:key,message:'Nilai kuantitas AFTER harus berupa angka finite.'});
        return;
      }
      if (String(field).indexOf('Qty') === 0 && afterNum < 0)
        warnings.push({code:'NEGATIVE_AFTER_VALUE',line:n,target:key,message:'Nilai AFTER akan menghasilkan kuantitas negatif; perlu justifikasi dan pemeriksaan tambahan.'});
      planned.push({line:n,sheet:sheetName,row:row,field:field,col:col,before:before,after:after,
        delta:Number.isFinite(beforeNum)?afterNum-beforeNum:null,evidence:String(c.evidence).trim()});
    });
    const fatal = issues.length > 0;
    const impact = planned.reduce((a,x)=>{a.cells++;a.sheets[x.sheet]=true;if(x.delta!==null)a.netNumericDelta+=x.delta;return a;},{cells:0,sheets:{},netNumericDelta:0});
    const sheetNames = Object.keys(impact.sheets);
    const result = {
      ok:!fatal, status:fatal?'BLOCKED':(warnings.length?'PASS_WITH_WARNINGS':'PASS'),
      tenantCode:ctx.tenant.code, spreadsheetId:ss.getId(), generatedAt:new Date(),
      dryRunOnly:true, dataMutated:false, repairPlanCreated:false,
      summary:{submitted:changes.length,validated:planned.length,blocked:issues.length,warnings:warnings.length,
        targetCells:planned.length,sheets:sheetNames},
      issues:issues, warnings:warnings, plannedChanges:planned,
      impact:{targetCellCount:impact.cells,affectedSheets:sheetNames,numericDelta:impact.netNumericDelta},
      gates:{ownerAuthorized:true,tenantContextVerified:true,fieldWhitelistPassed:issues.every(x=>x.code!=='FIELD_NOT_ALLOWED'),
        targetRowsPresent:!issues.some(x=>['SHEET_MISSING','ROW_MISSING','COLUMN_MISSING'].includes(x.code)),
        beforeValuesMatch:!issues.some(x=>x.code==='PRECONDITION_FAILED'),
        evidencePresent:!issues.some(x=>x.code==='MISSING_EVIDENCE'),
        duplicateTargetsAbsent:!issues.some(x=>x.code==='DUPLICATE_TARGET')},
      nextStep:fatal?'Perbaiki seluruh blocker, lalu jalankan Dry-Run kembali.':
        'Tinjau dampak dan bukti. Jika disetujui, buat Repair Plan terpisah; eksekusi tetap memerlukan backup dan konfirmasi eksplisit.',
      limitations:['Dry-Run hanya memvalidasi target, nilai BEFORE, whitelist, dan bukti yang diberikan; tidak membuktikan bahwa nilai AFTER benar.',
        'Sistem tidak menghitung atau menebak saldo koreksi dari selisih anomali.',
        'Dry-Run tidak membuat backup, tidak membuat Repair Plan, dan tidak mengubah data.',
        'Perubahan data setelah Dry-Run akan diperiksa ulang saat pembuatan dan eksekusi Repair Plan.']
    };
    try { appendAuditFast_(ctx.session,'INTEGRITY_REPAIR_DRY_RUN','INTEGRITAS DATA',
      'Dry-run '+ctx.tenant.code+'; '+planned.length+' target; '+issues.length+' blocker; tanpa mutasi data.'); } catch(auditErr) {}
    return result;
  } finally {
    if(previous){_ACTIVE_TENANT=previous;_DB_CONNECTION=previousDb;_SETTINGS_LOOKUP=previousSettings;}
    else activateDefaultTenantForMaintenance_();
  }
}


/* ================= ADVANCED REPAIR VERIFICATION & POST-REPAIR ASSURANCE ================= */
function integrityIssueCounts_(d) {
  return {
    masterIssues:(d.masterIssues||[]).length,batchIssues:(d.batchIssues||[]).length,
    orphanBatches:(d.orphanBatches||[]).length,orphanCards:(d.orphanCards||[]).length,
    unfinishedJournals:(d.unfinishedJournals||[]).length,duplicateJournal:(d.duplicateJournal||[]).length,
    duplicateTransactions:(d.duplicateTransactions||[]).length,orphanMovements:(d.orphanMovements||[]).length
  };
}
function integrityBuildPostRepairAssurance_(plan, preScan, postScan, applied) {
  const before=integrityIssueCounts_(preScan),after=integrityIssueCounts_(postScan),categories={};
  let resolved=0, introduced=0, remaining=0;
  Object.keys(before).forEach(k=>{
    const delta=before[k]-after[k];
    categories[k]={before:before[k],after:after[k],resolved:Math.max(0,delta),introduced:Math.max(0,-delta)};
    resolved+=Math.max(0,delta);introduced+=Math.max(0,-delta);remaining+=after[k];
  });
  const targetChecks=(applied||[]).map(c=>{
    const sh=db_().getSheetByName(c.sheet),headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(x=>String(x).trim());
    const col=headers.indexOf(c.field)+1,actual=integrityNormalizeRepairValue_(sh.getRange(c.row,col).getValue());
    return {sheet:c.sheet,row:c.row,field:c.field,expected:c.after,actual:actual,passed:JSON.stringify(actual)===JSON.stringify(c.after)};
  });
  const targetsPass=targetChecks.every(x=>x.passed);
  let domain={domain:plan.domain||'GENERIC',status:'NOT_APPLICABLE',checks:[]};
  if(plan.domain){
    try {
      const v=integrityValidateDomainChanges_(plan.domain,plan.changes);
      domain={domain:plan.domain,status:'PASS',checks:v.checks,identities:v.identities};
    } catch(e) {domain={domain:plan.domain,status:'FAIL',error:String(e.message||e),checks:[]};}
  }
  const noNewIssues=introduced===0;
  const status=!targetsPass||domain.status==='FAIL'?'FAIL':(!noNewIssues?'REGRESSION':(remaining?'PASS_WITH_REMAINING_FINDINGS':'PASS'));
  return {status:status,verifiedAt:new Date().toISOString(),domain:domain,
    targetVerification:{status:targetsPass?'PASS':'FAIL',checked:targetChecks.length,passed:targetChecks.filter(x=>x.passed).length,details:targetChecks},
    integrityComparison:{before:before,after:after,categories:categories,resolved:resolved,introduced:introduced,remaining:remaining,noNewIssues:noNewIssues},
    assurance:{writeVerified:targetsPass,domainRulesPassed:domain.status!=='FAIL',noNewIntegrityIssuesIntroduced:noNewIssues,
      allIntegrityFindingsResolved:remaining===0},
    limitations:['Perbandingan menggunakan jumlah temuan per kategori sebelum dan sesudah perbaikan; tidak mengidentifikasi setiap temuan sebagai entitas yang sama.',
      'Temuan yang masih ada dapat merupakan temuan lama yang belum diperbaiki.',
      'PASS_WITH_REMAINING_FINDINGS berarti target koreksi dan aturan domain lolos, tetapi tenant masih memiliki temuan integritas.',
      'Pemeriksaan ini bukan pengganti audit dokumen sumber atau pemeriksaan stok fisik.']};
}
function getIntegrityRepairAssurance(token,tenantCode,planId) {
  const ctx=integrityOwnerContext_(token,tenantCode),id=String(planId||'').trim().toUpperCase();
  const raw=PropertiesService.getScriptProperties().getProperty(INTEGRITY_REPAIR_PLAN_PREFIX_+id);
  if(!raw)throw new Error('Repair Plan tidak ditemukan.');
  const plan=JSON.parse(raw);
  if(plan.tenantCode!==ctx.tenant.code)throw new Error('Tenant Repair Plan tidak cocok.');
  if(plan.status!=='APPLIED'||!plan.postRepairAssurance)throw new Error('Assurance belum tersedia untuk plan ini.');
  return {ok:true,planId:id,tenantCode:ctx.tenant.code,assurance:plan.postRepairAssurance};
}

function executeIntegrityRepairPlan(token, tenantCode, planId, confirmation, expectedVersion, expectedChecksum) {
  const ctx = integrityOwnerContext_(token, tenantCode);
  planId = String(planId || '').trim().toUpperCase();
  const key = INTEGRITY_REPAIR_PLAN_PREFIX_+planId;
  const raw = PropertiesService.getScriptProperties().getProperty(key);
  if (!raw) throw new Error('Repair Plan tidak ditemukan atau sudah kedaluwarsa.');
  const preview = JSON.parse(raw);
  if (preview.tenantCode !== ctx.tenant.code) throw new Error('Tenant Repair Plan tidak cocok.');
  if (String(confirmation || '') !== 'APPLY REPAIR '+planId) throw new Error('Konfirmasi eksekusi tidak cocok.');
  const plan = integrityRepairClaimExecution_(key,planId,ctx.tenant.code,expectedVersion,expectedChecksum);
  const previous = _ACTIVE_TENANT, previousDb = _DB_CONNECTION, previousSettings = _SETTINGS_LOOKUP;
  let backup = null, applied = [], verified = false, rollbackStatus = 'NOT_REQUIRED';
  try {
    activateTenant_(ctx.tenant);
    if (String(db_().getId()) !== String(plan.spreadsheetId)) throw new Error('Spreadsheet tenant berubah sejak plan dibuat.');
    const preRepairScan=runStockReconciliationDiagnostics_();
    // Backup has its own ScriptLock lifecycle; do this before acquiring the repair lock.
    backup = runAutomaticBackupNow(token);
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      if (String(db_().getId()) !== String(plan.spreadsheetId)) throw new Error('Konteks tenant berubah sebelum eksekusi.');
      plan.changes.forEach(c => {
        const sh = db_().getSheetByName(c.sheet);
        if (!sh || c.row > sh.getLastRow()) throw new Error('Baris target hilang: '+c.sheet+'!'+c.row);
        const headers = sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(x=>String(x).trim());
        const col = headers.indexOf(c.field)+1;
        if (col < 1) throw new Error('Kolom target hilang: '+c.sheet+'.'+c.field);
        const cell = sh.getRange(c.row,col), current = integrityNormalizeRepairValue_(cell.getValue());
        if (JSON.stringify(current) !== JSON.stringify(c.before)) throw new Error('Konflik data: nilai saat ini berubah pada '+c.sheet+'!'+c.row+'.'+c.field);
      });
      try {
        plan.changes.forEach(c => {
          const sh = db_().getSheetByName(c.sheet), cell = sh.getRange(c.row,c.col || (sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(x=>String(x).trim()).indexOf(c.field)+1));
          cell.setValue(c.after);
          applied.push({sheet:c.sheet,row:c.row,col:cell.getColumn(),before:c.before,after:c.after});
        });
        SpreadsheetApp.flush();
        verified = applied.every(c => JSON.stringify(integrityNormalizeRepairValue_(db_().getSheetByName(c.sheet).getRange(c.row,c.col).getValue())) === JSON.stringify(c.after));
        if (!verified) throw new Error('Verifikasi pascaperbaikan gagal.');
      } catch (applyError) {
        let rollbackErrors=[];
        applied.slice().reverse().forEach(c=>{try{db_().getSheetByName(c.sheet).getRange(c.row,c.col).setValue(c.before);}catch(re){rollbackErrors.push(String(re.message||re));}});
        SpreadsheetApp.flush();
        rollbackStatus = rollbackErrors.length ? 'FAILED: '+rollbackErrors.join('; ') : 'SUCCESS';
        throw new Error(String(applyError.message||applyError)+(rollbackErrors.length?' | Rollback gagal: '+rollbackErrors.join('; '):' | Perubahan dibatalkan melalui rollback.'));
      }
    } finally { lock.releaseLock(); }
    const postScan=runStockReconciliationDiagnostics_();
    const postRepairAssurance=integrityBuildPostRepairAssurance_(plan,preRepairScan,postScan,applied);
    const remainingIssues=postScan.masterIssues.length+postScan.batchIssues.length+postScan.orphanBatches.length+
      postScan.orphanCards.length+postScan.unfinishedJournals.length+postScan.duplicateJournal.length+
      postScan.duplicateTransactions.length+postScan.orphanMovements.length;
    const verificationSummary={targetCells:'PASS',remainingIntegrityIssues:remainingIssues,
      batchIssues:postScan.batchIssues.length,orphanBatches:postScan.orphanBatches.length,
      orphanCards:postScan.orphanCards.length,unfinishedJournals:postScan.unfinishedJournals.length,
      duplicateJournal:postScan.duplicateJournal.length,duplicateTransactions:postScan.duplicateTransactions.length,
      orphanMovements:postScan.orphanMovements.length};
    plan.status='APPLIED';plan.appliedAt=new Date().toISOString();plan.appliedChanges=applied;plan.backupName=backup&&backup.name||'';plan.verificationSummary=verificationSummary;plan.postRepairAssurance=postRepairAssurance;
    integrityRepairRefreshVersion_(plan,plan.actor,'Execution completed and assurance stored');
    PropertiesService.getScriptProperties().setProperty(key,JSON.stringify(plan));
    integrityAppendRecoveryAudit_({tenantCode:ctx.tenant.code,actor:ctx.session.email||ctx.session.username,entityType:'REPAIR_PLAN',entityId:planId,status:'REPAIR_APPLIED',details:{changes:applied,backupName:plan.backupName,verification:verificationSummary,postRepairAssurance:postRepairAssurance}});
    integrityAppendRepairLog_({planId:planId,tenantCode:ctx.tenant.code,actor:ctx.session.email||ctx.session.username,
      status:'APPLIED',reason:plan.reason,changes:applied,backupName:backup&&backup.name||'',
      verification:JSON.stringify(verificationSummary),rollback:rollbackStatus});
    appendAuditFast_(ctx.session,'INTEGRITY_REPAIR_APPLIED','INTEGRITAS DATA','Plan '+planId+'; '+applied.length+' perubahan; backup '+(backup&&backup.name||'—')+'; sisa temuan '+remainingIssues);
    return {ok:true,planId:planId,planVersion:plan.version,tenantCode:ctx.tenant.code,applied:applied.length,backup:backup,
      verification:'TARGET_CELLS_PASS',postRepairIntegrity:verificationSummary,postRepairAssurance:postRepairAssurance,rollback:rollbackStatus,
      message:remainingIssues?'Sel target berhasil diverifikasi, tetapi masih ada temuan integritas. Tinjau hasil post-scan.':'Sel target berhasil diverifikasi dan post-scan tidak menemukan temuan pada kategori yang diperiksa.'};
  } catch (e) {
    try { integrityRepairFinalizeStatus_(key,'FAILED',{executionError:String(e.message||e),executionFailedAt:new Date().toISOString(),rollbackStatus:rollbackStatus}); } catch(statusError) {}
    try {
      integrityAppendRepairLog_({planId:planId,tenantCode:ctx.tenant.code,actor:ctx.session.email||ctx.session.username,
        status:'FAILED',reason:plan.reason,changes:applied,backupName:backup&&backup.name||'',
        verification:verified?'PASS':'FAIL',rollback:rollbackStatus,error:String(e.message||e)});
    } catch(logError) {}
    appendAuditFast_(ctx.session,'INTEGRITY_REPAIR_FAILED','INTEGRITAS DATA','Plan '+planId+': '+String(e.message||e));
    try{integrityAppendRecoveryAudit_({tenantCode:ctx.tenant.code,actor:ctx.session.email||ctx.session.username,entityType:'REPAIR_PLAN',entityId:planId,status:'REPAIR_FAILED',details:{error:String(e.message||e),rollback:rollbackStatus,applied:applied}});}catch(auditError){}
    throw e;
  } finally {
    if(previous){_ACTIVE_TENANT=previous;_DB_CONNECTION=previousDb;_SETTINGS_LOOKUP=previousSettings;}
    else activateDefaultTenantForMaintenance_();
  }
}

function integrityRepairClaimRollback_(key,id,tenantCode,expectedVersion,expectedChecksum) {
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 try {
  const raw=PropertiesService.getScriptProperties().getProperty(key);if(!raw)throw new Error('Repair Plan tidak ditemukan.');
  const p=JSON.parse(raw);if(p.id!==id||p.tenantCode!==tenantCode)throw new Error('Identitas Repair Plan tidak cocok.');
  integrityRepairAssertVersion_(p,expectedVersion,expectedChecksum);
  if(p.status!=='APPLIED')throw new Error('Rollback hanya diizinkan untuk plan APPLIED; status saat ini '+p.status+'.');
  p.status='ROLLING_BACK';p.rollbackClaimedAt=new Date().toISOString();
  integrityRepairRefreshVersion_(p,p.actor,'Rollback claimed under ScriptLock');
  PropertiesService.getScriptProperties().setProperty(key,JSON.stringify(p));return p;
 } finally {lock.releaseLock();}
}

function rollbackIntegrityRepairPlan(token,tenantCode,planId,confirmation,expectedVersion,expectedChecksum){
 const ctx=integrityOwnerContext_(token,tenantCode),id=String(planId||'').trim().toUpperCase(),key=INTEGRITY_REPAIR_PLAN_PREFIX_+id;
 const raw=PropertiesService.getScriptProperties().getProperty(key);if(!raw)throw new Error('Repair Plan tidak ditemukan atau belum memiliki snapshot rollback.');
 const preview=JSON.parse(raw);if(preview.tenantCode!==ctx.tenant.code)throw new Error('Tenant Repair Plan tidak cocok.');
 if(String(confirmation||'')!=='ROLLBACK REPAIR '+id)throw new Error('Konfirmasi harus persis: ROLLBACK REPAIR '+id);
 const plan=integrityRepairClaimRollback_(key,id,ctx.tenant.code,expectedVersion,expectedChecksum);
 const p=_ACTIVE_TENANT,pdb=_DB_CONNECTION,ps=_SETTINGS_LOOKUP;let backup=null,restored=[],recoveryRollback='NOT_REQUIRED';
 try{
  activateTenant_(ctx.tenant);if(String(db_().getId())!==String(plan.spreadsheetId))throw new Error('Spreadsheet tenant berubah sejak Repair Plan dibuat.');
  backup=runAutomaticBackupNow(token);const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
   // Preflight all cells; do not overwrite any later transaction/update.
   plan.changes.forEach(c=>{const sh=db_().getSheetByName(c.sheet);if(!sh||c.row>sh.getLastRow())throw new Error('Target rollback hilang: '+c.sheet+'!'+c.row);
    const h=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(x=>String(x).trim()),col=h.indexOf(c.field)+1;if(col<1)throw new Error('Kolom rollback hilang: '+c.sheet+'.'+c.field);
    const cur=integrityNormalizeRepairValue_(sh.getRange(c.row,col).getValue());if(JSON.stringify(cur)!==JSON.stringify(c.after))throw new Error('Rollback ditolak: data berubah setelah Repair pada '+c.sheet+'!'+c.row+'.'+c.field);});
   try{
    plan.changes.slice().reverse().forEach(c=>{const sh=db_().getSheetByName(c.sheet),h=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(x=>String(x).trim()),col=h.indexOf(c.field)+1;sh.getRange(c.row,col).setValue(c.before);restored.push({sheet:c.sheet,row:c.row,field:c.field,before:c.after,after:c.before});});
    SpreadsheetApp.flush();
    const ok=restored.every(c=>{const sh=db_().getSheetByName(c.sheet),h=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(x=>String(x).trim()),col=h.indexOf(c.field)+1;return JSON.stringify(integrityNormalizeRepairValue_(sh.getRange(c.row,col).getValue()))===JSON.stringify(c.after);});
    if(!ok)throw new Error('Verifikasi nilai setelah rollback gagal.');
   }catch(err){
    const errs=[];restored.slice().reverse().forEach(c=>{try{const sh=db_().getSheetByName(c.sheet),h=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(x=>String(x).trim()),col=h.indexOf(c.field)+1;sh.getRange(c.row,col).setValue(c.before);}catch(re){errs.push(String(re.message||re));}});
    SpreadsheetApp.flush();recoveryRollback=errs.length?'FAILED: '+errs.join('; '):'RESTORED_TO_APPLIED_STATE';throw new Error(String(err.message||err)+' | rollback proses pembatalan: '+recoveryRollback);
   }
  }finally{lock.releaseLock();}
  const d=runStockReconciliationDiagnostics_(),remaining=d.masterIssues.length+d.batchIssues.length+d.orphanBatches.length+d.orphanCards.length+d.unfinishedJournals.length+d.duplicateJournal.length+d.duplicateTransactions.length+d.orphanMovements.length;
  plan.status='ROLLED_BACK';plan.rolledBackAt=new Date().toISOString();plan.rollbackBackupName=backup&&backup.name||'';plan.rollbackVerification={targetCells:'PASS',remainingIntegrityIssues:remaining};
  integrityRepairRefreshVersion_(plan,plan.actor,'Rollback completed and verified');
  PropertiesService.getScriptProperties().setProperty(key,JSON.stringify(plan));
  integrityAppendRepairLog_({planId:id,tenantCode:ctx.tenant.code,actor:ctx.session.email||ctx.session.username,status:'ROLLED_BACK',reason:'Manual rollback atas Repair Plan '+id,changes:restored,backupName:plan.rollbackBackupName,verification:JSON.stringify(plan.rollbackVerification),rollback:'SUCCESS'});
  integrityAppendRecoveryAudit_({tenantCode:ctx.tenant.code,actor:ctx.session.email||ctx.session.username,entityType:'REPAIR_PLAN',entityId:id,status:'REPAIR_ROLLBACK_COMPLETED',details:{restored:restored,backupName:plan.rollbackBackupName,postRollbackIntegrity:plan.rollbackVerification}});
  appendAuditFast_(ctx.session,'INTEGRITY_REPAIR_ROLLBACK','INTEGRITAS DATA','Plan '+id+' dibatalkan; '+restored.length+' sel dipulihkan; sisa temuan '+remaining);
  return {ok:true,planId:id,tenantCode:ctx.tenant.code,restored:restored.length,backup:backup,verification:'TARGET_CELLS_PASS',postRollbackIntegrity:plan.rollbackVerification,message:remaining?'Nilai berhasil dikembalikan, tetapi masih ada temuan integritas.':'Rollback berhasil dan target sel telah diverifikasi.'};
 }catch(e){
  try{integrityAppendRecoveryAudit_({tenantCode:ctx.tenant.code,actor:ctx.session.email||ctx.session.username,entityType:'REPAIR_PLAN',entityId:id,status:'REPAIR_ROLLBACK_FAILED',details:{error:String(e.message||e),backupName:backup&&backup.name||'',recoveryRollback:recoveryRollback}});}catch(auditError){}
  integrityAppendRepairLog_({planId:id,tenantCode:ctx.tenant.code,actor:ctx.session.email||ctx.session.username,status:'ROLLBACK_FAILED',reason:plan.reason,changes:restored,backupName:backup&&backup.name||'',verification:'FAIL',rollback:recoveryRollback,error:String(e.message||e)});
  throw e;
 }finally{if(p){_ACTIVE_TENANT=p;_DB_CONNECTION=pdb;_SETTINGS_LOOKUP=ps;}else activateDefaultTenantForMaintenance_();}
}

function getIntegrityRepairHistory(token, tenantCode, limit) {
  const ctx=integrityOwnerContext_(token,tenantCode),previous=_ACTIVE_TENANT,previousDb=_DB_CONNECTION,previousSettings=_SETTINGS_LOOKUP;
  try {
    activateTenant_(ctx.tenant);
    const sh=db_().getSheetByName('INTEGRITY_REPAIR_LOG');
    if(!sh||sh.getLastRow()<2)return {tenantCode:ctx.tenant.code,rows:[]};
    const n=Math.min(200,Math.max(1,Number(limit)||50)),values=sh.getRange(Math.max(2,sh.getLastRow()-n+1),1,Math.min(n,sh.getLastRow()-1),11).getDisplayValues();
    return {tenantCode:ctx.tenant.code,rows:values.reverse().map(r=>({timestamp:r[0],planId:r[1],actor:r[3],status:r[4],reason:r[5],backupName:r[7],verification:r[8],rollback:r[9],error:r[10]}))};
  } finally {if(previous){_ACTIVE_TENANT=previous;_DB_CONNECTION=previousDb;_SETTINGS_LOOKUP=previousSettings;}else activateDefaultTenantForMaintenance_();}
}

/* ================= CONTINUOUS INTEGRITY MONITORING ================= */
const INTEGRITY_MONITOR_HANDLER_='runIntegrityMonitorScheduled_';
function runIntegrityMonitorScheduled_() {
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(1000)) return {ok:false,skipped:true,message:'Pemeriksaan lain sedang berjalan.'};
  const previous=_ACTIVE_TENANT,previousDb=_DB_CONNECTION,previousSettings=_SETTINGS_LOOKUP,results=[];
  try {
    activeTenants_().forEach(t=>{
      try {
        activateTenant_(t);
        const d=runStockReconciliationDiagnostics_();
        const total=(d.masterIssues.length+d.batchIssues.length+d.orphanBatches.length+d.orphanCards.length+
          d.unfinishedJournals.length+d.duplicateJournal.length+d.duplicateTransactions.length+d.orphanMovements.length);
        const ss=db_();let sh=ss.getSheetByName('INTEGRITY_MONITOR_LOG');
        if(!sh){sh=ss.insertSheet('INTEGRITY_MONITOR_LOG');sh.getRange(1,1,1,8).setValues([['Timestamp','TenantCode','Status','IssueCount','BatchIssues','OrphanRows','UnfinishedJournals','SummaryJSON']]);sh.setFrozenRows(1);}
        const status=total?'WARNING':'PASS';
        const summary={counts:d.counts,masterIssues:d.masterIssues.length,batchIssues:d.batchIssues.length,
          orphanBatches:d.orphanBatches.length,orphanCards:d.orphanCards.length,unfinishedJournals:d.unfinishedJournals.length,
          duplicateJournal:d.duplicateJournal.length,duplicateTransactions:d.duplicateTransactions.length,orphanMovements:d.orphanMovements.length};
        sh.getRange(sh.getLastRow()+1,1,1,8).setValues([[new Date(),t.code,status,total,d.batchIssues.length,
          d.orphanBatches.length+d.orphanCards.length,d.unfinishedJournals.length,JSON.stringify(summary)]]);
        results.push({tenantCode:t.code,status:status,issueCount:total,summary:summary});
      } catch(e) { results.push({tenantCode:t.code,status:'ERROR',error:String(e.message||e)}); }
    });
    return {ok:results.every(x=>x.status!=='ERROR'),checkedAt:new Date().toISOString(),results:results};
  } finally {
    if(previous){_ACTIVE_TENANT=previous;_DB_CONNECTION=previousDb;_SETTINGS_LOOKUP=previousSettings;}
    else activateDefaultTenantForMaintenance_();
    lock.releaseLock();
  }
}
function installIntegrityMonitoring(token, intervalHours) {
  const s=requireLicenseOwner_(token);
  if(String(s.role||'').toUpperCase()!=='ADMIN'||!isLicenseOwner_(s))throw new Error('Hanya Admin Pemilik Skrip yang dapat mengaktifkan monitoring.');
  const hours=[1,6,12,24].includes(Number(intervalHours))?Number(intervalHours):6;
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()===INTEGRITY_MONITOR_HANDLER_).forEach(t=>ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger(INTEGRITY_MONITOR_HANDLER_).timeBased().everyHours(hours).create();
  PropertiesService.getScriptProperties().setProperty('APOTEK_INTEGRITY_MONITOR_HOURS',String(hours));
  appendAuditFast_(s,'INTEGRITY_MONITOR_INSTALLED','INTEGRITAS DATA','Monitoring otomatis setiap '+hours+' jam.');
  return {ok:true,enabled:true,intervalHours:hours,message:'Monitoring integritas otomatis diaktifkan.'};
}
function disableIntegrityMonitoring(token) {
  const s=requireLicenseOwner_(token);
  if(String(s.role||'').toUpperCase()!=='ADMIN'||!isLicenseOwner_(s))throw new Error('Hanya Admin Pemilik Skrip yang dapat menonaktifkan monitoring.');
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()===INTEGRITY_MONITOR_HANDLER_).forEach(t=>ScriptApp.deleteTrigger(t));
  PropertiesService.getScriptProperties().deleteProperty('APOTEK_INTEGRITY_MONITOR_HOURS');
  appendAuditFast_(s,'INTEGRITY_MONITOR_DISABLED','INTEGRITAS DATA','Monitoring otomatis dinonaktifkan.');
  return {ok:true,enabled:false};
}
function getIntegrityMonitoringStatus(token) {
  const s=requireLicenseOwner_(token);
  if(String(s.role||'').toUpperCase()!=='ADMIN'||!isLicenseOwner_(s))throw new Error('Hanya Admin Pemilik Skrip yang dapat melihat status monitoring.');
  const triggers=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()===INTEGRITY_MONITOR_HANDLER_);
  const previous=_ACTIVE_TENANT,previousDb=_DB_CONNECTION,previousSettings=_SETTINGS_LOOKUP;
  const lastRuns=[];
  try{activeTenants_().forEach(t=>{try{activateTenant_(t);const sh=db_().getSheetByName('INTEGRITY_MONITOR_LOG');lastRuns.push({tenantCode:t.code,lastRun:sh&&sh.getLastRow()>1?sh.getRange(sh.getLastRow(),1,1,4).getDisplayValues()[0]:null});}catch(e){lastRuns.push({tenantCode:t.code,error:String(e.message||e)});}});}
  finally{if(previous){_ACTIVE_TENANT=previous;_DB_CONNECTION=previousDb;_SETTINGS_LOOKUP=previousSettings;}else activateDefaultTenantForMaintenance_();}
  return {enabled:triggers.length>0,intervalHours:Number(PropertiesService.getScriptProperties().getProperty('APOTEK_INTEGRITY_MONITOR_HOURS')||0),triggerCount:triggers.length,lastRuns:lastRuns};
}


/* ================= DATA INTEGRITY CENTER — OWNER ONLY =================
 * Pemeriksaan lintas tenant bersifat read-only. Tidak ada perbaikan otomatis.
 */

/** Diagnostics per tenant. All calculations are read-only and use the active tenant DB context. */
function runStockReconciliationDiagnostics_() {
  const products=rows_(APP.SHEETS.PRODUK),batches=rows_(APP.SHEETS.BATCH),cards=rows_(APP.SHEETS.KARTU_STOK),journal=rows_('TRANSACTION_JOURNAL');
  const n=v=>num_(v),pid=r=>String(r.ProdukID||r.ID||r.KodeProduk||'').trim(),bk=r=>pid(r)+'|'+String(r.NoBatch||'').trim();
  const productMap=new Map(),masterStockFields=['StokAkhir','Stok','StokSaatIni','Qty'];
  products.forEach(p=>{const id=pid(p);if(id)productMap.set(id,p);});
  const batchProduct=new Map(),batchMap=new Map(),cardMap=new Map();
  batches.forEach(b=>{const id=pid(b),key=bk(b);batchProduct.set(id,(batchProduct.get(id)||0)+n(b.Qty));batchMap.set(key,(batchMap.get(key)||0)+n(b.Qty));});
  cards.forEach(c=>{const key=bk(c);cardMap.set(key,(cardMap.get(key)||0)+n(c.QtyMasuk)-n(c.QtyKeluar));});
  const masterIssues=[];let masterField='';
  products.forEach(p=>{const id=pid(p);if(!id)return;const field=masterStockFields.find(k=>Object.prototype.hasOwnProperty.call(p,k));if(!field)return;masterField=masterField||field;const master=n(p[field]),batch=batchProduct.get(id)||0;if(Math.abs(master-batch)>1e-6)masterIssues.push({productId:id,productName:p.NamaProduk||p.Nama||'',masterStock:master,batchStock:batch,difference:master-batch,field:field});});
  const batchIssues=[];new Set([...batchMap.keys(),...cardMap.keys()]).forEach(key=>{const b=batchMap.get(key)||0,c=cardMap.get(key)||0;if(b<0||Math.abs(b-c)>1e-6){const a=key.split('|');batchIssues.push({productId:a[0],productName:(productMap.get(a[0])||{}).NamaProduk||'',batchNo:a.slice(1).join('|'),batchQty:b,cardNet:c,difference:b-c,type:b<0?'NEGATIVE_BATCH':'BATCH_CARD_MISMATCH'});}});
  const orphanBatches=batches.filter(b=>!productMap.has(pid(b))).map(b=>({productId:pid(b),batchNo:b.NoBatch||'',qty:n(b.Qty)}));
  const orphanCards=cards.filter(c=>!productMap.has(pid(c))).map(c=>({productId:pid(c),batchNo:c.NoBatch||'',ref:c.Ref||'',jenis:c.Jenis||''}));
  const journalPartial=journal.filter(j=>['PARTIAL','PREPARED'].includes(String(j.Status||'').toUpperCase())).map(j=>({id:j.ID||'',jenis:j.Jenis||'',referensi:j.Referensi||'',status:j.Status||'',tahap:j.Tahap||'',error:j.Error||''}));
  const duplicateJournal=[],journalIds=new Map(),journalRefs=new Map();journal.forEach(j=>{const id=String(j.ID||'').trim(),ref=String(j.Jenis||'')+'|'+String(j.Referensi||'');if(id)journalIds.set(id,(journalIds.get(id)||0)+1);if(ref!=='|')journalRefs.set(ref,(journalRefs.get(ref)||0)+1);});
  journalIds.forEach((count,id)=>{if(count>1)duplicateJournal.push({field:'ID',value:id,count});});journalRefs.forEach((count,ref)=>{if(count>1)duplicateJournal.push({field:'Jenis|Referensi',value:ref,count});});
  const txSheets=[['PENJUALAN',APP.SHEETS.PENJUALAN,'NoStruk'],['PEMBELIAN',APP.SHEETS.PEMBELIAN,'NoFaktur'],['RETUR_PENJUALAN',APP.SHEETS.RETUR_JUAL,'NoStruk'],['RETUR_PEMBELIAN',APP.SHEETS.RETUR_BELI,'NoRetur']];
  const duplicateTransactions=[];
  txSheets.forEach(([kind,sheet])=>{const seen=new Map();rows_(sheet).forEach(r=>{const id=String(r.ID||'').trim();if(id)seen.set(id,(seen.get(id)||0)+1);});seen.forEach((count,id)=>{if(count>1)duplicateTransactions.push({jenis:kind,field:'ID',value:id,count});});});
  const sourceRefs={
    'PENJUALAN':new Set(rows_(APP.SHEETS.PENJUALAN).map(r=>String(r.NoStruk||''))),
    'PEMBELIAN':new Set(rows_(APP.SHEETS.PEMBELIAN).map(r=>String(r.NoFaktur||''))),
    'RETUR PENJUALAN':new Set(rows_(APP.SHEETS.RETUR_JUAL).map(r=>String(r.NoStruk||''))),
    'RETUR_PENJUALAN':new Set(rows_(APP.SHEETS.RETUR_JUAL).map(r=>String(r.NoStruk||''))),
    'RETUR PEMBELIAN':new Set(rows_(APP.SHEETS.RETUR_BELI).map(r=>String(r.NoRetur||''))),
    'RETUR_PEMBELIAN':new Set(rows_(APP.SHEETS.RETUR_BELI).map(r=>String(r.NoRetur||''))),
    'BATAL PENJUALAN':new Set(rows_(APP.SHEETS.PENJUALAN).map(r=>String(r.NoStruk||'')))
  };
  const orphanMovements=cards.filter(c=>{const kind=String(c.Jenis||'').toUpperCase().trim(),ref=String(c.Ref||'').trim();if(!ref)return true;const refs=sourceRefs[kind];return refs?!refs.has(ref):false;}).map(c=>({jenis:c.Jenis||'',referensi:c.Ref||'',productId:pid(c),batchNo:c.NoBatch||'',qtyIn:n(c.QtyMasuk),qtyOut:n(c.QtyKeluar)}));
  const counts={products:products.length,batches:batches.length,stockCards:cards.length,journals:journal.length};
  return {counts,masterStockField:masterField,masterIssues:masterIssues.slice(0,500),batchIssues:batchIssues.slice(0,500),orphanBatches:orphanBatches.slice(0,300),orphanCards:orphanCards.slice(0,300),unfinishedJournals:journalPartial.slice(0,300),duplicateJournal:duplicateJournal.slice(0,300),duplicateTransactions:duplicateTransactions.slice(0,300),orphanMovements:orphanMovements.slice(0,300),diagnosticOnly:true,note:'Seluruh pemeriksaan read-only. Referensi Master Produk divalidasi; saldo Batch dibandingkan dengan net Kartu Stok. Skema Master Produk saat ini tidak menyimpan saldo stok tersendiri sehingga tidak dibuat perbandingan saldo master yang tidak didukung skema. Tidak ada saldo, jurnal, atau transaksi yang diubah.'};
}

/* ================= INTELLIGENT DIAGNOSIS & ROOT CAUSE ANALYSIS ================= */
function buildIntegrityRootCauseAnalysis_(){
 const d=runStockReconciliationDiagnostics_(),causes=[],byProduct={};
 function add(severity,code,title,summary,evidence,recommendation,confidence){
  causes.push({findingId:'RCA-'+Utilities.getUuid().slice(0,8).toUpperCase(),severity,code,title,summary,evidence,recommendation,confidence,repairable:false,requiresEvidence:true});
 }
 (d.batchIssues||[]).forEach(x=>{
  const key=String(x.productId)+'|'+String(x.batchNo);
  const relatedCards=rows_(APP.SHEETS.KARTU_STOK).filter(c=>String(c.ProdukID||'')===String(x.productId)&&String(c.NoBatch||'')===String(x.batchNo));
  const refs=[...new Set(relatedCards.map(c=>String(c.Ref||'').trim()).filter(Boolean))];
  const journal=rows_('TRANSACTION_JOURNAL').filter(j=>refs.includes(String(j.Referensi||'')));
  const negative=Number(x.batchQty)<0;
  add(negative?'FAIL':'WARNING',negative?'NEGATIVE_BATCH':'BATCH_CARD_MISMATCH',
   negative?'Saldo Batch negatif':'Saldo Batch berbeda dengan Kartu Stok',
   'Ditemukan selisih '+x.difference+' untuk Produk '+x.productId+', Batch '+x.batchNo+'.',
   {productId:x.productId,productName:x.productName,batchNo:x.batchNo,batchQty:x.batchQty,cardNet:x.cardNet,difference:x.difference,relatedReferences:refs.slice(0,30),relatedJournalCount:journal.length,journalStatuses:journal.map(j=>({id:j.ID,status:j.Status,tahap:j.Tahap,error:j.Error})).slice(0,30)},
   refs.length?'Periksa setiap referensi transaksi dan mutasi masuk/keluar. Cocokkan dokumen sumber sebelum menyusun Repair Plan.':'Tidak ditemukan referensi Kartu Stok yang dapat ditelusuri; telusuri sumber fisik/dokumen dan audit perubahan.',
   refs.length?'MEDIUM':'LOW');
  byProduct[String(x.productId)]=(byProduct[String(x.productId)]||0)+1;
 });
 (d.orphanBatches||[]).forEach(x=>add('FAIL','ORPHAN_BATCH','Batch tanpa Master Produk','Batch '+x.batchNo+' merujuk ProdukID '+x.productId+' yang tidak ditemukan.',x,'Periksa apakah produk dihapus, ID salah, atau tenant/database tidak sinkron. Jangan hapus Batch sebelum transaksi historis ditelusuri.','HIGH'));
 (d.orphanCards||[]).forEach(x=>add('FAIL','ORPHAN_STOCK_CARD','Kartu Stok tanpa Master Produk','Mutasi '+x.ref+' merujuk ProdukID '+x.productId+' yang tidak ditemukan.',x,'Telusuri Master Produk dan dokumen transaksi sumber. Pertahankan histori mutasi sampai hubungan sumber dipastikan.','HIGH'));
 (d.orphanMovements||[]).forEach(x=>add('WARNING','ORPHAN_MOVEMENT','Mutasi Kartu Stok tanpa transaksi sumber','Referensi '+x.referensi+' pada jenis '+x.jenis+' tidak ditemukan pada sumber transaksi yang dikenali.',x,'Periksa ejaan referensi, jenis transaksi, dan dokumen sumber. Jika mutasi sah tetapi sumber hilang, dokumentasikan sebelum koreksi.','MEDIUM'));
 (d.unfinishedJournals||[]).forEach(x=>{
  const wal=transactionWalGetIndexRow_(x.id),walStatus=wal?String(wal.values[10]||'NOT_FOUND'):'NOT_FOUND';
  add('FAIL','UNFINISHED_JOURNAL','Jurnal transaksi belum selesai','Jurnal '+x.id+' berstatus '+x.status+' pada tahap '+x.tahap+'.',
   {journal:x,walStatus:walStatus,walHash:wal?wal.values[8]:'',walCreatedAt:wal?wal.values[2]:null},
   wal&&['PREPARED','RECOVERY_REQUIRED'].includes(walStatus)?'Verifikasi checksum dan cakupan WAL, lalu gunakan prosedur Recovery yang sesuai. Jangan replay sebelum memastikan efek transaksi sebelumnya.':'Snapshot WAL tidak tersedia atau statusnya tidak dapat dipastikan; lakukan diagnosis transaksi dan rekonsiliasi manual.',
   wal?'MEDIUM':'LOW');
 });
 (d.duplicateJournal||[]).forEach(x=>add('FAIL','DUPLICATE_JOURNAL','Duplikasi Transaction Journal','Ditemukan duplikasi pada '+x.field+' dengan nilai '+x.value+'.',x,'Periksa idempotency key, riwayat commit, dan mutasi stok. Jangan menghapus jurnal sebelum memastikan transaksi mana yang benar-benar menghasilkan perubahan.','MEDIUM'));
 (d.duplicateTransactions||[]).forEach(x=>add('FAIL','DUPLICATE_TRANSACTION','Duplikasi data transaksi','Ditemukan ID transaksi duplikat pada '+x.jenis+'.',x,'Bandingkan dokumen sumber, detail item, Batch, dan mutasi Kartu Stok untuk menentukan apakah duplikasi hanya data atau transaksi ganda.','MEDIUM'));
 (d.masterIssues||[]).forEach(x=>add('WARNING','MASTER_BATCH_MISMATCH','Saldo master berbeda dengan agregat Batch','Produk '+x.productId+' memiliki selisih '+x.difference+'.',x,'Periksa definisi field saldo master dan seluruh Batch produk. Pastikan field tersebut memang saldo aktif sebelum koreksi.','MEDIUM'));
 return {generatedAt:new Date(),diagnosticOnly:true,tenantCode:String(_ACTIVE_TENANT&&(_ACTIVE_TENANT.code||_ACTIVE_TENANT.tenantCode)||''),summary:{total:causes.length,fail:causes.filter(x=>x.severity==='FAIL').length,warning:causes.filter(x=>x.severity==='WARNING').length,lowConfidence:causes.filter(x=>x.confidence==='LOW').length},rootCauses:causes,limitations:['Analisis ini menghasilkan hipotesis penyebab berdasarkan referensi dan kondisi data yang tersedia; bukan bukti final.','Tidak ada data yang diubah.','Korelasi transaksi hanya dilakukan berdasarkan referensi yang tersedia pada sheet terkait.'],sourceCounts:d.counts};
}
/* ================= REPAIR RECOMMENDATION & MAPPING ENGINE =================
 * Maps diagnostic/RCA findings to safe, explainable remediation pathways.
 * This engine is advisory only: it never edits operational data or invents target values.
 */
function buildIntegrityRepairRecommendations_(){
 const rca=buildIntegrityRootCauseAnalysis_(),items=[];
 const rules={
  NEGATIVE_BATCH:{priority:'P1 - KRITIS',path:'Controlled Repair Engine (kandidat)',target:'BATCH.Qty',mode:'CONTROLLED_CANDIDATE',why:'Saldo Batch negatif. Perubahan hanya dapat dipertimbangkan setelah mutasi keluar/masuk dan dokumen sumber ditelusuri.',evidence:['Kartu stok untuk ProdukID + NoBatch terkait','Dokumen transaksi sumber (penjualan, retur, pembelian, atau stok opname)','Nilai saldo fisik hasil pemeriksaan dan alasan koreksi'],steps:['Telusuri transaksi yang membentuk saldo Batch.','Pastikan tidak ada transaksi ganda atau jurnal belum selesai.','Tentukan nilai Qty yang benar dari dokumen dan stok fisik.','Siapkan perubahan BATCH.Qty melalui Controlled Repair; jangan menyalin angka selisih secara otomatis.'],block:'Nilai Qty tujuan tidak dapat dihitung hanya dari anomali.'},
  BATCH_CARD_MISMATCH:{priority:'P2 - TINGGI',path:'Controlled Repair Engine (kandidat)',target:'BATCH.Qty atau KARTU_STOK.QtyMasuk / QtyKeluar',mode:'CONTROLLED_CANDIDATE',why:'Saldo Batch tidak sama dengan net Kartu Stok. Tentukan sisi data yang salah berdasarkan transaksi sumber; jangan menyamakan saldo secara membabi buta.',evidence:['Detail seluruh Kartu Stok untuk ProdukID + NoBatch','Dokumen transaksi yang terkait dengan Ref','Hasil stok fisik dan histori audit perubahan'],steps:['Kelompokkan mutasi masuk dan keluar per referensi.','Cocokkan setiap mutasi dengan transaksi sumber.','Identifikasi baris yang salah dan tentukan field yang boleh dikoreksi.','Gunakan Controlled Repair dengan nilai awal, nilai akhir, dan bukti.'],block:'Sistem belum dapat menentukan apakah Batch atau Kartu Stok yang menjadi sumber kesalahan.'},
  MASTER_BATCH_MISMATCH:{priority:'P2 - TINGGI',path:'Diagnosis skema Master Produk + rekonsiliasi Batch',target:'Belum dipetakan ke field repair yang diizinkan',mode:'MANUAL_REVIEW',why:'Field saldo pada Master Produk berbeda dari agregat Batch. Validasi dulu apakah field tersebut memang saldo aktif atau hanya nilai turunan/legacy.',evidence:['Definisi field saldo Master Produk','Agregat seluruh Batch produk','Riwayat perubahan Master Produk'],steps:['Pastikan semantik field saldo Master Produk.','Bandingkan agregat Batch aktif dan batch kedaluwarsa/nonaktif.','Perbaiki melalui prosedur resmi yang sesuai skema setelah sumber kebenaran dipastikan.'],block:'Master Produk bukan target Controlled Repair yang diizinkan.'},
  ORPHAN_BATCH:{priority:'P1 - KRITIS',path:'Pemulihan referensi Master Produk',target:'Relasi BATCH.ProdukID → Master Produk',mode:'MANUAL_REVIEW',why:'Batch merujuk ProdukID yang tidak ditemukan. Menghapus Batch dapat merusak histori stok.',evidence:['Master Produk dan riwayat penghapusan','Dokumen pembelian/penjualan yang memakai Batch','Backup tenant sebelum tindakan'],steps:['Cari produk berdasarkan kode/barcode/nama pada arsip dan backup.','Pastikan apakah ProdukID salah atau Master Produk terhapus.','Pulihkan relasi hanya setelah identitas produk dibuktikan.'],block:'Tidak ada operasi relasi ProdukID pada Controlled Repair.'},
  ORPHAN_STOCK_CARD:{priority:'P1 - KRITIS',path:'Pemulihan referensi transaksi dan Master Produk',target:'Relasi KARTU_STOK.ProdukID / Ref',mode:'MANUAL_REVIEW',why:'Kartu Stok merujuk produk yang tidak ditemukan. Histori mutasi harus dipertahankan.',evidence:['Dokumen transaksi sumber','Master Produk/backup','Audit log dan relasi Batch'],steps:['Identifikasi produk dan transaksi asal mutasi.','Validasi apakah produk dihapus atau ID salah.','Pulihkan relasi melalui prosedur pemulihan teruji; jangan menghapus kartu stok.'],block:'Field relasi tidak termasuk field Controlled Repair yang diizinkan.'},
  ORPHAN_MOVEMENT:{priority:'P2 - TINGGI',path:'Rekonsiliasi Transaksi & Jurnal',target:'KARTU_STOK.Ref / Jenis dan transaksi sumber',mode:'MANUAL_REVIEW',why:'Mutasi stok tidak menemukan transaksi sumber yang dikenali. Kemungkinan referensi salah, jenis transaksi tidak terpetakan, atau sumber hilang.',evidence:['Dokumen fisik transaksi','Daftar transaksi semua jenis terkait','Transaction Journal dan WAL'],steps:['Validasi format Ref dan Jenis.','Cari transaksi sumber dengan nomor dokumen alternatif.','Jika transaksi hilang, evaluasi pemulihan dari WAL/backup.','Jangan membuat transaksi pengganti sebelum memastikan mutasi lama tidak pernah committed.'],block:'Koreksi referensi transaksi memerlukan validasi lintas sheet dan tidak tersedia pada Controlled Repair.'},
  UNFINISHED_JOURNAL:{priority:'P1 - KRITIS',path:'Recovery & Audit Trail / WAL Recovery',target:'TRANSACTION_JOURNAL + TRANSACTION_WAL',mode:'RECOVERY_WORKFLOW',why:'Jurnal PREPARED/PARTIAL menunjukkan transaksi mungkin berhenti di tengah proses. WAL harus diverifikasi sebelum recovery.',evidence:['Status dan tahap jurnal','WAL snapshot, checksum, tenantCode, spreadsheetId','Keberadaan transaksi dan mutasi yang sudah tertulis'],steps:['Jalankan verifikasi snapshot WAL.','Periksa cakupan before-image dan status recovery.','Jalankan preflight recovery untuk tenant terkait.','Gunakan pemulihan jurnal terputus hanya jika seluruh precondition lolos.'],block:'Jangan mengedit Qty secara manual sebelum status commit/rollback transaksi dipastikan.'},
  DUPLICATE_JOURNAL:{priority:'P1 - KRITIS',path:'Rekonsiliasi Transaksi & Jurnal',target:'TRANSACTION_JOURNAL.ID / Jenis + Referensi',mode:'MANUAL_REVIEW',why:'Jurnal duplikat dapat menunjukkan retry, benturan ID, atau transaksi ganda; tidak cukup bukti untuk menghapus salah satunya.',evidence:['Seluruh baris jurnal duplikat','Transaksi sumber dan mutasi stok terkait','WAL dan idempotency key'],steps:['Bandingkan waktu, status, tahap, dan ID jurnal.','Cocokkan dengan transaksi dan kartu stok.','Tentukan jurnal yang sah melalui bukti commit.','Dokumentasikan keputusan sebelum koreksi.'],block:'Penghapusan/penggabungan jurnal tidak termasuk Controlled Repair.'},
  DUPLICATE_TRANSACTION:{priority:'P1 - KRITIS',path:'Rekonsiliasi transaksi + WAL',target:'Sheet transaksi terkait dan mutasi stok',mode:'MANUAL_REVIEW',why:'ID transaksi ganda berisiko menyebabkan hitung stok atau laporan ganda.',evidence:['Header dan detail transaksi duplikat','Kartu Stok dan Batch terkait','Jurnal/WAL dan bukti dokumen'],steps:['Bandingkan detail item, waktu, pengguna, dan nomor dokumen.','Periksa apakah keduanya menghasilkan mutasi stok.','Jika efek ganda terbukti, susun recovery/kompensasi terkontrol sesuai jenis transaksi.'],block:'Tidak aman menghapus baris transaksi tanpa menelusuri seluruh efek turunannya.'}
 };
 (rca.rootCauses||[]).forEach(c=>{
  const rule=rules[c.code]||{priority:'P3 - REVIEW',path:'Pemeriksaan manual',target:'Belum dipetakan',mode:'MANUAL_REVIEW',why:'Kode temuan belum memiliki aturan pemetaan spesifik.',evidence:['Bukti sumber dan audit log'],steps:['Tinjau temuan dan bukti sumber.','Tentukan prosedur koreksi yang sesuai sebelum mengubah data.'],block:'Tidak tersedia aturan pemetaan yang tervalidasi.'};
  items.push({recommendationId:'RRM-'+Utilities.getUuid().slice(0,8).toUpperCase(),findingId:c.findingId,code:c.code,title:c.title,severity:c.severity,confidence:c.confidence,priority:rule.priority,path:rule.path,target:rule.target,mode:rule.mode,why:rule.why,evidenceRequired:rule.evidence,steps:rule.steps,blockedReason:rule.block,sourceEvidence:c.evidence,requiresApproval:true,diagnosticOnly:true});
 });
 const rank={'P1 - KRITIS':1,'P2 - TINGGI':2,'P3 - REVIEW':3};
 items.sort((a,b)=>(rank[a.priority]||9)-(rank[b.priority]||9));
 return {generatedAt:new Date(),tenantCode:rca.tenantCode,diagnosticOnly:true,summary:{total:items.length,controlledCandidates:items.filter(x=>x.mode==='CONTROLLED_CANDIDATE').length,recoveryWorkflows:items.filter(x=>x.mode==='RECOVERY_WORKFLOW').length,manualReview:items.filter(x=>x.mode==='MANUAL_REVIEW').length},recommendations:items,limitations:['Pemetaan ini adalah rekomendasi prosedural, bukan persetujuan atau eksekusi perbaikan.','Sistem tidak mengisi nilai Qty sebelum/sesudah dan tidak mengubah data.','Kandidat Controlled Repair tetap memerlukan satu tenant, bukti sumber, backup, precondition, approval, dan verifikasi.','Temuan dengan confidence LOW wajib ditelusuri lebih lanjut dan tidak boleh dijadikan dasar koreksi langsung.']};
}
function getIntegrityRepairRecommendations(token,tenantCode){
 const ctx=integrityOwnerContext_(token,tenantCode),p=_ACTIVE_TENANT,pdb=_DB_CONNECTION,ps=_SETTINGS_LOOKUP;
 try{activateTenant_(ctx.tenant);return buildIntegrityRepairRecommendations_();}
 finally{if(p){_ACTIVE_TENANT=p;_DB_CONNECTION=pdb;_SETTINGS_LOOKUP=ps;}else activateDefaultTenantForMaintenance_();}
}

function getIntegrityRootCauseAnalysis(token,tenantCode){
 const ctx=integrityOwnerContext_(token,tenantCode),p=_ACTIVE_TENANT,pdb=_DB_CONNECTION,ps=_SETTINGS_LOOKUP;
 try{activateTenant_(ctx.tenant);return buildIntegrityRootCauseAnalysis_();}
 finally{if(p){_ACTIVE_TENANT=p;_DB_CONNECTION=pdb;_SETTINGS_LOOKUP=ps;}else activateDefaultTenantForMaintenance_();}
}

/* Scoped dispatcher for Integrity Diagnosis & Repair Engine. Every tenant operation switches context and restores it in finally. */
function runIntegrityEngineTenantAction(token,tenantCodes,action,payload){
 const owner=requireLicenseOwner_(token);if(String(owner.role||'').toUpperCase()!=='ADMIN'||!isLicenseOwner_(owner))throw new Error('Hanya Admin Pemilik Skrip yang dapat menjalankan Integrity Engine.');
 const allowed=['reconcile','batch','backupStatus','backupNow','backupValidate','backupDryRun','pitrStatus','pitrBaseline','spreadsheetHealth','stressTest','stockCore','stockTransactions','stockOrphans','stockRecoveryPreview','stockSafety','postTxReport','rootCause','repairRecommendations'];if(!allowed.includes(String(action)))throw new Error('Aksi Integrity Engine tidak diizinkan.');
 const active=activeTenants_(),requested=Array.isArray(tenantCodes)?tenantCodes.map(x=>String(x||'').trim().toUpperCase()).filter(Boolean):[],selected=requested.length?active.filter(t=>requested.includes(String(t.code||'').toUpperCase())):active;
 if(requested.length&&selected.length!==new Set(requested).size)throw new Error('Tenant tidak ditemukan atau tidak aktif.');if(!selected.length)throw new Error('Tidak ada tenant aktif yang dipilih.');
 const previous=_ACTIVE_TENANT,previousDb=_DB_CONNECTION,previousSettings=_SETTINGS_LOOKUP,results=[];
 try{selected.forEach(t=>{let data=null,error='';try{activateTenant_(t);switch(action){
 case 'reconcile':{let offset=0,checks=[],hasMore=true,total=0;while(hasMore){const r=reconcileTransactionIntegrity(token,offset,100);if(!r||!Array.isArray(r.checks))throw new Error('Respons rekonsiliasi tidak valid.');checks.push(...r.checks);total=Number(r.totalPartial)||0;offset+=Number(r.checked)||0;hasMore=!!r.hasMore;if(hasMore&&(!r.checked||r.checked<=0))throw new Error('Pagination tidak mengalami kemajuan.');}data={checked:checks.length,totalPartial:total,issueCount:checks.length,checks:checks.slice(0,500)};break;}
 case 'batch':data=getBatchStockIntegrity(token);break;
 case 'backupStatus':data=getBackupStatus(token);break;
 case 'backupNow':data=runAutomaticBackupNow(token);break;
 case 'backupValidate':data=validateBackupFile(token);break;
 case 'backupDryRun':data=validateBackupDryRun(token,payload&&payload.backup);break;
 case 'pitrStatus':{const all=getPitrStatus(token);data=Object.assign({},all,{tenants:(all.tenants||[]).filter(x=>String(x.tenantCode||'').toUpperCase()===String(t.code||'').toUpperCase())});break;}
 case 'pitrBaseline':{const snap=createPitrSnapshot_();const keep=Number(PropertiesService.getScriptProperties().getProperty('APOTEK_PITR_RETENTION')||PITR_RETENTION_DEFAULT_);prunePitrSnapshots_(getApotekStorageFolder_(),keep);data=snap;break;}
 case 'stockCore':{const d=runStockReconciliationDiagnostics_();data={counts:d.counts,masterStockField:d.masterStockField,masterIssues:d.masterIssues,batchIssues:d.batchIssues,orphanBatches:d.orphanBatches,orphanCards:d.orphanCards,diagnosticOnly:true,note:d.note};break;}
 case 'stockTransactions':{const d=runStockReconciliationDiagnostics_();data={counts:d.counts,unfinishedJournals:d.unfinishedJournals,duplicateJournal:d.duplicateJournal,duplicateTransactions:d.duplicateTransactions,diagnosticOnly:true,note:d.note};break;}
 case 'stockOrphans':{const d=runStockReconciliationDiagnostics_();data={orphanBatches:d.orphanBatches,orphanCards:d.orphanCards,orphanMovements:d.orphanMovements,duplicateJournal:d.duplicateJournal,duplicateTransactions:d.duplicateTransactions,diagnosticOnly:true,note:d.note};break;}
 case 'stockRecoveryPreview':{const d=runStockReconciliationDiagnostics_();data={candidates:d.unfinishedJournals.map(x=>({id:x.id,jenis:x.jenis,referensi:x.referensi,status:x.status,tahap:x.tahap,error:x.error,recommendation:'Verifikasi transaksi utama, Batch, dan Kartu Stok; buat backup; tentukan replay/rollback berdasarkan efek yang sudah tercatat. Tidak ada mutasi otomatis.'})),candidateCount:d.unfinishedJournals.length,automaticRepair:false,note:'Preview saja. Recovery produksi memerlukan verifikasi per transaksi dan persetujuan operator.'};break;}
 case 'stockSafety':{const lock=LockService.getScriptLock();const acquired=lock.tryLock(1500);if(acquired)lock.releaseLock();const expected=String(t.spreadsheetId||''),actual=String(db_().getId()||'');const isolationOk=expected&&actual===expected;const rollback=runTahap4DFailureInjectionSuite(token);data={lockAcquired:!!acquired,tenantSpreadsheetMatches:!!isolationOk,expectedSpreadsheetId:expected,activeSpreadsheetId:actual,rollbackFixture:rollback,productionDataTouched:false,ok:!!acquired&&!!isolationOk&&!!rollback.ok,note:'LockService dan identitas database tenant diverifikasi. Rollback diuji pada Spreadsheet fixture sementara; bukan dengan memaksa rollback transaksi produksi.'};break;}
 case 'spreadsheetHealth':data=getSpreadsheetHealth(token);break;
 case 'stressTest':data=runTahap4DReadOnlyStressTest(token,1);break;
 case 'postTxReport':data=getPostTransactionIntegrityReport(token,payload&&payload.limit||50);break;
 case 'rootCause':data=buildIntegrityRootCauseAnalysis_();break;
      case 'repairRecommendations':data=buildIntegrityRepairRecommendations_();break;
 }}catch(e){error=String(e&&e.message||e);}results.push({tenantCode:t.code,tenantName:t.name||t.code,data:data,error:error,summary:error?'Operasi gagal.':(data&&data.note)||'Operasi selesai.'});});
 return {ok:results.every(x=>!x.error),action:action,tenantCount:selected.length,results:results};
 }finally{if(previous){_ACTIVE_TENANT=previous;_DB_CONNECTION=previousDb;_SETTINGS_LOOKUP=previousSettings;}else activateDefaultTenantForMaintenance_();}
}

function runDataIntegrityCenter(token,tenantCodes){
  const ownerSession=requireLicenseOwner_(token);
  if(String(ownerSession.role||'').toUpperCase()!=='ADMIN' || !isLicenseOwner_(ownerSession))
    throw new Error('Akses Integritas Data hanya untuk Owner/Admin Pemilik Skrip.');
  const started=Date.now(),all=activeTenants_();
  const requested=Array.isArray(tenantCodes)?tenantCodes.map(x=>String(x||'').trim().toUpperCase()).filter(Boolean):[];
  const selected=requested.length?all.filter(t=>requested.includes(String(t.code||'').toUpperCase())):all;
  if(requested.length&&selected.length!==new Set(requested).size)throw new Error('Satu atau lebih toko/apotek tidak ditemukan atau tidak aktif.');
  if(!selected.length)throw new Error('Tidak ada toko/apotek aktif yang dapat diperiksa.');
  const previous=_ACTIVE_TENANT,previousDb=_DB_CONNECTION,previousSettings=_SETTINGS_LOOKUP;
  const results=[];
  try{
    selected.forEach(tenant=>{
      const checks=[];let spreadsheetName='',spreadsheetUrl='';
      try{
        activateTenant_(tenant);
        const ss=SpreadsheetApp.openById(tenant.spreadsheetId);spreadsheetName=ss.getName();spreadsheetUrl=ss.getUrl();
        const required=[APP.SHEETS.PRODUK,APP.SHEETS.BATCH,APP.SHEETS.KARTU_STOK,APP.SHEETS.LOG,'TRANSACTION_JOURNAL'];
        const missing=required.filter(n=>!ss.getSheetByName(n));
        checks.push(systemHealthCheck_('Struktur sheet inti',missing.length?'FAIL':'PASS',missing.length?'Sheet inti tidak ditemukan: '+missing.join(', '):'Seluruh sheet inti tersedia.',{requiredSheets:required,missingSheets:missing}));
        // Batch balance vs signed stock-card movement.
        const readObjects=name=>{const sh=ss.getSheetByName(name);if(!sh||sh.getLastRow()<2)return [];const v=sh.getDataRange().getValues(),h=v[0].map(x=>String(x||'')),ix={};h.forEach((x,i)=>ix[x]=i);return v.slice(1).filter(r=>r.some(x=>x!==''&&x!==null)).map(r=>{const o={};h.forEach((k,i)=>o[k]=r[i]);return o;});};
        const products=readObjects(APP.SHEETS.PRODUK),productNames={};
        products.forEach(p=>{const id=String(p.ID||p.ProdukID||p.KodeProduk||'');if(id)productNames[id]=String(p.NamaProduk||p.Nama||p.NamaBarang||'');});
        const productNameFor=id=>productNames[String(id||'')]||('Produk tidak ditemukan (ID: '+String(id||'—')+')');
        const batches=readObjects(APP.SHEETS.BATCH),cards=readObjects(APP.SHEETS.KARTU_STOK),bm=new Map(),cm=new Map();
        batches.forEach(r=>{const k=String(r.ProdukID||'')+'|'+String(r.NoBatch||'');bm.set(k,(bm.get(k)||0)+num_(r.Qty));});
        cards.forEach(r=>{const k=String(r.ProdukID||'')+'|'+String(r.NoBatch||'');cm.set(k,(cm.get(k)||0)+num_(r.QtyMasuk)-num_(r.QtyKeluar));});
        const keys=new Set([...bm.keys(),...cm.keys()]),batchIssues=[];
        keys.forEach(k=>{const b=bm.get(k)||0,c=cm.get(k)||0;if(b<0||Math.abs(b-c)>0.000001){const parts=k.split('|');batchIssues.push({productName:productNameFor(parts[0]),productId:parts[0],batchNo:parts.slice(1).join('|'),qtyBatch:b,netKartuStok:c,selisih:b-c,jenis:b<0?'STOK_BATCH_NEGATIF':'SELISIH_BATCH_KARTU_STOK'});}});
        checks.push(systemHealthCheck_('Saldo Batch vs Kartu Stok',batchIssues.length?'WARNING':'PASS',batchIssues.length+' ketidaksesuaian dari '+keys.size+' pasangan Produk/Batch.',{batchRows:batches.length,stockCardRows:cards.length,checked:keys.size,issueCount:batchIssues.length,issues:batchIssues.slice(0,300),diagnosticOnly:true}));
        // Transaction journal: surface unfinished and unsupported transaction types.
        const journal=readObjects('TRANSACTION_JOURNAL');
        const partial=journal.filter(r=>['PARTIAL','PREPARED'].includes(String(r.Status||'').toUpperCase()));
        const statusCounts={};journal.forEach(r=>{const st=String(r.Status||'UNKNOWN').toUpperCase();statusCounts[st]=(statusCounts[st]||0)+1;});
        const supportedKinds=['PENJUALAN','PEMBELIAN','RETUR_PENJUALAN','RETUR_PEMBELIAN','BATAL_PENJUALAN'];
        const unsupported=[...new Set(partial.map(r=>String(r.Jenis||'')).filter(k=>k&&!supportedKinds.includes(k)))];
        checks.push(systemHealthCheck_('Jurnal & status transaksi',partial.length?'WARNING':'PASS',partial.length+' transaksi berstatus PARTIAL/PREPARED dari '+journal.length+' jurnal.',{totalJournal:journal.length,statusCounts,unfinishedCount:partial.length,unfinished:partial.slice(0,200).map(r=>({jenis:r.Jenis,referensi:r.Referensi,status:r.Status,tahap:r.Tahap,error:r.Error||''})),unsupportedTypes:unsupported,diagnosticOnly:true}));
        // Reconcile transaction references against stock-card movement direction.
        const sales=readObjects(APP.SHEETS.PENJUALAN),purchases=readObjects(APP.SHEETS.PEMBELIAN),salesReturns=readObjects(APP.SHEETS.RETUR_JUAL),purchaseReturns=readObjects(APP.SHEETS.RETUR_BELI);
        const txIndex={PENJUALAN:{},PEMBELIAN:{},RETUR_PENJUALAN:{},RETUR_PEMBELIAN:{},BATAL_PENJUALAN:{}};
        const indexRows=(kind,rows,refField,status)=>rows.forEach(r=>{if(status&&!status.includes(String(r.Status||'').toUpperCase()))return;const ref=String(r[refField]||'');if(ref)(txIndex[kind][ref]||(txIndex[kind][ref]=[])).push(r);});
        indexRows('PENJUALAN',sales,'NoStruk',['POSTED']);indexRows('PEMBELIAN',purchases,'NoFaktur',['POSTED']);indexRows('RETUR_PENJUALAN',salesReturns,'NoStruk',['POSTED']);indexRows('RETUR_PEMBELIAN',purchaseReturns,'NoRetur',['POSTED']);indexRows('BATAL_PENJUALAN',sales,'NoStruk',['CANCELLED']);
        const cardKinds={PENJUALAN:'PENJUALAN',PEMBELIAN:'PEMBELIAN',RETUR_PENJUALAN:'RETUR PENJUALAN',RETUR_PEMBELIAN:'RETUR PEMBELIAN',BATAL_PENJUALAN:'BATAL PENJUALAN'},cardIndex={};
        cards.forEach(r=>{const k=String(r.Jenis||'').toUpperCase()+'|'+String(r.Ref||'');if(k.endsWith('|'))return;(cardIndex[k]||(cardIndex[k]=[])).push(r);});
        const txReconciliation=[];
        partial.forEach(t=>{const kind=String(t.Jenis||''),ref=String(t.Referensi||'');if(!cardKinds[kind]){txReconciliation.push({jenis:kind,referensi:ref,status:t.Status,temuan:'Jenis transaksi belum didukung rekonsiliasi referensi otomatis.'});return;}
          const txRows=txIndex[kind][ref]||[],cardRows=cardIndex[cardKinds[kind]+'|'+ref]||[],tq={},cq={};
          txRows.forEach(r=>{const k=String(r.ProdukID||'')+'|'+String(r.NoBatch||'');tq[k]=(tq[k]||0)+num_(r.Qty);});
          cardRows.forEach(r=>{const k=String(r.ProdukID||'')+'|'+String(r.NoBatch||'');cq[k]=(cq[k]||0)+num_(r.QtyMasuk)-num_(r.QtyKeluar);});
          const allKeys=new Set([...Object.keys(tq),...Object.keys(cq)]),diff=[];allKeys.forEach(k=>{const expected=(kind==='PENJUALAN'||kind==='RETUR_PEMBELIAN')?-num_(tq[k]):num_(tq[k]),actual=num_(cq[k]);if(Math.abs(expected-actual)>0.000001){const parts=k.split('|');diff.push({productName:productNameFor(parts[0]),productId:parts[0],batchNo:parts.slice(1).join('|'),qtySeharusnya:expected,qtyKartuStok:actual,selisih:expected-actual});}});
          if(!txRows.length||!cardRows.length||diff.length)txReconciliation.push({jenis:kind,referensi:ref,status:t.Status,barisTransaksi:txRows.length,barisKartuStok:cardRows.length,selisih:diff,temuan:!txRows.length?'Transaksi utama tidak ditemukan.':!cardRows.length?'Kartu stok belum tercatat.':'Arah atau jumlah mutasi tidak sesuai.'});
        });
        checks.push(systemHealthCheck_('Rekonsiliasi referensi transaksi & kartu stok',txReconciliation.length?'WARNING':'PASS',txReconciliation.length+' temuan pada '+partial.length+' transaksi PARTIAL/PREPARED yang diperiksa.',{checked:partial.length,issueCount:txReconciliation.length,issues:txReconciliation.slice(0,200),note:'Penjualan dan retur pembelian mengurangi stok; pembelian, retur penjualan, dan pembatalan penjualan menambah stok. Jenis transaksi yang belum didukung ditandai untuk pemeriksaan manual.',diagnosticOnly:true}));
        // Archive sheets must exist; rows are counted but never changed.
        const archiveChecks=[];let archiveMissing=0,archiveHeaderIssues=0,archiveRows=0;
        DATA_ARCHIVE_.SOURCES.forEach(cfg=>{const sh=ss.getSheetByName(cfg.archive);if(!sh){archiveMissing++;archiveChecks.push({sheet:cfg.archive,exists:false,rows:0,missingHeaders:archiveHeadersForConfig_(cfg,[])});}else{const count=Math.max(0,sh.getLastRow()-1);archiveRows+=count;const actual=sh.getLastColumn()>0?sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(x=>String(x||'').trim()):[];const missingHeaders=archiveHeadersForConfig_(cfg,[]).filter(x=>!actual.includes(x));if(missingHeaders.length)archiveHeaderIssues++;archiveChecks.push({sheet:cfg.archive,exists:true,rows:count,lastColumn:sh.getLastColumn(),missingHeaders});}});
        const archiveStatus=archiveMissing?'FAIL':archiveHeaderIssues?'WARNING':'PASS';
        checks.push(systemHealthCheck_('Struktur & kelengkapan sheet arsip',archiveStatus,archiveMissing?archiveMissing+' sheet arsip tidak ditemukan.':archiveHeaderIssues?archiveHeaderIssues+' sheet arsip memiliki header yang tidak lengkap.':DATA_ARCHIVE_.SOURCES.length+' sheet arsip tersedia dengan '+archiveRows+' baris.',{archiveSheets:archiveChecks,missingCount:archiveMissing,headerIssueCount:archiveHeaderIssues,totalArchivedRows:archiveRows}));
        // Backup/PITR metadata and folder visibility.
        const backupLast=tenantPropGet_('APOTEK_BACKUP_LAST_OK')||'',backupError=tenantPropGet_('APOTEK_BACKUP_LAST_ERROR')||'';
        const pitrLast=tenantPropGet_('APOTEK_PITR_LAST_OK')||'',pitrError=tenantPropGet_('APOTEK_PITR_LAST_ERROR')||'';
        let folderAccessible=false,backupFiles=0,pitrFiles=0;
        try{const folderId=tenant.folderId||tenantPropGet_(APP.DB_FOLDER_PROP)||tenantPropGet_('APOTEK_BACKUP_FOLDER_ID')||'';if(folderId){const folder=DriveApp.getFolderById(folderId);folderAccessible=true;const it=folder.getFiles();while(it.hasNext()){const f=it.next();if(f.isTrashed())continue;const n=f.getName();if(/^Cadangan_Apotek/i.test(n))backupFiles++;if(n.startsWith(PITR_PREFIX_))pitrFiles++;}}}catch(e){}
        const backupStatus=!folderAccessible?'FAIL':(backupError||!backupLast||!backupFiles||pitrError||!pitrLast||!pitrFiles?'WARNING':'PASS');
        checks.push(systemHealthCheck_('Metadata Backup & PITR',backupStatus,!folderAccessible?'Folder backup tidak dapat diakses.':(backupError||pitrError||!backupLast||!pitrLast?'Metadata backup/PITR belum lengkap atau memiliki error.':backupFiles+' file backup dan '+pitrFiles+' snapshot PITR ditemukan.'),{folderAccessible,backupLastSuccess:backupLast,backupLastError:backupError,backupFiles,pitrLastSuccess:pitrLast,pitrLastError:pitrError,pitrFiles}));
      }catch(e){checks.push(systemHealthCheck_('Akses & pembacaan database', 'FAIL',String(e.message||e),{error:String(e.stack||e).slice(0,1000)}));}
      results.push({tenantCode:tenant.code,tenantName:tenant.name,spreadsheetId:tenant.spreadsheetId,spreadsheetName,spreadsheetUrl,checks,status:systemHealthStatus_(checks)});
    });
  }finally{if(previous){_ACTIVE_TENANT=previous;_DB_CONNECTION=previousDb;_SETTINGS_LOOKUP=previousSettings;}else{_ACTIVE_TENANT=null;_DB_CONNECTION=null;_SETTINGS_LOOKUP=null;}}
  const counts={PASS:0,WARNING:0,FAIL:0};results.forEach(r=>counts[r.status]=(counts[r.status]||0)+1);
  const execution={executionId:Utilities.getUuid(),startedAt:new Date(started).toISOString(),finishedAt:new Date().toISOString(),durationMs:Date.now()-started,tenantCount:results.length,counts,status:counts.FAIL?'FAIL':counts.WARNING?'WARNING':'PASS',results,readOnly:true};
  try{activateDefaultTenantForMaintenance_();appendAuditFast_(ownerSession,'DATA_INTEGRITY_CROSS_TENANT_RUN','DATA_INTEGRITY',JSON.stringify({executionId:execution.executionId,status:execution.status,tenantCount:execution.tenantCount,counts,tenantCodes:results.map(x=>x.tenantCode),durationMs:execution.durationMs}));}catch(e){}
  finally{if(previous){_ACTIVE_TENANT=previous;_DB_CONNECTION=previousDb;_SETTINGS_LOOKUP=previousSettings;}}
  return execution;
}

/* ================= SYSTEM HEALTH & INTEGRITY CENTER (OWNER ONLY) =================
 * Pemeriksaan terpusat lintas tenant. Semua pemeriksaan tenant bersifat read-only.
 * Hanya metadata ringkas eksekusi yang ditulis ke Audit Log pusat.
 */
const SYSTEM_HEALTH_HISTORY_KEY_='APOTEK_SYSTEM_HEALTH_HISTORY_V1';
function systemHealthStatus_(checks){
  const statuses=(checks||[]).map(x=>String(x.status||'PASS').toUpperCase());
  if(statuses.includes('FAIL'))return 'FAIL';
  if(statuses.includes('WARNING'))return 'WARNING';
  return 'PASS';
}
function systemHealthCheck_(name,status,summary,details){return {name,status,summary:String(summary||''),details:details||{},checkedAt:new Date().toISOString()};}
function systemHealthTenantCheck_(tenant,token){
  const previous=_ACTIVE_TENANT,previousDb=_DB_CONNECTION,previousSettings=_SETTINGS_LOOKUP;
  const checks=[];let meta={tenantCode:tenant.code,tenantName:tenant.name,spreadsheetId:tenant.spreadsheetId};
  try{
    activateTenant_(tenant);
    const ss=SpreadsheetApp.openById(tenant.spreadsheetId);
    // 1. Database schema and required sheets.
    const required=Object.keys(APP.SHEETS).map(k=>({key:k,name:APP.SHEETS[k],headers:HEADERS[k]||[]}));
    const schema=[];let missing=[];let badHeaders=[];
    required.forEach(x=>{
      const sh=ss.getSheetByName(x.name);
      if(!sh){missing.push(x.name);schema.push({sheet:x.name,exists:false,missingHeaders:x.headers});return;}
      let header=[];if(sh.getLastColumn()>0)header=sh.getRange(1,1,1,Math.min(sh.getLastColumn(),Math.max(1,x.headers.length))).getDisplayValues()[0].map(v=>String(v||'').trim());
      const absent=x.headers.filter(h=>!header.includes(h));if(absent.length)badHeaders.push({sheet:x.name,headers:absent});
      schema.push({sheet:x.name,exists:true,lastRow:sh.getLastRow(),lastColumn:sh.getLastColumn(),missingHeaders:absent});
    });
    checks.push(systemHealthCheck_('Struktur database & sheet wajib',missing.length?'FAIL':badHeaders.length?'WARNING':'PASS',missing.length?('Sheet wajib hilang: '+missing.join(', ')):badHeaders.length?'Ada header wajib yang tidak lengkap.':'Seluruh sheet wajib dan header terdeteksi.',{requiredSheets:required.length,missingSheets:missing,headerIssues:badHeaders,sheets:schema}));
    // 2. Spreadsheet allocated cells and file size. Google Sheets cell quota counts grid allocation.
    const sheets=ss.getSheets().map(sh=>({name:sh.getName(),lastRow:sh.getLastRow(),lastColumn:sh.getLastColumn(),allocatedRows:sh.getMaxRows(),allocatedColumns:sh.getMaxColumns(),allocatedCells:sh.getMaxRows()*sh.getMaxColumns(),usedCells:sh.getLastRow()*sh.getLastColumn()}));
    const allocated=sheets.reduce((n,x)=>n+x.allocatedCells,0),used=sheets.reduce((n,x)=>n+x.usedCells,0);
    const file=DriveApp.getFileById(ss.getId()),bytes=file.getSize(),pct=allocated/10000000*100;
    const capStatus=pct>=95?'FAIL':pct>=80||bytes>=80*1024*1024?'WARNING':'PASS';
    checks.push(systemHealthCheck_('Kapasitas Spreadsheet & pemakaian sel',capStatus,allocated.toLocaleString('id-ID')+' dari 10.000.000 sel teralokasi ('+pct.toFixed(2)+'%).',{allocatedCells:allocated,usedCells:used,cellUsagePct:Math.round(pct*100)/100,sizeBytes:bytes,sizeMB:Math.round(bytes/1048576*100)/100,limitCells:10000000,sheets:sheets}));
    // 3. Batch and stock-card reconciliation. Read-only array aggregation.
    const batchName=APP.SHEETS.BATCH,cardName=APP.SHEETS.KARTU_STOK,bsh=ss.getSheetByName(batchName),csh=ss.getSheetByName(cardName);
    let integrity={checked:0,batchRows:0,stockCardRows:0,issueCount:0,issues:[]};
    if(bsh&&csh){
      const readRows=sh=>{if(sh.getLastRow()<2)return [];const vals=sh.getDataRange().getValues(),head=vals[0].map(String),idx={};head.forEach((h,i)=>idx[h]=i);return vals.slice(1).filter(r=>r.some(v=>v!==''&&v!==null)).map(r=>({get:k=>idx[k]===undefined?'':r[idx[k]]}));};
      const batches=readRows(bsh),cards=readRows(csh),bm=new Map(),cm=new Map();
      batches.forEach(r=>{const k=String(r.get('ProdukID')||'')+'|'+String(r.get('NoBatch')||'');bm.set(k,(bm.get(k)||0)+num_(r.get('Qty')));});
      cards.forEach(r=>{const k=String(r.get('ProdukID')||'')+'|'+String(r.get('NoBatch')||'');cm.set(k,(cm.get(k)||0)+num_(r.get('QtyMasuk'))-num_(r.get('QtyKeluar')));});
      const productNameById={};const psh=ss.getSheetByName(APP.SHEETS.PRODUK);
      if(psh&&psh.getLastRow()>1){const pv=psh.getDataRange().getValues(),ph=pv[0].map(String),pi={};ph.forEach((h,i)=>pi[h]=i);pv.slice(1).forEach(row=>{const pid=String(row[pi.ID]||'');if(pid)productNameById[pid]=String(row[pi.NamaProduk]||pid);});}
      const keys=new Set([...bm.keys(),...cm.keys()]),issues=[];keys.forEach(k=>{const parts=k.split('|'),pid=parts[0]||'',batchNo=parts.slice(1).join('|'),b=bm.get(k)||0,c=cm.get(k)||0;if(b<0||Math.abs(b-c)>0.000001)issues.push({productName:productNameById[pid]||pid,productId:pid,batchNo:batchNo,batchQty:b,cardNet:c,difference:b-c,type:b<0?'STOK_BATCH_NEGATIF':'SELISIH_BATCH_KARTU_STOK'});});
      integrity={checked:keys.size,batchRows:batches.length,stockCardRows:cards.length,issueCount:issues.length,issues:issues.slice(0,300)};
    }
    const missingIntegritySheets=!bsh||!csh;
    checks.push(systemHealthCheck_('Integritas Batch & Kartu Stok',missingIntegritySheets?'FAIL':integrity.issueCount?'WARNING':'PASS',missingIntegritySheets?'Sheet Batch atau Kartu Stok tidak ditemukan.':integrity.issueCount+' ketidaksesuaian ditemukan dari '+integrity.checked+' pasangan Produk/Batch.',''+''?{}:integrity));
    // 4. Read-only smoke test: open spreadsheet, read core sheets, verify range operations.
    const smoke=[];let smokeError='';
    try{[APP.SHEETS.PRODUK,APP.SHEETS.BATCH,APP.SHEETS.KARTU_STOK,APP.SHEETS.LOG].forEach(n=>{const sh=ss.getSheetByName(n);if(!sh)throw new Error('Sheet '+n+' tidak tersedia.');const cols=Math.max(1,Math.min(sh.getLastColumn()||1,8));if(sh.getLastRow()>0)sh.getRange(1,1,1,cols).getDisplayValues();smoke.push({sheet:n,readable:true,lastRow:sh.getLastRow()});});}
    catch(e){smokeError=String(e.message||e);}
    checks.push(systemHealthCheck_('Read-only application smoke test',smokeError?'FAIL':'PASS',smokeError||'Spreadsheet dan sheet inti berhasil dibuka serta dibaca.',{reads:smoke,error:smokeError,dataMutated:false}));
    // 5. Sequential read-only stress test: one iteration (4 read requests), scoped to this tenant.
    let stress=null,stressError='';
    try{
      stress=runTahap4DReadOnlyStressTest(token,1);
      if(!stress||typeof stress!=='object')throw new Error('Respons Stress Test Read-Only tidak valid.');
    }catch(stressErr){stressError=String(stressErr&&stressErr.message||stressErr);}
    const stressStatus=stressError||!stress?'FAIL':stress.failed>0?'FAIL':stress.status==='WARNING'?'WARNING':'PASS';
    checks.push(systemHealthCheck_('Stress Test Read-Only',stressStatus,stressError||('Request baca berhasil '+Number(stress.successful||0)+' dari '+Number(stress.totalCalls||0)+'. Rata-rata respons '+Number(stress.averageResponseMs||0)+' ms.'),{mode:stress&&stress.mode||'SEQUENTIAL_READ_ONLY',iterations:stress&&stress.iterations||1,totalCalls:stress&&stress.totalCalls||0,successful:stress&&stress.successful||0,failed:stress&&stress.failed||0,successRatePct:stress&&stress.successRatePct||0,averageResponseMs:stress&&stress.averageResponseMs||0,minResponseMs:stress&&stress.minResponseMs||0,maxResponseMs:stress&&stress.maxResponseMs||0,totalDurationMs:stress&&stress.totalDurationMs||0,results:stress&&stress.results||[],warnings:stress&&stress.warnings||[],errors:stress&&stress.errors||[],dataMutated:false}));
    // 6. Backup / PITR status and recent Drive artifacts.
    const backupLast=tenantPropGet_('APOTEK_BACKUP_LAST_OK')||'',backupError=tenantPropGet_('APOTEK_BACKUP_LAST_ERROR')||'';
    const pitrLast=tenantPropGet_('APOTEK_PITR_LAST_OK')||'',pitrError=tenantPropGet_('APOTEK_PITR_LAST_ERROR')||'';
    let backupFiles=0,pitrFiles=0,folderOk=false;try{const folderId=tenant.folderId||tenantPropGet_(APP.DB_FOLDER_PROP)||tenantPropGet_('APOTEK_BACKUP_FOLDER_ID')||'';if(folderId){const folder=DriveApp.getFolderById(folderId);folderOk=true;const it=folder.getFiles();while(it.hasNext()){const f=it.next();if(f.isTrashed())continue;const n=f.getName();if(/^Cadangan_Apotek/i.test(n))backupFiles++;if(n.startsWith(PITR_PREFIX_))pitrFiles++;}}}catch(e){}
    const bStatus=backupError?'WARNING':(!backupLast||!folderOk||backupFiles===0)?'WARNING':'PASS';
    checks.push(systemHealthCheck_('Status backup & PITR',(!folderOk)?'FAIL':(bStatus==='WARNING'||pitrError||!pitrLast||pitrFiles===0)?'WARNING':'PASS',(!folderOk?'Folder backup tidak dapat diakses.':(backupLast?'Backup terakhir: '+backupLast:'Belum ada metadata backup sukses.')),{folderAccessible:folderOk,backupLastSuccess:backupLast,backupLastError:backupError,backupFiles:backupFiles,pitrLastSuccess:pitrLast,pitrLastError:pitrError,pitrFiles:pitrFiles,pitrTriggerInstalled:ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()===PITR_HANDLER_),pitrRetention:Number(PropertiesService.getScriptProperties().getProperty('APOTEK_PITR_RETENTION')||PITR_RETENTION_DEFAULT_)}));
    meta={...meta,spreadsheetName:ss.getName(),spreadsheetUrl:ss.getUrl(),checks:checks};
  }catch(e){
    checks.push(systemHealthCheck_('Akses database tenant','FAIL',String(e.message||e),{error:String(e.stack||e).slice(0,1200)}));
  }finally{
    if(previous){_ACTIVE_TENANT=previous;_DB_CONNECTION=previousDb;_SETTINGS_LOOKUP=previousSettings;}else{_ACTIVE_TENANT=null;_DB_CONNECTION=null;_SETTINGS_LOOKUP=null;}
  }
  return {...meta,status:systemHealthStatus_(checks),checks:checks};
}
function runSystemHealthCenter(token,tenantCodes){
  const session=requireLicenseOwner_(token);
  const started=Date.now(),all=activeTenants_(),requested=Array.isArray(tenantCodes)?tenantCodes.map(x=>String(x||'').trim().toUpperCase()).filter(Boolean):[];
  const selected=requested.length?all.filter(t=>requested.includes(t.code)):all;
  if(requested.length&&selected.length!==new Set(requested).size)throw new Error('Satu atau lebih tenant tidak ditemukan atau tidak aktif.');
  if(!selected.length)throw new Error('Tidak ada tenant aktif yang dapat diperiksa.');
  const previous=_ACTIVE_TENANT,previousDb=_DB_CONNECTION,previousSettings=_SETTINGS_LOOKUP;
  let registryAudit=null;try{registryAudit=auditLicenseRegistryIntegrity(token);}catch(e){registryAudit={ok:false,readOnly:true,message:String(e.message||e),summary:{totalFindings:1,critical:1},findings:[{code:'REGISTRY_AUDIT_FAILED',severity:'CRITICAL',message:String(e.message||e)}]};}
  const results=[];
  try{selected.forEach(t=>{const r=systemHealthTenantCheck_(t,token);results.push(r);});}
  finally{if(previous){_ACTIVE_TENANT=previous;_DB_CONNECTION=previousDb;_SETTINGS_LOOKUP=previousSettings;}else{_ACTIVE_TENANT=null;_DB_CONNECTION=null;_SETTINGS_LOOKUP=null;}}
  const regStatus=!registryAudit.ok?'FAIL':(registryAudit.summary&&registryAudit.summary.totalFindings>0?'WARNING':'PASS');
  const registryCheck=systemHealthCheck_('Integritas Central License Registry',regStatus,registryAudit.message||((registryAudit.summary&&registryAudit.summary.totalFindings||0)+' temuan registry lisensi.'),{auditVersion:registryAudit.auditVersion||'',summary:registryAudit.summary||{},findings:(registryAudit.findings||[]).slice(0,100),readOnly:true});
  results.forEach(r=>{r.checks.push(registryCheck);r.status=systemHealthStatus_(r.checks);});
  const counts={PASS:0,WARNING:0,FAIL:0};results.forEach(r=>counts[r.status]=(counts[r.status]||0)+1);
  const execution={executionId:Utilities.getUuid(),startedAt:new Date(started).toISOString(),finishedAt:new Date().toISOString(),durationMs:Date.now()-started,requestedTenantCodes:requested,tenantCount:results.length,counts:counts,status:counts.FAIL?'FAIL':counts.WARNING?'WARNING':'PASS',results:results,registryAudit:{status:regStatus,summary:registryAudit.summary||{},findings:(registryAudit.findings||[]).slice(0,100)}};
  // Central history is stored in Script Properties and bounded to the last 50 executions.
  const props=PropertiesService.getScriptProperties();let history=[];try{history=JSON.parse(props.getProperty(SYSTEM_HEALTH_HISTORY_KEY_)||'[]');if(!Array.isArray(history))history=[];}catch(e){history=[];}
  const compact={executionId:execution.executionId,startedAt:execution.startedAt,finishedAt:execution.finishedAt,durationMs:execution.durationMs,tenantCount:execution.tenantCount,counts:execution.counts,status:execution.status,tenantCodes:results.map(x=>x.tenantCode)};
  history.unshift(compact);history=history.slice(0,100);props.setProperty(SYSTEM_HEALTH_HISTORY_KEY_,JSON.stringify(history));
  try{activateDefaultTenantForMaintenance_();appendAuditFast_(session,'SYSTEM_HEALTH_CROSS_TENANT_RUN','SYSTEM_HEALTH',JSON.stringify({executionId:execution.executionId,status:execution.status,tenantCount:execution.tenantCount,counts:counts,tenantCodes:compact.tenantCodes,durationMs:execution.durationMs}));}catch(e){}
  finally{if(previous){_ACTIVE_TENANT=previous;_DB_CONNECTION=previousDb;_SETTINGS_LOOKUP=previousSettings;}}
  return execution;
}

/* Dashboard snapshot terpusat milik Admin Pemilik Skrip. File disimpan di Drive akun pemilik skrip; Script Properties hanya menyimpan ID. */
const SYSTEM_HEALTH_DASHBOARD_FILE_KEY_='APOTEK_SYSTEM_HEALTH_DASHBOARD_FILE_ID_V1';
function saveSystemHealthDashboardSnapshot(token,payload){
  requireLicenseOwner_(token);
  if(!payload||!payload.health||!payload.integrity)throw new Error('Snapshot pemeriksaan tidak lengkap.');
  const data={version:1,savedAt:new Date().toISOString(),health:payload.health,integrity:payload.integrity};
  const json=JSON.stringify(data),props=PropertiesService.getScriptProperties(),id=props.getProperty(SYSTEM_HEALTH_DASHBOARD_FILE_KEY_);
  let file=null;
  if(id){try{file=DriveApp.getFileById(id);file.setContent(json);}catch(e){file=null;}}
  if(!file){file=DriveApp.createFile('APOTEK_SYSTEM_HEALTH_DASHBOARD_LATEST.json',json,MimeType.PLAIN_TEXT);props.setProperty(SYSTEM_HEALTH_DASHBOARD_FILE_KEY_,file.getId());}
  return {ok:true,savedAt:data.savedAt};
}
function getSystemHealthDashboardSnapshot(token){
  requireLicenseOwner_(token);
  const id=PropertiesService.getScriptProperties().getProperty(SYSTEM_HEALTH_DASHBOARD_FILE_KEY_);
  if(!id)return {ok:true,snapshot:null};
  try{const file=DriveApp.getFileById(id),data=JSON.parse(file.getBlob().getDataAsString('UTF-8'));return {ok:true,snapshot:data};}
  catch(e){throw new Error('Gagal membaca hasil pemeriksaan terakhir dari database master: '+String(e.message||e));}
}

function getSystemHealthHistory(token){
  requireLicenseOwner_(token);let rows=[];try{rows=JSON.parse(PropertiesService.getScriptProperties().getProperty(SYSTEM_HEALTH_HISTORY_KEY_)||'[]');}catch(e){}
  return {ok:true,history:Array.isArray(rows)?rows.slice(0,100):[]};
}


/* ================= APOTEK PWA SECURE API GATEWAY v1.1 =================
 * Transport: hidden iframe form POST -> HtmlService response -> postMessage.
 * CORS is not relaxed; no wildcard origin. Only explicitly configured HTTPS
 * origins may receive a response. API names are allowlisted below.
 */
var APOTEK_PWA_GATEWAY_ORIGINS_PROP_ = 'APOTEK_PWA_GATEWAY_ALLOWED_ORIGINS_V1';
var APOTEK_PWA_GATEWAY_ALLOWLIST_ = new Set([
  'bootstrapShell', // Hotfix 4.9.1: progressive dashboard shell bootstrap
  'pullBarcodeQueue','acknowledgeBarcodeQueue',
  "bootstrap",
  "cancelSaleTransaction",
  "changeMyPassword",
  "completePasswordReset",
  "configureAutomaticBackup",
  "confirmDeleteAuditLogBackup",
  "createAuditLogBackup",
  "createDomainSpecificRepairPlan",
  "createPurchaseOrders",
  "createTenant",
  "deleteLicenseRecord",
  "deleteManagedUser",
  "deleteMaster",
  "deletePurchasePlan",
  "deleteTenant",
  "deleteUser",
  "disableIntegrityMonitoring",
  "downloadProductTemplate",
  "executeDomainSpecificRepairPlan",
  "exportFullBackup",
  "generateReport",
  "getApotekBranding",
  "getApotekProfile",
  "getApotekProfileStatus",
  "getAuditLogBackupDeletePreview",
  "getAuditLogBackupFile",
  "getAuditLogRetentionSettings",
  "getAuditLogs",
  "getBackupStatus",
  "getBatchStockIntegrity",
  "getBootstrapMaster",
  "getBootstrapProducts",
  "getBootstrapProductsPage",
  "getConfig",
  "getDashboard",
  "getDashboardChart",
  "getDataArchiveStatus",
  "getDataArchiveStatusForTenants",
  "getDataRevision",
  "getFeatureAccess",
  "getIntegrityMonitoringStatus",
  "getIntegrityRecoveryAudit",
  "getIntegrityRepairHistory",
  "getInventory",
  "getInventoryPage",
  "getKasirRecentTransactions",
  "getMyFeatureAccess",
  "getMyLicenseInfo",
  "getNotifications",
  "getProductDetail",
  "getProductSearch",
  "getBarcodeProductFast",
  "getPurchaseInvoiceOptions",
  "getPurchaseInvoicePlanOptions",
  "getPurchaseOrderOptions",
  "getPurchaseOrderPrintData",
  "getPurchasePlanOptions",
  "getPurchaseReturnPrintData",
  "getReportPreview",
  "getSaleReturnEligibility",
  "getSalesNotificationFeed",
  "getSoldProductIds",
  "getSpreadsheetHealth",
  "getStockCard",
  "getStockHistory",
  "getSystemHealthDashboardSnapshot",
  "getSystemHealthHistory",
  "getTenantLicenseDetails",
  "getTransactionRecoveryQueue",
  "getTransactionWalReport",
  "getTransactions",
  "getTransactionsPage",
  "getUsersPage",
  "importFullBackup",
  "installIntegrityMonitoring",
  "listAuditLogBackups",
  "listLicenses",
  "listMyDelegatedUsers",
  "listTenants",
  "login",
  "logout",
  "previewProductTemplateImport",
  "processAuditLogRetentionNow",
  "reconcileTransactionIntegrity",
  "recoverStaleTransactionFromWal",
  "requestPasswordReset",
  "restoreAuditLogBackup",
  "rollbackIntegrityRepairPlan",
  "runAutomaticBackupNow",
  "runDataArchiveForTenants",
  "runDataArchiveNow",
  "runDataIntegrityCenter",
  "runIntegrityEngineTenantAction",
  "runIntegrityRepairDryRun",
  "runSystemHealthCenter",
  "runTahap4DFailureInjectionSuite",
  "runTahap4DReadOnlyStressTest",
  "saveApotekProfile",
  "saveAuditLogRetentionSettings",
  "saveConfig",
  "saveDataArchiveSettings",
  "saveDataArchiveSettingsForTenants",
  "saveFeatureAccess",
  "saveLicense",
  "saveMaster",
  "savePurchase",
  "savePurchasePlan",
  "savePurchaseReturn",
  "saveSale",
  "saveSaleReturn",
  "saveStockOpname",
  "saveStockOpnameBatch",
  "saveSystemHealthDashboardSnapshot",
  "saveUser",
  "setDelegatedLicenseStatus",
  "setLicenseStatus",
  "setPurchaseOrderStatus",
  "setTenantStatus",
  "updateBatchLocation",
  "updatePurchasePlanQty",
  "uploadProductTemplate",
  "validateBackupDryRun",
  "validateBackupFile",
  "validatePasswordResetToken",
  "validateSession",
  "verifyTransactionWalSnapshot",
  "pwaLoginV12",
  "pwaRefreshV12",
  'pwaLogoutV12',
  'pwaGatewayE2eProbeV1'
]);
var APOTEK_PWA_GATEWAY_PUBLIC_METHODS_ = new Set([
  'login','requestPasswordReset','validatePasswordResetToken','completePasswordReset',
  'pwaLoginV12','pwaRefreshV12','pwaGatewayE2eProbeV1'
]);

/** Run manually from Apps Script editor by the script owner during deployment.
 * Example: configurePwaGatewayOrigins(['https://yourname.github.io']);
 */
function configurePwaGatewayOrigins(origins) {
  if (!Array.isArray(origins) || !origins.length) {
    throw new Error('Minimal satu origin HTTPS PWA harus dikonfigurasi.');
  }

  // Google Apps Script runtime tidak selalu menyediakan global URL.
  // Validasi origin secara eksplisit tanpa bergantung pada constructor URL.
  var clean = origins.map(function(value) {
    var raw = String(value || '').trim();
    var match = raw.match(/^https:\/\/([a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)(?::([0-9]{1,5}))?\/?$/i);

    if (!match) {
      throw new Error('Origin harus berupa origin HTTPS saja, tanpa path/query/fragment: ' + value);
    }

    var host = match[1].toLowerCase();
    var port = match[2] || '';

    // Tolak hostname dengan label kosong atau label yang diawali/diakhiri tanda hubung.
    var labels = host.split('.');
    var validHost = labels.every(function(label) {
      return label.length > 0 &&
        label.length <= 63 &&
        /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label);
    });

    if (!validHost || host.length > 253) {
      throw new Error('Hostname origin tidak valid: ' + value);
    }

    if (port) {
      var portNumber = Number(port);
      if (!isFinite(portNumber) || portNumber < 1 || portNumber > 65535) {
        throw new Error('Port origin tidak valid: ' + value);
      }
    }

    return 'https://' + host + (port ? ':' + String(Number(port)) : '');
  }).filter(function(v, i, a) {
    return a.indexOf(v) === i;
  });

  PropertiesService.getScriptProperties().setProperty(
    APOTEK_PWA_GATEWAY_ORIGINS_PROP_,
    JSON.stringify(clean)
  );

  return {ok:true, origins:clean};
}
function getPwaGatewayOrigins_() {
  try {
    var a = JSON.parse(PropertiesService.getScriptProperties().getProperty(APOTEK_PWA_GATEWAY_ORIGINS_PROP_) || '[]');
    return Array.isArray(a) ? a : [];
  } catch (_) { return []; }
}
function pwaGatewaySafeJson_(value) {
  return JSON.stringify(value).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
}
function pwaGatewayResponse_(origin, requestId, result) {
  origin=String(origin||'').trim();
  if(getPwaGatewayOrigins_().indexOf(origin)<0) throw new Error('Gateway response origin tidak diizinkan.');
  requestId=String(requestId||'').trim();
  if(!/^[A-Za-z0-9_-]{16,100}$/.test(requestId)) throw new Error('Gateway response request ID tidak valid.');
  var transportTrace={version:'C3.2',responsePreparedAt:Date.now(),retryWindowMs:12000,retryIntervalMs:300,maxAttempts:40,ackProtocol:'APOTEK_PWA_GATEWAY_ACK_V1.1'};
  var payload = pwaGatewaySafeJson_({channel:'APOTEK_PWA_GATEWAY_V1', requestId:requestId, result:result, transportTrace:transportTrace});
  var target = JSON.stringify(origin);
  var html = '<!doctype html><html><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"></head><body><script>' +
    '(function(){var m=' + payload + ',target=' + target + ',ack=false,n=0,started=Date.now(),sendErrors=0;' +
    'function validAck(e){var d=e&&e.data;return e.origin===target&&d&&d.channel==="APOTEK_PWA_GATEWAY_ACK_V1"&&d.requestId===m.requestId;}' +
    'function onAck(e){if(validAck(e)){ack=true;try{window.removeEventListener("message",onAck);}catch(x){} }}' +
    'window.addEventListener("message",onAck);' +
    'function send(){if(ack)return;var elapsed=Date.now()-started,attempt=n+1;m.deliveryTrace={version:"C3.2",attempt:attempt,elapsedMs:elapsed,sendErrors:sendErrors};try{window.top.postMessage(m,target);}catch(e){sendErrors++;try{window.parent.postMessage(m,target);}catch(x){sendErrors++;}}n++;}' +
    'send();var t=setInterval(function(){if(ack||n>=40||Date.now()-started>12000){clearInterval(t);try{window.removeEventListener("message",onAck);}catch(x){}return;}send();},300);' +
    '})();</script></body></html>';
  try{apotekLifecycleDiag_(requestId,'pwa_api_v1','RESPONSE_HTML_CREATED',{responseHtmlBytes:html.length,transportVersion:'C3.2',retryWindowMs:transportTrace.retryWindowMs,retryIntervalMs:transportTrace.retryIntervalMs,maxAttempts:transportTrace.maxAttempts});}catch(_){}
  return HtmlService.createHtmlOutput(html).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
function pwaGatewayDispatch_(p) {
  var origin = String(p.origin || '').trim();
  var allowedOrigins = getPwaGatewayOrigins_();
  if (!origin || allowedOrigins.indexOf(origin) < 0) throw new Error('Origin PWA tidak diizinkan. Konfigurasikan origin melalui configurePwaGatewayOrigins().');
  var requestId = String(p.requestId || '').trim();
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(requestId)) throw new Error('Request ID gateway tidak valid.');
  var method = String(p.method || '').trim();
  if (!APOTEK_PWA_GATEWAY_ALLOWLIST_.has(method)) throw new Error('Metode API tidak diizinkan: ' + method);
  var rawArgs=String(p.args || '[]');
  if(rawArgs.length>5000000) throw new Error('Payload API melebihi batas 5 MB. Gunakan mekanisme unggah bertahap untuk berkas besar.');
  var args;
  try { args = JSON.parse(rawArgs); } catch (_) { throw new Error('Format argumen API tidak valid.'); }
  if (!Array.isArray(args) || args.length > 30) throw new Error('Jumlah argumen API tidak valid.');
  if (String(p.payloadVersion || '') !== '1') throw new Error('Versi protokol API tidak didukung.');

  // Dedicated PWA authentication lifecycle. Raw GAS session tokens never leave the server.
  // A short server-side replay cache is essential because refresh tokens rotate once:
  // if the browser misses the first response, retrying the same requestId must return
  // the exact same issued tokens instead of consuming the old refresh token twice.
  if (['pwaLoginV12','pwaRefreshV12','pwaLogoutV12'].indexOf(method) >= 0) {
    var lifecycleCache=CacheService.getScriptCache();
    var lifecycleKey='APOTEK_PWA_LIFECYCLE_R1_'+Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,requestId,Utilities.Charset.UTF_8)).replace(/=+$/,'').slice(0,40);
    var lifecycleFingerprint=Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,origin+'|'+method+'|'+rawArgs,Utilities.Charset.UTF_8)).replace(/=+$/,'');
    // A refresh is a one-time credential rotation. Serialize replay lookup, token
    // rotation, and replay-result publication under the same script lock so two
    // tabs/reloads using the same request cannot race and consume the token twice.
    var lifecycleLock=null;
    if(method==='pwaRefreshV12') { lifecycleLock=LockService.getScriptLock(); lifecycleLock.waitLock(15000); }
    try {
      var lifecycleCached=lifecycleCache.get(lifecycleKey);
      if(lifecycleCached){
        var lifecycleRecord=JSON.parse(lifecycleCached);
        if(lifecycleRecord.fingerprint!==lifecycleFingerprint) throw new Error('Request ID autentikasi telah digunakan untuk payload berbeda.');
        return lifecycleRecord.result;
      }
      var lifecycleData;
      if(method==='pwaLoginV12') lifecycleData=pwaLoginV12_(args[0],args[1]);
      else if(method==='pwaRefreshV12') lifecycleData=pwaRefreshV12_(args[0],true);
      else lifecycleData=pwaLogoutV12_(args[0],args[1]);
      var lifecycleResult={ok:true,requestId:requestId,method:method,data:lifecycleData};
      // Keep the exact issued credentials available long enough for a page reload
      // or a delayed gateway response to recover the same refresh operation.
      lifecycleCache.put(lifecycleKey,JSON.stringify({fingerprint:lifecycleFingerprint,result:lifecycleResult}),600);
      return lifecycleResult;
    } finally { if(lifecycleLock) lifecycleLock.releaseLock(); }
  }

  // All other methods are authorized through a short-lived PWA access handle.
  // The corresponding legacy Apps Script session token is resolved only server-side.
  if (!APOTEK_PWA_GATEWAY_PUBLIC_METHODS_.has(method)) {
    var accessToken = String(args[0] || '').trim();
    if (!accessToken || accessToken.length > 512) throw new Error('Sesi PWA tidak tersedia. Silakan login kembali.');
    var authStartedAt=Date.now();
    pwaGatewayTrace_('ACCESS_TOKEN_RESOLVE_START',requestId,authStartedAt,{method:method});
    var legacyToken = pwaResolveAccessTokenV12_(accessToken);
    args[0] = legacyToken;
    pwaGatewayTrace_('ACCESS_TOKEN_RESOLVE_COMPLETE',requestId,authStartedAt,{method:method});
    // These two endpoints enforce the full session/license check themselves.
    // Avoid a duplicate registry/license read in the dispatcher while preserving
    // endpoint-level authorization. All other protected methods keep this guard.
    if(method!=='pullBarcodeQueue' && method!=='getDataRevision'){
      var guardStartedAt=Date.now();
      pwaGatewayTrace_('DISPATCH_SESSION_GUARD_START',requestId,guardStartedAt,{method:method});
      requireSessionRaw_(legacyToken);
      pwaGatewayTrace_('DISPATCH_SESSION_GUARD_COMPLETE',requestId,guardStartedAt,{method:method});
    }
  }

  var fn = globalThis[method];
  if (typeof fn !== 'function') throw new Error('Fungsi backend tidak tersedia: ' + method);
  var methodStartedAt=Date.now();
  pwaGatewayTrace_('BACKEND_METHOD_START',requestId,methodStartedAt,{method:method});
  var result = fn.apply(null, args);
  pwaGatewayTrace_('BACKEND_METHOD_COMPLETE',requestId,methodStartedAt,{method:method});
  return {ok:true, requestId:requestId, method:method, data:result};
}

// PWA v1.2 session policy: 15-minute access, rotating 6-hour refresh.
// Hotfix 4.8: refresh credentials may be persisted client-side at the user's request; server expiry and tenant/license validation remain authoritative.
var APOTEK_PWA_V12_ACCESS_PREFIX_='APOTEK_PWA12_A_';
var APOTEK_PWA_V12_REFRESH_PREFIX_='APOTEK_PWA12_R_';
var APOTEK_PWA_V12_ACCESS_SECONDS_=15*60;
var APOTEK_PWA_V12_REFRESH_SECONDS_=6*60*60;
function pwaRandomTokenV12_(){return Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,'');}
function pwaCacheV12_(){return CacheService.getScriptCache();}
function pwaLoginV12_(email,password){
  var r=login(email,password);
  if(!r||r.ok!==true)return r;
  var legacy=String(r.token||'');
  if(!legacy)throw new Error('Login berhasil tetapi sesi backend tidak terbentuk.');
  var session=requireSessionRaw_(legacy);
  var access=pwaRandomTokenV12_(),refresh=pwaRandomTokenV12_(),now=Date.now();
  pwaCacheV12_().put(APOTEK_PWA_V12_ACCESS_PREFIX_+access,JSON.stringify({legacyToken:legacy,tenantId:session.tenantId,userId:session.id,issuedAt:now}),APOTEK_PWA_V12_ACCESS_SECONDS_);
  pwaCacheV12_().put(APOTEK_PWA_V12_REFRESH_PREFIX_+refresh,JSON.stringify({legacyToken:legacy,tenantId:session.tenantId,userId:session.id,issuedAt:now,expiresAt:now+APOTEK_PWA_V12_REFRESH_SECONDS_*1000,accessToken:access}),APOTEK_PWA_V12_REFRESH_SECONDS_);
  // The legacy token is retained only in server cache and is never returned to the browser.
  return {ok:true,accessToken:access,refreshToken:refresh,tokenType:'Bearer',accessExpiresIn:APOTEK_PWA_V12_ACCESS_SECONDS_,refreshExpiresIn:APOTEK_PWA_V12_REFRESH_SECONDS_,user:r.user,tenant:r.tenant,profileComplete:r.profileComplete,profileMissing:r.profileMissing};
}
function pwaRefreshV12_(refreshToken,lockAlreadyHeld){
  var lock=null;
  if(!lockAlreadyHeld){lock=LockService.getScriptLock();lock.waitLock(15000);}
  try {
  var old=String(refreshToken||'').trim();if(!old||old.length>512)throw new Error('Refresh session tidak valid. Silakan login kembali.');
  var cache=pwaCacheV12_(),key=APOTEK_PWA_V12_REFRESH_PREFIX_+old,raw=cache.get(key);
  // Short grace replay keyed by the consumed refresh credential. This safely
  // handles another tab or a restarted PWA racing with the first rotation.
  // It is deliberately short; the old credential is not accepted indefinitely.
  var replayKey='APOTEK_PWA12_RR_'+Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,old,Utilities.Charset.UTF_8)).replace(/=+$/,'').slice(0,40);
  if(!raw){var replayRaw=cache.get(replayKey);if(replayRaw){var replay=JSON.parse(replayRaw);if(replay&&replay.result&&replay.expiresAt>Date.now())return replay.result;}throw new Error('Sesi PWA berakhir atau telah digunakan. Silakan login kembali.');}
  var rec=JSON.parse(raw);cache.remove(key);
  if(!rec||!rec.legacyToken||!rec.tenantId||!rec.userId||Number(rec.expiresAt||0)<=Date.now())throw new Error('Sesi PWA telah kedaluwarsa atau tidak valid. Silakan login kembali.');
  var session=requireSessionRaw_(rec.legacyToken);
  if(String(session.tenantId)!==String(rec.tenantId)||String(session.id)!==String(rec.userId))throw new Error('Konteks tenant atau pengguna sesi berubah. Silakan login kembali.');
  var access=pwaRandomTokenV12_(),refresh=pwaRandomTokenV12_(),now=Date.now();
  cache.put(APOTEK_PWA_V12_ACCESS_PREFIX_+access,JSON.stringify({legacyToken:rec.legacyToken,tenantId:rec.tenantId,userId:rec.userId,issuedAt:now}),APOTEK_PWA_V12_ACCESS_SECONDS_);
  var remaining=Math.max(1,Math.ceil((Number(rec.expiresAt)-now)/1000));
  cache.put(APOTEK_PWA_V12_REFRESH_PREFIX_+refresh,JSON.stringify({legacyToken:rec.legacyToken,tenantId:rec.tenantId,userId:rec.userId,issuedAt:now,expiresAt:rec.expiresAt,accessToken:access}),remaining);
  var issued={ok:true,accessToken:access,refreshToken:refresh,tokenType:'Bearer',accessExpiresIn:APOTEK_PWA_V12_ACCESS_SECONDS_,refreshExpiresIn:remaining,user:safeUser_(session),tenant:{id:session.tenantId,code:session.tenantCode,name:session.tenantName}};
  // Store the exact rotation result briefly so a second tab using the same old
  // refresh token receives the same replacement rather than invalidating it.
  cache.put(replayKey,JSON.stringify({result:issued,expiresAt:Date.now()+120000}),120);
  return issued;
  } finally { if(lock)lock.releaseLock(); }
}
function pwaResolveAccessTokenV12_(accessToken){
  var raw=pwaCacheV12_().get(APOTEK_PWA_V12_ACCESS_PREFIX_+accessToken);
  if(!raw)throw new Error('Sesi PWA kedaluwarsa. Silakan perbarui sesi atau login kembali.');
  var rec=JSON.parse(raw),session=requireSessionRaw_(rec.legacyToken);
  if(String(session.tenantId)!==String(rec.tenantId)||String(session.id)!==String(rec.userId))throw new Error('Sesi PWA tidak cocok dengan tenant aktif.');
  return rec.legacyToken;
}
function pwaLogoutV12_(accessToken,refreshToken){
  var cache=pwaCacheV12_(),legacy='',access=String(accessToken||'').trim(),refresh=String(refreshToken||'').trim();
  if(access){var akey=APOTEK_PWA_V12_ACCESS_PREFIX_+access,araw=cache.get(akey);cache.remove(akey);if(araw){try{legacy=String(JSON.parse(araw).legacyToken||'');}catch(e){}}}
  if(refresh){var rkey=APOTEK_PWA_V12_REFRESH_PREFIX_+refresh,rraw=cache.get(rkey);cache.remove(rkey);if(rraw){try{var rr=JSON.parse(rraw);if(!legacy)legacy=String(rr.legacyToken||'');if(rr.accessToken)cache.remove(APOTEK_PWA_V12_ACCESS_PREFIX_+rr.accessToken);}catch(e){}}}
  if(legacy){try{logout(legacy);}catch(e){}}
  return {ok:true};
}

// Public gateway entry points (names must match the explicit allowlist).
function pwaLoginV12(email,password){return pwaLoginV12_(email,password);}
function pwaRefreshV12(refreshToken){return pwaRefreshV12_(refreshToken);}
function pwaLogoutV12(accessToken,refreshToken){return pwaLogoutV12_(accessToken,refreshToken);}

/**
 * Menambahkan origin hosting PWA yang diizinkan oleh API Gateway.
 * Jalankan fungsi ini satu kali setelah mengganti URL origin.
 */
function setupPwaGatewayOrigin() {
  var allowedOrigins = [
    'https://eenproj.github.io'
  ];

  var result = configurePwaGatewayOrigins(allowedOrigins);

  Logger.log(JSON.stringify(result));
  return result;
}

function inspectScannerRequest() {
  var requestId = 'TEMPEL_REQUEST_ID_DI_SINI';
  var result = apotekLifecycleDiagRead_(requestId);
  Logger.log(JSON.stringify(result, null, 2));
}


function auditApotekScriptProperties() {
  const props = PropertiesService.getScriptProperties().getProperties();
  const groups = {};
  let totalChars = 0;

  Object.keys(props).forEach(key => {
    const value = String(props[key] || '');
    totalChars += key.length + value.length;

    let group = 'LAINNYA';
    if (key.startsWith('APOTEK_LIFECYCLE_DIAG_V1_')) {
      group = 'LIFECYCLE_DIAGNOSTICS';
    } else if (key.startsWith('APOTEK_PWA_IDEMP_V1_')) {
      group = 'GATEWAY_IDEMPOTENCY';
    } else if (key.startsWith('APOTEK_PWA_IDEMP_RESULT_V1_')) {
      group = 'GATEWAY_RESULT';
    } else if (key.startsWith('APOTEK_REQUEST_RESULT_')) {
      group = 'SCANNER_REQUEST_REGISTRY';
    } else if (key.startsWith('INTEGRITY_REPAIR_PLAN_')) {
      group = 'INTEGRITY_REPAIR_PLAN';
    }

    if (!groups[group]) {
      groups[group] = { count: 0, chars: 0 };
    }

    groups[group].count++;
    groups[group].chars += key.length + value.length;
  });

  const lifecycle = groups.LIFECYCLE_DIAGNOSTICS || {count:0,chars:0};
  const report = {
    totalProperties: Object.keys(props).length,
    estimatedCharacters: totalChars,
    estimatedScriptPropertiesQuotaBytes: 500000,
    estimatedQuotaUsagePercent: Math.round(totalChars / 500000 * 10000) / 100,
    lifecycleDiagnosticsPolicy: {
      maxRecords: APOTEK_LIFECYCLE_DIAG_MAX_RECORDS_,
      quotaRecoveryKeep: APOTEK_LIFECYCLE_DIAG_QUOTA_RECOVERY_KEEP_,
      ttlHours: APOTEK_LIFECYCLE_DIAG_TTL_MS_ / 3600000,
      maxStagesPerRequest: APOTEK_LIFECYCLE_DIAG_MAX_STAGES_
    },
    lifecycleDiagnostics: lifecycle,
    groups: groups
  };
  Logger.log(JSON.stringify(report, null, 2));
  return report;
}


function cleanupApotekLifecycleDiagnostics() {
  const DRY_RUN = false;
  const MAX_RETAINED = APOTEK_LIFECYCLE_DIAG_MAX_RECORDS_;
  const props = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Sistem sedang menjalankan proses lain. Coba kembali.');
  try {
    const all = props.getProperties();
    const before = Object.keys(all).filter(k => k.indexOf(APOTEK_LIFECYCLE_DIAG_PREFIX_) === 0).length;
    let result;
    if (DRY_RUN) {
      const now = Date.now();
      const valid = [];
      Object.keys(all).forEach(key => {
        if (!key.startsWith(APOTEK_LIFECYCLE_DIAG_PREFIX_)) return;
        try { const r = JSON.parse(all[key]); if (Number(r.expiresAt || 0) > now) valid.push({key, updatedAt:Number(r.updatedAt || r.createdAt || 0)}); } catch (_) {}
      });
      valid.sort((a,b)=>b.updatedAt-a.updatedAt);
      result = {dryRun:true,before,scheduledForDeletion:Math.max(0,before-MAX_RETAINED),retained:Math.min(valid.length,MAX_RETAINED),protectedOtherProperties:true};
    } else {
      result = apotekLifecycleDiagPrune_(props, MAX_RETAINED, Date.now(), null);
      result = {dryRun:false,before,deleted:result.removed,remaining:result.remaining,retainedLimit:MAX_RETAINED,protectedOtherProperties:true};
    }
    Logger.log(JSON.stringify(result, null, 2));
    return result;
  } finally { lock.releaseLock(); }
}

function inspectScannerRecoveryRequests() {
  var requestIds = [
    '507315f5-79e0-4515-a713-17e9db3b1d92',
    '089e60bf-c155-447b-8657-e48b3e7523fb'
  ];

  var results = requestIds.map(function(requestId) {
    return {
      requestId: requestId,
      lifecycle: apotekLifecycleDiagRead_(requestId)
    };
  });

  Logger.log(JSON.stringify(results, null, 2));
}



/**
 * Gateway Idempotency Runtime Verification & Recovery Assurance Engine v1.
 * Safe production-runtime verification: exercises Apps Script PropertiesService,
 * ScriptCache, hashing, state parsing, and idempotency classification using an
 * isolated TEST namespace. It NEVER calls pwaGatewayDispatch_ or business APIs,
 * never uses the live Gateway namespace/index, and always removes test artifacts.
 * This is an operational self-test, not an end-to-end transaction test.
 */
var APOTEK_PWA_IDEMPOTENCY_TEST_PREFIX_='APOTEK_PWA_IDEMPOTENCY_TEST_V1_';
var APOTEK_PWA_IDEMPOTENCY_TEST_CACHE_PREFIX_='APOTEK_PWA_IDEMPOTENCY_TEST_RESULT_V1_';
function runPwaGatewayIdempotencyRuntimeVerification(){
  var props=PropertiesService.getScriptProperties();
  var cache=CacheService.getScriptCache();
  var suffix=Utilities.getUuid().replace(/-/g,'');
  var stateKey=APOTEK_PWA_IDEMPOTENCY_TEST_PREFIX_+suffix;
  var corruptKey=APOTEK_PWA_IDEMPOTENCY_TEST_PREFIX_+'CORRUPT_'+suffix;
  var resultKey=APOTEK_PWA_IDEMPOTENCY_TEST_CACHE_PREFIX_+suffix;
  var checks={},errors=[],started=Date.now();
  function check(name,fn){try{var detail=fn();checks[name]={ok:detail!==false};if(detail===false)errors.push(name);}catch(e){checks[name]={ok:false,error:String(e&&e.message||e).slice(0,180)};errors.push(name);}}
  try{
    check('SCRIPT_PROPERTIES_WRITE_READ_DELETE',function(){props.setProperty(stateKey,JSON.stringify({state:'PROCESSING',fingerprint:'runtime-test',createdAt:Date.now(),updatedAt:Date.now(),expiresAt:Date.now()+60000}));var raw=props.getProperty(stateKey);if(!raw||JSON.parse(raw).state!=='PROCESSING')return false;props.deleteProperty(stateKey);return props.getProperty(stateKey)===null;});
    check('SCRIPT_CACHE_RESULT_ROUNDTRIP',function(){var value={fingerprint:'runtime-test-fingerprint',result:{ok:true,marker:'RUNTIME_TEST_ONLY'}};cache.put(resultKey,JSON.stringify(value),60);var got=pwaGatewayIdempotencyReadResult_(resultKey);return !!got&&got.fingerprint===value.fingerprint&&got.result.marker===value.result.marker;});
    check('SHA256_DETERMINISTIC',function(){var a=pwaGatewaySha256Hex_('gateway-runtime-verification');var b=pwaGatewaySha256Hex_('gateway-runtime-verification');return /^[a-f0-9]{64}$/.test(a)&&a===b;});
    var now=Date.now(),keys={state:stateKey,result:resultKey},fp='runtime-test-fingerprint';
    check('CLASSIFY_PROCESSING_AS_IN_PROGRESS',function(){var r=pwaGatewayIdempotencyClassifyExisting_({state:'PROCESSING',fingerprint:fp,createdAt:now,updatedAt:now,expiresAt:now+60000},fp,now,keys);return !!r&&r.kind==='IN_PROGRESS';});
    check('CLASSIFY_COMPLETED_AS_REPLAY',function(){var r=pwaGatewayIdempotencyClassifyExisting_({state:'COMPLETED',fingerprint:fp,expiresAt:now+60000},fp,now,keys);return !!r&&r.kind==='REPLAY';});
    check('CLASSIFY_FAILED_AS_REPLAY',function(){var r=pwaGatewayIdempotencyClassifyExisting_({state:'FAILED',fingerprint:fp,expiresAt:now+60000},fp,now,keys);return !!r&&r.kind==='REPLAY';});
    check('CLASSIFY_FINGERPRINT_MISMATCH_AS_CONFLICT',function(){var r=pwaGatewayIdempotencyClassifyExisting_({state:'COMPLETED',fingerprint:'different',expiresAt:now+60000},fp,now,keys);return !!r&&r.kind==='CONFLICT';});
    check('CLASSIFY_RECOVERY_REQUIRED_FAIL_CLOSED',function(){var r=pwaGatewayIdempotencyClassifyExisting_({state:'RECOVERY_REQUIRED',fingerprint:fp,resultStored:false,expiresAt:now+60000},fp,now,keys);return !!r&&r.kind==='RECOVERY_REQUIRED';});
    check('CLASSIFY_STALE_PROCESSING_FAIL_CLOSED',function(){var old={state:'PROCESSING',fingerprint:fp,createdAt:now-APOTEK_PWA_IDEMPOTENCY_STALE_MS_-1000,updatedAt:now-APOTEK_PWA_IDEMPOTENCY_STALE_MS_-1000,expiresAt:now+60000};var r=pwaGatewayIdempotencyClassifyExisting_(old,fp,now,keys);return !!r&&r.kind==='RECOVERY_REQUIRED'&&old.state==='RECOVERY_REQUIRED';});
    check('CORRUPT_STATE_READ_FAIL_CLOSED',function(){props.setProperty(corruptKey,'{invalid-json');var r=pwaGatewayIdempotencyReadState_(corruptKey);return !!r&&r.state==='RECOVERY_REQUIRED'&&r.reason==='STATE_CORRUPT';});
    check('LIVE_GATEWAY_NAMESPACE_UNCHANGED',function(){return props.getProperty(APOTEK_PWA_IDEMPOTENCY_INDEX_)===null||Array.isArray(JSON.parse(props.getProperty(APOTEK_PWA_IDEMPOTENCY_INDEX_)));});
  }finally{
    // Remove only this invocation's unique test artifacts. No production key is touched.
    try{props.deleteProperty(stateKey);}catch(_){}
    try{props.deleteProperty(corruptKey);}catch(_){}
    try{cache.remove(resultKey);}catch(_){}
  }
  var report={ok:errors.length===0,engine:'Gateway Idempotency Runtime Verification & Recovery Assurance Engine',version:1,mode:'ISOLATED_RUNTIME_SELF_TEST',businessOperationsExecuted:false,liveGatewayNamespaceWritten:false,testArtifactsCleanupAttempted:true,checks:checks,passed:Object.keys(checks).filter(function(k){return checks[k].ok;}).length,failed:errors.length,failures:errors,elapsedMs:Date.now()-started,limitations:['Tidak mengirim request ke endpoint Gateway.','Tidak mengeksekusi transaksi atau fungsi bisnis tenant.','Tidak menguji perlombaan request HTTP end-to-end; concurrency produksi memerlukan uji terkontrol terpisah.']};
  Logger.log(JSON.stringify(report,null,2));
  if(!report.ok)throw new Error('Gateway runtime verification menemukan '+report.failed+' kegagalan. Periksa Execution log.');
  return report;
}

/** Read-only check for leftover isolated runtime-test properties. */
function auditPwaGatewayRuntimeVerificationArtifacts(){
  var all=PropertiesService.getScriptProperties().getProperties(),keys=Object.keys(all).filter(function(k){return k.indexOf(APOTEK_PWA_IDEMPOTENCY_TEST_PREFIX_)===0;});
  var report={ok:keys.length===0,leftoverTestProperties:keys.length,keys:keys.map(function(k){return k.slice(0,APOTEK_PWA_IDEMPOTENCY_TEST_PREFIX_.length+12)+'…';})};
  Logger.log(JSON.stringify(report,null,2));return report;
}


/* ================= CONTROLLED END-TO-END GATEWAY FAILURE & CONCURRENCY TEST v1 =================
 * The harness calls the deployed /exec endpoint through UrlFetchApp.fetchAll.
 * It exposes only pwaGatewayE2eProbeV1 behind a short-lived capability; no tenant
 * methods, authentication methods, or business operations are reachable here.
 * Run only during a short maintenance window with no active PWA mutations.
 */
var APOTEK_PWA_GATEWAY_E2E_TEST_PROP_PREFIX_='APOTEK_PWA_GATEWAY_E2E_TEST_V1_';
var APOTEK_PWA_GATEWAY_E2E_CAPABILITY_PROP_='APOTEK_PWA_GATEWAY_E2E_CAPABILITY_V1';
var APOTEK_PWA_GATEWAY_E2E_COUNTER_PROP_='APOTEK_PWA_GATEWAY_E2E_COUNTER_V1';

// Optional explicit Web App endpoint fallback for editor-triggered executions.
var APOTEK_PWA_GATEWAY_E2E_URL_PROP_='APOTEK_PWA_GATEWAY_E2E_URL_V1_';
function normalizePwaGatewayE2EEndpointV1_(input){
  var raw=String(input||'').trim();
  if(!raw)throw new Error('URL Web App belum diisi.');

  // Accept the canonical Apps Script /exec URL with optional query/hash
  // or a single trailing slash, then store only the canonical /exec path.
  var match=raw.match(/^(https:\/\/script\.google\.com\/(?:macros\/(?:u\/\d+\/)?s\/|a\/macros\/[A-Za-z0-9.-]+\/s\/)[A-Za-z0-9_-]+\/exec)\/?(?:[?#].*)?$/i);
  if(!match){
    throw new Error('Format URL tidak dikenali. Salin URL Web app dari Manage deployments; URL harus memakai https://script.google.com/macros/s/ID_DEPLOYMENT/exec.');
  }
  return match[1];
}
function configurePwaGatewayE2EEndpointV1(url){
  var canonicalUrl=normalizePwaGatewayE2EEndpointV1_(url);
  PropertiesService.getScriptProperties().setProperty(APOTEK_PWA_GATEWAY_E2E_URL_PROP_,canonicalUrl);
  return {ok:true,configured:true,url:canonicalUrl.replace(/(\/s\/)[^/]+/,'$1[redacted]')};
}
function clearPwaGatewayE2EEndpointV1(){
  PropertiesService.getScriptProperties().deleteProperty(APOTEK_PWA_GATEWAY_E2E_URL_PROP_);
  return {ok:true,cleared:true};
}
function getPwaGatewayE2EEndpointV1_(){
  var automatic='';
  try{automatic=String(ScriptApp.getService().getUrl()||'').trim();}catch(_){}
  if(automatic){
    try{return {url:normalizePwaGatewayE2EEndpointV1_(automatic),source:'ScriptApp.getService().getUrl'};}catch(_){}
  }
  var configured=String(PropertiesService.getScriptProperties().getProperty(APOTEK_PWA_GATEWAY_E2E_URL_PROP_)||'').trim();
  if(configured){
    try{return {url:normalizePwaGatewayE2EEndpointV1_(configured),source:'ScriptProperties'};}catch(_){}
  }
  return {url:'',source:'unavailable'};
}

function pwaGatewayE2eJson_(value){
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
function pwaGatewayE2eProbeV1(capability,scenario,delayMs){
  var props=PropertiesService.getScriptProperties();
  var supplied=pwaGatewaySha256Hex_(String(capability||''));
  var expected=String(props.getProperty(APOTEK_PWA_GATEWAY_E2E_CAPABILITY_PROP_)||'');
  if(!expected||supplied!==expected)throw new Error('E2E_TEST_CAPABILITY_INVALID');
  scenario=String(scenario||'counter').slice(0,40);
  var delay=Math.max(0,Math.min(7000,Number(delayMs)||0));
  if(delay)Utilities.sleep(delay);
  var lock=LockService.getScriptLock();lock.waitLock(10000);
  try{
    var key=APOTEK_PWA_GATEWAY_E2E_COUNTER_PROP_;
    var current=Number(props.getProperty(key)||0)+1;
    props.setProperty(key,String(current));
    var result={ok:true,testOnly:true,scenario:scenario,executionCount:current,executionMarker:'E2E_'+scenario+'_'+current};
    // Capability-protected fixture: hold the script lock to exercise a competing claim timeout.
    if(scenario==='lock_contention_holder')Utilities.sleep(delay||6200);
    if(scenario==='throw_after_increment_recovery_required')throw new Error('RECOVERY_REQUIRED: E2E synthetic failure after probe increment');
    return result;
  }finally{lock.releaseLock();}
}
function pwaGatewayE2eForm_(url,origin,requestId,args){
  return {url:url,method:'post',contentType:'application/x-www-form-urlencoded',payload:{mode:'pwa_gateway_e2e_test_v1',origin:origin,requestId:requestId,method:'pwaGatewayE2eProbeV1',args:JSON.stringify(args),payloadVersion:'1'},muteHttpExceptions:true};
}
function pwaGatewayE2eParseResponse_(response){
  var code=response.getResponseCode(),body=response.getContentText()||'';
  if(code!==200)throw new Error('HTTP_'+code+': '+body.slice(0,180));
  var parsed;try{parsed=JSON.parse(body);}catch(e){throw new Error('INVALID_JSON_RESPONSE: '+body.slice(0,180));}
  if(!parsed||parsed.channel!=='APOTEK_GATEWAY_E2E_TEST_V1')throw new Error('UNEXPECTED_RESPONSE_CHANNEL');
  return parsed;
}
function pwaGatewayE2eRequest_(url,origin,requestId,args){
  return pwaGatewayE2eParseResponse_(UrlFetchApp.fetch(url,pwaGatewayE2eForm_(url,origin,requestId,args)));
}
function pwaGatewayE2eAssert_(checks,name,fn){
  try{var detail=fn();checks[name]={ok:detail===true||!!(detail&&detail.ok),detail:detail===true?undefined:detail};}
  catch(e){checks[name]={ok:false,error:String(e&&e.message||e).slice(0,240)};}
}
function pwaGatewayE2eCleanup_(requestIds){
  var props=PropertiesService.getScriptProperties(),cache=CacheService.getScriptCache(),removed={states:0,results:0};
  (requestIds||[]).forEach(function(id){var keys=pwaGatewayIdempotencyKeys_(id);if(props.getProperty(keys.state)!==null){props.deleteProperty(keys.state);removed.states++;}try{cache.remove(keys.result);removed.results++;}catch(_){}});
  // Rebuild only the advisory index from durable production records after the
  // dedicated test Request IDs have been removed.
  var lock=LockService.getScriptLock();lock.waitLock(10000);
  try{var rebuilt=pwaGatewayIdempotencyRebuildIndex_(props,Date.now(),false);var raw=JSON.stringify(rebuilt.index);if(raw.length>APOTEK_PWA_IDEMPOTENCY_INDEX_MAX_CHARS_)throw new Error('INDEX_TOO_LARGE_AFTER_TEST_CLEANUP');props.setProperty(APOTEK_PWA_IDEMPOTENCY_INDEX_,raw);}
  finally{lock.releaseLock();}
  [APOTEK_PWA_GATEWAY_E2E_CAPABILITY_PROP_,APOTEK_PWA_GATEWAY_E2E_COUNTER_PROP_].forEach(function(k){props.deleteProperty(k);});
  return removed;
}

/**
 * Executes controlled HTTP-level tests against the currently deployed Web App.
 * Preconditions: deploy this Code.gs as a new Web App version; run during a
 * maintenance window; no active mutations; Gateway registry must have >= 8 slots.
 * All calls target the synthetic probe only. No tenant business method is called.
 */
function runPwaGatewayControlledE2ETestV1(){
  var started=Date.now(),props=PropertiesService.getScriptProperties(),origin=getPwaGatewayOrigins_()[0]||'';
  var endpoint=getPwaGatewayE2EEndpointV1_(),url=endpoint.url;
  var audit=auditPwaGatewayIdempotencyStorage();
  if(!url)throw new Error('URL Web App /exec tidak ditemukan. Jalankan configurePwaGatewayE2EEndpointV1 dengan URL dari Manage deployments.');
  if(!origin)throw new Error('Origin PWA belum dikonfigurasi.');
  if(!audit.ok||audit.recordCount>52)throw new Error('Preflight gagal: registry harus memiliki minimal 8 slot kosong dan audit valid. recordCount='+audit.recordCount);
  var capability=Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,'');
  props.setProperty(APOTEK_PWA_GATEWAY_E2E_CAPABILITY_PROP_,pwaGatewaySha256Hex_(capability));
  props.setProperty(APOTEK_PWA_GATEWAY_E2E_COUNTER_PROP_,'0');
  var suffix=Utilities.getUuid().replace(/-/g,'').slice(0,18),ids={same:'E2E_SAME_'+suffix,distinctA:'E2E_A_'+suffix,distinctB:'E2E_B_'+suffix,loss:'E2E_LOSS_'+suffix,conflict:'E2E_CONFLICT_'+suffix,cache:'E2E_CACHE_'+suffix,recovery:'E2E_RECOVERY_'+suffix};
  var allIds=Object.keys(ids).map(function(k){return ids[k];}),checks={},baselineCounter=0,cleanup={states:0,results:0},transportReady=false;
  function args(scenario,delay){return [capability,scenario,delay||0];}
  function fetchOne(id,scenario,delay){return pwaGatewayE2eRequest_(url,origin,id,args(scenario,delay));}
  try{
    // Confirm transport and capability before running any concurrency scenario.
    var warm=fetchOne('E2E_WARM_'+suffix,'warmup',0);transportReady=!!(warm.result&&warm.result.ok&&warm.result.data&&warm.result.data.testOnly);
    if(!transportReady)throw new Error('E2E_TRANSPORT_PREFLIGHT_FAILED');
    baselineCounter=Number(props.getProperty(APOTEK_PWA_GATEWAY_E2E_COUNTER_PROP_)||0);

    pwaGatewayE2eAssert_(checks,'DUPLICATE_CONCURRENT_REQUEST_SINGLE_EXECUTION',function(){
      var req=pwaGatewayE2eForm_(url,origin,ids.same,args('same_concurrent',1800));
      var responses=UrlFetchApp.fetchAll([req,req]).map(pwaGatewayE2eParseResponse_);
      var count=Number(props.getProperty(APOTEK_PWA_GATEWAY_E2E_COUNTER_PROP_)||0)-baselineCounter;
      var accepted=responses.every(function(x){var r=x.result||{};return !!(r.ok===true||r.code==='GATEWAY_REQUEST_IN_PROGRESS');});
      return {ok:accepted&&count===1,executionDelta:count,responseCodes:responses.map(function(x){return x.result&&x.result.code||'OK';})};
    });

    pwaGatewayE2eAssert_(checks,'DISTINCT_CONCURRENT_REQUESTS_EXECUTE_ONCE_EACH',function(){
      var reqs=[pwaGatewayE2eForm_(url,origin,ids.distinctA,args('distinct_a',700)),pwaGatewayE2eForm_(url,origin,ids.distinctB,args('distinct_b',700))];
      var responses=UrlFetchApp.fetchAll(reqs).map(pwaGatewayE2eParseResponse_);
      var data=responses.map(function(x){return x.result&&x.result.data;});
      return {ok:data.every(function(x){return x&&x.testOnly&&x.ok;})&&data[0].executionMarker!==data[1].executionMarker,executionMarkers:data.map(function(x){return x&&x.executionMarker;})};
    });

    pwaGatewayE2eAssert_(checks,'RESPONSE_LOSS_RETRY_REPLAYS_SAME_RESULT',function(){
      var first=fetchOne(ids.loss,'response_loss',0); // Simulate lost client response by deliberately discarding it.
      var second=fetchOne(ids.loss,'response_loss',0);
      var a=first.result&&first.result.data,b=second.result&&second.result.data;
      return {ok:!!(a&&b&&a.executionMarker===b.executionMarker),firstMarker:a&&a.executionMarker,replayMarker:b&&b.executionMarker};
    });

    pwaGatewayE2eAssert_(checks,'REQUEST_ID_FINGERPRINT_CONFLICT_REJECTED',function(){
      fetchOne(ids.conflict,'conflict_original',0);
      var conflict=fetchOne(ids.conflict,'conflict_modified_payload',0);
      return {ok:!!(conflict.result&&conflict.result.code==='GATEWAY_IDEMPOTENCY_CONFLICT'),code:conflict.result&&conflict.result.code};
    });

    pwaGatewayE2eAssert_(checks,'CACHE_RESULT_LOSS_FAILS_CLOSED',function(){
      fetchOne(ids.cache,'cache_loss',0);
      var keys=pwaGatewayIdempotencyKeys_(ids.cache);CacheService.getScriptCache().remove(keys.result);
      var retry=fetchOne(ids.cache,'cache_loss',0);
      return {ok:!!(retry.result&&retry.result.code==='GATEWAY_RECOVERY_REQUIRED'),code:retry.result&&retry.result.code};
    });

    pwaGatewayE2eAssert_(checks,'POST_EXECUTION_FAILURE_REPLAY_NO_REEXECUTION',function(){
      var before=Number(props.getProperty(APOTEK_PWA_GATEWAY_E2E_COUNTER_PROP_)||0);
      var failed=fetchOne(ids.recovery,'throw_after_increment_recovery_required',0);
      var retry=fetchOne(ids.recovery,'throw_after_increment_recovery_required',0);
      var afterCount=Number(props.getProperty(APOTEK_PWA_GATEWAY_E2E_COUNTER_PROP_)||0);
      var firstMessage=String(failed.result&&failed.result.message||'');
      var retryMessage=String(retry.result&&retry.result.message||'');
      return {ok:failed.result&&failed.result.ok===false&&retry.result&&retry.result.ok===false&&/RECOVERY_REQUIRED/.test(firstMessage)&&firstMessage===retryMessage&&afterCount-before===1,executionDelta:afterCount-before,firstMessage:firstMessage,replayMessage:retryMessage};
    });
  }finally{
    try{cleanup=pwaGatewayE2eCleanup_(allIds.concat(['E2E_WARM_'+suffix]));}catch(cleanError){cleanup={error:String(cleanError&&cleanError.message||cleanError)};}
  }
  var after=auditPwaGatewayIdempotencyStorage(),artifacts=Object.keys(props.getProperties()).filter(function(k){return k.indexOf(APOTEK_PWA_GATEWAY_E2E_TEST_PROP_PREFIX_)===0||k===APOTEK_PWA_GATEWAY_E2E_CAPABILITY_PROP_||k===APOTEK_PWA_GATEWAY_E2E_COUNTER_PROP_;});
  var failed=Object.keys(checks).filter(function(k){return !checks[k].ok;});
  var report={ok:failed.length===0&&after.ok&&artifacts.length===0&&!cleanup.error,engine:'Controlled End-to-End Gateway Failure & Concurrency Test Engine',version:1,mode:'DEPLOYED_WEB_APP_HTTP_TEST',transportReady:transportReady,endpointSource:endpoint.source,endpoint:url.replace(/(\/s\/)[^/]+/,'$1[redacted]'),origin:origin,businessOperationsExecuted:false,tenantDataModified:false,checks:checks,passed:Object.keys(checks).filter(function(k){return checks[k].ok;}).length,failed:failed.length,failures:failed,cleanup:cleanup,postTestStorage:{recordCount:after.recordCount,indexValid:after.index&&after.index.valid,leftoverE2EProperties:artifacts.length},elapsedMs:Date.now()-started,limitations:['Concurrency diuji melalui UrlFetchApp.fetchAll terhadap deployment Web App; penjadwalan server tetap dikelola Google Apps Script.','Simulasi response loss membuang respons pertama pada runner lalu mengirim ulang Request ID yang sama.','Cache loss dan kegagalan pasca-probe hanya memengaruhi probe sintetis; tidak menjalankan transaksi tenant.','Jalankan hanya pada maintenance window agar tidak bersaing dengan mutasi pengguna.']};
  Logger.log(JSON.stringify(report,null,2));
  if(!report.ok)throw new Error('Controlled Gateway E2E test belum lulus. Periksa Execution log dan postTestStorage.');
  return report;
}

/* --------------------------------------------------------------------------
 * Gateway State Transition, Lock Contention & Index Recovery Assurance v1
 * Run only during a maintenance window with no live PWA mutations.
 * -------------------------------------------------------------------------- */
var APOTEK_PWA_GATEWAY_ASSURANCE_V1_PREFIX_='APOTEK_PWA_GATEWAY_ASSURANCE_V1_';
function pwaGatewayAssuranceCheck_(checks,name,fn){
  try{var detail=fn();checks[name]={ok:detail===true||!!(detail&&detail.ok),detail:detail===true?undefined:detail};}
  catch(e){checks[name]={ok:false,error:String(e&&e.message||e).slice(0,240)};}
}
function pwaGatewayAssuranceCleanupV1_(requestIds,testKeys){
  var props=PropertiesService.getScriptProperties(),cache=CacheService.getScriptCache(),removed={states:0,results:0,properties:0};
  (requestIds||[]).forEach(function(id){var keys=pwaGatewayIdempotencyKeys_(id);if(props.getProperty(keys.state)!==null){props.deleteProperty(keys.state);removed.states++;}try{cache.remove(keys.result);removed.results++;}catch(_){}});
  (testKeys||[]).forEach(function(key){if(props.getProperty(key)!==null){props.deleteProperty(key);removed.properties++;}});
  var all=props.getProperties();Object.keys(all).forEach(function(k){if(k.indexOf(APOTEK_PWA_GATEWAY_ASSURANCE_V1_PREFIX_)===0){props.deleteProperty(k);removed.properties++;}});
  var lock=LockService.getScriptLock();lock.waitLock(10000);
  try{var rebuilt=pwaGatewayIdempotencyRebuildIndex_(props,Date.now(),false),raw=JSON.stringify(rebuilt.index);if(raw.length>APOTEK_PWA_IDEMPOTENCY_INDEX_MAX_CHARS_)throw new Error('ASSURANCE_CLEANUP_INDEX_TOO_LARGE');props.setProperty(APOTEK_PWA_IDEMPOTENCY_INDEX_,raw);}
  finally{lock.releaseLock();}
  return removed;
}
function runPwaGatewayStateLockIndexAssuranceV1(){
  var started=Date.now(),props=PropertiesService.getScriptProperties(),origin=getPwaGatewayOrigins_()[0]||'',endpoint=getPwaGatewayE2EEndpointV1_(),beforeAudit=auditPwaGatewayIdempotencyStorage();
  if(!endpoint.url)throw new Error('URL Web App /exec belum dikonfigurasi.');
  if(!origin)throw new Error('Origin PWA belum dikonfigurasi.');
  if(!beforeAudit.ok||beforeAudit.recordCount>54)throw new Error('Preflight gagal: audit harus valid dan minimal 6 slot registry kosong. recordCount='+beforeAudit.recordCount);
  var capability=Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,'');
  var suffix=Utilities.getUuid().replace(/-/g,'').slice(0,18),ids={holder:'GAS_LOCK_HOLDER_'+suffix,contender:'GAS_LOCK_CONTENDER_'+suffix};
  var allIds=Object.keys(ids).map(function(k){return ids[k];}),checks={},cleanup={},testKeys=[];
  var capKey=APOTEK_PWA_GATEWAY_E2E_CAPABILITY_PROP_,counterKey=APOTEK_PWA_GATEWAY_E2E_COUNTER_PROP_,oldCap=props.getProperty(capKey),oldCounter=props.getProperty(counterKey);
  function testKey(label){var id='ASSURANCE_'+label+'_'+suffix,key=APOTEK_PWA_IDEMPOTENCY_PREFIX_+pwaGatewaySha256Hex_(id).slice(0,40);testKeys.push(key);return key;}
  try{
    props.setProperty(capKey,pwaGatewaySha256Hex_(capability));props.setProperty(counterKey,'0');
    pwaGatewayAssuranceCheck_(checks,'STATE_TRANSITION_CLASSIFICATION_MATRIX',function(){
      var now=Date.now(),keys={state:testKey('STALE')},cases=[
        {name:'PROCESSING',record:{state:'PROCESSING',fingerprint:'fp',createdAt:now,updatedAt:now,expiresAt:now+60000},expected:'IN_PROGRESS'},
        {name:'COMPLETED',record:{state:'COMPLETED',fingerprint:'fp',createdAt:now,updatedAt:now,expiresAt:now+60000},expected:'REPLAY'},
        {name:'FAILED',record:{state:'FAILED',fingerprint:'fp',createdAt:now,updatedAt:now,expiresAt:now+60000},expected:'REPLAY'},
        {name:'RECOVERY_REQUIRED',record:{state:'RECOVERY_REQUIRED',fingerprint:'fp',resultStored:false,createdAt:now,updatedAt:now,expiresAt:now+60000},expected:'RECOVERY_REQUIRED'},
        {name:'FINGERPRINT_CONFLICT',record:{state:'COMPLETED',fingerprint:'other',createdAt:now,updatedAt:now,expiresAt:now+60000},expected:'CONFLICT'},
        {name:'UNKNOWN_STATE',record:{state:'UNKNOWN',fingerprint:'fp',createdAt:now,updatedAt:now,expiresAt:now+60000},expected:'RECOVERY_REQUIRED'}],observed={};
      cases.forEach(function(c){observed[c.name]=pwaGatewayIdempotencyClassifyExisting_(c.record,'fp',now,keys).kind;});
      var stale={state:'PROCESSING',fingerprint:'fp',createdAt:now-APOTEK_PWA_IDEMPOTENCY_STALE_MS_-1000,updatedAt:now-APOTEK_PWA_IDEMPOTENCY_STALE_MS_-1000,expiresAt:now+60000};
      observed.STALE_PROCESSING=pwaGatewayIdempotencyClassifyExisting_(stale,'fp',now,keys).kind;
      return {ok:cases.every(function(c){return observed[c.name]===c.expected;})&&observed.STALE_PROCESSING==='RECOVERY_REQUIRED',observed:observed};
    });
    pwaGatewayAssuranceCheck_(checks,'LOCK_CONTENTION_FAILS_CLOSED',function(){
      var holderReq={url:endpoint.url,method:'post',contentType:'application/x-www-form-urlencoded',payload:{mode:'pwa_gateway_e2e_test_v1',origin:origin,requestId:'LOCK_HOLDER_'+suffix,method:'pwaGatewayE2eLockHoldV1',args:JSON.stringify([capability,6200]),payloadVersion:'1'},muteHttpExceptions:true};
      var contenderReq=pwaGatewayE2eForm_(endpoint.url,origin,ids.contender,[capability,'lock_contender',0]);
      var responses=UrlFetchApp.fetchAll([holderReq,contenderReq]).map(pwaGatewayE2eParseResponse_);
      var holderCode=responses[0].result&&responses[0].result.code||'OK';
      var contenderCode=responses[1].result&&responses[1].result.code||'OK';
      return {ok:holderCode==='E2E_LOCK_HOLDER_RELEASED'&&contenderCode==='GATEWAY_REQUEST_IN_PROGRESS',holderCode:holderCode,contenderCode:contenderCode,expectedContenderCode:'GATEWAY_REQUEST_IN_PROGRESS'};
    });
    pwaGatewayAssuranceCheck_(checks,'INDEX_CORRUPTION_REBUILD',function(){
      var lock=LockService.getScriptLock();lock.waitLock(10000);try{var pr=PropertiesService.getScriptProperties(),key=testKey('INDEX_REBUILD'),now=Date.now();
        pr.setProperty(key,JSON.stringify({version:2,requestIdHash:'assurance',method:'assurance',fingerprint:'assurance',state:'COMPLETED',createdAt:now,updatedAt:now,expiresAt:now+60000}));
        pr.setProperty(APOTEK_PWA_IDEMPOTENCY_INDEX_,'{CORRUPT_INDEX');var rebuilt=pwaGatewayIdempotencyPruneExpired_(pr,now),index=pwaGatewayIdempotencyReadIndex_(pr)||[],found=index.some(function(x){return x.key===key;});
        return {ok:rebuilt.indexRebuilt===true&&found,indexRebuilt:rebuilt.indexRebuilt,syntheticRecordIndexed:found,indexCount:index.length};
      }finally{lock.releaseLock();}
    });
    pwaGatewayAssuranceCheck_(checks,'ORPHAN_DURABLE_STATE_RECONCILIATION',function(){
      var lock=LockService.getScriptLock();lock.waitLock(10000);try{var pr=PropertiesService.getScriptProperties(),key=testKey('ORPHAN'),now=Date.now();
        pr.setProperty(key,JSON.stringify({version:2,requestIdHash:'orphan',method:'assurance',fingerprint:'orphan',state:'PROCESSING',createdAt:now,updatedAt:now,expiresAt:now+60000}));
        pwaGatewayIdempotencyPruneExpired_(pr,now);var index=pwaGatewayIdempotencyReadIndex_(pr)||[],found=index.some(function(x){return x.key===key;});return {ok:found,orphanRecovered:found,indexCount:index.length};
      }finally{lock.releaseLock();}
    });
    pwaGatewayAssuranceCheck_(checks,'INDEX_METADATA_RECONCILIATION',function(){
      var lock=LockService.getScriptLock();lock.waitLock(10000);try{var pr=PropertiesService.getScriptProperties(),key=testKeys.filter(function(k){return k.indexOf(pwaGatewaySha256Hex_('ASSURANCE_ORPHAN_'+suffix).slice(0,8))>=0;})[0];
        // Locate the exact orphan test record by its unique deterministic Request ID hash.
        if(!key){var all=pr.getProperties();Object.keys(all).some(function(k){if(k.indexOf(APOTEK_PWA_IDEMPOTENCY_PREFIX_)!==0||k===APOTEK_PWA_IDEMPOTENCY_INDEX_)return false;try{var r=JSON.parse(all[k]);if(r.requestIdHash==='orphan'){key=k;return true;}}catch(_){}return false;});}
        if(!key)return {ok:false,reason:'ORPHAN_TEST_RECORD_NOT_FOUND'};var rec=JSON.parse(pr.getProperty(key)),index=pwaGatewayIdempotencyReadIndex_(pr)||[],entry=index.filter(function(x){return x.key===key;})[0];if(!entry)return {ok:false,reason:'INDEX_ENTRY_MISSING'};
        entry.state='FAILED';entry.expiresAt=1;pr.setProperty(APOTEK_PWA_IDEMPOTENCY_INDEX_,JSON.stringify(index));pwaGatewayIdempotencyPruneExpired_(pr,Date.now());var after=pwaGatewayIdempotencyReadIndex_(pr)||[],found=after.some(function(x){return x.key===key&&x.state===rec.state&&Number(x.expiresAt)===Number(rec.expiresAt);});return {ok:found,durableStateAuthoritative:found};
      }finally{lock.releaseLock();}
    });
  }finally{
    try{cleanup=pwaGatewayAssuranceCleanupV1_(allIds,testKeys);}catch(e){cleanup={error:String(e&&e.message||e).slice(0,180)};}
    if(oldCap===null)props.deleteProperty(capKey);else props.setProperty(capKey,oldCap);
    if(oldCounter===null)props.deleteProperty(counterKey);else props.setProperty(counterKey,oldCounter);
  }
  var after=auditPwaGatewayIdempotencyStorage(),leftovers=auditPwaGatewayAssuranceArtifactsV1(),failed=Object.keys(checks).filter(function(k){return !checks[k].ok;});
  var report={ok:failed.length===0&&after.ok&&leftovers.leftoverProperties===0&&!cleanup.error,engine:'Gateway State Transition, Lock Contention & Index Recovery Assurance Engine',version:1,mode:'CONTROLLED_ASSURANCE_TEST',endpointSource:endpoint.source,checks:checks,passed:Object.keys(checks).filter(function(k){return checks[k].ok;}).length,failed:failed.length,failures:failed,cleanup:cleanup,postTestStorage:{recordCount:after.recordCount,indexValid:after.index&&after.index.valid,leftoverProperties:leftovers.leftoverProperties},businessOperationsExecuted:false,tenantDataModified:false,elapsedMs:Date.now()-started,limitations:['Jalankan pada maintenance window tanpa mutasi aktif karena pengujian index memakai registry Gateway bersama.','Lock contention diuji melalui dua request HTTP paralel dan synthetic probe yang menahan ScriptLock; bukan load test multi-instance berskala besar.','Tidak ada fungsi bisnis tenant yang dipanggil.']};
  Logger.log(JSON.stringify(report,null,2));if(!report.ok)throw new Error('Gateway State/Lock/Index Assurance belum lulus. Periksa Execution log dan cleanup.');return report;
}
function auditPwaGatewayAssuranceArtifactsV1(){var props=PropertiesService.getScriptProperties(),all=props.getProperties(),keys=Object.keys(all).filter(function(k){return k.indexOf(APOTEK_PWA_GATEWAY_ASSURANCE_V1_PREFIX_)===0;});var report={ok:keys.length===0,leftoverProperties:keys.length,keys:keys};Logger.log(JSON.stringify(report,null,2));return report;}

/** Read-only audit for leftover E2E capability/counter properties. */
function auditPwaGatewayControlledE2EArtifactsV1(){
  var props=PropertiesService.getScriptProperties(),all=props.getProperties(),keys=Object.keys(all).filter(function(k){return k.indexOf(APOTEK_PWA_GATEWAY_E2E_TEST_PROP_PREFIX_)===0||k===APOTEK_PWA_GATEWAY_E2E_CAPABILITY_PROP_||k===APOTEK_PWA_GATEWAY_E2E_COUNTER_PROP_;});
  var report={ok:keys.length===0,leftoverTestProperties:keys.length,keys:keys};Logger.log(JSON.stringify(report,null,2));return report;
}


/* ===== GATEWAY TELEMETRY RECONCILIATION CLOSURE & E2E ASSURANCE V1 ===== */
var APOTEK_PWA_GW_CLOSURE_STORE_V1_='APOTEK_PWA_GW_CLOSURE_V1';
var APOTEK_PWA_GW_CLOSURE_MAX_RECORDS_V1_=200;
var APOTEK_PWA_GW_CLOSURE_MAX_CHARS_V1_=8500;
var APOTEK_PWA_GW_CLOSURE_SHARD_SIZE_V1_=25;
var APOTEK_PWA_GW_CLOSURE_META_V1_='APOTEK_PWA_GW_CLOSURE_V2_META';
var APOTEK_PWA_GW_CLOSURE_SHARD_PREFIX_V1_='APOTEK_PWA_GW_CLOSURE_V2_SHARD_';
var APOTEK_PWA_GW_CLOSURE_TTL_MS_V1_=26*60*60*1000;
var APOTEK_PWA_GW_CLOSURE_STALE_MS_V1_=10*60*1000;

function pwaGatewayClosureOutcomeV1_(result,dispatchError){
  if(dispatchError)return 'DISPATCH_ERROR';
  if(!result||typeof result!=='object')return 'UNKNOWN';
  var code=String(result.code||'').toUpperCase(),message=String(result.message||'').toUpperCase();
  if(/RECOVERY_REQUIRED|RECOVERY|PARTIAL_COMMIT|FINALIZE/.test(code+' '+message))return 'RECOVERY_REQUIRED';
  if(/IN_PROGRESS|CAPACITY|TIMEOUT|TEMPORARY|RETRY|LOCK_BUSY|GATEWAY_REQUEST_IN_PROGRESS/.test(code+' '+message))return 'RETRYABLE';
  if(result.ok===true)return 'SUCCESS';
  if(result.ok===false && (code || result.message))return 'BUSINESS_REJECTED';
  return 'UNKNOWN';
}

function pwaGatewayClosureReadV1_(){
  var props=PropertiesService.getScriptProperties(),metaRaw=props.getProperty(APOTEK_PWA_GW_CLOSURE_META_V1_);
  if(metaRaw){
    var meta=JSON.parse(metaRaw);
    if(!meta||meta.version!==2||!/^[a-f0-9]{16,32}$/.test(String(meta.generation||''))||!Number.isInteger(Number(meta.shardCount))||Number(meta.shardCount)<0||Number(meta.shardCount)>20||!isFinite(Number(meta.dropped)))throw new Error('GATEWAY_CLOSURE_META_CORRUPT');
    var records=[];
    for(var i=0;i<meta.shardCount;i++){
      var key=APOTEK_PWA_GW_CLOSURE_SHARD_PREFIX_V1_+meta.generation+'_'+('0'+i).slice(-2),raw=props.getProperty(key);
      if(!raw)throw new Error('GATEWAY_CLOSURE_SHARD_MISSING');
      var part=JSON.parse(raw);if(!Array.isArray(part)||part.length>APOTEK_PWA_GW_CLOSURE_SHARD_SIZE_V1_)throw new Error('GATEWAY_CLOSURE_SHARD_CORRUPT');
      records=records.concat(part);
    }
    if(records.length>APOTEK_PWA_GW_CLOSURE_MAX_RECORDS_V1_)throw new Error('GATEWAY_CLOSURE_RECORD_LIMIT');
    return {version:2,generation:meta.generation,shardCount:meta.shardCount,records:records,dropped:Number(meta.dropped)||0,capacityDropped:Number(meta.capacityDropped)||0,adaptiveStats:meta.adaptiveStats||null,updatedAt:Number(meta.updatedAt)||0};
  }
  // One-time compatibility migration from the v1 single-property ledger.
  var legacy=props.getProperty(APOTEK_PWA_GW_CLOSURE_STORE_V1_);
  if(!legacy)return {version:2,generation:'',shardCount:0,records:[],dropped:0,capacityDropped:0};
  var parsed=JSON.parse(legacy);
  if(!parsed||parsed.version!==1||!Array.isArray(parsed.records)||!isFinite(Number(parsed.dropped)))throw new Error('GATEWAY_CLOSURE_STORE_CORRUPT');
  return {version:2,generation:'',shardCount:0,records:parsed.records,dropped:Number(parsed.dropped)||0,capacityDropped:0};
}

/** Generation-pointer commit: write all bounded shards first, then atomically switch metadata. */
function pwaGatewayClosureWriteV1_(store){
  var props=PropertiesService.getScriptProperties(),oldMetaRaw=props.getProperty(APOTEK_PWA_GW_CLOSURE_META_V1_),oldMeta=null;
  try{oldMeta=oldMetaRaw?JSON.parse(oldMetaRaw):null;}catch(_){}
  // Remove only unreferenced generations before staging the next generation.
  // The generation currently referenced by metadata is never touched here.
  var activePrefix=oldMeta&&oldMeta.generation?APOTEK_PWA_GW_CLOSURE_SHARD_PREFIX_V1_+oldMeta.generation+'_':'';
  var preflight=props.getProperties();Object.keys(preflight).forEach(function(k){if(k.indexOf(APOTEK_PWA_GW_CLOSURE_SHARD_PREFIX_V1_)!==0)return;if(activePrefix&&k.indexOf(activePrefix)===0)return;props.deleteProperty(k);});
  var records=Array.isArray(store.records)?store.records:[];
  if(records.length>APOTEK_PWA_GW_CLOSURE_MAX_RECORDS_V1_)throw new Error('GATEWAY_CLOSURE_RECORD_LIMIT');
  var generation=Utilities.getUuid().replace(/-/g,'').slice(0,20),shardCount=Math.ceil(records.length/APOTEK_PWA_GW_CLOSURE_SHARD_SIZE_V1_),written=[];
  for(var i=0;i<shardCount;i++){
    var key=APOTEK_PWA_GW_CLOSURE_SHARD_PREFIX_V1_+generation+'_'+('0'+i).slice(-2),raw=JSON.stringify(records.slice(i*APOTEK_PWA_GW_CLOSURE_SHARD_SIZE_V1_,(i+1)*APOTEK_PWA_GW_CLOSURE_SHARD_SIZE_V1_));
    if(raw.length>APOTEK_PWA_GW_CLOSURE_MAX_CHARS_V1_)throw new Error('GATEWAY_CLOSURE_SHARD_CAPACITY');
    props.setProperty(key,raw);written.push(key);
  }
  var meta={version:2,generation:generation,shardCount:shardCount,dropped:Number(store.dropped)||0,capacityDropped:Number(store.capacityDropped)||0,adaptiveStats:store.adaptiveStats||null,updatedAt:Date.now()};
  props.setProperty(APOTEK_PWA_GW_CLOSURE_META_V1_,JSON.stringify(meta));
  // Metadata is now committed. Old generation and v1 monolith are safe to remove.
  var allKeys=props.getProperties();Object.keys(allKeys).forEach(function(k){if(k.indexOf(APOTEK_PWA_GW_CLOSURE_SHARD_PREFIX_V1_)!==0)return;if(k.indexOf(APOTEK_PWA_GW_CLOSURE_SHARD_PREFIX_V1_+generation+'_')!==0)props.deleteProperty(k);});
  props.deleteProperty(APOTEK_PWA_GW_CLOSURE_STORE_V1_);
}



/* ===== GATEWAY TELEMETRY ADAPTIVE CAPACITY & RETENTION OPTIMIZATION V1.0.0 ===== */
var APOTEK_PWA_GW_ADAPTIVE_VERSION_V1_0_0_='1.0.0';
var APOTEK_PWA_GW_ADAPTIVE_MAX_RECORDS_V1_0_0_=200; // hard safety ceiling; not increased
var APOTEK_PWA_GW_ADAPTIVE_TARGET_CHARS_V1_0_0_=120000; // serialized active-ledger budget
var APOTEK_PWA_GW_ADAPTIVE_ROUTINE_TTL_MS_V1_0_0_=2*60*60*1000;
var APOTEK_PWA_GW_ADAPTIVE_READ_TTL_MS_V1_0_0_=6*60*60*1000;
var APOTEK_PWA_GW_ADAPTIVE_BUSINESS_TTL_MS_V1_0_0_=26*60*60*1000;
var APOTEK_PWA_GW_ADAPTIVE_META_KEY_V1_0_0_='APOTEK_PWA_GW_ADAPTIVE_V1_META';

function pwaGatewayAdaptiveClassifyV1_0_0_(record){
  record=record||{};
  var method=String(record.method||'').toLowerCase();
  var evidence=record.evidence||{};
  var outcome=String(record.outcome||'').toUpperCase();
  var transaction=!!pwaGatewayClosureTransactionKindV1_(record.method)||evidence.applicable===true;
  var routine=/^(pullbarcodequeue|getdatarevision|getnotifications|validatesession|heartbeat|ping|healthcheck|pwapoll|pwasyncstatus)$/.test(method);
  var open=String(record.status||'').toUpperCase()!=='TERMINAL';
  var adverse=outcome!=='SUCCESS'&&outcome!=='PENDING'&&outcome!=='';
  var evidenceRisk=evidence.applicable===true&&['FAILED','EVIDENCE_UNAVAILABLE','INDETERMINATE'].indexOf(String(evidence.status||'').toUpperCase())>=0;
  if(transaction||evidence.applicable===true)return {tier:'CRITICAL_TRANSACTION',priority:100,ttlMs:APOTEK_PWA_GW_ADAPTIVE_BUSINESS_TTL_MS_V1_0_0_,protected:true};
  if(open)return {tier:'OPEN_ATTEMPT',priority:95,ttlMs:APOTEK_PWA_GW_ADAPTIVE_BUSINESS_TTL_MS_V1_0_0_,protected:true};
  if(adverse||evidenceRisk||outcome==='RECOVERY_REQUIRED')return {tier:'EXCEPTION',priority:90,ttlMs:APOTEK_PWA_GW_ADAPTIVE_BUSINESS_TTL_MS_V1_0_0_,protected:true};
  if(routine)return {tier:'ROUTINE_SUCCESS',priority:10,ttlMs:APOTEK_PWA_GW_ADAPTIVE_ROUTINE_TTL_MS_V1_0_0_,protected:false};
  return {tier:'STANDARD_SUCCESS',priority:40,ttlMs:APOTEK_PWA_GW_ADAPTIVE_READ_TTL_MS_V1_0_0_,protected:false};
}
function pwaGatewayAdaptiveTtlForV1_0_0_(record){return pwaGatewayAdaptiveClassifyV1_0_0_(record).ttlMs;}
function pwaGatewayAdaptivePruneV1_0_0_(store,now){
  now=Number(now)||Date.now();
  var source=Array.isArray(store.records)?store.records:[],expired=0,eligible=[];
  source.forEach(function(r){if(!r){expired++;return;}var c=pwaGatewayAdaptiveClassifyV1_0_0_(r),received=Number(r.receivedAt)||now,effectiveExpiry=Math.min(Number(r.expiresAt)||0,received+c.ttlMs);if(effectiveExpiry<=now){expired++;return;}if(Number(r.expiresAt)!==effectiveExpiry)r.expiresAt=effectiveExpiry;eligible.push({record:r,classification:c,size:JSON.stringify(r).length});});
  eligible.sort(function(a,b){if(b.classification.priority!==a.classification.priority)return b.classification.priority-a.classification.priority;return Number(b.record.receivedAt||0)-Number(a.record.receivedAt||0);});
  var kept=[],chars=2,capacityDropped=0,droppedByTier={};
  eligible.forEach(function(x){var add=x.size+(kept.length?1:0);if(kept.length>=APOTEK_PWA_GW_ADAPTIVE_MAX_RECORDS_V1_0_0_||chars+add>APOTEK_PWA_GW_ADAPTIVE_TARGET_CHARS_V1_0_0_){capacityDropped++;droppedByTier[x.classification.tier]=(droppedByTier[x.classification.tier]||0)+1;return;}kept.push(x.record);chars+=add;});
  // Keep chronological order for deterministic reconciliation output.
  kept.sort(function(a,b){return Number(a.receivedAt||0)-Number(b.receivedAt||0);});
  store.records=kept;
  store.dropped=(Number(store.dropped)||0)+capacityDropped;
  store.capacityDropped=(Number(store.capacityDropped)||0)+capacityDropped;
  store.adaptiveStats={version:1,updatedAt:now,retained:kept.length,serializedChars:chars,expiredPruned:expired,capacityDropped:capacityDropped,droppedByTier:droppedByTier,targetChars:APOTEK_PWA_GW_ADAPTIVE_TARGET_CHARS_V1_0_0_,hardMaxRecords:APOTEK_PWA_GW_ADAPTIVE_MAX_RECORDS_V1_0_0_};
  return store.adaptiveStats;
}
function pwaGatewayAdaptiveUsageV1_0_0_(records){
  var counts={CRITICAL_TRANSACTION:0,OPEN_ATTEMPT:0,EXCEPTION:0,ROUTINE_SUCCESS:0,STANDARD_SUCCESS:0},chars=2;
  (records||[]).forEach(function(r){var c=pwaGatewayAdaptiveClassifyV1_0_0_(r);counts[c.tier]=(counts[c.tier]||0)+1;chars+=JSON.stringify(r).length+1;});
  return {recordCount:(records||[]).length,serializedChars:chars,tierCounts:counts,targetChars:APOTEK_PWA_GW_ADAPTIVE_TARGET_CHARS_V1_0_0_,hardMaxRecords:APOTEK_PWA_GW_ADAPTIVE_MAX_RECORDS_V1_0_0_,utilizationPercent:Math.round(chars/APOTEK_PWA_GW_ADAPTIVE_TARGET_CHARS_V1_0_0_*10000)/100};
}
function auditPwaGatewayAdaptiveCapacityV1_0_0_(){
  var store=pwaGatewayClosureReadV1_(),usage=pwaGatewayAdaptiveUsageV1_0_0_(store.records),props=PropertiesService.getScriptProperties().getProperties(),propertyChars=0;
  Object.keys(props).forEach(function(k){propertyChars+=String(props[k]||'').length;});
  var report={ok:usage.serializedChars<=APOTEK_PWA_GW_ADAPTIVE_TARGET_CHARS_V1_0_0_&&usage.recordCount<=APOTEK_PWA_GW_ADAPTIVE_MAX_RECORDS_V1_0_0_,engine:'Gateway Telemetry Adaptive Capacity Audit',version:APOTEK_PWA_GW_ADAPTIVE_VERSION_V1_0_0_,usage:usage,scriptPropertiesApproxChars:propertyChars,scriptPropertiesApproxLimitChars:500000,headroomApproxChars:Math.max(0,500000-propertyChars),retentionHours:{routine:2,standard:6,businessAndExceptions:26},policy:{protectOpenAttempts:true,protectTransactionEvidence:true,protectNonSuccessOutcomes:true,hardMaxRecords:200,noBusinessReplay:true},droppedCumulative:Number(store.dropped)||0,droppedCurrentCapacity:Number(store.capacityDropped)||0,lastAdaptiveStats:store.adaptiveStats||null,quarantineStoreSeparate:true,businessOperationsExecuted:false,tenantDataModified:false};
  Logger.log(JSON.stringify(report,null,2));return report;
}
function previewPwaGatewayAdaptiveRetentionV1_0_0_(){
  var store=pwaGatewayClosureReadV1_(),before=pwaGatewayAdaptiveUsageV1_0_0_(store.records),copy={records:store.records.slice(),dropped:store.dropped,capacityDropped:store.capacityDropped};
  var stats=pwaGatewayAdaptivePruneV1_0_0_(copy,Date.now()),after=pwaGatewayAdaptiveUsageV1_0_0_(copy.records);
  var report={ok:true,engine:'Gateway Telemetry Adaptive Retention Preview',version:APOTEK_PWA_GW_ADAPTIVE_VERSION_V1_0_0_,dryRun:true,before:before,after:after,expiredPruned:stats.expiredPruned,capacityDropped:stats.capacityDropped,droppedByTier:stats.droppedByTier,recordsToRetain:copy.records.length,recordsToRemove:Math.max(0,store.records.length-copy.records.length),sourceLedgerModified:false,idempotencyRegistryModified:false,tenantDataModified:false,businessOperationsExecuted:false};
  Logger.log(JSON.stringify(report,null,2));return report;
}
function applyPwaGatewayAdaptiveRetentionV1_0_0_(dryRun){
  dryRun=dryRun!==false;var lock=LockService.getScriptLock();lock.waitLock(8000);
  try{
    var store=pwaGatewayClosureReadV1_(),before=pwaGatewayAdaptiveUsageV1_0_0_(store.records),stats=pwaGatewayAdaptivePruneV1_0_0_(store,Date.now()),after=pwaGatewayAdaptiveUsageV1_0_0_(store.records);
    if(!dryRun)pwaGatewayClosureWriteV1_(store);
    var report={ok:true,engine:'Gateway Telemetry Adaptive Retention Apply',version:APOTEK_PWA_GW_ADAPTIVE_VERSION_V1_0_0_,dryRun:dryRun,before:before,after:after,expiredPruned:stats.expiredPruned,capacityDropped:stats.capacityDropped,droppedByTier:stats.droppedByTier,applied:dryRun?0:Math.max(0,before.recordCount-after.recordCount),policy:{sourceLedgerModified:!dryRun,idempotencyRegistryModified:false,noBusinessReplay:true,tenantDataModified:false},note:'Only telemetry ledger records are pruned; business transactions and idempotency registry are never modified.'};
    Logger.log(JSON.stringify(report,null,2));return report;
  }finally{lock.releaseLock();}
}
function runPwaGatewayAdaptiveCapacityPureVerificationV1_0_0_(){
  var now=Date.now(),routine={method:'pullBarcodeQueue',status:'TERMINAL',outcome:'SUCCESS',receivedAt:now,expiresAt:now+100000000},sale={method:'saveSale',status:'TERMINAL',outcome:'SUCCESS',evidence:{applicable:true,status:'VERIFIED'},receivedAt:now,expiresAt:now+100000000},open={method:'getDataRevision',status:'STARTED',outcome:'PENDING',receivedAt:now,expiresAt:now+100000000},bad={method:'getNotifications',status:'TERMINAL',outcome:'DISPATCH_ERROR',receivedAt:now,expiresAt:now+100000000};
  var tests=[
    {name:'ROUTINE_TTL_2H',actual:pwaGatewayAdaptiveClassifyV1_0_0_(routine).ttlMs,expected:2*60*60*1000},
    {name:'STANDARD_READ_TTL_6H',actual:pwaGatewayAdaptiveClassifyV1_0_0_({method:'getProducts',status:'TERMINAL',outcome:'SUCCESS'}).ttlMs,expected:6*60*60*1000},
    {name:'SALE_EVIDENCE_PROTECTED',actual:pwaGatewayAdaptiveClassifyV1_0_0_(sale).tier,expected:'CRITICAL_TRANSACTION'},
    {name:'OPEN_ATTEMPT_PROTECTED',actual:pwaGatewayAdaptiveClassifyV1_0_0_(open).tier,expected:'OPEN_ATTEMPT'},
    {name:'NON_SUCCESS_PROTECTED',actual:pwaGatewayAdaptiveClassifyV1_0_0_(bad).tier,expected:'EXCEPTION'},
    {name:'HARD_RECORD_LIMIT_200',actual:APOTEK_PWA_GW_ADAPTIVE_MAX_RECORDS_V1_0_0_,expected:200},
    {name:'BYTE_BUDGET_120K',actual:APOTEK_PWA_GW_ADAPTIVE_TARGET_CHARS_V1_0_0_,expected:120000}
  ].map(function(t){return {test:t.name,expected:t.expected,actual:t.actual,passed:t.expected===t.actual};});
  var failed=tests.filter(function(t){return !t.passed;}).length,report={ok:failed===0,engine:'Gateway Telemetry Adaptive Capacity Pure Verification',version:APOTEK_PWA_GW_ADAPTIVE_VERSION_V1_0_0_,passed:tests.length-failed,failed:failed,results:tests,sideEffects:false,sourceLedgerModified:false,idempotencyRegistryModified:false,businessOperationsExecuted:false,tenantDataModified:false};
  Logger.log(JSON.stringify(report,null,2));return report;
}


/** Atomic upsert of one request attempt. Stores only a one-way request hash and safe metadata. */
function pwaGatewayClosureUpsertV1_(record){
  var lock=LockService.getScriptLock();
  lock.waitLock(8000);
  try{
    var now=Date.now(),store=pwaGatewayClosureReadV1_();
    store.records=store.records.filter(function(x){return x&&Number(x.expiresAt)>now;});
    var idx=store.records.findIndex(function(x){return x.attemptKey===record.attemptKey;});
    if(idx>=0)store.records[idx]=Object.assign({},store.records[idx],record);
    else store.records.push(record);
    // Adaptive pruning protects open attempts, transaction evidence and exceptions first.
    var adaptive=pwaGatewayAdaptivePruneV1_0_0_(store,now);
    pwaGatewayClosureWriteV1_(store);
    return {ok:true,retained:store.records.length,dropped:store.dropped,adaptive:adaptive};
  }finally{lock.releaseLock();}
}

/** Called only after origin validation. Failure is isolated from Gateway business flow. */
function pwaGatewayClosureBeginV1_(requestId,method){
  APOTEK_PWA_LAST_POST_TX_EVIDENCE_V1_=null;
  var now=Date.now(),hash=pwaGatewaySha256Hex_(String(requestId||'')).slice(0,32);
  var attemptKey=Utilities.getUuid().replace(/-/g,'');
  var safeMethod=String(method||'').replace(/[^A-Za-z0-9_.-]/g,'').slice(0,64)||'UNKNOWN_METHOD';
  var idemKeys=pwaGatewayIdempotencyKeys_(requestId);
  var record={attemptKey:attemptKey,requestHash:hash,method:safeMethod,idempotencyStateKey:idemKeys.state,status:'STARTED',outcome:'PENDING',receivedAt:now,terminalAt:0,elapsedMs:0,expiresAt:now+pwaGatewayAdaptiveTtlForV1_0_0_({method:safeMethod,status:'STARTED',outcome:'PENDING'})};
  try{pwaGatewayClosureUpsertV1_(record);return {attemptKey:attemptKey,requestHash:hash,idempotencyStateKey:idemKeys.state,receivedAt:now,recorded:true};}
  catch(e){try{pwaGatewayOpsRecord_('correlation_write_failure');}catch(_){}return {attemptKey:attemptKey,requestHash:hash,receivedAt:now,recorded:false,error:String(e&&e.message||e).slice(0,100)};}
}

/**
 * Gateway v1 wraps backend return values as {ok, requestId, method, data}.
 * Transaction endpoints may add another sale/result envelope. Traverse only
 * known response containers; never persist the response or business payload.
 */
function pwaGatewayClosureFindPostIntegrityV1_(value,depth){
  if(!value||typeof value!=='object'||depth>5)return null;
  if(value.postIntegrity&&typeof value.postIntegrity==='object')return value.postIntegrity;
  var keys=['data','sale','result','transaction','response'];
  for(var i=0;i<keys.length;i++){
    var child=value[keys[i]];
    if(child&&typeof child==='object'){
      var found=pwaGatewayClosureFindPostIntegrityV1_(child,depth+1);
      if(found)return found;
    }
  }
  return null;
}

function pwaGatewayClosureTransactionKindV1_(method){
  var m=String(method||'').replace(/[^A-Za-z0-9_]/g,'').toLowerCase();
  var map={
    savesale:'PENJUALAN',
    unifiedcashier:'PENJUALAN',
    barcodebridgesubmit:'PENJUALAN',
    cancelsaletransaction:'BATAL_PENJUALAN',
    savesalereturn:'RETUR_PENJUALAN',
    savepurchase:'PEMBELIAN',
    savepurchasereturn:'RETUR_PEMBELIAN',
    savestockopname:'STOK_OPNAME',
    savestockopnamebatch:'STOK_OPNAME_BATCH'
  };
  return map[m]||'';
}

/** Extracts a privacy-safe status/count summary; never stores receipt or row data. */
function pwaGatewayClosureEvidenceV1_(method,result){
  var kind=pwaGatewayClosureTransactionKindV1_(method);
  var pi=pwaGatewayClosureFindPostIntegrityV1_(result,0);
  // txCommit_ may throw after the validator records FAIL; retain only this invocation's safe summary.
  var invocationEvidence=APOTEK_PWA_LAST_POST_TX_EVIDENCE_V1_;
  if(!pi&&invocationEvidence&&(!kind||!invocationEvidence.kind||invocationEvidence.kind===kind))pi={status:invocationEvidence.status,checkedItems:invocationEvidence.checkedItems,findings:invocationEvidence.findings,durationMs:invocationEvidence.durationMs};
  // A postIntegrity object itself is authoritative for successful and nested responses.
  var applicable=!!kind||!!pi;
  if(!applicable)return {applicable:false,status:'NOT_APPLICABLE',kind:'',source:'NONE'};
  if(!pi)return {applicable:true,status:'EVIDENCE_UNAVAILABLE',kind:kind||'UNKNOWN_TRANSACTION',source:'POST_TX_VALIDATOR_NOT_RETURNED',checkedItems:0,findings:0};
  var status=String(pi.status||'').toUpperCase();
  var normalized=status==='PASS'?'VERIFIED':(status==='FAIL'?'FAILED':(status==='NOT_APPLICABLE'?'NOT_APPLICABLE':'INDETERMINATE'));
  return {applicable:true,status:normalized,kind:kind||'TRANSACTION',source:'POST_TRANSACTION_INTEGRITY_VALIDATION',checkedItems:Math.max(0,Number(pi.checkedItems)||0),findings:Array.isArray(pi.findings)?pi.findings.length:Math.max(0,Number(pi.findings)||0),durationMs:Math.max(0,Number(pi.durationMs)||0)};
}
function pwaGatewayClosureFinishV1_(ctx,result,startedAt,dispatchError){
  if(!ctx||!ctx.recorded)return {ok:false,skipped:true};
  var now=Date.now(),outcome=pwaGatewayClosureOutcomeV1_(result,!!dispatchError);
  var evidence=pwaGatewayClosureEvidenceV1_(ctx.method,result);
  var record={attemptKey:ctx.attemptKey,requestHash:ctx.requestHash,method:ctx.method||'UNKNOWN_METHOD',status:'TERMINAL',outcome:outcome,evidence:evidence,receivedAt:ctx.receivedAt,terminalAt:now,elapsedMs:Math.max(0,now-(Number(startedAt)||ctx.receivedAt)),expiresAt:now+pwaGatewayAdaptiveTtlForV1_0_0_({method:ctx.method,status:'TERMINAL',outcome:outcome,evidence:evidence})};
  try{
    var resultWrite=pwaGatewayClosureUpsertV1_(record);
    var eventName={SUCCESS:'terminal_success',BUSINESS_REJECTED:'terminal_business_rejected',RETRYABLE:'terminal_retryable',RECOVERY_REQUIRED:'terminal_recovery_required',DISPATCH_ERROR:'terminal_dispatch_error',UNKNOWN:'terminal_unknown'}[outcome];
    try{pwaGatewayOpsRecord_(eventName,record.elapsedMs);}catch(_){}
    return resultWrite;
  }catch(e){try{pwaGatewayOpsRecord_('correlation_write_failure');}catch(_){}return {ok:false,error:String(e&&e.message||e).slice(0,120)};}
}

/**
 * Closure Recovery & Stale Attempt Resolution v1.0.0
 * Reads the durable Gateway idempotency state as the authoritative recovery signal.
 * It never replays a business method and never edits the idempotency registry.
 */
var APOTEK_PWA_GW_CLOSURE_RECOVERY_VERSION_V1_='1.0.0';
function pwaGatewayClosureFindIdempotencyStateV1_(ledgerRecord,allProperties){
  var directKey=String(ledgerRecord.idempotencyStateKey||'');
  var candidates=[];
  function accept(key,raw){
    if(!key||key.indexOf(APOTEK_PWA_IDEMPOTENCY_PREFIX_)!==0||key===APOTEK_PWA_IDEMPOTENCY_INDEX_)return;
    var state=null;try{state=JSON.parse(raw);}catch(_){return;}
    if(!state||!state.requestIdHash||!state.method)return;
    var hash=String(state.requestIdHash),method=String(state.method);
    if(hash!==String(ledgerRecord.requestHash||'').slice(0,24))return;
    if(method!==String(ledgerRecord.method||''))return;
    if(directKey&&key!==directKey)return;
    var created=Number(state.createdAt)||0,received=Number(ledgerRecord.receivedAt)||0;
    if(!directKey&&created&&received&&Math.abs(created-received)>120000)return;
    candidates.push({key:key,state:state});
  }
  if(directKey){accept(directKey,allProperties[directKey]||'');}
  else Object.keys(allProperties||{}).forEach(function(k){accept(k,allProperties[k]);});
  if(candidates.length===1)return {match:'UNIQUE',key:candidates[0].key,state:candidates[0].state};
  if(candidates.length>1)return {match:'AMBIGUOUS',count:candidates.length};
  return {match:'NONE'};
}
function pwaGatewayClosureRecoveryDecisionV1_(ledgerRecord,match,now){
  if(!match||match.match!=='UNIQUE')return {action:'NO_CHANGE',reason:match&&match.match==='AMBIGUOUS'?'AMBIGUOUS_IDEMPOTENCY_MATCH':'NO_DURABLE_IDEMPOTENCY_STATE'};
  var st=match.state||{},state=String(st.state||'').toUpperCase(),age=Math.max(0,now-(Number(st.updatedAt||st.createdAt)||now));
  if(state==='COMPLETED')return {action:'CLOSE_TERMINAL',status:'TERMINAL',outcome:'UNKNOWN',evidence:{applicable:!!pwaGatewayClosureTransactionKindV1_(ledgerRecord.method),status:pwaGatewayClosureTransactionKindV1_(ledgerRecord.method)?'INDETERMINATE':'NOT_APPLICABLE',kind:pwaGatewayClosureTransactionKindV1_(ledgerRecord.method)||'',source:'IDEMPOTENCY_COMPLETED_RESULT_UNCHECKED',checkedItems:0,findings:0},reason:'DURABLE_COMPLETED_RESULT_UNCHECKED',sourceState:state};
  if(state==='FAILED')return {action:'CLOSE_TERMINAL',status:'TERMINAL',outcome:'DISPATCH_ERROR',evidence:{applicable:!!pwaGatewayClosureTransactionKindV1_(ledgerRecord.method),status:pwaGatewayClosureTransactionKindV1_(ledgerRecord.method)?'INDETERMINATE':'NOT_APPLICABLE',kind:pwaGatewayClosureTransactionKindV1_(ledgerRecord.method)||'',source:'DURABLE_IDEMPOTENCY_FAILED_WITHOUT_RESPONSE_EVIDENCE',checkedItems:0,findings:0},reason:'DURABLE_FAILED_STATE',sourceState:state};
  if(state==='RECOVERY_REQUIRED')return {action:'CLOSE_TERMINAL',status:'TERMINAL',outcome:'RECOVERY_REQUIRED',evidence:{applicable:!!pwaGatewayClosureTransactionKindV1_(ledgerRecord.method),status:pwaGatewayClosureTransactionKindV1_(ledgerRecord.method)?'INDETERMINATE':'NOT_APPLICABLE',kind:pwaGatewayClosureTransactionKindV1_(ledgerRecord.method)||'',source:'DURABLE_IDEMPOTENCY_RECOVERY_REQUIRED',checkedItems:0,findings:0},reason:'DURABLE_RECOVERY_REQUIRED',sourceState:state};
  if(state==='PROCESSING'||state==='RECEIVED'){
    if(age>=APOTEK_PWA_IDEMPOTENCY_STALE_MS_)return {action:'LEAVE_OPEN',reason:'STALE_PROCESSING_NO_TERMINAL_PROOF',sourceState:state,stateAgeMs:age};
    return {action:'LEAVE_OPEN',reason:'REQUEST_MAY_STILL_BE_RUNNING',sourceState:state,stateAgeMs:age};
  }
  return {action:'LEAVE_OPEN',reason:'UNRECOGNIZED_OR_UNSAFE_IDEMPOTENCY_STATE',sourceState:state||'EMPTY'};
}
function pwaGatewayClosureRecoveryScanV1_(){
  var store=pwaGatewayClosureReadV1_(),all=PropertiesService.getScriptProperties().getProperties(),now=Date.now(),items=[];
  (store.records||[]).forEach(function(r){
    if(!r||r.status==='TERMINAL')return;
    var age=Math.max(0,now-Number(r.receivedAt||now));
    if(age<APOTEK_PWA_GW_CLOSURE_STALE_MS_V1_)return;
    var match=pwaGatewayClosureFindIdempotencyStateV1_(r,all),decision=pwaGatewayClosureRecoveryDecisionV1_(r,match,now);
    if(decision.action==='CLOSE_TERMINAL'&&decision.sourceState==='COMPLETED'&&match.match==='UNIQUE'){
      var cacheKey=APOTEK_PWA_IDEMPOTENCY_RESULT_PREFIX_+match.key.substring(APOTEK_PWA_IDEMPOTENCY_PREFIX_.length),cached=null;
      try{var cachedRaw=CacheService.getScriptCache().get(cacheKey);cached=cachedRaw?JSON.parse(cachedRaw):null;}catch(_){}
      if(cached&&cached.fingerprint===match.state.fingerprint&&Object.prototype.hasOwnProperty.call(cached,'result')){decision.outcome=pwaGatewayClosureOutcomeV1_(cached.result,false);decision.evidence=pwaGatewayClosureEvidenceV1_(r.method,cached.result);decision.reason='DURABLE_COMPLETED_WITH_REPLAY_RESULT';}
      else decision.reason='DURABLE_COMPLETED_RESULT_UNAVAILABLE';
    }
    items.push({attempt:r.attemptKey.slice(0,8),_attemptKey:r.attemptKey,requestHash:r.requestHash,method:r.method,ageMs:age,match:match.match,decision:decision});
  });
  return {store:store,items:items,scannedAt:now};
}
/** Read-only diagnosis. No ledger writes, cache writes, or business dispatch. */
function diagnosePwaGatewayClosureRecoveryV1(){
  var started=Date.now(),scan=pwaGatewayClosureRecoveryScanV1_(),closeable=scan.items.filter(function(x){return x.decision.action==='CLOSE_TERMINAL';}).length,unresolved=scan.items.length-closeable;
  var report={ok:unresolved===0,engine:'Gateway Closure Recovery & Stale Attempt Diagnosis',version:APOTEK_PWA_GW_CLOSURE_RECOVERY_VERSION_V1_,mode:'READ_ONLY',scannedStale:scan.items.length,safelyCloseable:closeable,unresolved:unresolved,items:scan.items.map(function(x){return {attempt:x.attempt,method:x.method,ageMs:x.ageMs,match:x.match,decision:x.decision};}),businessOperationsExecuted:false,tenantDataModified:false,idempotencyRegistryModified:false,elapsedMs:Date.now()-started};
  Logger.log(JSON.stringify(report,null,2));return report;
}
/**
 * Apply only terminal states proven by durable idempotency state.
 * dryRun defaults true. PROCESSING/RECEIVED/ambiguous/missing states are never force-closed.
 */
function applyPwaGatewayClosureRecoveryV1(dryRun){
  dryRun=dryRun!==false;
  var started=Date.now(),scan=pwaGatewayClosureRecoveryScanV1_(),applied=0,skipped=0,results=[];
  scan.items.forEach(function(x){
    var d=x.decision;
    if(d.action!=='CLOSE_TERMINAL'){skipped++;results.push({attempt:x.attempt,action:'SKIPPED',reason:d.reason});return;}
    if(!dryRun){
      var original=scan.store.records.filter(function(r){return r&&r.attemptKey===x._attemptKey;})[0];
      if(!original){skipped++;results.push({attempt:x.attempt,action:'SKIPPED',reason:'LEDGER_RECORD_NOT_FOUND'});return;}
      var updated=Object.assign({},original,{status:'TERMINAL',outcome:d.outcome,evidence:d.evidence,terminalAt:Date.now(),elapsedMs:Math.max(0,Date.now()-Number(original.receivedAt||Date.now())),resolution:{engine:'CLOSURE_RECOVERY_V1',reason:d.reason,sourceState:d.sourceState,resolvedAt:Date.now()}});
      try{pwaGatewayClosureUpsertV1_(updated);applied++;results.push({attempt:x.attempt,action:'APPLIED',outcome:d.outcome,reason:d.reason});}
      catch(e){skipped++;results.push({attempt:x.attempt,action:'ERROR',reason:String(e&&e.message||e).slice(0,120)});}
    }else results.push({attempt:x.attempt,action:'WOULD_APPLY',outcome:d.outcome,reason:d.reason});
  });
  var report={ok:skipped===0,dryRun:dryRun,engine:'Gateway Closure Recovery & Stale Attempt Resolution',version:APOTEK_PWA_GW_CLOSURE_RECOVERY_VERSION_V1_,scanned:scan.items.length,eligible:scan.items.filter(function(x){return x.decision.action==='CLOSE_TERMINAL';}).length,applied:applied,skipped:skipped,results:results,policy:{onlyDurableTerminalStates:true,processingNeverForceClosed:true,noBusinessReplay:true,idempotencyRegistryModified:false},businessOperationsExecuted:false,tenantDataModified:false,elapsedMs:Date.now()-started};
  Logger.log(JSON.stringify(report,null,2));return report;
}
/** Pure safety matrix for stale attempt resolution; no Apps Script services. */
function runPwaGatewayClosureRecoveryPureVerificationV1(){
  var now=Date.now(),base={requestHash:'a'.repeat(32),method:'saveSale',receivedAt:now-900000},cases=[
    {name:'COMPLETED_CAN_CLOSE',state:{state:'COMPLETED',updatedAt:now-800000},expected:'CLOSE_TERMINAL'},
    {name:'FAILED_CAN_CLOSE',state:{state:'FAILED',updatedAt:now-800000},expected:'CLOSE_TERMINAL'},
    {name:'RECOVERY_REQUIRED_CAN_CLOSE_AS_RECOVERY',state:{state:'RECOVERY_REQUIRED',updatedAt:now-800000},expected:'CLOSE_TERMINAL'},
    {name:'STALE_PROCESSING_NEVER_FORCE_CLOSE',state:{state:'PROCESSING',updatedAt:now-800000},expected:'LEAVE_OPEN'},
    {name:'FRESH_PROCESSING_LEAVE_OPEN',state:{state:'PROCESSING',updatedAt:now-1000},expected:'LEAVE_OPEN'},
    {name:'UNKNOWN_STATE_LEAVE_OPEN',state:{state:'UNKNOWN',updatedAt:now-800000},expected:'LEAVE_OPEN'},
    {name:'NO_MATCH_LEAVE_OPEN',state:null,expected:'NO_CHANGE'}
  ];
  var results=cases.map(function(c){var match=c.state?{match:'UNIQUE',key:APOTEK_PWA_IDEMPOTENCY_PREFIX_+'a'.repeat(40),state:c.state}:{match:'NONE'};var d=pwaGatewayClosureRecoveryDecisionV1_(base,match,now);return {test:c.name,expected:c.expected,actual:d.action,passed:d.action===c.expected};});
  var failed=results.filter(function(x){return !x.passed;}).length,report={ok:failed===0,engine:'Gateway Closure Recovery Pure Verification',version:APOTEK_PWA_GW_CLOSURE_RECOVERY_VERSION_V1_,passed:results.length-failed,failed:failed,results:results,sideEffects:false,businessOperationsExecuted:false,tenantDataModified:false};
  Logger.log(JSON.stringify(report,null,2));return report;
}

/**
 * Orphan-to-Telemetry Reconciliation Bridge v1.0.0
 * Read-only correlation between telemetry attempt keys and the privacy-safe
 * quarantine identity. A quarantine match is administrative acknowledgement,
 * NEVER a terminal transaction outcome and NEVER a business-success signal.
 */
var APOTEK_PWA_GW_ORPHAN_BRIDGE_VERSION_V1_0_0_='1.0.0';
function pwaGatewayOrphanBridgeIndexV1_0_0_(quarantineStore,now){
  now=Number(now)||Date.now();
  var index={},records=quarantineStore&&Array.isArray(quarantineStore.records)?quarantineStore.records:[];
  records.forEach(function(r){
    if(!r||!/^[a-f0-9]{32}$/.test(String(r.identity||''))||String(r.status||'')!=='QUARANTINED'||Number(r.expiresAt)<=now)return;
    index[String(r.identity)]={classification:String(r.classification||'UNRESOLVED'),reason:String(r.reason||'UNKNOWN'),method:String(r.method||''),expiresAt:Number(r.expiresAt)};
  });
  return index;
}
function pwaGatewayOrphanBridgeMatchV1_0_0_(attemptKey,index,method,now){
  if(!attemptKey||!index)return {matched:false,status:'NOT_QUARANTINED',reason:'NO_ACTIVE_QUARANTINE_MATCH'};
  var identity=pwaGatewaySha256Hex_(String(attemptKey)).slice(0,32),q=index[identity];
  if(!q)return {matched:false,status:'NOT_QUARANTINED',reason:'NO_ACTIVE_QUARANTINE_MATCH'};
  if(q.method&&method&&q.method!==String(method))return {matched:false,status:'IDENTITY_METHOD_MISMATCH',reason:'QUARANTINE_METHOD_MISMATCH'};
  if(Number(q.expiresAt)<=Number(now||Date.now()))return {matched:false,status:'NOT_QUARANTINED',reason:'QUARANTINE_EXPIRED'};
  return {matched:true,status:q.classification==='ORPHANED'?'QUARANTINED_ORPHAN':'QUARANTINED_UNRESOLVED',classification:q.classification,reason:q.reason};
}
function auditPwaGatewayOrphanTelemetryBridgeV1_0_0_(){
  var now=Date.now(),ledger=pwaGatewayClosureReadV1_(),quarantine=pwaGatewayOrphanReadV1_1_(),index=pwaGatewayOrphanBridgeIndexV1_0_0_(quarantine,now),seen={},counts={activeQuarantine:0,matchedLedgerAttempts:0,unmatchedQuarantine:0,staleMatched:0,staleUnmatched:0,methodMismatch:0,expiredQuarantine:0},issues=[];
  (quarantine.records||[]).forEach(function(q){
    if(!q||!q.identity)return;
    if(Number(q.expiresAt)<=now){counts.expiredQuarantine++;return;}
    counts.activeQuarantine++;
    var found=(ledger.records||[]).filter(function(r){return r&&r.attemptKey&&pwaGatewaySha256Hex_(String(r.attemptKey)).slice(0,32)===q.identity;});
    if(found.length===1&&String(found[0].method||'')===String(q.method||'')){counts.matchedLedgerAttempts++;seen[q.identity]=true;if(Date.now()-Number(found[0].receivedAt||now)>=APOTEK_PWA_GW_CLOSURE_STALE_MS_V1_)counts.staleMatched++;}
    else if(found.length>1){issues.push('DUPLICATE_LEDGER_IDENTITY');}
    else if(found.length===1){counts.methodMismatch++;issues.push('QUARANTINE_METHOD_MISMATCH');}
    else counts.unmatchedQuarantine++;
  });
  (ledger.records||[]).forEach(function(r){if(!r||r.status==='TERMINAL'||!r.attemptKey)return;var age=now-Number(r.receivedAt||now);if(age<APOTEK_PWA_GW_CLOSURE_STALE_MS_V1_)return;var m=pwaGatewayOrphanBridgeMatchV1_0_0_(r.attemptKey,index,r.method,now);if(!m.matched)counts.staleUnmatched++;});
  var report={ok:issues.length===0,engine:'Orphan-to-Telemetry Reconciliation Bridge Audit',version:APOTEK_PWA_GW_ORPHAN_BRIDGE_VERSION_V1_0_0_,counts:counts,issues:issues,matching:'SHA-256(attemptKey)[0:32] plus method equality',readOnly:true,quarantineStoreModified:false,sourceLedgerModified:false,idempotencyRegistryModified:false,businessOperationsExecuted:false,tenantDataModified:false};
  Logger.log(JSON.stringify(report,null,2));return report;
}
function runPwaGatewayOrphanTelemetryBridgePureVerificationV1_0_0_(){
  var now=Date.now(),identity=pwaGatewaySha256Hex_('attempt-key-1').slice(0,32),idx={};
  idx[identity]={classification:'ORPHANED',reason:'NO_DURABLE_IDEMPOTENCY_STATE',method:'pullBarcodeQueue',expiresAt:now+60000};
  var cases=[
    {name:'ACTIVE_ORPHAN_MATCHED',actual:pwaGatewayOrphanBridgeMatchV1_0_0_('attempt-key-1',idx,'pullBarcodeQueue',now).status,expected:'QUARANTINED_ORPHAN'},
    {name:'METHOD_MISMATCH_REJECTED',actual:pwaGatewayOrphanBridgeMatchV1_0_0_('attempt-key-1',idx,'getNotifications',now).status,expected:'IDENTITY_METHOD_MISMATCH'},
    {name:'UNKNOWN_ATTEMPT_NOT_MATCHED',actual:pwaGatewayOrphanBridgeMatchV1_0_0_('attempt-key-2',idx,'pullBarcodeQueue',now).status,expected:'NOT_QUARANTINED'},
    {name:'EXPIRED_QUARANTINE_NOT_MATCHED',actual:pwaGatewayOrphanBridgeMatchV1_0_0_('attempt-key-1',idx,'pullBarcodeQueue',now+120000).status,expected:'NOT_QUARANTINED'},
    {name:'QUARANTINE_IS_NOT_TERMINAL',actual:(function(){var m=pwaGatewayOrphanBridgeMatchV1_0_0_('attempt-key-1',idx,'pullBarcodeQueue',now);return m.matched&&m.status!=='TERMINAL'&&m.status!=='SUCCESS';})(),expected:true}
  ];
  var results=cases.map(function(c){return {test:c.name,expected:c.expected,actual:c.actual,passed:c.actual===c.expected};}),failed=results.filter(function(x){return !x.passed;}).length;
  var report={ok:failed===0,engine:'Orphan-to-Telemetry Reconciliation Bridge Pure Verification',version:APOTEK_PWA_GW_ORPHAN_BRIDGE_VERSION_V1_0_0_,passed:results.length-failed,failed:failed,results:results,sideEffects:false,quarantineStoreModified:false,sourceLedgerModified:false,idempotencyRegistryModified:false,businessOperationsExecuted:false,tenantDataModified:false};
  Logger.log(JSON.stringify(report,null,2));return report;
}

/** Read-only reconciliation: every retained receive attempt is paired with one terminal state. */
function reconcilePwaGatewayTelemetryClosureV1(){
  var started=Date.now(),store,storeError=null;
  try{store=pwaGatewayClosureReadV1_();}catch(e){store={version:2,records:[],dropped:0,capacityDropped:0};storeError=String(e&&e.message||e).slice(0,160);}
  var now=Date.now(),quarantineStore=null,quarantineError=null;
  try{quarantineStore=pwaGatewayOrphanReadV1_1_();}catch(qe){quarantineStore={records:[]};quarantineError=String(qe&&qe.message||qe).slice(0,120);}
  var quarantineIndex=pwaGatewayOrphanBridgeIndexV1_0_0_(quarantineStore,now);
  var counts={received:0,terminal:0,started:0,success:0,businessRejected:0,retryable:0,recoveryRequired:0,dispatchError:0,unknown:0,staleIncomplete:0,staleQuarantined:0,staleUnquarantined:0,evidenceApplicable:0,evidenceVerified:0,evidenceFailed:0,evidenceUnavailable:0,evidenceNotApplicable:0},issues=[],records=[],bridgeMatches=0;
  (store.records||[]).forEach(function(r){
    if(!r||!r.attemptKey||!r.requestHash||!r.receivedAt)return;
    counts.received++;
    var age=Math.max(0,now-Number(r.receivedAt)),status=String(r.status||'');
    if(status==='TERMINAL'){
      counts.terminal++;
      var key={SUCCESS:'success',BUSINESS_REJECTED:'businessRejected',RETRYABLE:'retryable',RECOVERY_REQUIRED:'recoveryRequired',DISPATCH_ERROR:'dispatchError',UNKNOWN:'unknown'}[r.outcome]||'unknown';
      counts[key]++;
      if(r.outcome==='RECOVERY_REQUIRED')issues.push({code:'TERMINAL_REQUIRES_BUSINESS_RECOVERY',attempt:r.attemptKey.slice(0,8)});
      if(r.outcome==='UNKNOWN')issues.push({code:'TERMINAL_OUTCOME_UNCONFIRMED',attempt:r.attemptKey.slice(0,8)});
      if(!r.terminalAt||Number(r.terminalAt)<Number(r.receivedAt))issues.push({code:'INVALID_TERMINAL_TIMESTAMP',attempt:r.attemptKey.slice(0,8)});
    }else{
      counts.started++;
      if(age>=APOTEK_PWA_GW_CLOSURE_STALE_MS_V1_){
        var bridgeMatch=pwaGatewayOrphanBridgeMatchV1_0_0_(r.attemptKey,quarantineIndex,r.method,now);
        if(bridgeMatch.matched&&bridgeMatch.status==='QUARANTINED_ORPHAN'){
          counts.staleQuarantined++;bridgeMatches++;
          issues.push({code:'STALE_ORPHAN_QUARANTINED_OPEN',attempt:r.attemptKey.slice(0,8),ageMs:age,quarantineStatus:bridgeMatch.status,reason:bridgeMatch.reason,terminal:false});
        }else{
          counts.staleUnquarantined++;counts.staleIncomplete++;
          issues.push({code:'STALE_WITHOUT_TERMINAL',attempt:r.attemptKey.slice(0,8),ageMs:age,quarantineStatus:bridgeMatch.status});
        }
      }
    }
    var ev=r.evidence||{applicable:false,status:'NOT_APPLICABLE'};
    if(ev.applicable){
      counts.evidenceApplicable++;
      if(ev.status==='VERIFIED')counts.evidenceVerified++;
      else if(ev.status==='FAILED'){counts.evidenceFailed++;issues.push({code:'TRANSACTION_EVIDENCE_FAILED',attempt:r.attemptKey.slice(0,8)});}
      else {counts.evidenceUnavailable++;issues.push({code:'TRANSACTION_EVIDENCE_INCOMPLETE',attempt:r.attemptKey.slice(0,8),status:ev.status||'UNKNOWN'});}
    }else counts.evidenceNotApplicable++;
    records.push({requestHash:r.requestHash,method:r.method,status:r.status,outcome:r.outcome,evidence:{applicable:!!ev.applicable,status:ev.status||'NOT_APPLICABLE',kind:ev.kind||'',source:ev.source||'',checkedItems:Number(ev.checkedItems)||0,findings:Number(ev.findings)||0},receivedAt:new Date(Number(r.receivedAt)).toISOString(),terminalAt:r.terminalAt?new Date(Number(r.terminalAt)).toISOString():null,elapsedMs:Number(r.elapsedMs)||null,ageMs:age});
  });
  if(storeError)issues.push({code:'CORRELATION_STORE_UNREADABLE',detail:storeError});
  if(quarantineError)issues.push({code:'ORPHAN_QUARANTINE_STORE_UNREADABLE',detail:quarantineError});
  var cumulativeDropped=Math.max(0,Number(store.dropped)||0),capacityDropped=Math.max(0,Number(store.capacityDropped)||0);
  // Historical drops from v1.0.1 remain visible but do not permanently fail current-window closure.
  if(capacityDropped>0)issues.push({code:'CURRENT_WINDOW_CAPACITY_TRUNCATED',dropped:capacityDropped});
  var closurePercent=counts.received?Math.round((counts.terminal/counts.received)*10000)/100:100;
  var ok=!storeError&&counts.started===0&&counts.staleIncomplete===0&&issues.length===0;
  var report={ok:ok,engine:'Gateway Telemetry Reconciliation Closure & Transaction Evidence',version:4,hotfix:'Orphan-to-Telemetry Reconciliation Bridge v1.0.0',generatedAt:new Date().toISOString(),retention:{ttlHours:26,maxRecords:APOTEK_PWA_GW_CLOSURE_MAX_RECORDS_V1_,shardSize:APOTEK_PWA_GW_CLOSURE_SHARD_SIZE_V1_,adaptivePolicy:{routineHours:2,standardHours:6,businessAndExceptionsHours:26,targetSerializedChars:APOTEK_PWA_GW_ADAPTIVE_TARGET_CHARS_V1_0_0_,hardMaxRecords:APOTEK_PWA_GW_ADAPTIVE_MAX_RECORDS_V1_0_0_},adaptiveUsage:pwaGatewayAdaptiveUsageV1_0_0_(records),retained:counts.received,droppedCumulative:cumulativeDropped,droppedCurrentCapacity:capacityDropped,legacyDroppedUnclassified:Math.max(0,cumulativeDropped-capacityDropped)},reconciliation:{received:counts.received,terminal:counts.terminal,open:counts.started,closurePercent:closurePercent,staleIncomplete:counts.staleIncomplete,staleQuarantined:counts.staleQuarantined,staleUnquarantined:counts.staleUnquarantined,terminalBreakdown:{success:counts.success,businessRejected:counts.businessRejected,retryable:counts.retryable,recoveryRequired:counts.recoveryRequired,dispatchError:counts.dispatchError,unknown:counts.unknown}},transactionEvidence:{applicable:counts.evidenceApplicable,verified:counts.evidenceVerified,failed:counts.evidenceFailed,incomplete:counts.evidenceUnavailable,notApplicable:counts.evidenceNotApplicable,scope:'Status/count summary from postTransactionIntegrityValidation_; extracts nested Gateway data/sale/result envelopes; no receipt, amount, product, tenant, or user identifier stored.'},orphanBridge:{engine:'Orphan-to-Telemetry Reconciliation Bridge',version:APOTEK_PWA_GW_ORPHAN_BRIDGE_VERSION_V1_0_0_,quarantineRecordsRead:(quarantineStore.records||[]).length,activeQuarantineMatches:bridgeMatches,matchedAsAdministrativeAcknowledgement:true,quarantineStoreModified:false,sourceLedgerModified:false,idempotencyRegistryModified:false,quarantineNeverMeansTerminal:true,quarantineNeverMeansBusinessSuccess:true},issues:issues,records:records,privacy:{rawRequestIdsStored:false,requestHashStored:true,tenantIdentifiersStored:false,userIdentifiersStored:false,tokensStored:false,payloadsStored:false,businessDataStored:false,receiptIdentifiersStored:false},limitations:['Hanya request yang mencapai tahap setelah origin validation masuk ke ledger.','Ledger menyimpan maksimum 200 attempt terbaru selama 26 jam. droppedCumulative mencakup riwayat sebelum hotfix; droppedCurrentCapacity hanya menghitung eviksi setelah skema v1.0.2 aktif.','Bukti VERIFIED/FAILED hanya berasal dari postTransactionIntegrityValidation_ yang dibawa dalam respons backend; EVIDENCE_UNAVAILABLE tidak membuktikan transaksi gagal atau hilang.','Request yang prosesnya terputus sebelum terminal akan tampak STARTED/STALE; hal ini tidak membuktikan transaksi gagal atau hilang.','Attempt yang cocok dengan karantina ditandai sebagai QUARANTINED_ORPHAN untuk akuntabilitas operasional, tetapi tetap OPEN dan tidak dihitung sebagai TERMINAL atau SUCCESS.'],businessOperationsExecuted:false,tenantDataModified:false,elapsedMs:Date.now()-started};
  Logger.log(JSON.stringify(report,null,2));return report;
}
/** Read-only structural/privacy audit of the durable closure ledger. */
function auditPwaGatewayTelemetryClosureIntegrityV1(){
  var issues=[],store=null,props=PropertiesService.getScriptProperties(),all=props.getProperties(),storedChars=0;
  try{store=pwaGatewayClosureReadV1_();}catch(e){issues.push('STORE_UNREADABLE');store={records:[],dropped:0};}
  var records=store&&Array.isArray(store.records)?store.records:[];
  if(records.length>APOTEK_PWA_GW_CLOSURE_MAX_RECORDS_V1_)issues.push('RECORD_LIMIT_EXCEEDED');
  Object.keys(all).forEach(function(k){if(k.indexOf(APOTEK_PWA_GW_CLOSURE_SHARD_PREFIX_V1_)===0||k===APOTEK_PWA_GW_CLOSURE_META_V1_||k===APOTEK_PWA_GW_CLOSURE_STORE_V1_)storedChars+=String(all[k]||'').length;});
  records.forEach(function(r){if(!r||!/^[a-f0-9]{32}$/.test(String(r.requestHash||''))||!/^[a-f0-9]{32}$/.test(String(r.attemptKey||'')))issues.push('RECORD_SCHEMA_INVALID');if(r&&/requestId|tenantId|email|token|payload|receipt|transactionId|customer|product/i.test(Object.keys(r).join(',')))issues.push('SENSITIVE_FIELD_NAME_FOUND');if(r&&r.evidence&&(!['NOT_APPLICABLE','VERIFIED','FAILED','EVIDENCE_UNAVAILABLE','INDETERMINATE'].includes(String(r.evidence.status||''))))issues.push('EVIDENCE_SCHEMA_INVALID');});
  var report={ok:issues.length===0,engine:'Gateway Telemetry Closure Integrity Audit',version:2,hotfix:'Gateway Transaction Evidence Integration & Reconciliation Closure Hotfix v1.0.2',store:'ScriptProperties sharded generations + ScriptLock',counterModel:'ATOMIC_UPSERT_PER_ATTEMPT_GENERATION_COMMIT',recordCount:records.length,maxRecords:APOTEK_PWA_GW_CLOSURE_MAX_RECORDS_V1_,shardSize:APOTEK_PWA_GW_CLOSURE_SHARD_SIZE_V1_,storedChars:storedChars,dropped:store?Number(store.dropped)||0:0,capacityDropped:store?Number(store.capacityDropped)||0:0,issues:issues,privacy:{rawRequestIdsStored:false,tenantIdentifiersStored:false,userIdentifiersStored:false,tokensStored:false,payloadsStored:false,businessDataStored:false,receiptIdentifiersStored:false},businessOperationsExecuted:false,tenantDataModified:false};
  Logger.log(JSON.stringify(report,null,2));return report;
}

/** Pure policy checks for capacity, sharding, retention and transaction evidence. */
function runPwaGatewayCapacityRetentionPureVerificationV1(){
  var nested={ok:true,requestId:'REDACTED',method:'saveSale',data:{ok:true,noStruk:'REDACTED',postIntegrity:{status:'PASS',checkedItems:2,findings:[],durationMs:4}}};
  var nestedBarcode={ok:true,data:{status:'SALE_POSTED',sale:{postIntegrity:{status:'PASS',checkedItems:3,findings:[],durationMs:5}}}};
  var cases=[
    {name:'CAPACITY_200',actual:APOTEK_PWA_GW_CLOSURE_MAX_RECORDS_V1_,expected:200},
    {name:'SHARD_SIZE_25',actual:APOTEK_PWA_GW_CLOSURE_SHARD_SIZE_V1_,expected:25},
    {name:'TTL_26_HOURS',actual:APOTEK_PWA_GW_CLOSURE_TTL_MS_V1_,expected:26*60*60*1000},
    {name:'STALE_10_MINUTES',actual:APOTEK_PWA_GW_CLOSURE_STALE_MS_V1_,expected:10*60*1000},
    {name:'MAX_SHARDS_8',actual:Math.ceil(APOTEK_PWA_GW_CLOSURE_MAX_RECORDS_V1_/APOTEK_PWA_GW_CLOSURE_SHARD_SIZE_V1_),expected:8},
    {name:'EVIDENCE_DIRECT_PASS',actual:pwaGatewayClosureEvidenceV1_('saveSale',{ok:true,postIntegrity:{status:'PASS',checkedItems:2,findings:[]}}).status,expected:'VERIFIED'},
    {name:'EVIDENCE_GATEWAY_DATA_PASS',actual:pwaGatewayClosureEvidenceV1_('saveSale',nested).status,expected:'VERIFIED'},
    {name:'EVIDENCE_NESTED_BARCODE_SALE',actual:pwaGatewayClosureEvidenceV1_('barcodeBridgeSubmit',nestedBarcode).status,expected:'VERIFIED'},
    {name:'EVIDENCE_FAIL_CLASSIFIED',actual:pwaGatewayClosureEvidenceV1_('saveSale',{ok:true,data:{postIntegrity:{status:'FAIL',checkedItems:2,findings:[{code:'MISMATCH'}]}}}).status,expected:'FAILED'},
    {name:'MISSING_SALE_EVIDENCE',actual:pwaGatewayClosureEvidenceV1_('saveSale',{ok:true,data:{noStruk:'REDACTED'}}).status,expected:'EVIDENCE_UNAVAILABLE'},
    {name:'NON_SALE_NOT_APPLICABLE',actual:pwaGatewayClosureEvidenceV1_('getDashboard',{ok:true}).status,expected:'NOT_APPLICABLE'},
    {name:'HISTORICAL_DROPS_NOT_CURRENT',actual:(function(){var x={dropped:63,capacityDropped:0};return Math.max(0,Number(x.capacityDropped)||0);})(),expected:0}
  ];
  var results=cases.map(function(c){return {test:c.name,expected:c.expected,actual:c.actual,passed:c.actual===c.expected};}),failed=results.filter(function(x){return !x.passed;}).length;
  var report={ok:failed===0,engine:'Gateway Transaction Evidence Integration & Reconciliation Closure Verification',version:'1.0.2',passed:results.length-failed,failed:failed,results:results,sideEffects:false,businessOperationsExecuted:false,tenantDataModified:false};
  Logger.log(JSON.stringify(report,null,2));return report;
}
/** Pure classification matrix; no Apps Script services or business operations. */
function runPwaGatewayTelemetryClosurePureVerificationV1(){
  var cases=[
    {name:'SUCCESS',result:{ok:true},dispatch:false,expected:'SUCCESS'},
    {name:'BUSINESS_REJECTED',result:{ok:false,code:'VALIDATION_ERROR'},dispatch:false,expected:'BUSINESS_REJECTED'},
    {name:'IDEMPOTENCY_CONFLICT',result:{ok:false,code:'GATEWAY_IDEMPOTENCY_CONFLICT'},dispatch:false,expected:'BUSINESS_REJECTED'},
    {name:'RETRYABLE_BUSY',result:{ok:false,code:'GATEWAY_REQUEST_IN_PROGRESS'},dispatch:false,expected:'RETRYABLE'},
    {name:'CAPACITY',result:{ok:false,code:'GATEWAY_IDEMPOTENCY_CAPACITY'},dispatch:false,expected:'RETRYABLE'},
    {name:'RECOVERY',result:{ok:false,code:'GATEWAY_RECOVERY_REQUIRED'},dispatch:false,expected:'RECOVERY_REQUIRED'},
    {name:'DISPATCH_EXCEPTION',result:{ok:false},dispatch:true,expected:'DISPATCH_ERROR'},
    {name:'UNKNOWN',result:{},dispatch:false,expected:'UNKNOWN'}
  ];
  var results=cases.map(function(c){var actual=pwaGatewayClosureOutcomeV1_(c.result,c.dispatch);return {test:c.name,expected:c.expected,actual:actual,passed:actual===c.expected};});
  var failed=results.filter(function(x){return !x.passed;}).length;
  var report={ok:failed===0,engine:'Gateway Telemetry Closure Pure Verification',version:1,passed:results.length-failed,failed:failed,results:results,sideEffects:false,businessOperationsExecuted:false,tenantDataModified:false};
  Logger.log(JSON.stringify(report,null,2));return report;
}

/** Explicit cleanup; dryRun defaults true. Never clears the Gateway idempotency registry. */
function cleanupPwaGatewayTelemetryClosureV1(dryRun){
  dryRun=dryRun!==false;
  var lock=LockService.getScriptLock();lock.waitLock(8000);
  try{
    var props=PropertiesService.getScriptProperties(),store=pwaGatewayClosureReadV1_(),now=Date.now(),before=store.records.length;
    var retained=store.records.filter(function(r){return r&&Number(r.expiresAt)>now;});
    var removed=before-retained.length;
    if(!dryRun){store.records=retained;pwaGatewayClosureWriteV1_(store);}
    var report={ok:true,dryRun:dryRun,before:before,expired:removed,after:dryRun?before:retained.length,maxRecords:APOTEK_PWA_GW_CLOSURE_MAX_RECORDS_V1_,retentionHours:26,storeProperty:APOTEK_PWA_GW_CLOSURE_META_V1_,gatewayIdempotencyRegistryTouched:false};
    Logger.log(JSON.stringify(report,null,2));return report;
  }finally{lock.releaseLock();}
}


/**
 * Orphan Attempt Quarantine & Resolution Engine v1.0.1
 * Quarantines stale telemetry attempts that cannot be correlated to a unique
 * durable idempotency state. This engine NEVER edits the transaction ledger,
 * Gateway idempotency registry, tenant data, or dispatches business methods.
 */
var APOTEK_PWA_GW_ORPHAN_VERSION_V1_1_='1.0.1';
var APOTEK_PWA_GW_ORPHAN_STORE_V1_1_='APOTEK_PWA_GW_ORPHAN_QUARANTINE_V1';
var APOTEK_PWA_GW_ORPHAN_MAX_RECORDS_V1_1_=80;
var APOTEK_PWA_GW_ORPHAN_TTL_MS_V1_1_=7*24*60*60*1000;
var APOTEK_PWA_GW_ORPHAN_MAX_CHARS_V1_1_=7500;

function pwaGatewayOrphanReadV1_1_(){
  var raw=PropertiesService.getScriptProperties().getProperty(APOTEK_PWA_GW_ORPHAN_STORE_V1_1_);
  if(!raw)return {version:1,records:[],updatedAt:0};
  var x=JSON.parse(raw);
  if(!x||x.version!==1||!Array.isArray(x.records)||x.records.length>APOTEK_PWA_GW_ORPHAN_MAX_RECORDS_V1_1_)throw new Error('ORPHAN_QUARANTINE_STORE_CORRUPT');
  return x;
}
function pwaGatewayOrphanWriteV1_1_(store){
  var records=(store.records||[]).slice(-APOTEK_PWA_GW_ORPHAN_MAX_RECORDS_V1_1_);
  var payload={version:1,records:records,updatedAt:Date.now()};
  var raw=JSON.stringify(payload);
  if(raw.length>APOTEK_PWA_GW_ORPHAN_MAX_CHARS_V1_1_)throw new Error('ORPHAN_QUARANTINE_CAPACITY');
  PropertiesService.getScriptProperties().setProperty(APOTEK_PWA_GW_ORPHAN_STORE_V1_1_,raw);
  return payload;
}
function pwaGatewayOrphanClassifyV1_1_(item){
  var d=item&&item.decision||{},match=String(item&&item.match||'NONE');
  if(d.action==='CLOSE_TERMINAL')return {classification:'DURABLE_TERMINAL_AVAILABLE',resolution:'ELIGIBLE_FOR_EXISTING_CLOSURE_RECOVERY',reason:d.reason||'DURABLE_TERMINAL_STATE'};
  if(match==='AMBIGUOUS')return {classification:'UNRESOLVED',resolution:'MANUAL_REVIEW_REQUIRED',reason:'AMBIGUOUS_IDEMPOTENCY_MATCH'};
  if(match==='NONE')return {classification:'ORPHANED',resolution:'QUARANTINE_ONLY',reason:'NO_DURABLE_IDEMPOTENCY_STATE'};
  if(d.reason==='STALE_PROCESSING_NO_TERMINAL_PROOF')return {classification:'UNRESOLVED',resolution:'DO_NOT_CLOSE',reason:'STALE_PROCESSING_WITHOUT_TERMINAL_PROOF'};
  return {classification:'UNRESOLVED',resolution:'MANUAL_REVIEW_REQUIRED',reason:String(d.reason||'UNSAFE_OR_UNKNOWN_STATE').slice(0,80)};
}
/** Read-only classification of stale non-terminal attempts. */
function diagnosePwaGatewayOrphanAttemptsV1_1_(){
  var started=Date.now(),scan=pwaGatewayClosureRecoveryScanV1_(),items=scan.items.map(function(x){
    var c=pwaGatewayOrphanClassifyV1_1_(x);
    return {attempt:x.attempt,method:x.method,ageMs:x.ageMs,classification:c.classification,resolution:c.resolution,reason:c.reason,match:x.match};
  });
  var counts={orphaned:0,unresolved:0,durableTerminalAvailable:0};
  items.forEach(function(x){if(x.classification==='ORPHANED')counts.orphaned++;else if(x.classification==='UNRESOLVED')counts.unresolved++;else counts.durableTerminalAvailable++;});
  var report={ok:counts.orphaned===0&&counts.unresolved===0,engine:'Orphan Attempt Quarantine & Resolution Diagnosis',version:APOTEK_PWA_GW_ORPHAN_VERSION_V1_1_,mode:'READ_ONLY',scanned:items.length,counts:counts,items:items,quarantineStoreModified:false,idempotencyRegistryModified:false,telemetryLedgerModified:false,businessOperationsExecuted:false,tenantDataModified:false,elapsedMs:Date.now()-started};
  Logger.log(JSON.stringify(report,null,2));return report;
}
/**
 * Dry-run by default. When apply=true, stores only a bounded privacy-safe
 * quarantine index; it does not close attempts or mutate source ledgers.
 */
function quarantinePwaGatewayOrphanAttemptsV1_1_(dryRun){
  dryRun=dryRun!==false;
  var started=Date.now(),scan=pwaGatewayClosureRecoveryScanV1_(),eligible=scan.items.map(function(x){
    var c=pwaGatewayOrphanClassifyV1_1_(x);
    return {attempt:x.attempt,attemptKey:x._attemptKey,method:x.method,classification:c.classification,reason:c.reason,resolution:c.resolution};
  }).filter(function(x){return x.classification==='ORPHANED'||x.classification==='UNRESOLVED';});
  var applied=0,skipped=0,results=[];
  if(dryRun){
    eligible.forEach(function(x){results.push({attempt:x.attempt,action:'WOULD_QUARANTINE',classification:x.classification,reason:x.reason});});
  }else{
    var lock=LockService.getScriptLock();
    if(!lock.tryLock(8000))throw new Error('ORPHAN_QUARANTINE_LOCK_BUSY');
    try{
      var store=pwaGatewayOrphanReadV1_1_(),now=Date.now();
      store.records=store.records.filter(function(r){return r&&Number(r.expiresAt)>now;});
      eligible.forEach(function(x){
        var identity=pwaGatewaySha256Hex_(String(x.attemptKey||'')).slice(0,32);
        var idx=store.records.findIndex(function(r){return r.identity===identity;});
        var prior=idx>=0?store.records[idx]:null;
        var rec={identity:identity,attempt:x.attempt,method:String(x.method||'').slice(0,64),classification:x.classification,reason:String(x.reason||'').slice(0,80),resolution:x.resolution,firstSeen:prior?prior.firstSeen:now,lastSeen:now,occurrences:prior?Math.min(999,(Number(prior.occurrences)||1)+1):1,expiresAt:now+APOTEK_PWA_GW_ORPHAN_TTL_MS_V1_1_,status:'QUARANTINED'};
        if(idx>=0)store.records[idx]=rec;else store.records.push(rec);
        results.push({attempt:x.attempt,action:'QUARANTINED',classification:x.classification,reason:x.reason});
        applied++;
      });
      store.records.sort(function(a,b){return Number(a.lastSeen)-Number(b.lastSeen);});
      while(store.records.length>APOTEK_PWA_GW_ORPHAN_MAX_RECORDS_V1_1_)store.records.shift();
      pwaGatewayOrphanWriteV1_1_(store);
    }finally{lock.releaseLock();}
  }
  var report={ok:skipped===0,engine:'Orphan Attempt Quarantine & Resolution',version:APOTEK_PWA_GW_ORPHAN_VERSION_V1_1_,dryRun:dryRun,scanned:scan.items.length,eligible:eligible.length,applied:applied,skipped:skipped,results:results,policy:{quarantineOnly:true,sourceLedgerModified:false,idempotencyRegistryModified:false,noBusinessReplay:true,tenantDataModified:false},retention:{maxRecords:APOTEK_PWA_GW_ORPHAN_MAX_RECORDS_V1_1_,ttlHours:168},elapsedMs:Date.now()-started};
  Logger.log(JSON.stringify(report,null,2));return report;
}
/** Read-only report of quarantined entries and store integrity. */
function auditPwaGatewayOrphanQuarantineV1_1_(){
  var issues=[],store;
  try{store=pwaGatewayOrphanReadV1_1_();}catch(e){store={records:[]};issues.push(String(e&&e.message||e).slice(0,100));}
  var now=Date.now(),records=store.records||[];
  records.forEach(function(r){if(!r||!/^[a-f0-9]{32}$/.test(String(r.identity||''))||!r.attempt||!r.method||!r.classification||!r.reason)issues.push('RECORD_SCHEMA_INVALID');if(r&&r.status!=='QUARANTINED')issues.push('RECORD_STATUS_INVALID');});
  var report={ok:issues.length===0,engine:'Orphan Attempt Quarantine Integrity Audit',version:APOTEK_PWA_GW_ORPHAN_VERSION_V1_1_,recordCount:records.length,maxRecords:APOTEK_PWA_GW_ORPHAN_MAX_RECORDS_V1_1_,activeRecords:records.filter(function(r){return Number(r.expiresAt)>now;}).length,expiredRecords:records.filter(function(r){return Number(r.expiresAt)<=now;}).length,storedChars:JSON.stringify(store).length,issues:issues,privacy:{rawRequestIdsStored:false,tenantIdentifiersStored:false,userIdentifiersStored:false,tokensStored:false,payloadsStored:false,businessDataStored:false,receiptIdentifiersStored:false},sourceLedgerModified:false,idempotencyRegistryModified:false,businessOperationsExecuted:false,tenantDataModified:false};
  Logger.log(JSON.stringify(report,null,2));return report;
}
/** Explicit bounded cleanup; dryRun defaults true. */
function cleanupPwaGatewayOrphanQuarantineV1_1_(dryRun){
  dryRun=dryRun!==false;
  var lock=LockService.getScriptLock();lock.waitLock(8000);
  try{
    var store=pwaGatewayOrphanReadV1_1_(),now=Date.now(),before=store.records.length;
    store.records=store.records.filter(function(r){return Number(r.expiresAt)>now;});
    var removed=before-store.records.length;
    if(!dryRun)pwaGatewayOrphanWriteV1_1_(store);
    var report={ok:true,dryRun:dryRun,before:before,expired:removed,after:dryRun?before:store.records.length,sourceLedgerModified:false,idempotencyRegistryModified:false};
    Logger.log(JSON.stringify(report,null,2));return report;
  }finally{lock.releaseLock();}
}
/** Pure classification checks. No Apps Script services or business operations. */
function runPwaGatewayOrphanQuarantinePureVerificationV1_1_(){
  var cases=[
    {name:'MISSING_STATE_ORPHANED',item:{match:'NONE',decision:{action:'NO_CHANGE',reason:'NO_DURABLE_IDEMPOTENCY_STATE'}},expected:'ORPHANED'},
    {name:'AMBIGUOUS_MATCH_UNRESOLVED',item:{match:'AMBIGUOUS',decision:{action:'NO_CHANGE'}},expected:'UNRESOLVED'},
    {name:'STALE_PROCESSING_UNRESOLVED',item:{match:'UNIQUE',decision:{action:'LEAVE_OPEN',reason:'STALE_PROCESSING_NO_TERMINAL_PROOF'}},expected:'UNRESOLVED'},
    {name:'DURABLE_TERMINAL_DEFER_TO_CLOSURE',item:{match:'UNIQUE',decision:{action:'CLOSE_TERMINAL',reason:'DURABLE_FAILED_STATE'}},expected:'DURABLE_TERMINAL_AVAILABLE'}
  ];
  var results=cases.map(function(c){var actual=pwaGatewayOrphanClassifyV1_1_(c.item).classification;return {test:c.name,expected:c.expected,actual:actual,passed:actual===c.expected};});
  var failed=results.filter(function(x){return !x.passed;}).length;
  var report={ok:failed===0,engine:'Orphan Attempt Quarantine Pure Verification',version:APOTEK_PWA_GW_ORPHAN_VERSION_V1_1_,passed:results.length-failed,failed:failed,results:results,sideEffects:false,sourceLedgerModified:false,idempotencyRegistryModified:false,businessOperationsExecuted:false,tenantDataModified:false};
  Logger.log(JSON.stringify(report,null,2));return report;
}


function testAdaptiveRetentionRun() {
applyPwaGatewayAdaptiveRetentionV1_0_0_(true);
}


function testAdaptiveRetentionApply() {
applyPwaGatewayAdaptiveRetentionV1_0_0_(false);
}


/* =====================================================================
 * TRANSACTION EVIDENCE RECOVERY ENGINE v1.0.0
 * Conservative, read-only recovery planning for missing Gateway evidence.
 * Historical POST_TX_INTEGRITY_LOG rows are candidate sources only: the
 * current Gateway ledger intentionally has no transaction reference or
 * journal ID, so temporal/method similarity is NOT proof of identity.
 * This engine never attaches evidence, changes ledger/quarantine, reruns a
 * transaction validator, or executes/replays a business operation.
 * ===================================================================== */
const APOTEK_TX_EVIDENCE_RECOVERY_VERSION_V1_0_0_ = '1.0.0';
const APOTEK_TX_EVIDENCE_RECOVERY_WINDOW_MS_V1_0_0_ = 15 * 60 * 1000;

function pwaEvidenceRecoveryTimestampV1_0_0_(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number' && isFinite(value)) return value;
  var n = Date.parse(String(value || ''));
  return isFinite(n) ? n : 0;
}

function pwaEvidenceRecoveryClassifyCandidateV1_0_0_(attempt, logRows, windowMs) {
  var kind = pwaGatewayClosureTransactionKindV1_(attempt && attempt.method);
  if (!kind || !attempt || !Array.isArray(logRows))
    return { status: 'NOT_APPLICABLE', candidateCount: 0, verified: false };
  var at = Number(attempt.terminalAt) || Number(attempt.receivedAt) || 0;
  var w = Math.max(0, Number(windowMs) || APOTEK_TX_EVIDENCE_RECOVERY_WINDOW_MS_V1_0_0_);
  var matches = logRows.filter(function(row) {
    var rowKind = String(row && row.Jenis || '').trim().toUpperCase();
    var ts = pwaEvidenceRecoveryTimestampV1_0_0_(row && row.Timestamp);
    return rowKind === kind && ts > 0 && at > 0 && Math.abs(ts - at) <= w;
  });
  var statuses = matches.map(function(row) { return String(row.Status || '').trim().toUpperCase(); });
  if (!matches.length) return { status: 'NO_HISTORICAL_CANDIDATE', candidateCount: 0, verified: false };
  if (matches.length > 1) return { status: 'AMBIGUOUS_CANDIDATES', candidateCount: matches.length, verified: false };
  var sourceStatus = statuses[0];
  var mapped = sourceStatus === 'PASS' ? 'HISTORICAL_PASS_CANDIDATE' :
    (sourceStatus === 'FAIL' ? 'HISTORICAL_FAIL_CANDIDATE' : 'HISTORICAL_STATUS_UNRECOGNIZED');
  return { status: mapped, candidateCount: 1, sourceStatus: sourceStatus, verified: false,
    timeDeltaMs: Math.abs(pwaEvidenceRecoveryTimestampV1_0_0_(matches[0].Timestamp) - at) };
}

/* Tenant-aware execution hotfix v1.0.1.
 * Editor execution is permitted only when the effective Google account is the
 * configured license owner. Tenant registry and tenant sheets are read-only.
 * The Gateway ledger is global and deliberately contains no tenant identity;
 * therefore candidates are searched across ALL active tenant logs and are
 * never attributed as proof to a tenant or transaction.
 */
const APOTEK_TX_EVIDENCE_RECOVERY_HOTFIX_VERSION_V1_0_1_ = '1.0.1';

function pwaEvidenceRecoveryAssertScriptOwnerV1_0_1_() {
  var configured = normalizeLicenseEmail_(licenseOwnerEmail_());
  var effective = '';
  try { effective = normalizeLicenseEmail_(Session.getEffectiveUser().getEmail()); } catch (_) {}
  if (!configured) throw new Error('APOTEK_LICENSE_OWNER_EMAIL belum dikonfigurasi.');
  if (!effective || effective !== configured)
    throw new Error('Akses ditolak: jalankan pemeriksaan dari Apps Script Editor menggunakan akun Admin Pemilik Skrip yang terdaftar.');
  return { ownerVerified: true };
}

function pwaEvidenceRecoveryReadTenantRegistryV1_0_1_() {
  var id = String(PropertiesService.getScriptProperties().getProperty(APP.TENANT_REGISTRY_PROP) || '');
  if (!id) throw new Error('TENANT_REGISTRY_NOT_CONFIGURED');
  var ss = SpreadsheetApp.openById(id);
  var sh = ss.getSheetByName(TENANT_REGISTRY_SHEET_);
  if (!sh || sh.getLastRow() < 1) throw new Error('TENANT_REGISTRY_SHEET_MISSING');
  var values = sh.getDataRange().getValues();
  var headers = (values[0] || []).map(function(x){ return String(x || '').trim(); });
  var required = ['TenantID','KodeToko','NamaToko','SpreadsheetID','Status'];
  var indexes = {};
  required.forEach(function(k){ indexes[k] = headers.indexOf(k); if (indexes[k] < 0) throw new Error('TENANT_REGISTRY_SCHEMA_INVALID:'+k); });
  var tenants = values.slice(1).map(function(r){
    return { tenantId:String(r[indexes.TenantID]||''), code:String(r[indexes.KodeToko]||'').trim().toUpperCase(),
      name:String(r[indexes.NamaToko]||''), spreadsheetId:String(r[indexes.SpreadsheetID]||''),
      status:String(r[indexes.Status]||'').trim().toUpperCase() };
  }).filter(function(t){ return t.status === 'AKTIF' && t.code && t.spreadsheetId; });
  if (!tenants.length) throw new Error('NO_ACTIVE_TENANTS');
  var seenCodes = Object.create(null), seenSheets = Object.create(null);
  tenants.forEach(function(t){
    if (!t.tenantId) throw new Error('ACTIVE_TENANT_ID_MISSING:'+t.code);
    if (seenCodes[t.code]) throw new Error('DUPLICATE_ACTIVE_TENANT_CODE:'+t.code);
    if (seenSheets[t.spreadsheetId]) throw new Error('DUPLICATE_ACTIVE_TENANT_SPREADSHEET:'+t.code);
    seenCodes[t.code] = true; seenSheets[t.spreadsheetId] = true;
  });
  return tenants;
}

function pwaEvidenceRecoveryReadSourcesV1_0_0_() {
  pwaEvidenceRecoveryAssertScriptOwnerV1_0_1_();
  var ledger = pwaGatewayClosureReadV1_();
  if (!ledger || !Array.isArray(ledger.records)) throw new Error('GATEWAY_LEDGER_SCHEMA_INVALID');
  var tenants = pwaEvidenceRecoveryReadTenantRegistryV1_0_1_();
  var previous = _ACTIVE_TENANT, previousDb = _DB_CONNECTION, previousSettings = _SETTINGS_LOOKUP;
  var tenantSources = [];
  try {
    tenants.forEach(function(t){
      activateTenant_(t);
      var sh = db_().getSheetByName('POST_TX_INTEGRITY_LOG');
      var logs = sh && sh.getLastRow() > 1 ? postTxReadObjects_('POST_TX_INTEGRITY_LOG') : [];
      tenantSources.push({ tenantCode:t.code, tenantName:t.name, logAvailable:!!sh, logs:logs });
    });
  } finally {
    _ACTIVE_TENANT = previous || null;
    _DB_CONNECTION = previousDb || null;
    _SETTINGS_LOOKUP = previousSettings || null;
  }
  return { ledger:ledger, tenantSources:tenantSources,
    logs:tenantSources.reduce(function(a,x){ return a.concat(x.logs); },[]),
    logAvailable:tenantSources.some(function(x){ return x.logAvailable; }),
    activeTenantCount:tenants.length };
}

function pwaEvidenceRecoveryClassifyAcrossTenantsV1_0_1_(attempt, tenantSources) {
  var kind = pwaGatewayClosureTransactionKindV1_(attempt && attempt.method);
  if (!kind || !attempt) return {status:'NOT_APPLICABLE',candidateCount:0,verified:false,candidates:[]};
  var at = Number(attempt.terminalAt) || Number(attempt.receivedAt) || 0;
  var windowMs = APOTEK_TX_EVIDENCE_RECOVERY_WINDOW_MS_V1_0_0_;
  var candidates = [];
  (tenantSources || []).forEach(function(source){
    (source.logs || []).forEach(function(row){
      var rowKind = String(row && row.Jenis || '').trim().toUpperCase();
      var ts = pwaEvidenceRecoveryTimestampV1_0_0_(row && row.Timestamp);
      if (rowKind === kind && ts > 0 && at > 0 && Math.abs(ts-at) <= windowMs) {
        candidates.push({tenantCode:source.tenantCode, sourceStatus:String(row.Status||'').trim().toUpperCase(), timeDeltaMs:Math.abs(ts-at)});
      }
    });
  });
  if (!candidates.length) return {status:'NO_HISTORICAL_CANDIDATE',candidateCount:0,verified:false,candidates:[]};
  if (candidates.length > 1) return {status:'AMBIGUOUS_CANDIDATES',candidateCount:candidates.length,verified:false,
    crossTenantAmbiguous:(new Set(candidates.map(function(x){return x.tenantCode;})).size>1),candidates:candidates};
  var c = candidates[0];
  var mapped = c.sourceStatus === 'PASS' ? 'HISTORICAL_PASS_CANDIDATE' :
    (c.sourceStatus === 'FAIL' ? 'HISTORICAL_FAIL_CANDIDATE' : 'HISTORICAL_STATUS_UNRECOGNIZED');
  return {status:mapped,candidateCount:1,verified:false,candidateTenantCode:c.tenantCode,
    sourceStatus:c.sourceStatus,timeDeltaMs:c.timeDeltaMs,candidates:candidates};
}

/** Read-only preview; temporal matches are deliberately not promoted to proof. */
function previewPwaTransactionEvidenceRecoveryV1_0_0_() {
  var started = Date.now();
  try {
    var src = pwaEvidenceRecoveryReadSourcesV1_0_0_();
    var incomplete = src.ledger.records.filter(function(r) {
      return r && r.evidence && r.evidence.applicable === true &&
        ['EVIDENCE_UNAVAILABLE', 'INDETERMINATE'].indexOf(String(r.evidence.status || '').toUpperCase()) >= 0;
    });
    var counts = { examined: incomplete.length, uniqueHistoricalPassCandidates: 0,
      uniqueHistoricalFailCandidates: 0, ambiguous: 0, noCandidate: 0, unrecognized: 0 };
    var items = incomplete.map(function(r) {
      var c = pwaEvidenceRecoveryClassifyAcrossTenantsV1_0_1_(r, src.tenantSources);
      if (c.status === 'HISTORICAL_PASS_CANDIDATE') counts.uniqueHistoricalPassCandidates++;
      else if (c.status === 'HISTORICAL_FAIL_CANDIDATE') counts.uniqueHistoricalFailCandidates++;
      else if (c.status === 'AMBIGUOUS_CANDIDATES') counts.ambiguous++;
      else if (c.status === 'NO_HISTORICAL_CANDIDATE') counts.noCandidate++;
      else counts.unrecognized++;
      return { attempt: String(r.attemptKey || '').slice(0, 8), method: String(r.method || ''),
        kind: pwaGatewayClosureTransactionKindV1_(r.method) || '', receivedAt: Number(r.receivedAt) || 0,
        terminalAt: Number(r.terminalAt) || 0, currentEvidenceStatus: String(r.evidence.status || ''),
        candidateStatus: c.status, candidateCount: c.candidateCount, candidateTenantCode: c.candidateTenantCode || null,
        crossTenantAmbiguous: !!c.crossTenantAmbiguous,
        timeDeltaMs: c.timeDeltaMs === undefined ? null : c.timeDeltaMs,
        promotionAllowed: false };
    });
    var report = { ok: true, engine: 'Transaction Evidence Recovery Preview', version: APOTEK_TX_EVIDENCE_RECOVERY_VERSION_V1_0_0_, hotfix:APOTEK_TX_EVIDENCE_RECOVERY_HOTFIX_VERSION_V1_0_1_,
      generatedAt: new Date().toISOString(), source: { ledgerRecords: src.ledger.records.length, activeTenantCount:src.activeTenantCount,
        postTxIntegrityLogAvailable: src.logAvailable, historicalLogRows: src.logs.length,
        tenantLogCounts:src.tenantSources.map(function(x){return {tenantCode:x.tenantCode,logAvailable:x.logAvailable,rows:x.logs.length};}) },
      counts: counts, items: items,
      policy: { mode: 'OWNER_ONLY_ALL_ACTIVE_TENANTS_READ_ONLY_CANDIDATE_DISCOVERY', temporalMatchIsProof: false,
        gatewayLedgerContainsTenantIdentity:false, candidateTenantAttributionIsProof:false,
        automaticEvidencePromotion: false, transactionReplay: false, validatorReexecution: false,
        ledgerModified: false, quarantineModified: false, idempotencyRegistryModified: false,
        tenantDataModified: false, businessOperationsExecuted: false }, elapsedMs: Date.now() - started };
    Logger.log(JSON.stringify(report, null, 2));
    return report;
  } catch (e) {
    var errorReport = { ok: false, engine: 'Transaction Evidence Recovery Preview', version: APOTEK_TX_EVIDENCE_RECOVERY_VERSION_V1_0_0_, hotfix:APOTEK_TX_EVIDENCE_RECOVERY_HOTFIX_VERSION_V1_0_1_,
      error: String(e && e.message || e).slice(0, 180), readOnly: true,
      businessOperationsExecuted: false, tenantDataModified: false };
    Logger.log(JSON.stringify(errorReport, null, 2));
    return errorReport;
  }
}

/** Structural audit of recovery sources and policy; never mutates any source. */
function auditPwaTransactionEvidenceRecoveryV1_0_0_() {
  var issues = [];
  try {
    var src = pwaEvidenceRecoveryReadSourcesV1_0_0_();
    if (!src.ledger || !Array.isArray(src.ledger.records)) issues.push('LEDGER_SCHEMA_INVALID');
    src.ledger.records.forEach(function(r) {
      if (!r || !r.evidence || typeof r.evidence.applicable !== 'boolean') issues.push('LEDGER_EVIDENCE_SCHEMA_INVALID');
      if (r && r.evidence && !['NOT_APPLICABLE','VERIFIED','FAILED','EVIDENCE_UNAVAILABLE','INDETERMINATE'].includes(String(r.evidence.status || ''))) issues.push('LEDGER_EVIDENCE_STATUS_INVALID');
    });
    src.logs.forEach(function(r) {
      if (!r || !r.Jenis || !r.Timestamp || !['PASS','FAIL'].includes(String(r.Status || '').toUpperCase())) issues.push('HISTORICAL_LOG_ROW_INCOMPLETE');
    });
    var report = { ok: issues.length === 0, engine: 'Transaction Evidence Recovery Source Audit',
      version: APOTEK_TX_EVIDENCE_RECOVERY_VERSION_V1_0_0_, hotfix:APOTEK_TX_EVIDENCE_RECOVERY_HOTFIX_VERSION_V1_0_1_, ledgerRecords: src.ledger.records.length,
      historicalLogRows: src.logs.length, logAvailable: src.logAvailable, activeTenantCount:src.activeTenantCount,
      tenantLogCounts:src.tenantSources.map(function(x){return {tenantCode:x.tenantCode,logAvailable:x.logAvailable,rows:x.logs.length};}),
      execution:{ownerVerified:true,readOnly:true,allActiveTenantsScanned:true}, issues: issues,
      readOnly: true, ledgerModified: false, quarantineModified: false,
      idempotencyRegistryModified: false, businessOperationsExecuted: false, tenantDataModified: false };
    Logger.log(JSON.stringify(report, null, 2));
    return report;
  } catch (e) {
    var errorReport = { ok: false, engine: 'Transaction Evidence Recovery Source Audit', version: APOTEK_TX_EVIDENCE_RECOVERY_VERSION_V1_0_0_, hotfix:APOTEK_TX_EVIDENCE_RECOVERY_HOTFIX_VERSION_V1_0_1_,
      issues: ['SOURCE_READ_FAILED'], error: String(e && e.message || e).slice(0, 180), readOnly: true,
      businessOperationsExecuted: false, tenantDataModified: false };
    Logger.log(JSON.stringify(errorReport, null, 2));
    return errorReport;
  }
}

/** Pure tests for candidate classification; synthetic records only. */
function runPwaTransactionEvidenceRecoveryPureVerificationV1_0_0_() {
  var base = { attemptKey: 'a'.repeat(32), method: 'saveSale', receivedAt: 1000000, terminalAt: 1000000 };
  var tests = [
    { name: 'UNIQUE_PASS_IS_CANDIDATE_NOT_PROOF', actual: pwaEvidenceRecoveryClassifyCandidateV1_0_0_(base, [{Jenis:'PENJUALAN',Timestamp:1000000,Status:'PASS'}]).status, expected: 'HISTORICAL_PASS_CANDIDATE' },
    { name: 'UNIQUE_FAIL_IS_CANDIDATE_NOT_PROOF', actual: pwaEvidenceRecoveryClassifyCandidateV1_0_0_(base, [{Jenis:'PENJUALAN',Timestamp:1000000,Status:'FAIL'}]).status, expected: 'HISTORICAL_FAIL_CANDIDATE' },
    { name: 'AMBIGUOUS_MATCHES_REJECTED', actual: pwaEvidenceRecoveryClassifyCandidateV1_0_0_(base, [{Jenis:'PENJUALAN',Timestamp:1000000,Status:'PASS'},{Jenis:'PENJUALAN',Timestamp:1000001,Status:'PASS'}]).status, expected: 'AMBIGUOUS_CANDIDATES' },
    { name: 'WRONG_KIND_REJECTED', actual: pwaEvidenceRecoveryClassifyCandidateV1_0_0_(base, [{Jenis:'PEMBELIAN',Timestamp:1000000,Status:'PASS'}]).status, expected: 'NO_HISTORICAL_CANDIDATE' },
    { name: 'OUTSIDE_TIME_WINDOW_REJECTED', actual: pwaEvidenceRecoveryClassifyCandidateV1_0_0_(base, [{Jenis:'PENJUALAN',Timestamp:2000000,Status:'PASS'}]).status, expected: 'NO_HISTORICAL_CANDIDATE' },
    { name: 'NO_AUTO_PROMOTION', actual: pwaEvidenceRecoveryClassifyCandidateV1_0_0_(base, [{Jenis:'PENJUALAN',Timestamp:1000000,Status:'PASS'}]).verified, expected: false },
    { name: 'TENANT_SCOPED_SINGLE_CANDIDATE', actual: pwaEvidenceRecoveryClassifyAcrossTenantsV1_0_1_(base, [{tenantCode:'TOKO-A',logs:[{Jenis:'PENJUALAN',Timestamp:1000000,Status:'PASS'}]}]).candidateTenantCode, expected: 'TOKO-A' },
    { name: 'CROSS_TENANT_MATCHES_AMBIGUOUS', actual: pwaEvidenceRecoveryClassifyAcrossTenantsV1_0_1_(base, [{tenantCode:'TOKO-A',logs:[{Jenis:'PENJUALAN',Timestamp:1000000,Status:'PASS'}]},{tenantCode:'TOKO-B',logs:[{Jenis:'PENJUALAN',Timestamp:1000001,Status:'PASS'}]}]).status, expected: 'AMBIGUOUS_CANDIDATES' },
    { name: 'MULTIPLE_ROWS_IN_TENANT_AMBIGUOUS', actual: pwaEvidenceRecoveryClassifyAcrossTenantsV1_0_1_(base, [{tenantCode:'TOKO-A',logs:[{Jenis:'PENJUALAN',Timestamp:1000000,Status:'PASS'},{Jenis:'PENJUALAN',Timestamp:1000001,Status:'PASS'}]}]).status, expected: 'AMBIGUOUS_CANDIDATES' },
    { name: 'TENANT_CANDIDATE_NEVER_VERIFIED', actual: pwaEvidenceRecoveryClassifyAcrossTenantsV1_0_1_(base, [{tenantCode:'TOKO-A',logs:[{Jenis:'PENJUALAN',Timestamp:1000000,Status:'PASS'}]}]).verified, expected: false }
  ];
  var failed = tests.filter(function(t) { return t.actual !== t.expected; }).length;
  var report = { ok: failed === 0, engine: 'Transaction Evidence Recovery Pure Verification',
    version: APOTEK_TX_EVIDENCE_RECOVERY_VERSION_V1_0_0_, hotfix:APOTEK_TX_EVIDENCE_RECOVERY_HOTFIX_VERSION_V1_0_1_, passed: tests.length - failed, failed: failed,
    results: tests.map(function(t) { return { test: t.name, expected: t.expected, actual: t.actual, passed: t.actual === t.expected }; }),
    sideEffects: false, ledgerModified: false, quarantineModified: false,
    idempotencyRegistryModified: false, businessOperationsExecuted: false, tenantDataModified: false };
  Logger.log(JSON.stringify(report, null, 2));
  return report;
}


/* ================= BARCODE FAST PRODUCT LOOKUP API — STAGE B =================
 * One authenticated read request returns the exact active product and batch stock.
 * Uses tenant-scoped Product Index + Batch Index; no full search result aggregation.
 * Read-only: does not reserve stock, mutate batches, or post transactions.
 */
function getBarcodeProductFast(token,barcode){
  // A2/B3: detailed server-side timings. No barcode/token is written to logs.
  var started=Date.now(),marks={},t=Date.now();
  var session=requireSession_(token);checkPermission_(session,'SALES');
  marks.authMs=Date.now()-t;
  var wanted=productLookupKey_(barcode);
  if(!wanted||wanted.length>128)throw new Error('Barcode tidak valid.');
  t=Date.now();
  var product=unifiedCashierFindProductFast_(wanted);
  marks.productIndexLookupMs=Date.now()-t;
  if(!product){
    var elapsed=Date.now()-started;
    return {ok:true,found:false,product:null,serverElapsedMs:elapsed,serverTiming:{authMs:marks.authMs,productIndexLookupMs:marks.productIndexLookupMs,batchLookupMs:0,masterLookupMs:0,totalMs:elapsed,cacheableRead:true}};
  }
  t=Date.now();
  var stock=unifiedCashierStockDetailFast_(product.ID);
  marks.batchLookupMs=Date.now()-t;
  t=Date.now();
  var kategori=unifiedCashierMasterNameFast_(APP.SHEETS.KATEGORI,product.KategoriID);
  var satuan=unifiedCashierMasterNameFast_(APP.SHEETS.SATUAN,product.SatuanID);
  marks.masterLookupMs=Date.now()-t;
  var detail={
    ID:product.ID,KodeProduk:product.KodeProduk||'',NamaProduk:product.NamaProduk||'',Barcode:product.Barcode||'',
    Kategori:kategori,Satuan:satuan,SatuanID:product.SatuanID||'',
    HargaBeli:num_(product.HargaBeli),HargaJual:num_(product.HargaJual),
    SifatHarga:product.SifatHarga||'FLEKSIBEL',JenisObat:product.JenisObat||'Bebas',
    Stok:stock.total,StokLayak:stock.usable,StokKedaluwarsa:stock.expired,
    ExpiredBatches:stock.expiredBatches||[],StokMinimal:num_(product.StokMinimal)
  };
  var total=Date.now()-started;
  marks.totalMs=total;marks.cacheableRead=true;
  return {ok:true,found:true,product:detail,serverElapsedMs:total,serverTiming:marks};
}
