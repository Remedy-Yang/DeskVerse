import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],lenovoRequests=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('request',request=>{
  const path=decodeURIComponent(new URL(request.url()).pathname);
  if(path.startsWith('/models/05-联想/'))lenovoRequests.push(path);
 });
 await page.route('**/api/generation/**',route=>route.fulfill({json:route.request().url().endsWith('/config')?{configured:false,csrf:'qa'}:{jobs:[]}}));
 await page.goto(process.env.DESKVERSE_URL||'http://127.0.0.1:8002');
 await page.waitForFunction(()=>window.deskverse?.getState().objects.length===3&&document.getElementById('loading').hidden);
 const sponsor=page.locator('#model-library .model-library-group').first();
 assert.equal(await sponsor.getByRole('heading',{level:3}).innerText(),'联想专区');
 assert.doesNotMatch(await page.locator('.asset-collection').innerText(),/赞助|联想合作/);
 const search=page.getByRole('searchbox',{name:'搜索模型或型号'});
 const cards=page.locator('#model-library [data-asset-id]:visible');
 await search.fill('E27-40');
 const types=sponsor.getByRole('group',{name:'联想设备类型'});
 const laptops=types.getByRole('button',{name:/笔记本/}),monitors=types.getByRole('button',{name:/显示器/});
 await laptops.press('Space');
 assert.equal(await cards.count(),0);
 assert.equal(await laptops.evaluate(button=>button===document.activeElement),true);
 assert.equal(await monitors.isVisible(),true);
 await monitors.press('Enter');
 assert.deepEqual(await cards.evaluateAll(items=>items.map(item=>item.dataset.assetId)),['lenovo-thinkvision-e27-40']);
 await search.fill('ThinkVision M14t Gen 2');
 assert.equal(await cards.count(),1);
 assert.equal(await cards.first().getAttribute('data-asset-id'),'lenovo-thinkvision-m14t-gen2');
 await types.getByRole('button',{name:/全部/}).click();
 await search.fill('y7000p-2026-2');
 assert.equal(await cards.count(),1);
 const laptopCard=cards.first();
 await laptopCard.scrollIntoViewIfNeeded();
 await laptopCard.getByRole('img').waitFor({state:'visible'});
 assert.deepEqual(lenovoRequests,[]);
 await laptopCard.getByRole('button',{name:/添加/}).click();
 const laptopPath='/models/05-联想/y7000p-2026-2.glb';
 const added=await page.waitForFunction(path=>window.deskverse.getState().objects.find(o=>o.sourceFile===path),laptopPath);
 const laptop=await added.jsonValue();
 assert.ok(laptop.dimensionsCm[1]>24&&laptop.dimensionsCm[1]<26);
 assert.ok(laptop.dimensionsCm[2]>21&&laptop.dimensionsCm[2]<23);
 assert.ok(Math.abs(laptop.worldBoundsCm.min[1]-laptop.surfaceY)<1e-4);
 assert.deepEqual(lenovoRequests,[laptopPath]);

 // 模拟旧版导出的同名自定义模型，使用不同网格区分实际恢复来源。
 const sourceFile='Legion R27qe.glb',modelName='Legion R27qe';
 const json={schemaVersion:1,units:'cm',layoutFormat:'named-models',
  models:{custom:{modelName,sourceFile,role:'item',builtin:null,options:{targetSize:20}}},
  objects:[{id:'custom',modelKey:'custom',name:modelName,sourceFile,role:'item',position:[0,0,0],rotation:[0,0,0],dimensionsCm:[1,1,1],scale:[1,1,1]}]};
 const layout={name:'layout.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(json))};
 const original={name:sourceFile,mimeType:'model/gltf-binary',buffer:await readFile('dist/assets/demo-lamp.glb')};
 const input=page.locator('#layout-input');
 await input.setInputFiles(layout);
 await page.getByRole('status').filter({hasText:'导入布局失败：缺少模型'}).waitFor();
 assert.equal(await page.evaluate(()=>window.deskverse.getState().objects.length),4);
 await input.setInputFiles([layout,original]);
 await page.waitForFunction(source=>window.deskverse.getState().objects.length===1&&window.deskverse.getState().objects[0].sourceFile===source,sourceFile);
 const restored=await page.evaluate(()=>window.deskverse.getState().objects[0]);
 assert.equal(restored.name,modelName);
 assert.deepEqual(lenovoRequests,[laptopPath]);
 assert.deepEqual(errors,[]);
 console.log('Model library UI passed: keyboard focus with zero results, model aliases, corrected laptop placement and same-name custom layout restoration.');
}finally{await browser.close();}
