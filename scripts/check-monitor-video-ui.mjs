import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {MODEL_ASSETS} from '../dist/model-catalog.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('console',message=>{if(message.type()==='error'&&message.text().includes('THREE.WebGLProgram'))errors.push(message.text());});
 await page.addInitScript(()=>{
  const create=document.createElement.bind(document);
  window.monitorVideos=[];
  const createUrl=URL.createObjectURL.bind(URL),revokeUrl=URL.revokeObjectURL.bind(URL);
  window.monitorBlobUrls=new Set();
  window.demoBlobUrls=new Set();
  URL.createObjectURL=blob=>{const url=createUrl(blob);if(blob.type==='video/mp4')(blob instanceof File?window.monitorBlobUrls:window.demoBlobUrls).add(url);return url;};
  URL.revokeObjectURL=url=>{window.monitorBlobUrls.delete(url);window.demoBlobUrls.delete(url);revokeUrl(url);};
  const OriginalImage=window.Image;
  window.Image=class extends OriginalImage {
   set src(url){
    if(window.holdMonitorPhoto&&url.startsWith('blob:'))window.releaseMonitorPhoto=()=>{super.src=url;};
    else super.src=url;
   }
   get src(){return super.src;}
  };
  document.createElement=(name,...options)=>{
   const element=create(name,...options);
   if(name==='video')window.monitorVideos.push(element);
   return element;
  };
 });
 let allowDemoDownload;
 let demoDownloadAllowed=new Promise(resolve=>{allowDemoDownload=resolve;});
 await page.route('**/assets/monitor-loop.mp4',async route=>{
  if(route.request().resourceType()==='fetch')await demoDownloadAllowed;
  await route.continue();
 });
 await page.goto(process.env.DESKVERSE_URL||'http://127.0.0.1:8002');
 await page.waitForFunction(()=>window.deskverse?.getState().objects.some(o=>o.sourceFile==='monitor_demo.glb')&&document.getElementById('loading').hidden);
 let monitor=await page.evaluate(()=>window.deskverse.getState().objects.find(o=>o.sourceFile==='monitor_demo.glb').id);
 const select=()=>page.evaluate(id=>window.deskverse.select(id),monitor);
 const switchTo=async id=>{await page.locator(`[data-workspace="${id}"]`).click();await select();};
 const text=async(id,value)=>page.waitForFunction(([id,value])=>document.getElementById(id).textContent===value,[id,value],{timeout:5000});
 const control=label=>page.getByRole('button',{name:label,exact:true});
 const progress=page.getByRole('slider',{name:'播放进度'});
 const clip=await readFile('dist/assets/monitor-loop.mp4');
 const chooseVideo=async name=>{
  await page.locator('#monitor-video-choose').click();
  await page.locator('#monitor-video-file').setInputFiles({name,mimeType:'video/mp4',buffer:clip});
  await text('monitor-video-name',name);
 };
 await select();
 await page.waitForFunction(()=>window.monitorVideos.some(video=>!video.paused&&video.currentTime>.1),null,{timeout:5000});
 allowDemoDownload();
 await control('暂停').click();
 await progress.scrollIntoViewIfNeeded();
 await progress.click({position:{x:Math.floor((await progress.boundingBox()).width*.5),y:12}});
 await page.waitForFunction(()=>window.monitorVideos.some(video=>!video.seeking&&video.currentTime>video.duration*.4&&video.currentTime<video.duration*.6));
 // 首次切到 B 时，演示片必须从复制的时间开始，下载等待期间不能从头播放。
 demoDownloadAllowed=new Promise(resolve=>{allowDemoDownload=resolve;});
 await control('播放').click();
 await switchTo('b');
 await text('monitor-video-status','正在定位视频…');
 await control('播放').waitFor();
 assert.equal(await page.evaluate(()=>window.monitorVideos.at(-1).paused),true);
 allowDemoDownload();
 await control('暂停').waitFor();
 await page.waitForFunction(()=>window.monitorVideos.at(-1).currentTime>11);
 await page.locator('#monitor-wallpaper').click();
 await switchTo('a');
 await chooseVideo('方案 A.mp4');
 await page.waitForFunction(()=>window.demoBlobUrls.size===0);
 await page.evaluate(id=>window.deskverse.setTransform(id,{rotation:[96,0,0],grounded:true}),monitor);
 const bounds=await page.evaluate(id=>window.deskverse.getState().objects.find(o=>o.id===id).worldBoundsCm,monitor);
 await control('暂停').waitFor();
 await control('开启声音').click();
 await control('静音').waitFor();
 await page.evaluate(()=>{window.holdMonitorPhoto=true;});
 await page.locator('#monitor-photo-choose').click();
 const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1uoAAAAASUVORK5CYII=','base64');
 await page.locator('#monitor-photo-file').setInputFiles({name:'slow.png',mimeType:'image/png',buffer:pixel});
 await text('monitor-video-status','正在载入屏幕内容…');
 await control('静音').click({timeout:2000});
 await control('开启声音').waitFor();
 await control('暂停').click({timeout:2000});
 await control('播放').waitFor();
 await page.evaluate(()=>{window.monitorVideos.findLast(video=>video.src.startsWith('blob:')).src='data:video/mp4,broken';});
 await text('monitor-video-status','视频播放失败，请重新选择视频或切换屏幕内容。');
 assert.equal(await progress.isEnabled(),false);
 await page.evaluate(()=>window.releaseMonitorPhoto());
 await text('monitor-video-name','slow.png');
 assert.equal(await progress.isVisible(),false);
 assert.equal(await page.locator('#monitor-video-status').isVisible(),false,'Successful photo replacement must clear the old video error');
 await page.evaluate(()=>{window.holdMonitorPhoto=false;});
 await page.locator('#monitor-photo-choose').click();
 await page.locator('#monitor-photo-file').setInputFiles({name:'broken.png',mimeType:'image/png',buffer:Buffer.from('broken')});
 await text('monitor-video-status','无法读取照片，请选择 JPG、PNG 或 WebP 图片。');
 assert.equal(await page.locator('#monitor-video-name').innerText(),'slow.png');
 await page.reload();
 await page.waitForFunction(()=>window.deskverse?.getState().objects.some(o=>o.sourceFile==='monitor_demo.glb')&&document.getElementById('loading').hidden);
 monitor=await page.evaluate(()=>window.deskverse.getState().objects.find(o=>o.sourceFile==='monitor_demo.glb').id);
 await select();
 await chooseVideo('方案 A.mp4');
 await control('暂停').click();
 await control('播放').waitFor();
 await progress.scrollIntoViewIfNeeded();
 const track=await progress.boundingBox();
 assert.ok(track);
 const mediaTime=()=>page.evaluate(()=>window.monitorVideos.findLast(video=>video.src.startsWith('blob:')).currentTime);
 const clipDuration=await page.evaluate(()=>window.monitorVideos.findLast(video=>video.src.startsWith('blob:')).duration);
 const durationText=await page.locator('#monitor-video-duration').innerText();
 const displayedDuration=durationText.split(':').reduce((total,part)=>total*60+Number(part),0);
 assert.equal(displayedDuration,Math.floor(clipDuration));
 await page.mouse.move(track.x+track.width*.15,track.y+track.height*.5);
 await page.mouse.down();
 await page.mouse.move(track.x+track.width*.65,track.y+track.height*.5,{steps:8});
 await page.mouse.up();
 assert.ok(Math.abs(await mediaTime()-clipDuration*.65)<clipDuration*.1);
 const draggedTime=await mediaTime();
 await progress.press('ArrowLeft');
 assert.ok(await mediaTime()<draggedTime);
 assert.match(await progress.getAttribute('aria-valuetext'),/\.\d \/ /);
 await control('播放').click();
 await control('暂停').waitFor();
 await page.waitForFunction(previous=>window.monitorVideos.findLast(video=>video.src.startsWith('blob:')).currentTime>previous+.15,draggedTime);
 await page.mouse.move(track.x+track.width*.4,track.y+track.height*.5);
 await page.mouse.down();
 const heldTime=Number(await progress.inputValue());
 await page.waitForFunction(time=>window.monitorVideos.findLast(video=>video.src.startsWith('blob:')).currentTime>time+.45,heldTime);
 await page.mouse.up();
 assert.ok(Math.abs(await mediaTime()-heldTime)<.4,'Releasing a held drag should use the thumb position');
 await control('暂停').click();
 await control('播放').waitFor();
 await progress.focus();
 await page.keyboard.press('Home');
 for(let i=0;i<21;i++)await page.keyboard.press('ArrowRight');
 await text('monitor-video-time','00:02');
 await page.evaluate(id=>window.deskverse.setTransform(id,{rotation:[96,0,0],grounded:true}),monitor);
 await page.locator('#undo').click();
 await select();
 await control('播放').waitFor();
 await page.locator('#redo').click();
 await select();
 await switchTo('b');
 await text('monitor-video-name','方案 A.mp4');
 await text('monitor-video-time','00:02');
 await page.locator('#monitor-wallpaper').click();
 await text('monitor-video-name','默认壁纸');
 assert.deepEqual(await page.evaluate(id=>window.deskverse.getState().objects.find(o=>o.id===id).worldBoundsCm,monitor),bounds);
 await switchTo('a');
 await text('monitor-video-name','方案 A.mp4');
 await text('monitor-video-time','00:02');
 await control('播放').waitFor();
 await switchTo('b');
 await text('monitor-video-name','默认壁纸');
 await page.locator('#monitor-demo-video').click();
 await control('暂停').waitFor();
 await text('monitor-video-name','DeskVerse 演示片');
 await page.evaluate(()=>{window.monitorVideos.findLast(video=>video.src.endsWith('monitor-loop.mp4')).src='data:video/mp4,broken';});
 await text('monitor-video-status','视频播放失败，请重新选择视频或切换屏幕内容。');
 await page.locator('[data-asset-id="monitor"] .model-library-add').click();
 await page.waitForFunction(()=>window.deskverse.getState().objects.filter(o=>o.role==='item').length===3&&document.getElementById('loading').hidden);
 await chooseVideo('稍后删除.mp4');
 const download=page.waitForEvent('download');
 await page.locator('#export').click();
 const stream=await (await download).createReadStream(),chunks=[];
 for await(const chunk of stream)chunks.push(chunk);
 const layout=JSON.parse(Buffer.concat(chunks).toString());
 assert.equal(Object.values(layout.models).some(model=>Object.hasOwn(model.options,'monitorVideo')),false);
 await page.locator('#undo').click();
 assert.equal(await page.evaluate(()=>window.monitorBlobUrls.size),2);
 await page.evaluate(id=>window.deskverse.setTransform(id,{rotation:[95,0,0]}),monitor);
 await page.waitForFunction(()=>window.monitorBlobUrls.size===1);

 await page.reload();
 await page.waitForFunction(()=>window.deskverse?.getState().objects.length===3&&document.getElementById('loading').hidden);
 const sponsor=page.locator('#model-library [data-partner="lenovo"]');
 await sponsor.getByRole('button',{name:/显示器/}).click();
 const cards=sponsor.locator('[data-asset-id]:visible');
 const ids=await cards.evaluateAll(items=>items.map(item=>item.dataset.assetId));
 assert.equal(ids.length,11);
 const laptops=MODEL_ASSETS.filter(asset=>asset.productType==='笔记本'||asset.id==='laptop-pbr');
 assert.equal(laptops.length,10);
 await sponsor.getByRole('button',{name:/全部/}).click();
 const state=()=>page.evaluate(()=>window.deskverse.getState());
 const retained=new Map();
 for(const {id:assetId,path:sourceFile} of [...MODEL_ASSETS.filter(asset=>ids.includes(asset.id)),...laptops]){
  await page.locator(`#model-library [data-asset-id="${assetId}"] button.model-library-add`).click();
  const added=await page.waitForFunction(path=>document.getElementById('loading').hidden&&window.deskverse.getState().objects.find(object=>object.sourceFile===path),sourceFile);
  await control('暂停').waitFor();
  const {id,worldBoundsCm}=await added.jsonValue();
  await chooseVideo(`${assetId}.mp4`);
  await control('暂停').click();
  await progress.press('End');
  await page.waitForFunction(()=>{
   const video=window.monitorVideos.findLast(video=>video.src.startsWith('blob:'));
   return video&&!video.seeking&&video.currentTime>video.duration*.9;
  });
  await control('开启声音').click();
  await control('静音').waitFor();
  await page.locator('#monitor-photo-choose').click();
  await page.locator('#monitor-photo-file').setInputFiles({name:`${assetId}.png`,mimeType:'image/png',buffer:pixel});
  await text('monitor-video-name',`${assetId}.png`);
  assert.equal(await progress.isVisible(),false);
  await page.locator('#monitor-wallpaper').click();
  await text('monitor-video-name','默认壁纸');
  assert.deepEqual((await state()).objects.find(object=>object.id===id).worldBoundsCm,worldBoundsCm);
  await page.locator('#monitor-demo-video').click();
  await control('暂停').waitFor();
  if(['lenovo-thinkvision-m14t-gen2','lenovo-thinkvision-p49w-30','laptop-pbr'].includes(assetId)){
   await chooseVideo(`${assetId}.mp4`);
   await control('暂停').click();
   retained.set(assetId,{sourceFile,id});
   continue;
  }
  await page.locator('#delete-object').click();
  assert.ok(!(await state()).objects.some(object=>object.id===id));
 }
 const selectScreen=id=>page.evaluate(id=>window.deskverse.select(id),id);
 const curved=retained.get('lenovo-thinkvision-p49w-30');
 const portable=retained.get('lenovo-thinkvision-m14t-gen2');
 await page.locator('[data-workspace="b"]').click();
 await selectScreen(curved.id);
 await text('monitor-video-name','lenovo-thinkvision-p49w-30.mp4');
 await page.locator('#monitor-wallpaper').click();
 await text('monitor-video-name','默认壁纸');
 await selectScreen(portable.id);
 await text('monitor-video-name','lenovo-thinkvision-m14t-gen2.mp4');
 const laptop=retained.get('laptop-pbr');
 await selectScreen(laptop.id);
 await text('monitor-video-name','laptop-pbr.mp4');
 await page.locator('#monitor-wallpaper').click();
 await text('monitor-video-name','默认壁纸');
 await page.locator('[data-workspace="a"]').click();
 await selectScreen(curved.id);
 await text('monitor-video-name','lenovo-thinkvision-p49w-30.mp4');
 await control('播放').waitFor();
 await selectScreen(laptop.id);
 await text('monitor-video-name','laptop-pbr.mp4');
 const layoutDownload=page.waitForEvent('download');
 await page.locator('#export').click();
 const layoutChunks=[];
 for await(const chunk of await (await layoutDownload).createReadStream())layoutChunks.push(chunk);
 const layoutBuffer=Buffer.concat(layoutChunks);
 const lenovoLayout=JSON.parse(layoutBuffer);
 assert.ok(Object.values(lenovoLayout.models).every(model=>!Object.hasOwn(model.options,'monitorScreen')));
 await page.locator('#layout-input').setInputFiles({name:'lenovo.json',mimeType:'application/json',buffer:layoutBuffer});
 for(const device of [curved,laptop]){
  const restored=await page.waitForFunction(({sourceFile,id})=>document.getElementById('loading').hidden&&window.deskverse.getState().objects.find(object=>object.sourceFile===sourceFile&&object.id!==id),device);
  await selectScreen((await restored.jsonValue()).id);
  await control('暂停').waitFor();
  await text('monitor-video-name','DeskVerse 演示片');
 }
 await checkScreenProjection(browser,page.url());
 assert.deepEqual(errors,[]);
 console.log('Screen media passed: default monitor, 11 Lenovo monitors and 10 laptop models, including playback, seeking, wallpaper, layout restore and rendered pixels.');
} finally {await browser.close();}

