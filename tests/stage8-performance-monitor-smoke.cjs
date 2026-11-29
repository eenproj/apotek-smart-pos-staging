const fs=require('fs'),vm=require('vm');
let scheduled=0, idleRuns=0, removed=[];
const document={visibilityState:'visible',addEventListener(){},removeEventListener(){}};
const performance={now:(()=>{let n=100;return()=>++n;})(),getEntriesByType(type){return type==='navigation'?[{type:'navigate',domContentLoadedEventEnd:42,loadEventEnd:60,domInteractive:30}]:[];}};
const ctx=vm.createContext({document,performance,Date,URL,Promise,Map,Math,Number,String,Array,Object,console,
 navigator:{deviceMemory:1,hardwareConcurrency:2,connection:{effectiveType:'2g',saveData:false}},
 setTimeout(fn,ms){scheduled++;return scheduled;},clearTimeout(){},
 addEventListener(){},
 requestIdleCallback(fn){fn();return 1;},cancelIdleCallback(){},
 });ctx.window=ctx;
const source=fs.readFileSync('js_performance_monitor.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
vm.runInContext(source,ctx);
const m=ctx.ApotekPerformanceMonitor;
if(!m||m.version!==1)throw Error('monitor API missing');
if(m.profile().tier!=='constrained'||m.profile().monitorIntervalMs!==60000)throw Error('adaptive constrained profile failed');
m.startNavigation('dashboard');m.measureModule('dashboard',12.345,'READY');m.measureAsset('xlsx',80,'READY');m.endNavigation('dashboard','READY');
m.runWhenIdle(()=>idleRuns++,{delay:1});
const snap=m.snapshot();
if(idleRuns!==1)throw Error('idle task did not execute');
if(!snap.metrics.some(x=>x.type==='navigation-end'&&x.status==='READY'))throw Error('navigation metric missing');
if(!snap.metrics.some(x=>x.type==='module-load'&&x.name==='dashboard'))throw Error('module metric missing');
if(!snap.metrics.some(x=>x.type==='asset-load'&&x.name==='xlsx'))throw Error('asset metric missing');
if(!scheduled)throw Error('adaptive sampler not scheduled');
console.log('PASS: performance monitor API, constrained-device profile, navigation/module/asset metrics, idle scheduling, and adaptive sampling');
