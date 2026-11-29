import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const url=process.env.DESKVERSE_URL||'http://127.0.0.1:8000';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const near=(a,b,tolerance=1e-5)=>assert.ok(Math.abs(a-b)<=tolerance,`${a} != ${b}`);
const same=(actual,expected)=>actual.forEach((value,index)=>near(value,expected[index]));
const delta=({target,position})=>target.map((n,i)=>n-position[i]);
const sceneReady=page=>page.waitForFunction(()=>window.deskverse?.getState().objects.length===3&&document.getElementById('loading').hidden);
const intercept=page=>page.route('**/api/generation/**',route=>{
 assert.equal(route.request().method(),'GET');
 return route.fulfill({json:route.request().url().endsWith('/config')?{configured:false,csrf:'qa'}:{jobs:[]}});
});

// 坐标很大的单面 GLB，导入归一化的合法缩放为 8e-6。
function largePlane(){
 const vertices=Buffer.from(new Float32Array([0,0,0,4000000,0,0,0,2000000,0]).buffer);
 const json=Buffer.from(JSON.stringify({asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
  meshes:[{primitives:[{attributes:{POSITION:0}}]}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[4000000,2000000,0]}],
  bufferViews:[{buffer:0,byteLength:vertices.length}],buffers:[{byteLength:vertices.length}]}));
 const padded=Buffer.alloc(Math.ceil(json.length/4)*4,32);json.copy(padded);
 const glb=Buffer.alloc(28+padded.length+vertices.length);
 [0x46546c67,2,glb.length,padded.length,0x4e4f534a].forEach((value,index)=>glb.writeUInt32LE(value,index*4));
 padded.copy(glb,20);glb.writeUInt32LE(vertices.length,20+padded.length);glb.writeUInt32LE(0x004e4942,24+padded.length);
 vertices.copy(glb,28+padded.length);return glb;
}