async function checkScreenProjection(browser,url){
 const page=await browser.newPage();
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('console',message=>{if(message.type()==='error'&&message.text().includes('THREE.WebGLProgram'))errors.push(message.text());});
 const harness=new URL('monitor-projection-check',url).href;
 try{
  await page.route(harness,route=>route.fulfill({contentType:'text/html',body:'<script type="importmap">{"imports":{"three":"/vendor/three/three.module.js"}}</script>'}));
  await page.goto(harness);
  const projections=await page.evaluate(async()=>{
   const [THREE,{GLTFLoader},{MODEL_ASSETS},{createMonitorVideo}]=await Promise.all([
    import('three'),import('/vendor/three/addons/loaders/GLTFLoader.js'),import('/model-catalog.js'),import('/monitor-video.js')
   ]);
   const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true,logarithmicDepthBuffer:true});
   renderer.setSize(260,208);
   const canvas=document.createElement('canvas');canvas.width=260;canvas.height=208;
   const pixels=canvas.getContext('2d',{willReadFrequently:true});
   const picture=document.createElement('canvas');picture.width=512;picture.height=288;
   const paint=picture.getContext('2d');
   paint.fillStyle='#ff00ff';paint.fillRect(0,0,256,288);
   paint.fillStyle='#00ffcc';paint.fillRect(256,0,256,288);
   const image=new File([await new Promise(resolve=>picture.toBlob(resolve))],'screen.png',{type:'image/png'});
   const camera=new THREE.OrthographicCamera(-1.04,1.04,.832,-.832,.01,10);
   const perspective=new THREE.PerspectiveCamera(28,260/208,1,12000);
   const loader=new GLTFLoader(),results=[];
   const legionRecesses={'lenovo-legion-pro-32ud-10':.5875,'lenovo-legion-r27qe':.6907};
   const isPink=(frame,i)=>frame[i]>230&&frame[i+1]<24&&frame[i+2]>230;
   const isCyan=(frame,i)=>frame[i]<24&&frame[i+1]>230&&frame[i+2]>175;
   for(const asset of MODEL_ASSETS.filter(asset=>asset.options.monitorScreen)){
    const front=asset.id==='lenovo-thinkvision-m14t-gen2'?-1:1;
    const model=(await loader.loadAsync(asset.path)).scene;
    const root=new THREE.Group(),scene=new THREE.Scene();
    root.add(model);
    const media=createMonitorVideo(model,root,()=> 'a',()=>{},()=>{},()=>{},asset.options.monitorScreen);
    const capture=(side,view=camera)=>{
     view.position.set(0,.8,side*4);view.lookAt(0,.8,0);
     renderer.render(scene,view);pixels.drawImage(renderer.domElement,0,0);
     return pixels.getImageData(0,0,260,208).data;
    };
    scene.add(root);
    await Promise.resolve();
    const ready=async()=>{while(media.player.state.loading)await new Promise(resolve=>setTimeout(resolve,16));};
    await ready();
    const checkDemo=asset.productType==='笔记本'||asset.id==='laptop-pbr'||['lenovo-thinkvision-p49w-30','lenovo-thinkvision-m14t-gen2'].includes(asset.id);
    if(checkDemo){
     // 解码就绪时 VideoTexture 的首个帧回调可能尚未执行。
     const deadline=performance.now()+2000;
     while(media.player.state.playing&&media.player.state.time<.12&&performance.now()<deadline)await new Promise(resolve=>setTimeout(resolve,16));
    }
    const demoFrame=checkDemo?capture(front,perspective):null;
    media.player.showWallpaper();
    let demoCoverage;
    if(demoFrame){
     const original=capture(front,perspective);
     demoCoverage=0;
     for(let i=0;i<original.length;i+=4){
      if(Math.max(Math.abs(original[i]-demoFrame[i]),Math.abs(original[i+1]-demoFrame[i+1]),Math.abs(original[i+2]-demoFrame[i+2]))>24)demoCoverage++;
     }
    }
    const wallpaper=capture(front),back=capture(-front);
    const baseTriangles=renderer.info.render.triangles;
    media.player.choose(image,'photo');
    await ready();
    const photo=capture(front),photoBack=capture(-front);
    const overlayTriangles=renderer.info.render.triangles-baseTriangles;
    let obliqueCovered, frontPatchCovered, lowerScreenCovered;
    if(asset.id==='lenovo-thinkbook-14-plus-2026'){
     frontPatchCovered=isCyan(photo,(134*260+172)*4);
     const tilt=THREE.MathUtils.degToRad(50);
     camera.position.set(0,.8+4*Math.sin(tilt),4*Math.cos(tilt));camera.lookAt(0,.8,0);
     renderer.render(scene,camera);pixels.drawImage(renderer.domElement,0,0);
     const patch=pixels.getImageData(68,17,1,1).data;
     obliqueCovered=isPink(patch,0);
    }
    if(asset.id==='lenovo-yoga-pro-16-aura'){
     const pixel=(176*260+83)*4;
     lowerScreenCovered=isPink(photo,pixel)||Math.max(photo[pixel],photo[pixel+1],photo[pixel+2])<25;
    }
    const recess=legionRecesses[asset.id];
    const recessPixel=(Math.floor((1.632-recess)*125)*260+130)*4;
    const recessCovered=recess===undefined||photo[recessPixel+2]>180&&Math.max(photo[recessPixel],photo[recessPixel+1])>180;
    let topCoverage;
    if(asset.id==='lenovo-l24i-4b'){
     root.scale.z=3;root.rotation.x=Math.PI/6;root.updateMatrixWorld(true);
     const target=root.localToWorld(new THREE.Vector3(0,1,-.074));
     camera.position.copy(target).add(new THREE.Vector3(0,4,0));
     camera.up.set(0,0,-1);camera.lookAt(target);
     renderer.render(scene,camera);pixels.drawImage(renderer.domElement,0,0);
     const frame=pixels.getImageData(0,0,260,208).data;
     topCoverage=0;
     for(let i=0;i<frame.length;i+=4)if(isPink(frame,i)||isCyan(frame,i))topCoverage++;
     camera.up.set(0,1,0);root.scale.z=1;root.rotation.x=0;
    }
    media.player.showWallpaper();
    const restored=capture(front);
    let leftPixels=0,rightPixels=0,mirrored=0,backChanged=false,wallpaperChanged=false;
    for(let i=0;i<photo.length;i+=4){
     const x=(i/4)%260;
     if(isPink(photo,i)){leftPixels++;if(x>132)mirrored++;}
     if(isCyan(photo,i)){rightPixels++;if(x<128)mirrored++;}
     for(let channel=i;channel<i+3;channel++){
      backChanged ||= Math.abs(back[channel]-photoBack[channel])>2;
      wallpaperChanged ||= wallpaper[channel]!==restored[channel];
     }
    }
    results.push({id:asset.id,leftPixels,rightPixels,mirrored,backChanged,wallpaperChanged,recessCovered,topCoverage,demoCoverage,overlayTriangles,obliqueCovered,frontPatchCovered,lowerScreenCovered});
    scene.remove(root);media.forget('a');
    model.traverse(mesh=>{if(mesh.isMesh){mesh.geometry.dispose();mesh.material.map?.dispose();mesh.material.dispose();}});
   }
   renderer.dispose();
   return results;
  });
  assert.equal(projections.length,21);
  for(const result of projections){
   const {id,leftPixels,rightPixels,mirrored,backChanged,wallpaperChanged}=result;
   assert.ok(leftPixels>3200&&rightPixels>3200&&mirrored<30&&!backChanged&&!wallpaperChanged,JSON.stringify(result));
   if(id==='lenovo-thinkvision-p49w-30')assert.ok(leftPixels<3800&&rightPixels<3800,'A 16:9 photo must keep its aspect ratio on the ultrawide screen');
   assert.ok(result.recessCovered,`${id}: photo must cover the recessed part of the screen`);
   if(id==='lenovo-l24i-4b')assert.ok(result.topCoverage>1500,`Tilted L24i-4b media pixels in top view: ${result.topCoverage}`);
   if(result.demoCoverage!==undefined)assert.ok(result.demoCoverage>2500,`${id}: demo must update perspective view pixels, got ${result.demoCoverage}`);
   if(id==='lenovo-thinkbook-14-plus-2026'){
    assert.ok(result.obliqueCovered,'A recessed screen pixel must remain covered from above');
    assert.ok(result.frontPatchCovered,'The raised display patch must remain covered from the front');
   }
   if(id==='lenovo-yoga-pro-16-aura')assert.ok(result.lowerScreenCovered,'The lower edge must not show the original wallpaper');
   if(id==='laptop-pbr')assert.ok(result.overlayTriangles>0&&result.overlayTriangles<125000,`Laptop overlay triangles: ${result.overlayTriangles}`);
  }
  assert.deepEqual(errors,[]);
 }finally{await page.close();}
}
