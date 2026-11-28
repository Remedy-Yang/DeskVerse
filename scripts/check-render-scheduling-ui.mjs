import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
 const page=await browser.newPage({viewport:{width:1280,height:900},deviceScaleFactor:2});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{
  const proto=WebGL2RenderingContext.prototype,buffers=new WeakMap();
  const bind=proto.bindFramebuffer,clear=proto.clear;
  const width=Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype,'width');
  const stats=window.renderStats={frames:0,shadows:0,maxWidth:0,videoFrames:0};
  function viewport(canvas){return canvas.parentElement?.id==='viewport';}
  proto.bindFramebuffer=function(target,buffer){
   if(target!==this.READ_FRAMEBUFFER)buffers.set(this,buffer);
   return bind.call(this,target,buffer);
  };
  proto.clear=function(mask){
   if(viewport(this.canvas)&&(mask&this.DEPTH_BUFFER_BIT)){
    if(buffers.get(this))stats.shadows++;else stats.frames++;
   }
   return clear.call(this,mask);
  };
  Object.defineProperty(HTMLCanvasElement.prototype,'width',{...width,set(value){
   if(viewport(this))stats.maxWidth=Math.max(stats.maxWidth,value);
   width.set.call(this,value);
  }});
  const rVFC=HTMLVideoElement.prototype.requestVideoFrameCallback;
  HTMLVideoElement.prototype.requestVideoFrameCallback=function(callback){
   return rVFC.call(this,(now,metadata)=>{
    stats.videoFrames=Math.max(stats.videoFrames,metadata.presentedFrames);
    callback(now,metadata);
   });
  };
 });
 const snapshot=()=>page.evaluate(()=>({...window.renderStats}));
 const start=Date.now();
 await page.goto(process.env.DESKVERSE_URL||'http://127.0.0.1:8002');
 await page.waitForFunction(()=>window.deskverse?.getState().objects.length===3&&document.getElementById('loading').hidden);
 const sceneReadyMs=Date.now()-start;
 const toggle=page.locator('#monitor-video-toggle');
 await page.waitForFunction(()=>window.renderStats.videoFrames>=8);
 const playingStart=await snapshot();
 await page.waitForFunction(frames=>window.renderStats.videoFrames>=frames+12,playingStart.videoFrames);
 const playingEnd=await snapshot();
 await toggle.click();
 await page.waitForFunction(()=>document.getElementById('monitor-video-toggle').textContent==='播放');
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const idleStart=await snapshot();
 await page.waitForTimeout(1000);
 const idleEnd=await snapshot();
 const cameraStart=await snapshot();
 const canvas=page.locator('#viewport > canvas');
 const rect=await canvas.boundingBox();
 assert.ok(rect);
 await page.mouse.move(rect.x+rect.width*.5,rect.y+rect.height*.5);
 await page.mouse.down({button:'middle'});
 await page.mouse.move(rect.x+rect.width*.55,rect.y+rect.height*.55,{steps:5});
 await page.mouse.up({button:'middle'});
 await page.waitForTimeout(300);
 const cameraEnd=await snapshot();
 const shadowBeforeMove=(await snapshot()).shadows;
 await page.evaluate(()=>{
  const chair=window.deskverse.getState().objects.find(object=>object.sourceFile.endsWith('#chair'));
  const [x,y,z]=chair.position;
  window.deskverse.setTransform(chair.id,{position:[x+15,y,z]});
 });
 await page.waitForFunction(previous=>window.renderStats.shadows>previous,shadowBeforeMove);
 const beforeSize=await canvas.evaluate(({width,height})=>[width,height]);
 await page.locator('#render-export').click();
 await page.selectOption('#render-resolution','4k');
 const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#render-save').click()]);
 const png=await readFile(await download.path());
 assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[3840,2160]);
 await page.locator('#render-close').click();
 assert.deepEqual(await canvas.evaluate(({width,height})=>[width,height]),beforeSize);
 const final=await snapshot();
 const result={sceneReadyMs,playingDraws:playingEnd.frames-playingStart.frames,playingShadows:playingEnd.shadows-playingStart.shadows,idleDraws:idleEnd.frames-idleStart.frames,idleShadows:idleEnd.shadows-idleStart.shadows,cameraDraws:cameraEnd.frames-cameraStart.frames,cameraShadows:cameraEnd.shadows-cameraStart.shadows,maxCanvasWidth:final.maxWidth};
 console.log(JSON.stringify(result));
 assert.deepEqual(errors,[]);
 assert.ok(result.playingDraws>=5,'播放中应持续绘制新视频帧');
 assert.ok(result.cameraDraws>=2,'转动相机时应持续绘制');
 if(!process.env.DESKVERSE_PERF_BASELINE){
  assert.equal(result.idleDraws,0,'暂停后静止场景应停止绘制');
  assert.deepEqual([result.idleShadows,result.playingShadows,result.cameraShadows],[0,0,0],'仅视频和镜头变化时应复用阴影');
  assert.equal(result.maxCanvasWidth,3840,'4K 导出恢复 DPR 时不得放大导出缓冲区');
 }
} finally {await browser.close();}
