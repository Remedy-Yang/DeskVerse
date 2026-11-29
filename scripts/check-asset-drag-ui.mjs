import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(process.env.DESKVERSE_URL||'http://127.0.0.1:8000');
 const waitForCount=count=>page.waitForFunction(expected=>window.deskverse?.getState().objects.length===expected&&document.getElementById('loading').hidden,count);
 await waitForCount(3);
 const canvas=page.locator('#viewport canvas');
 const search=page.getByRole('searchbox',{name:'搜索模型或型号'});
 await search.fill('小新 M1');
 const preview=page.locator('[data-asset-id="lenovo-xiaoxin-m1"]').getByRole('img');
 await preview.dragTo(canvas);
 const source='/models/05-联想/xiaoxin-m1.glb';
 const waitForAdded=target=>page.waitForFunction(({source,count})=>document.getElementById('loading').hidden&&window.deskverse.getState().objects.filter(item=>item.sourceFile===source).length===count,{source,count:target},{timeout:4000});
 await waitForAdded(1);
 await page.locator('#undo').click();
 await waitForCount(3);

 await preview.dragTo(page.locator('#plan-map'));
 await waitForAdded(1);
 const dragOverAccepted=transfer=>canvas.evaluate((element,dataTransfer)=>{
  return !element.dispatchEvent(new DragEvent('dragover',{dataTransfer,bubbles:true,cancelable:true}));
 },transfer);
 const foreignDrag=await page.evaluateHandle(()=>{
  const transfer=new DataTransfer();
  transfer.setData('application/x-deskverse-asset','小新 M1 轻音鼠标');
  return transfer;
 });
 assert.equal(await dragOverAccepted(foreignDrag),false);
 await canvas.dispatchEvent('drop',{dataTransfer:foreignDrag});
 assert.ok(await page.locator('#loading').isHidden());
 const bytes=await readFile('dist/assets/demo-lamp.glb');
 const transfer=await page.evaluateHandle(data=>{
  const transfer=new DataTransfer();
  transfer.items.add(new File([new Uint8Array(data)],'dragged-lamp.glb',{type:'model/gltf-binary'}));
  return transfer;
 },[...bytes]);
 await canvas.dispatchEvent('dragenter',{dataTransfer:transfer});
 await page.locator('#drop-overlay').waitFor({state:'visible'});
 assert.equal(await dragOverAccepted(transfer),true);
 await canvas.dispatchEvent('drop',{dataTransfer:transfer});
 await waitForCount(5);
 assert.ok(await page.evaluate(()=>window.deskverse.getState().objects.some(item=>item.sourceFile==='dragged-lamp.glb')));
 assert.equal(await page.locator('#drop-overlay').isHidden(),true);
 await page.locator('[data-asset-id="lenovo-xiaoxin-m1"]').getByRole('button',{name:/添加/}).click();
 await waitForAdded(2);
 await page.setViewportSize({width:1024,height:900});
 if(!await page.locator('#assets-dock').isVisible())await page.locator('#toggle-assets').click();
 assert.ok(await page.locator('#plan-map').isHidden());
 const bounds=await canvas.boundingBox();
 await preview.dragTo(canvas,{targetPosition:{x:Math.round(bounds.width*.7),y:Math.round(bounds.height*.55)}});
 await waitForAdded(3);
 assert.deepEqual(errors,[]);
 console.log('Asset dragging UI passed: 3D viewport (wide and narrow), undo, 2D plan, foreign drag rejection, local GLB file drop, and click to add.');
}finally{await browser.close();}
