const fs=require('fs'),vm=require('vm');
const files=['js_dashboard.html','js_master_data.html','js_users_access.html','js_tenant_license.html','js_procurement.html','js_reports_audit.html','js_profile_settings.html'];
const payloads={};
for(const f of files){const s=fs.readFileSync(f,'utf8');const name=s.match(/data-apotek-feature="([^"]+)"/)[1];payloads[name]=s.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];}
const loadedFeatures=[];let xlsxRequests=0;
const document={
 querySelector(sel){const m=sel.match(/data-apotek-feature="([^"]+)"/);if(m&&payloads[m[1]])return {textContent:payloads[m[1]],dataset:{}};return null;},
 createElement(tag){return {tag,dataset:{},remove(){},setAttribute(){}};},
 head:{appendChild(el){if(el.src){xlsxRequests++;setTimeout(()=>{ctx.XLSX={utils:{},read(){}};el.onload&&el.onload();},0);}else if(el.text){loadedFeatures.push(el.dataset.apotekLoadedFeature);vm.runInContext(el.text,ctx);}}},
 body:{appendChild(el){if(el.text){loadedFeatures.push(el.dataset.apotekLoadedFeature);vm.runInContext(el.text,ctx);}}}
};
const ctx=vm.createContext({document,Promise,Map,Error,console,setTimeout});ctx.window=ctx;
const loader=fs.readFileSync('js_feature_loader.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];vm.runInContext(loader,ctx);
(async()=>{
 await ctx.ApotekFeatureLoader.loadForPage('pembelian');
 const s=ctx.ApotekFeatureLoader.status();
 if(s.modules.master_data!=='READY'||s.modules.procurement!=='READY')throw Error('dependency graph load failed '+JSON.stringify(s));
 if(loadedFeatures.join(',')!=='master_data,procurement')throw Error('dependency order mismatch: '+loadedFeatures.join(','));
 await Promise.all([ctx.ensureApotekAsset_('xlsx'),ctx.ensureApotekAsset_('xlsx')]);
 if(ctx.ApotekFeatureLoader.status().assets.xlsx!=='READY'||xlsxRequests!==1)throw Error('asset deduplication failed: '+JSON.stringify({status:ctx.ApotekFeatureLoader.status(),xlsxRequests}));
 console.log('PASS: dependency order master_data -> procurement; concurrent XLSX requests deduplicated; asset status READY');
})().catch(e=>{console.error(e);process.exit(1)});
