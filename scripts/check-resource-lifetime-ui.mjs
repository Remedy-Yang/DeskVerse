import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
 const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{
  const revoke=URL.revokeObjectURL.bind(URL);
  window.revokedCharts=new Set();
  URL.revokeObjectURL=url=>{window.revokedCharts.add(url);revoke(url);};
 });
 await page.route('**/vendor/ocr/tesseract.esm.min.js',route=>route.fulfill({contentType:'application/javascript',body:"export default {OEM:{LSTM_ONLY:1},createWorker:async()=>({recognize:async()=>({data:{text:'产品尺寸 10 × 6 × 18 cm'}}),terminate:async()=>{}})};"}));
 await page.goto(process.env.DESKVERSE_URL||'http://127.0.0.1:8002');
 await page.waitForFunction(()=>window.deskverse?.getState().objects.length===3&&document.getElementById('loading').hidden);
 const [chair,monitor]=await page.evaluate(()=>{
  const objects=window.deskverse.getState().objects;
  return [objects.find(o=>o.sourceFile.endsWith('#chair')).id,objects.find(o=>o.sourceFile==='monitor_demo.glb').id];
 });
 const select=id=>page.evaluate(id=>window.deskverse.select(id),id);
 const containsChair=()=>page.evaluate(id=>window.deskverse.getState().objects.some(o=>o.id===id),chair);
 const chart=page.locator('#size-chart-image');
 const switchTo=id=>page.locator(`[data-workspace="${id}"]`).click();
 await select(chair);
 await page.locator('#size-chart-file').setInputFiles({name:'椅子规格.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aKYQAAAAASUVORK5CYII=','base64')});
 await page.waitForFunction(()=>document.getElementById('loading').hidden&&document.getElementById('size-chart-image').complete);
 const chartUrl=await chart.getAttribute('src');assert.match(chartUrl,/^blob:/);
 await switchTo('b');await switchTo('a');
 await page.evaluate(async()=>{
  const {BufferGeometry}=await import('three'),dispose=BufferGeometry.prototype.dispose;
  window.releasedGeometry=0;
  BufferGeometry.prototype.dispose=function(){window.releasedGeometry++;return dispose.call(this);};
 });
 const removeChair=async()=>{await select(chair);await page.locator('#delete-object').click();assert.equal(await containsChair(),false);};
 const expireHistory=()=>page.evaluate(id=>{
  const api=window.deskverse,object=api.getState().objects.find(o=>o.id===id);
  const [x,y,z]=object.position;
  for(let index=0;index<62;index++)api.setTransform(id,{position:[x+(index%2?1:-1),y,z]});
 },monitor);
 await removeChair();
 await page.locator('#undo').click();assert.equal(await containsChair(),true);await select(chair);assert.equal(await chart.getAttribute('src'),chartUrl);
 await page.locator('#redo').click();assert.equal(await containsChair(),false);
 const releasedBefore=await page.evaluate(()=>window.releasedGeometry);
 await expireHistory();
 assert.equal(await page.evaluate(url=>window.revokedCharts.has(url),chartUrl),false);
 assert.equal(await page.evaluate(()=>window.releasedGeometry),releasedBefore);
 await switchTo('b');assert.equal(await containsChair(),true);await select(chair);assert.equal(await chart.getAttribute('src'),chartUrl);
 await removeChair();await expireHistory();
 assert.equal(await page.evaluate(url=>window.revokedCharts.has(url),chartUrl),true);
 assert.ok(await page.evaluate(()=>window.releasedGeometry)>releasedBefore);
 await switchTo('a');assert.equal(await containsChair(),false);
 assert.deepEqual(errors,[]);
 console.log('Resource lifetime UI passed: undo and A/B retain chair geometry and size chart until both histories expire.');
}finally{await browser.close();}
