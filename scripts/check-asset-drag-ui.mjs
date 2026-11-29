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
 const bytes=await readFile('dist/assets/demo-lamp.glb');
 const transfer=await page.evaluateHandle(data=>{
  const transfer=new DataTransfer();
  transfer.items.add(new File([new Uint8Array(data)],'dragged-lamp.glb',{type:'model/gltf-binary'}));
  return transfer;
 },[...bytes]);
 await canvas.dispatchEvent('dragenter',{dataTransfer:transfer});
 await page.locator('#drop-overlay').waitFor({state:'visible'});
 await canvas.dispatchEvent('drop',{dataTransfer:transfer});
 await waitForCount(5);
 assert.ok(await page.evaluate(()=>window.deskverse.getState().objects.some(item=>item.sourceFile==='dragged-lamp.glb')));
 assert.equal(await page.locator('#drop-overlay').isHidden(),true);
 assert.deepEqual(errors,[]);
 await page.locator('[data-asset-id="lenovo-xiaoxin-m1"]').getByRole('button',{name:/添加/}).click();
 await waitForAdded(2);
 console.log('Asset dragging UI passed: 3D viewport, undo, 2D plan, local GLB file drop, and click to add.');
}finally{await browser.close();}
