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
 await page.goto(process.env.DESKVERSE_URL||'http://127.0.0.1:8000');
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
 await search.fill('无匹配型号');
 const allTypes=types.getByRole('button',{name:/全部/});
 await allTypes.press('Enter');
 assert.equal(await allTypes.evaluate(button=>button===document.activeElement),true);
 assert.equal(await monitors.isVisible(),true);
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
 // 再打开同一份旧布局时，已上传的自定义模型应从会话恢复。
 await input.setInputFiles(layout);
 await page.waitForFunction(id=>window.deskverse.getState().objects.length===1&&window.deskverse.getState().objects[0].id!==id,restored.id,{timeout:8000});
 const reopened=await page.evaluate(()=>window.deskverse.getState().objects[0]);
 assert.equal(reopened.sourceFile,sourceFile);
 assert.deepEqual(reopened.dimensionsCm,restored.dimensionsCm);
 // 两份内容不同的同名文件已在会话内时，随布局误选其中一份也不能替换另一份。
 const firstFile={...original,name:'Chair.glb'};
 const secondFile={...firstFile,buffer:await readFile('dist/assets/demo-monitor.glb')};
 const localInput=page.locator('#file-input');
 const importedCount=count=>page.waitForFunction(n=>window.deskverse?.getState().objects.length===n&&document.getElementById('loading').hidden,count);
 await localInput.setInputFiles(firstFile);await importedCount(2);
 await localInput.setInputFiles(secondFile);await importedCount(3);
 const expected=await page.evaluate(()=>window.deskverse.getState().objects.map(o=>o.dimensionsCm));
 assert.notDeepEqual(expected[1],expected[2]);
 const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);
 const chunks=[];for await(const chunk of await download.createReadStream())chunks.push(chunk);
 const saved={...layout,buffer:Buffer.concat(chunks)};
 const lastId=await page.evaluate(()=>window.deskverse.getState().objects.at(-1).id);
 await input.setInputFiles([saved,firstFile]);
 await page.waitForFunction(id=>window.deskverse.getState().objects.length===3&&window.deskverse.getState().objects.at(-1).id!==id,lastId,{timeout:8000});
 const dimensions=await page.evaluate(()=>window.deskverse.getState().objects.map(o=>o.dimensionsCm));
 assert.deepEqual(dimensions,expected);
 await page.reload();await importedCount(3);
 await input.setInputFiles([saved,original,firstFile]);
 await page.getByRole('status').filter({hasText:'Chair (2).glb'}).waitFor({timeout:8000});
 assert.equal(await page.evaluate(()=>window.deskverse.getState().objects.some(o=>o.sourceFile==='Chair.glb')),false);
 await input.setInputFiles([saved,original,firstFile,{...secondFile,name:'Chair (2).glb'}]);
 await page.waitForFunction(()=>window.deskverse.getState().objects.filter(o=>o.sourceFile==='Chair.glb').length===2,null,{timeout:8000});
 assert.deepEqual(await page.evaluate(()=>window.deskverse.getState().objects.map(o=>o.dimensionsCm)),expected);
 // 不同会话导出的布局可能使用相同文件名和模型名，显式文件优先于未绑定的会话模型。
 const separate=JSON.parse(saved.buffer),[firstChair,secondChair]=separate.objects.filter(o=>o.sourceFile==='Chair.glb');
 separate.models={otherChair:{...separate.models[secondChair.modelKey],modelName:separate.models[firstChair.modelKey].modelName}};
 separate.objects=[{...secondChair,modelKey:'otherChair'}];
 await input.setInputFiles([{...layout,buffer:Buffer.from(JSON.stringify(separate))},secondFile]);
 await importedCount(1);
 assert.deepEqual(await page.evaluate(()=>window.deskverse.getState().objects[0].dimensionsCm),expected[2]);
 assert.deepEqual(lenovoRequests,[laptopPath]);
 await search.fill('');
 await sponsor.getByRole('button',{name:/鼠标/}).first().press('Enter');
 const mice=sponsor.locator('[data-asset-id]:visible');
 const mouseIds=['legion-m6xs','thinkpad-bluetooth-silent-mouse','yoga-bluetooth-silent-mouse','xiaoxin-m600','xiaoxin-m1'];
 assert.deepEqual(await mice.evaluateAll(items=>items.map(item=>item.dataset.assetId)),mouseIds.map(id=>`lenovo-${id}`));
 for(const query of ['ThinkPad 蓝牙静音','ThinkPad Bluetooth Silent Mouse']){
  await search.fill(query);
  assert.deepEqual(await mice.evaluateAll(items=>items.map(item=>item.dataset.assetId)),['lenovo-thinkpad-bluetooth-silent-mouse']);
 }
 await search.fill('');
 for(const id of mouseIds){
  const card=sponsor.locator(`[data-asset-id="lenovo-${id}"]`);
  await card.scrollIntoViewIfNeeded();
  await card.getByRole('img').waitFor({state:'visible'});
  await card.getByRole('button',{name:/添加/}).click();
  const path=`/models/05-联想/${id}.glb`;
  await importedCount(2);
  const placed=await page.evaluate(path=>window.deskverse.getState().objects.find(object=>object.sourceFile===path),path);
  assert.ok(placed?.dimensionsCm.every(length=>Number.isFinite(length)&&length>0),id);
  assert.ok(placed.dimensionsCm[2]>placed.dimensionsCm[1],`${id} 应按底面摆放`);
  assert.ok(Math.abs(placed.worldBoundsCm.min[1]-placed.surfaceY)<1e-4,id);
  const [x,y,z]=placed.position;
  await page.evaluate(({id,position})=>window.deskverse.setTransform(id,{position}),{id:placed.id,position:[x+5,y,z]});
  assert.ok(Math.abs(await page.evaluate(id=>window.deskverse.getState().objects.find(object=>object.id===id).position[0],placed.id)-(x+5))<1e-4,id);
  await page.locator('#undo').click();await page.locator('#undo').click();await importedCount(1);
 }
 assert.deepEqual(lenovoRequests.slice(1),mouseIds.map(id=>`/models/05-联想/${id}.glb`));
 // 两个原文件名不同时，优先按原名恢复，目录重名产生的别名不能抢占另一份文件。
 const referenceFile={...firstFile,name:'Legion R27qe.glb'};
 const suffixedFile={...secondFile,name:'Legion R27qe (2).glb'};
 const downloadLayout=async()=>{
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);
  const chunks=[];for await(const chunk of await download.createReadStream())chunks.push(chunk);
  return {...layout,buffer:Buffer.concat(chunks)};
 };
 const currentModels=()=>page.evaluate(()=>window.deskverse.getState().objects.map(({sourceFile,dimensionsCm})=>({sourceFile,dimensionsCm})));
 await localInput.setInputFiles(referenceFile);await importedCount(2);
 await localInput.setInputFiles(suffixedFile);await importedCount(3);
 const distinct=await downloadLayout(),distinctModels=await currentModels();
 await page.reload();await importedCount(3);
 await input.setInputFiles([distinct,suffixedFile]);
 await page.getByRole('status').filter({hasText:'导入布局失败：缺少模型'}).waitFor({timeout:8000});
 assert.ok((await currentModels()).every(model=>model.sourceFile!==referenceFile.name));
 await input.setInputFiles([distinct,suffixedFile,referenceFile,secondFile]);
 await page.waitForFunction(()=>window.deskverse.getState().objects.some(o=>o.sourceFile==='Legion R27qe (2).glb'),null,{timeout:8000});
 assert.deepEqual(await currentModels(),distinctModels);

 // 两个同名原件和一个带后缀的原件同时存在时，重命名副本必须避开带后缀的原件。
 const firstSeat={...firstFile,name:'Seat.GLB'},secondSeat={...secondFile,name:'Seat.GLB'};
 await localInput.setInputFiles(firstSeat);await importedCount(4);
 await localInput.setInputFiles(secondSeat);await importedCount(5);
 const reservedFile={...firstFile,name:'Seat (2).glb',buffer:await readFile('dist/assets/demo-table.glb')};
 await localInput.setInputFiles(reservedFile);await importedCount(6);
 const collision=await downloadLayout(),collisionModels=await currentModels();
 await page.reload();await importedCount(3);
 const originals=[referenceFile,suffixedFile,secondFile,firstSeat,reservedFile];
 await input.setInputFiles([collision,...originals]);
 await page.getByRole('status').filter({hasText:'缺少模型「Seat (2)」'}).waitFor({timeout:8000});
 assert.equal((await currentModels()).length,3);
 await input.setInputFiles([collision,...originals,{...secondSeat,name:'Seat (2) (3).glb'}]);
 await importedCount(6);
 assert.deepEqual(await currentModels(),collisionModels);
 // 大小写不同的原件不能互相代替，且同时提供两份时应分别恢复。
 await page.reload();await importedCount(3);
 const capitalFile={...firstFile,name:'Case.glb'},lowerFile={...secondFile,name:'case.glb'};
 await localInput.setInputFiles(capitalFile);await importedCount(4);
 const capitalOnly=await downloadLayout();
 await localInput.setInputFiles(lowerFile);await importedCount(5);
 const caseDistinct=await downloadLayout(),caseModels=await currentModels();
 await page.reload();await importedCount(3);
 await input.setInputFiles([capitalOnly,lowerFile]);
 await page.getByRole('status').filter({hasText:'缺少模型「Case」'}).waitFor({timeout:8000});
 assert.equal((await currentModels()).length,3);
 await input.setInputFiles([caseDistinct,lowerFile,capitalFile]);
 await importedCount(5);
 assert.deepEqual(await currentModels(),caseModels);
 // 旧布局的自定义来源可能与重命名后的资产库路径相同。
 const customPath='/models/04-生活摆件/杯子.glb',customName='自定义杯子';
 const customLayout={...layout,buffer:Buffer.from(JSON.stringify({
  ...json,
  models:{custom:{...json.models.custom,sourceFile:customPath,modelName:customName}},
  objects:[{...json.objects[0],sourceFile:customPath,name:customName}]
 }))};
 await input.setInputFiles(customLayout);
 await page.getByRole('status').filter({hasText:`缺少模型「${customName}」`}).waitFor({timeout:8000});
 assert.deepEqual(await currentModels(),caseModels);
 await input.setInputFiles([customLayout,{...original,name:'杯子.glb'}]);
 await importedCount(1);
 assert.deepEqual(await currentModels(),[{sourceFile:customPath,dimensionsCm:restored.dimensionsCm}]);
 // 旧库路径可带历史模型名称，重新导出后仍应直接识别内置模型。
 const previousPath='/models/04-生活摆件/杯子/base_basic_pbr.glb';
 const previousLayout={...layout,buffer:Buffer.from(JSON.stringify({
  ...json,
  models:{custom:{...json.models.custom,sourceFile:previousPath,modelName:'旧版杯子'}},
  objects:[{...json.objects[0],sourceFile:previousPath,name:'旧版杯子'}]
 }))};
 const restoreCount=()=>page.waitForFunction(()=>document.getElementById('toast').textContent.startsWith('已恢复 1 个模型'));
 await input.setInputFiles(previousLayout);
 await page.waitForFunction(()=>window.deskverse.getState().objects[0]?.name==='旧版杯子',null,{timeout:8000});
 const migrated=await downloadLayout(),migratedModels=await currentModels();
 await page.reload();await importedCount(3);
 await input.setInputFiles(migrated);
 await importedCount(1);await restoreCount();
 assert.deepEqual(await currentModels(),migratedModels);
 assert.deepEqual(errors,[]);
 console.log('Model library UI passed: keyboard filters, model aliases, Lenovo placement and layout recovery with colliding file names.');
}finally{await browser.close();}