try{
 const page=await browser.newPage({viewport:{width:1440,height:850}}),errors=[];
 page.setDefaultTimeout(8000);
 page.on('pageerror',error=>errors.push(error.message));
 await intercept(page);await page.goto(url,{waitUntil:'networkidle'});await sceneReady(page);
 console.log('Inspector scene loaded.');
 const state=()=>page.evaluate(()=>window.deskverse.getState());
 const loc=selector=>page.locator(selector);
 const readObject=async id=>(await state()).objects.find(object=>object.id===id);
 const select=id=>page.evaluate(id=>window.deskverse.select(id),id);
 const transform=(id,patch)=>page.evaluate(({id,patch})=>window.deskverse.setTransform(id,patch),{id,patch});
 const monitor=(await state()).objects.find(object=>object.sourceFile==='monitor_demo.glb');
 const optics=loc('.view-distance summary'),grid=loc('#grid-toggle'),seat=loc('#seat-view');
 const drag=async(x,y,dx,dy,button='left')=>{
  await page.mouse.move(x,y);await page.mouse.down({button});
  await page.mouse.move(x+dx,y+dy,{steps:6});await page.mouse.up({button});
 };

 // 网格可独立显示，出图时隐藏，返回继续显示。
 await loc('[data-projection="top"]').click();
 const frame=async()=>{
  await page.mouse.move(5,5);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  return `data:image/png;base64,${(await page.screenshot({clip:{x:370,y:310,width:700,height:420}})).toString('base64')}`;
 };
 const changedPixels=(before,after)=>page.evaluate(async images=>{
  const [a,b]=await Promise.all(images.map(async src=>createImageBitmap(await (await fetch(src)).blob())));
  const ctx=new OffscreenCanvas(a.width,a.height).getContext('2d',{willReadFrequently:true});
  ctx.drawImage(a,0,0);const left=ctx.getImageData(0,0,a.width,a.height).data;
  ctx.drawImage(b,0,0);const right=ctx.getImageData(0,0,b.width,b.height).data;
  let changed=0;
  for(let i=0;i<left.length;i+=4)if(Math.abs(left[i]-right[i])+Math.abs(left[i+1]-right[i+1])+Math.abs(left[i+2]-right[i+2])>12)changed++;
  return changed;
 },[before,after]);
 const noGrid=await frame();
 await optics.click();await grid.check();await optics.click();
 const withGrid=await frame(),gridPixels=await changedPixels(noGrid,withGrid);
 assert.ok(gridPixels>500,`Expected a visible floor grid, got ${gridPixels} changed pixels`);
 assert.equal((await state()).view.mode,'top');
 const preview=async()=>{
  await loc('#render-export').click();
  const png=await loc('#render-preview canvas').evaluate(canvas=>canvas.toDataURL());
  await loc('#render-close').click();return png;
 };
 const previewWithGrid=await preview();
 const returnedGrid=await frame();
 await optics.click();await grid.uncheck();await optics.click();
 const previewPixels=await changedPixels(await preview(),previewWithGrid);
 assert.ok(previewPixels<200,`Unexpected grid or scene change in render preview: ${previewPixels} pixels`);
 const restoredGridPixels=await changedPixels(returnedGrid,await frame());
 assert.ok(restoredGridPixels>500,`The floor grid was not restored after the render preview: ${restoredGridPixels} pixels`);
 console.log('Independent grid and render preview passed.');

 // 窄浮层有有效范围，打开资产时右侧相机控件仍可操作。
 await page.setViewportSize({width:610,height:780});await loc('#toggle-inspector').click();
 const divider=loc('#inspector-resizer'),panel=loc('#inspector-dock');
 const widthBefore=(await panel.boundingBox()).width,handle=await divider.boundingBox();
 await drag(handle.x+handle.width/2,handle.y+handle.height/2,-36,0);
 assert.ok((await panel.boundingBox()).width>widthBefore);
 await divider.press('Home');assert.equal((await panel.boundingBox()).width,300);
 await page.setViewportSize({width:1024,height:768});await loc('#toggle-assets').click();
 await loc('[data-projection="perspective"]').click();await optics.click();assert.ok(await grid.isVisible());
 assert.ok(await loc('#assets-dock').isVisible());await optics.click();await loc('#toggle-assets').click();
 console.log('Narrow resize and tablet camera controls passed.');

 // 去向与右键平移互不干扰，退出坐姿恢复原三维构图。
 await page.setViewportSize({width:1440,height:850});await optics.click();
 await seat.evaluate(button=>button.addEventListener('click',()=>{window.qaOrbit=window.deskverse.getState().view;},{capture:true,once:true}));
 await drag(685,420,38,12,'middle');await seat.click();
 const orbit=await page.evaluate(()=>window.qaOrbit);await optics.click();const eye=(await state()).view;
 await drag(685,420,330,0);const turned=(await state()).view;
 same(turned.position,eye.position);assert.notDeepEqual(turned.target,eye.target);
 await drag(685,420,42,15,'right');const panned=(await state()).view;
 assert.notDeepEqual(panned.position,turned.position);same(delta(turned),delta(panned));
 await loc('[data-projection="wireframe"]').click();const returned=(await state()).view;
 same(returned.position,orbit.position);same(returned.target,orbit.target);
 await optics.click();await seat.click();await optics.click();
 const seated=(await state()).view;
 await transform(monitor.id,{position:seated.position.map((n,i)=>n+delta(seated)[i]*.45-(i===1?monitor.dimensionsCm[1]/2:0)),grounded:false});
 await page.mouse.dblclick(720,425);
 assert.equal(await seat.getAttribute('aria-pressed'),'false');
 const focused=(await state()).view,box=(await readObject(monitor.id)).worldBoundsCm;
 same(focused.target,box.min.map((n,i)=>(n+box.max[i])/2));
 console.log('Seated orbit and double-click focus passed.');

 // 翻转后的轴保留已校准的物理尺寸。
 const reset=loc('#reset-import-size');
 const originalMonitor=await readObject(monitor.id);
 await loc('#orient-x').click();const flipped=await readObject(monitor.id);
 await loc('[data-preset-size="24"]').click();await reset.click();
 const restored=await readObject(monitor.id);
 same(restored.dimensionsCm,[originalMonitor.dimensionsCm[0],originalMonitor.dimensionsCm[2],originalMonitor.dimensionsCm[1]]);
 same(restored.modelOrientation,flipped.modelOrientation);assert.equal(restored.calibrated,true);
 await loc('#undo').click();near(Math.max(...(await readObject(monitor.id)).dimensionsCm),24);

 const photoBytes=[...await readFile(new URL('../dist/assets/demo-lamp.glb',import.meta.url))];
 await page.evaluate(bytes=>window.deskverse.importFiles([new File([new Uint8Array(bytes)],'inspector-qa-photo.glb')],'item',{photoGenerated:true,categoryId:'generic'}),photoBytes);
 const photo=(await state()).objects.at(-1);assert.equal(photo.referenceSize.estimated,true);

 await loc('#uniform').uncheck();await loc('#dx').fill('12');await loc('#dx').press('Tab');
 assert.equal((await readObject(photo.id)).referenceSize,null);await reset.click();
 const photoReset=await readObject(photo.id);
 same(photoReset.dimensionsCm,photo.dimensionsCm);assert.deepEqual(photoReset.referenceSize,photo.referenceSize);

 await loc('#file-input').setInputFiles({name:'huge-flat-qa.glb',mimeType:'model/gltf-binary',buffer:largePlane()});
 await page.waitForFunction(()=>window.deskverse.getState().objects.length===5&&document.getElementById('loading').hidden);
 const plane=(await state()).objects.at(-1);same(plane.dimensionsCm,[32,16,0]);
 assert.equal(plane.calibrated,false);await loc('#confirm-size').click();
 await transform(plane.id,{position:[5,6,7],grounded:false});await loc('#undo').click();
 await reset.click();assert.equal((await readObject(plane.id)).calibrated,true);
 assert.ok(await loc('#redo').isEnabled());await loc('#redo').click();same((await readObject(plane.id)).position,[5,6,7]);
 await loc('#orient-x').click();const planeFlipped=await readObject(plane.id);
 await loc('[data-preset-size="48"]').click();await reset.click();
 const planeReset=await readObject(plane.id);same(planeReset.dimensionsCm,[32,0,16]);
 same(planeReset.modelOrientation,planeFlipped.modelOrientation);
 await transform(plane.id,{position:[20,20,20]});same((await readObject(plane.id)).dimensionsCm,[32,0,16]);
 console.log('Size restoration and undo/redo passed.');

 await page.close();

 // 真实触摸从空白区域滚动；同一张图上的物品仍可触摸拖动。
 const mobile=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
 mobile.setDefaultTimeout(8000);
 mobile.on('pageerror',error=>errors.push(error.message));await intercept(mobile);
 await mobile.goto(url,{waitUntil:'domcontentloaded'});await sceneReady(mobile);await mobile.locator('#toggle-inspector').click();
 await mobile.locator('#toggle-assets').click();
 await mobile.setViewportSize({width:600,height:844});
 await mobile.locator('.view-distance summary').click();
 await mobile.locator('#restore-view').tap();
 const restoredView=await mobile.evaluate(()=>window.deskverse.getState().view);
 same(restoredView.position,[174,145,196]);same(restoredView.target,[0,2,0]);
 await mobile.locator('.view-distance summary').click();await mobile.locator('#toggle-inspector').click();
 await mobile.setViewportSize({width:390,height:844});
 const touch=await mobile.context().newCDPSession(mobile);
 async function swipe(x,y,dx,dy){
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  for(let step=1;step<=6;step++)await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*step/6,y:y+dy*step/6}]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }
 const blank=await mobile.locator('#plan-map').evaluate(svg=>{
  const r=svg.getBoundingClientRect();
  for(let y=r.bottom-9;y>r.top+35;y-=10)for(let x=r.left+15;x<r.right-15;x+=12){
   const node=document.elementFromPoint(x,y);
   if(svg.contains(node)&&!node.closest('[data-object-id]'))return {x,y};
  }
 });
 assert.ok(blank);await swipe(blank.x,blank.y,0,-110);
 await mobile.waitForFunction(()=>document.querySelector('.inspector-scroll').scrollTop>40);
 await mobile.locator('#plan-map').scrollIntoViewIfNeeded();
 const mobileMonitor=await mobile.evaluate(()=>window.deskverse.getState().objects.find(object=>object.sourceFile==='monitor_demo.glb'));
 const polygon=mobile.locator(`#plan-map [data-object-id="${mobileMonitor.id}"] .plan-item`);
 const hit=await polygon.evaluate(node=>{
  const r=node.getBoundingClientRect();
  for(let y=r.top+1;y<r.bottom;y+=2)for(let x=r.left+1;x<r.right;x+=2)if(document.elementFromPoint(x,y)===node)return {x,y};
 });
 assert.ok(hit);await swipe(hit.x,hit.y,18,9);
 const moved=await mobile.evaluate(id=>window.deskverse.getState().objects.find(object=>object.id===id),mobileMonitor.id);
 assert.notDeepEqual(moved.position,mobileMonitor.position);near(moved.position[1],mobileMonitor.position[1]);
 assert.deepEqual(errors,[]);
 console.log('Inspector UI passed: independent grid and clean render, narrow resizing, camera reachability, seated orbit and focus, undo/redo, calibrated and estimated size restoration, touch scrolling and dragging.');
}finally{await browser.close();}
