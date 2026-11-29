import assert from 'node:assert/strict';
import {MODEL_ASSETS} from '../dist/model-catalog.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
 const page=await browser.newPage({viewport:{width:1280,height:900}}),requests=[],errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('request',request=>requests.push(new URL(request.url()).pathname));
 await page.route('**/api/generation/**',route=>{assert.equal(route.request().method(),'GET');return route.fulfill({json:route.request().url().endsWith('/config')?{configured:false,csrf:'qa'}:{jobs:[]}});});
 const base=process.env.DESKVERSE_URL||'http://127.0.0.1:8002';
 const ready=count=>page.waitForFunction(count=>window.deskverse?.getState().objects.length===count&&document.getElementById('loading').hidden,count,{timeout:25000});
 async function dragSample(){
  return page.evaluate(()=>{
   const api=window.deskverse,chair=api.getState().objects.find(object=>object.sourceFile.endsWith('#chair'));
   const [x,y,z]=chair.position,times=[];
   for(let index=0;index<24;index++){
    const start=performance.now();api.setTransform(chair.id,{position:[x+(index%2?1:-1),y,z]});times.push(performance.now()-start);
   }
   times.sort((a,b)=>a-b);
   return +times[Math.ceil(times.length*.95)-1].toFixed(2);
  });
 }
 const start=Date.now();await page.goto(base);await ready(3);const coldMs=Date.now()-start;
 const counts=()=>requests.filter(path=>path.endsWith('.glb'));
 const previews=page.locator('[data-asset-id]');
 for(const card of await previews.all()){
  await card.scrollIntoViewIfNeeded();await page.waitForFunction(id=>['ready','error'].includes(document.querySelector(`[data-asset-id="${id}"]`)?.dataset.preview),await card.getAttribute('data-asset-id'),{timeout:15000});
 }
 assert.equal(await page.locator('[data-asset-id][data-preview="ready"]').count(),MODEL_ASSETS.length);
 const previewGLBs=counts().length-2;
 const warmStart=Date.now();await page.reload();await ready(3);const warmMs=Date.now()-warmStart;
 const defaultEditP95Ms=await dragSample();
 requests.length=0;
 const layoutStart=Date.now();await page.locator('#load-official-layout').click();await ready(20);const layoutMs=Date.now()-layoutStart,layoutGLBs=counts();
 const layoutEditP95Ms=await dragSample();
 const result={coldMs,warmMs,previewGLBs,layoutMs,layoutGLBs:layoutGLBs.length,layoutUniqueGLBs:new Set(layoutGLBs).size,defaultEditP95Ms,layoutEditP95Ms};
 console.log(JSON.stringify(result));
 assert.deepEqual(errors,[]);
 if(!process.env.DESKVERSE_PERF_BASELINE){
  assert.equal(previewGLBs,0);
  assert.equal(result.layoutGLBs,result.layoutUniqueGLBs);
 }
}finally{await browser.close();}
