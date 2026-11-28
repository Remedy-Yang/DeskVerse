import assert from 'node:assert/strict';
import {mkdir, readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PNG}=await import(process.env.PNGJS_MODULE||'pngjs');
const base=process.env.DESKVERSE_URL||'http://127.0.0.1:8002';
const output=resolve('.deskverse/qa');
await mkdir(output,{recursive:true});
const fixture=await readFile('dist/assets/demo-lamp.glb');
const photoBytes=await readFile('models/04-生活摆件/杯子/尺寸图.jpg');
const tiny=new PNG({width:1,height:1});tiny.data.set([24,128,240,255]);
const secondBytes=PNG.sync.write(tiny);
const firstPhoto={name:'杯子正面.jpg',mimeType:'image/jpeg',buffer:photoBytes};
const secondPhoto={name:'杯子侧面.png',mimeType:'image/png',buffer:secondBytes};
const paddedPhoto=(name,size)=>{const buffer=Buffer.alloc(size);secondBytes.copy(buffer);return {name,mimeType:'image/png',buffer};};
const expectedImages=[photoBytes.toString('base64'),secondBytes.toString('base64')];
const testKey='mock-ui-session-key';
let configured=false,keySaves=0;
const config=()=>({configured,sessionKey:configured,csrf:'mock-only',provider:'rodin',tier:'Regular'});
const waitPreviews=async(page,count)=>{
 await page.waitForFunction(count=>document.querySelectorAll('#photo-previews figure.photo-thumbnail').length===count,count);
 await page.locator('#photo-previews img').evaluateAll(images=>Promise.all(images.map(image=>image.decode())));
 assert.deepEqual(await page.locator('[data-remove-photo]').evaluateAll(buttons=>buttons.map(button=>button.getAttribute('data-remove-photo'))),Array.from({length:count},(_,index)=>String(index)));
 assert.match(await page.locator('#photo-filename').innerText(),new RegExp(String(count)));
};
const browser=await chromium.launch({channel:'chrome',headless:true});
let submissions=0,historyReads=0,localLookups=0;
const jobs=new Map(),polls=new Map(),consoleErrors=[];
const reusedId='00000000-0000-4000-8000-000000000123';let requestId,recoveryLookups=0;
const failedId='00000000-0000-4000-8000-000000000456',inFlightId='00000000-0000-4000-8000-000000000789';
let retryLookupId=null,failLookup=false;
let failNextConfig=false;
let beforeConfigRead;
let releaseRecovery;
let recoveryGate=new Promise(resolve=>{releaseRecovery=resolve;});
let releaseResubmission=()=>{},resubmissionStarted;
const resubmissionPending=new Promise(resolve=>{resubmissionStarted=resolve;});
const resubmissionGate=new Promise(resolve=>{releaseResubmission=resolve;});
let importRace;
const gate=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
try{
 const context=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1,acceptDownloads:true});
 await context.route('**/api/generation/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(path.endsWith('/config')){
   if(request.method()==='POST'){
    assert.equal(request.headers()['x-deskverse-token'],'mock-only');
    assert.deepEqual(request.postDataJSON(),{apiKey:testKey});configured=true;keySaves++;
   }else{
    assert.equal(request.method(),'GET');
    if(failNextConfig){failNextConfig=false;return route.fulfill({status:503,json:{error:'模拟配置查询失败'}});}
    if(beforeConfigRead){
     const gate=beforeConfigRead, snapshot=config();beforeConfigRead=null;
     gate.started();await gate.release;
     return route.fulfill({json:snapshot});
    }
   }
   return route.fulfill({json:config()});
  }
  if(path.endsWith('/jobs')&&request.method()==='GET'){historyReads++;return route.fulfill({json:{jobs:[...jobs.values()]}});}
  if(path.endsWith('/jobs')&&request.method()==='POST'){
   const payload=request.postDataJSON();assert.equal('image' in payload,false);assert.equal(request.headers()['x-deskverse-token'],'mock-only');
   if(payload.reuseOnly===true){
    localLookups++;assert.equal('confirmed' in payload,false);
    if(importRace){
     assert.deepEqual(payload.images,expectedImages);assert.equal(payload.name,'保温杯测试');
     importRace.aliases.push(payload.id);
     return route.fulfill({status:502,json:{error:'模拟查找响应丢失'}});
    }
    if(payload.images[0]===expectedImages[1]){
     assert.deepEqual(payload.images,[...expectedImages].reverse());
     if(configured)retryLookupId=payload.id;
     return route.fulfill({status:202,json:configured?{id:inFlightId,name:'在途任务',status:'downloading',imageCount:2,consumed:.5}:{id:failedId,name:'失败任务',status:'failed',imageCount:2,consumed:.5,error:'GLB 超限'}});
    }
    assert.deepEqual(payload.images,expectedImages);
    const existing=jobs.get(reusedId);
    return existing?route.fulfill({status:202,json:existing}):route.fulfill({status:404,json:{error:'未找到与所选照片内容和顺序一致的本机任务。'}});
   }
   if(importRace){
    assert.equal(configured,true);assert.equal(payload.confirmed,true);assert.deepEqual(payload.images,expectedImages);
    importRace.aliases.push(payload.id);submissions++;
    return route.fulfill({status:502,json:{error:'模拟提交响应丢失'}});
   }
   if(retryLookupId){
    assert.equal(configured,true);assert.equal(payload.confirmed,true);assert.deepEqual(payload.images,[...expectedImages].reverse());
    assert.notEqual(payload.id,retryLookupId);assert.notEqual(payload.id,inFlightId);submissions++;
    return route.fulfill({status:202,json:{id:payload.id,name:'重新生成的模型',status:'ready',imageCount:2,modelUrl:'/assets/demo-lamp.glb'}});
   }
   assert.deepEqual(payload.images,expectedImages);assert.equal(configured,true);submissions++;assert.equal(payload.confirmed,true);
   if(submissions===3){
    resubmissionStarted();await resubmissionGate;
    const existing=jobs.get(reusedId);existing.status='ready';existing.modelUrl='/assets/demo-lamp.glb';
    return route.fulfill({status:202,json:existing});
   }
   requestId=payload.id;const job={id:reusedId,name:payload.name,imageCount:payload.images.length,status:'submitting',consumed:.5,created:Date.now()/1000,error:''};jobs.set(job.id,job);return route.fulfill({status:502,json:{error:'模拟提交响应丢失'}});
  }
  if(path.includes('/jobs/')){
   const id=path.split('/').at(-1);
   if(importRace?.aliases.includes(id)){
    await (id===importRace.aliases[0]?importRace.oldAlias:importRace.newAlias).promise;
    return route.fulfill({json:{id:reusedId,name:'鼠标',status:'ready',modelUrl:'/assets/demo-lamp.glb'}});
   }
   if(id===inFlightId)return route.fulfill({json:{id,name:'在途任务',status:failLookup?'failed':'downloading',imageCount:2,consumed:.5,error:failLookup?'GLB 超限':''}});
   if(id===requestId){
    if(++recoveryLookups===1)return route.fulfill({status:404,json:{error:'暂未找到任务'}});
    await recoveryGate;
   }
   const job=jobs.get(id===requestId?reusedId:id);assert.ok(job);const count=(polls.get(job.id)||0)+1;polls.set(job.id,count);
   // 仅生成任务使用模拟；模型指向同源静态 fixture，避免 Chrome 取消拦截响应的下载。
   job.status=count===1?'queued':count===2?'generating':'ready';if(job.status==='ready')job.modelUrl='/assets/demo-lamp.glb';return route.fulfill({json:job});
  }
  throw new Error('Unexpected generation route: '+path);
 });
 const page=await context.newPage();page.on('pageerror',error=>consoleErrors.push(error.message));
 page.on('console',message=>{if(message.type()==='error')consoleErrors.push(message.text());});
 let leavingPage=false;
 const reload=async()=>{leavingPage=true;try{await page.reload({waitUntil:'networkidle'});}finally{leavingPage=false;}};
 page.on('requestfailed',request=>{
  const error=request.failure()?.errorText;
  // 刷新或关闭会取消尚未结束的内置显示器视频，不是建模请求失败。
  if(leavingPage&&request.resourceType()==='media'&&new URL(request.url()).pathname==='/assets/monitor-loop.mp4'&&error==='net::ERR_ABORTED')return;
  consoleErrors.push(request.url()+' '+error);
 });
 await page.goto(base,{waitUntil:'networkidle'});
 await page.waitForFunction(()=>window.deskverse?.getState().objects.length===3&&document.getElementById('loading').hidden,null,{timeout:60000});
 assert.equal(await page.locator('.generation-job').count(),0);
 await page.locator('#photo-open').click();
 await page.locator('#photo-dialog').waitFor({state:'visible'});
 assert.equal(await page.locator('#photo-submit').isDisabled(),true);
 assert.equal(await page.locator('#photo-input').getAttribute('multiple')!==null,true);
 await page.locator('#photo-input').setInputFiles(firstPhoto);await waitPreviews(page,1);
 await page.locator('#photo-input').setInputFiles(secondPhoto);await waitPreviews(page,2);
 const secondSource=await page.locator('#photo-previews img').nth(1).getAttribute('src');
 await page.locator('[data-remove-photo="0"]').click();await waitPreviews(page,1);
 assert.equal(await page.locator('#photo-previews img').getAttribute('src'),secondSource);
 await page.locator('[data-remove-photo="0"]').click();await page.waitForFunction(()=>document.querySelectorAll('#photo-previews figure.photo-thumbnail').length===0);
 await page.locator('#photo-input').setInputFiles([firstPhoto,secondPhoto]);await waitPreviews(page,2);
 const originalSources=await page.locator('#photo-previews img').evaluateAll(images=>images.map(image=>image.src));
 // 每种超限必须拒绝整个追加批次，原有选择和顺序都不能改变。
 for(const [files,message] of [
  [Array.from({length:4},(_,index)=>({...secondPhoto,name:`额外视角${index}.png`})),/5/],
  [[paddedPhoto('单张超限.png',20*1024*1024+1)],/20/],
  [Array.from({length:3},(_,index)=>paddedPhoto(`总量超限${index}.png`,15*1024*1024)),/40/]
 ]){
  await page.locator('#photo-input').setInputFiles(files);
  await page.locator('#photo-error').waitFor({state:'visible'});assert.match(await page.locator('#photo-error').innerText(),message);
  await waitPreviews(page,2);assert.deepEqual(await page.locator('#photo-previews img').evaluateAll(images=>images.map(image=>image.src)),originalSources);
  assert.equal(submissions,0);
 }
 await page.locator('#photo-name').fill('保温杯测试');
 // 没有密钥时只查本机；未匹配不能转为付费生成。
 assert.equal(await page.locator('#photo-consent').isHidden(),true);
 const lookup=page.getByRole('button',{name:'查找本机任务'});
 await lookup.click();
 await page.locator('#photo-error').waitFor({state:'visible'});
 assert.match(await page.locator('#photo-error').innerText(),/未找到.*本机任务/);
 assert.equal(localLookups,1);assert.equal(submissions,0);
 // 先卡住重开时读取的旧配置，再保存密钥；迟到的 GET 不能隐藏付费确认栏。
 await page.locator('#photo-close').click();
 let releaseConfigRead,configReadStarted;
 const configReadPending=new Promise(resolve=>{configReadStarted=resolve;});
 beforeConfigRead={started:configReadStarted,release:new Promise(resolve=>{releaseConfigRead=resolve;})};
 await page.locator('#photo-open').click();await configReadPending;
 const settings=page.locator('#generation-key-settings');if(!await settings.evaluate(element=>element.open))await settings.locator('summary').click();
 assert.equal(await page.locator('#generation-key').getAttribute('type'),'password');
 await page.locator('#generation-key').fill(testKey);
 await page.locator('#generation-key-save').click();
 await page.waitForFunction(()=>document.getElementById('generation-key').value===''&&!document.getElementById('photo-consent').disabled);
 assert.equal(keySaves,1);assert.equal(configured,true);assert.ok((await page.locator('#generation-key-message').innerText()).trim());
 releaseConfigRead();await page.waitForLoadState('networkidle');
 assert.match(await page.locator('#generation-config').textContent(),/自定义密钥已启用/);
 assert.equal(await page.locator('#photo-consent').isVisible(),true);
 // 配置成功后仍必须遵守 consent gate。
 assert.equal(await page.locator('#photo-submit').isDisabled(),true);assert.equal(submissions,0);
 await page.screenshot({path:resolve(output,'photo-dialog-desktop.png'),fullPage:true});
 await page.locator('#photo-consent').check();
 await page.locator('#photo-submit').click();
 await page.locator('#photo-error').waitFor({state:'visible'});
 await page.locator('#photo-close').click();
 failNextConfig=true;await page.locator('#photo-open').click();
 await page.locator('#generation-key').fill('新弹窗的草稿');
 await page.waitForFunction(()=>document.getElementById('generation-config').textContent==='模拟配置查询失败');
 releaseRecovery();
 assert.equal(await page.locator('#photo-error').isHidden(),true);
 await page.waitForFunction(()=>document.querySelectorAll('.generation-job a').length===1,null,{timeout:40000});
 assert.equal(submissions,1);
 assert.equal(await page.locator('#photo-dialog').isVisible(),true);
 assert.equal(await page.locator('#generation-key').inputValue(),'新弹窗的草稿');
 await page.locator('#photo-close').click();
 await page.waitForFunction(()=>window.deskverse.getState().objects.some(item=>item.name==='保温杯测试'));
 const generated=await page.evaluate(()=>window.deskverse.getState().objects.find(item=>item.name==='保温杯测试'));
 assert.deepEqual(generated.dimensionsCm.map(n=>+n.toFixed(3)),[7.5,24,7.6]);assert.equal(generated.calibrated,false);assert.equal(generated.referenceSize.category,'cup');
 assert.equal(await page.locator('#reference-options button').count(),3);assert.equal(await page.locator('#size-chart-button').isEnabled(),true);
 assert.equal(await page.locator('.generation-job').count(),1);
 assert.match(await page.locator('.generation-job').innerText(),/已在场景中/);
 assert.equal(await page.locator('.generation-job a').getAttribute('download'),'DeskVerse-'+[...jobs.keys()][0]+'.glb');
 const [download]=await Promise.all([page.waitForEvent('download'),page.locator('.generation-job a').click()]);
 assert.equal(download.suggestedFilename(),'DeskVerse-'+[...jobs.keys()][0]+'.glb');
 const stream=await download.createReadStream();assert.ok(stream);const chunks=[];for await(const chunk of stream)chunks.push(chunk);
 assert.deepEqual(Buffer.concat(chunks),fixture,'浏览器实际下载的 GLB 字节必须与 fixture 一致');assert.equal(await download.failure(),null);
 await page.screenshot({path:resolve(output,'photo-result-desktop.png'),fullPage:true});
 const canvas=page.locator('#viewport canvas');const rendered=PNG.sync.read(await canvas.screenshot());let nonblank=0;
 const background=rendered.data.subarray(0,3);for(let index=0;index<rendered.data.length;index+=4){if(Math.abs(rendered.data[index]-background[0])+Math.abs(rendered.data[index+1]-background[1])+Math.abs(rendered.data[index+2]-background[2])>75)nonblank++;}
 assert.ok(nonblank>1000,'3D canvas must contain visible scene pixels');
 // 同一页面仍可手动放回模型；刷新不恢复任务，也不重新导入或提交。
 await page.locator('#delete-object').click();
 await page.waitForFunction(()=>window.deskverse.getState().objects.length===3);
 await page.locator('.generation-job button').click();
 await page.waitForFunction(()=>window.deskverse.getState().objects.length===4,null,{timeout:15000});
 await reload();await page.waitForFunction(()=>window.deskverse?.getState().objects.length===3&&document.getElementById('loading').hidden,null,{timeout:60000});
 assert.equal(await page.locator('.generation-job').count(),0);assert.equal(submissions,1);
 // 旧别名晚于同组照片的再次提交；已删除的模型不能被旧回复放回来。
 recoveryGate=new Promise(resolve=>{releaseRecovery=resolve;});recoveryLookups=0;
 await page.locator('#photo-open').click();
 await page.locator('#photo-input').setInputFiles([firstPhoto,secondPhoto]);
 await page.locator('#photo-consent').check();await page.locator('#photo-submit').click();
 await page.locator('#photo-error').waitFor({state:'visible'});
 await page.locator('[data-remove-photo="1"]').click();
 await page.locator('#photo-input').setInputFiles(secondPhoto);
 await page.locator('#photo-category').selectOption('bottle');
 await page.locator('#photo-consent').check();await page.locator('#photo-submit').click();
 await resubmissionPending;
 const oldReply=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/generation/jobs/'+requestId&&response.ok());
 releaseRecovery();await (await oldReply).finished();
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.equal(await page.locator('.generation-job a').count(),0);
 assert.equal(await page.evaluate(()=>window.deskverse.getState().objects.length),3);
 releaseResubmission();
 await page.waitForFunction(()=>window.deskverse.getState().objects.length===4);
 assert.equal(await page.evaluate(()=>window.deskverse.getState().objects.at(-1).referenceSize.category),'bottle');
 await page.locator('#delete-object').click();
 await page.waitForFunction(()=>window.deskverse.getState().objects.length===3);
 await page.waitForFunction(()=>document.querySelectorAll('.generation-job').length===1);
 assert.equal(await page.locator('.generation-job button').isEnabled(),true);
 assert.equal(await page.evaluate(()=>window.deskverse.getState().objects.length),3);
 // 未确认提交的表单取消后不产生调用。
 await page.locator('#photo-open').click();if(!await settings.evaluate(element=>element.open))await settings.locator('summary').click();
 await page.locator('#generation-key').fill('must-clear-on-close');await page.locator('#photo-close').click();
 await page.waitForFunction(()=>document.getElementById('generation-key').value==='');
 assert.equal(submissions,3);assert.equal(keySaves,1);
 // 重新打开后先读到可用密钥；代理随后拒绝它，不刷新已打开的对话框。
 configured=false;
 await reload();
 await page.waitForFunction(()=>window.deskverse?.getState().objects.length===3&&document.getElementById('loading').hidden,null,{timeout:60000});
 assert.equal(await page.locator('.generation-job').count(),0);
 assert.match(await page.locator('#generation-config').textContent(),/没有可用的 Rodin 密钥/);
 configured=true;
 const configResponse=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/generation/config'&&response.request().method()==='GET');
 await page.locator('#photo-open').click();
 assert.equal((await (await configResponse).json()).configured,true);
 await page.waitForFunction(()=>document.getElementById('generation-config').textContent.includes('自定义密钥已启用'));
 configured=false;
 await page.locator('#photo-input').setInputFiles([secondPhoto,firstPhoto]);
 assert.equal(await page.locator('#photo-consent').isVisible(),true);
 await lookup.click();
 await page.locator('#photo-error').waitFor({state:'visible'});
 assert.match(await page.locator('#photo-error').innerText(),/GLB 超限/);
 assert.match(await page.locator('.generation-job').textContent(),/已消耗 0\.5 积分/);
 await page.locator('[data-remove-photo="0"]').click();
 await page.locator('[data-remove-photo="0"]').click();
 await page.locator('#photo-input').setInputFiles([firstPhoto,secondPhoto]);
 assert.equal(await page.locator('#photo-consent').isChecked(),false);
 assert.equal(await page.locator('#photo-submit').isDisabled(),true);
 await lookup.click();
 await page.waitForFunction(()=>window.deskverse.getState().objects.length===4);
 assert.equal(await page.locator('.generation-job a').getAttribute('download'),'DeskVerse-'+reusedId+'.glb');
 assert.equal(submissions,3);assert.equal(localLookups,3);
 // 查到的在途任务失败后，不重选照片即可显式提交，且不能复用查找编号。
 configured=true;
 await page.locator('#photo-open').click();
 await page.locator('[data-remove-photo="0"]').click();
 await page.locator('[data-remove-photo="0"]').click();
 await page.locator('#photo-input').setInputFiles([secondPhoto,firstPhoto]);
 await lookup.click();
 await page.locator('#photo-dialog').waitFor({state:'hidden'});
 await page.locator('#photo-open').click();
 await page.locator('#photo-consent').check();
 assert.equal(await page.locator('#photo-submit').isDisabled(),true);
 failLookup=true;
 await page.waitForFunction(()=>!document.getElementById('photo-submit').disabled);
 assert.equal(submissions,3);
 await page.locator('#photo-submit').click();
 await page.waitForFunction(()=>window.deskverse.getState().objects.length===5);
 assert.equal(submissions,4);
 // 本机查找响应丢失时，正在下载的同组模型仍采用本次名称预览的类别。
 await reload();
 await page.waitForFunction(()=>window.deskverse?.getState().objects.length===3&&document.getElementById('loading').hidden,null,{timeout:60000});
 importRace={aliases:[],oldAlias:gate(),newAlias:gate(),glb:gate(),downloading:gate()};
 await page.route('**/assets/demo-lamp.glb',async route=>{
  importRace.downloading.resolve();await importRace.glb.promise;
  await route.fulfill({body:fixture,contentType:'model/gltf-binary'});
 },{times:1});
 await page.locator('#photo-open').click();
 await page.locator('#photo-input').setInputFiles([firstPhoto,secondPhoto]);
 await page.locator('#photo-category').selectOption('bottle');
 await page.locator('#photo-consent').check();await page.locator('#photo-submit').click();
 await page.locator('#photo-error').waitFor({state:'visible'});
 await page.locator('#photo-close').click();importRace.oldAlias.resolve();await importRace.downloading.promise;
 await page.locator('#photo-open').click();
 await page.locator('[data-remove-photo="1"]').click();await page.locator('#photo-input').setInputFiles(secondPhoto);
 await page.locator('#photo-name').fill('保温杯测试');await page.locator('#photo-category').selectOption('auto');
 assert.match(await page.locator('#photo-reference-size').textContent(),/保温杯.*7\.5 × 24 × 7\.6 cm/);
 await lookup.click();
 await page.locator('#photo-error').waitFor({state:'visible'});
 assert.equal(importRace.aliases.length,2);
 await page.locator('#photo-close').click();importRace.glb.resolve();
 await page.waitForFunction(()=>window.deskverse.getState().objects.length===4);
 const placed=await page.evaluate(()=>window.deskverse.getState().objects.at(-1));
 assert.equal(placed.name,'鼠标');assert.equal(placed.referenceSize.category,'cup');
 assert.deepEqual(placed.dimensionsCm.map(value=>+value.toFixed(3)),[7.5,24,7.6]);
 // 新付费请求已发起但响应未到；之后的手动改类和删除不能被别名回复撤销。
 await page.locator('#photo-open').click();
 await page.locator('[data-remove-photo="1"]').click();await page.locator('#photo-input').setInputFiles(secondPhoto);
 await page.locator('#photo-category').selectOption('bottle');
 await page.locator('#photo-consent').check();await page.locator('#photo-submit').click();
 await page.locator('#photo-error').waitFor({state:'visible'});
 assert.equal(importRace.aliases.length,3);
 await page.locator('#photo-close').click();
 await page.locator('#reference-category').selectOption('mug');
 await page.locator('#delete-object').click();
 await page.waitForFunction(()=>window.deskverse.getState().objects.length===3);
 importRace.newAlias.resolve();
 await page.waitForFunction(()=>document.querySelectorAll('.generation-job').length===1);
 assert.equal(await page.locator('.generation-job button').isEnabled(),true);
 assert.equal(await page.evaluate(()=>window.deskverse.getState().objects.length),3);
 await page.locator('.generation-job button').click();
 await page.waitForFunction(()=>window.deskverse.getState().objects.length===4);
 assert.equal(await page.evaluate(()=>window.deskverse.getState().objects.at(-1).referenceSize.category),'mug');
 // 用真实导出文件恢复照片模型，页面任务列表仍为空。
 const [layoutDownload]=await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);
 const layoutStream=await layoutDownload.createReadStream();const layoutChunks=[];
 for await(const chunk of layoutStream)layoutChunks.push(chunk);
 await reload();
 await page.waitForFunction(()=>window.deskverse?.getState().objects.length===3&&document.getElementById('loading').hidden,null,{timeout:60000});
 await page.locator('[data-workspace="b"]').click();await page.locator('[data-workspace="a"]').click();
 await page.locator('#layout-input').setInputFiles([
  {name:layoutDownload.suggestedFilename(),mimeType:'application/json',buffer:Buffer.concat(layoutChunks)},
  {name:'DeskVerse-'+reusedId+'.glb',mimeType:'model/gltf-binary',buffer:fixture}
 ]);
 await page.waitForFunction(()=>window.deskverse.getState().objects.length===4&&document.getElementById('loading').hidden);
 assert.equal(await page.locator('.generation-job').count(),0);
 const restoredId=await page.evaluate(source=>window.deskverse.getState().objects.find(item=>item.sourceFile===source).id,'DeskVerse-'+reusedId+'.glb');
 await page.evaluate(id=>window.deskverse.select(id),restoredId);
 importRace.oldAlias=gate();importRace.aliases.length=0;
 await page.locator('#photo-open').click();
 await page.locator('#photo-input').setInputFiles([firstPhoto,secondPhoto]);
 await page.locator('#photo-name').fill('保温杯测试');await lookup.click();
 await page.locator('#photo-error').waitFor({state:'visible'});await page.locator('#photo-close').click();
 await page.locator('#reference-category').selectOption('mouse');
 await page.locator('#delete-object').click();
 await page.waitForFunction(()=>window.deskverse.getState().objects.length===3);
 importRace.oldAlias.resolve();
 await page.locator('.generation-job a').waitFor({state:'visible'});
 assert.equal(await page.locator('.generation-job button').isEnabled(),true);
 await page.locator('.generation-job button').click();
 await page.waitForFunction(()=>window.deskverse.getState().objects.length===4);
 assert.equal(await page.evaluate(()=>window.deskverse.getState().objects.at(-1).referenceSize.category),'mouse');
 // 在 B 请求手动放置，等待 GLB 时往返 A/B 不应取消该操作。
 importRace.glb=gate();importRace.downloading=gate();
 await page.route('**/assets/demo-lamp.glb',async route=>{
  importRace.downloading.resolve();await importRace.glb.promise;
  await route.fulfill({body:fixture,contentType:'model/gltf-binary'});
 },{times:1});
 await page.locator('[data-workspace="b"]').click();
 await page.locator('.generation-job button').click();await importRace.downloading.promise;
 await page.locator('[data-workspace="a"]').click();
 assert.equal(await page.evaluate(()=>window.deskverse.getState().objects.length),4);
 await page.locator('[data-workspace="b"]').click();importRace.glb.resolve();
 await page.waitForFunction(()=>{const state=window.deskverse.getState();return state.workspace.id==='b'&&state.objects.length===4;});
 leavingPage=true;
 await page.close();
 const mobile=await context.newPage();await mobile.setViewportSize({width:390,height:844});mobile.on('pageerror',error=>consoleErrors.push(error.message));
 await mobile.goto(base,{waitUntil:'networkidle'});
 await mobile.waitForFunction(()=>window.deskverse?.getState().objects.length===3&&document.getElementById('loading').hidden,null,{timeout:60000});
 assert.equal(await mobile.locator('.generation-job').count(),0);
 await mobile.locator('#toggle-assets').click();await mobile.locator('#photo-open').click();await mobile.locator('#photo-input').setInputFiles(firstPhoto);await mobile.locator('#photo-input').setInputFiles(secondPhoto);await waitPreviews(mobile,2);
 const fit=await mobile.locator('#photo-dialog').evaluate(element=>{const box=element.getBoundingClientRect();return {left:box.left,right:box.right,width:window.innerWidth,scroll:element.scrollWidth,client:element.clientWidth};});
 assert.ok(fit.left>=0&&fit.right<=fit.width&&fit.scroll<=fit.client+1,'Mobile dialog must fit viewport without horizontal overflow');
 await mobile.screenshot({path:resolve(output,'photo-dialog-mobile.png'),fullPage:true});
 assert.equal(submissions,6);assert.equal(localLookups,6);assert.ok(recoveryLookups>=3);assert.equal(historyReads,0);assert.deepEqual(consoleErrors.filter(error=>!['502','404','503'].some(status=>error.includes('status of '+status))),[]);
 await context.close();
 console.log('Photo UI verified: consent, alias recovery, lookup category, restored layout deletion and manual category, and queued placement across A/B switches.');
 console.log('All Rodin routes were mocked. No paid generation was submitted. Evidence:',output);
}catch(error){
 releaseRecovery();
 releaseResubmission();
 importRace?.oldAlias.resolve();importRace?.glb.resolve();importRace?.newAlias.resolve();
 console.error('Browser diagnostics:',consoleErrors);
 for(const context of browser.contexts())for(const page of context.pages()){
  console.error(await page.evaluate(()=>({fatal:document.getElementById('fatal-message')?.textContent,toast:document.getElementById('toast')?.textContent,objects:window.deskverse?.getState().objects.length})).catch(()=>({})));
  await page.screenshot({path:resolve(output,'photo-failure.png'),fullPage:true}).catch(()=>{});
 }
 throw error;
}finally{await browser.close();}
