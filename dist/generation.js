import {REFERENCE_PROFILES,inferCategory,profileFor,referenceLabel} from './reference.js';
const $=id=>document.getElementById(id);
const labels={submitting:'提交中',queued:'排队中',generating:'正在建模',downloading:'下载中',ready:'GLB 已就绪',failed:'生成失败',uncertain:'提交结果待核对'};
const running=job=>['submitting','queued','generating','downloading'].includes(job.status);

export async function initPhotoGeneration({importModel,photoCategories,nextPhotoAction,toast}){
 let config=null,requestId=null,lookedUpId=null,submitting=false,polling=false,savingKey=false;
 let configVersion=0,dialogVersion=0;
 let workspaceId,scenePhotos=new Set();
 const photos=[];
 const jobs=new Map(),placements=new Map(),importing=new Set(),preparedFiles=new Map();
 const pendingSubmissions=new Map(),latestIntent=new Map(),jobGroups=new Map(),removedThrough=new Map();
 const dialog=$('photo-dialog'),submit=$('photo-submit'),lookup=$('photo-lookup');
 const category=$('photo-category');category.replaceChildren(new Option('自动','auto'),...REFERENCE_PROFILES.map(profile=>new Option(profile.name,profile.id)));
 const resolveCategory=(value,name)=>value==='auto'?inferCategory(name):value;
 function updateReference(){const profile=profileFor(resolveCategory(category.value,$('photo-name').value));$('photo-reference-size').textContent=profile.name+' · '+referenceLabel(profile.sizes[profile.defaultIndex][1])+'（参考）';}
 category.onchange=updateReference;updateReference();
 async function api(path,options={}){
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),35000);
  try{const response=await fetch('/api/generation/'+path,{cache:'no-store',signal:controller.signal,...options});
   if(!(response.headers.get('content-type')||'').includes('application/json'))throw new Error('照片建模需使用 python3 start.py 启动，静态预览服务不支持。');
   const data=await response.json();if(!response.ok)throw Object.assign(new Error(data.error||'本机建模服务不可用。'),{status:response.status});return data;
  }catch(error){if(error.name==='AbortError')throw new Error('本机服务响应超时。');throw error;}finally{clearTimeout(timeout);}
 }
 function updateSubmit(){
  const found=jobs.get(lookedUpId),submitted=jobs.has(requestId)||!!found&&found.status!=='failed';
  const configured=!!config?.configured,consent=$('photo-consent'),busy=!!submitting;
  lookup.disabled=!config?.csrf||!photos.length||busy||savingKey||submitted;
  submit.disabled=lookup.disabled||!configured||!consent.checked||!$('photo-name').value.trim();
  lookup.textContent=submitting==='lookup'?'正在查找…':'查找本机任务';
  $('photo-submit-label').textContent=submitting==='generate'?'正在提交…':submitted?'该任务已提交':'确认并生成';
  $('photo-consent-row').hidden=!configured;consent.disabled=!configured||busy;if(!configured)consent.checked=false;
  $('photo-choose').disabled=busy;$('photo-name').disabled=busy;category.disabled=busy;$('generation-key-save').disabled=!config?.csrf||busy||savingKey;$('generation-key').disabled=busy||savingKey;for(const button of $('photo-previews').querySelectorAll('button'))button.disabled=busy;
 }
 function showError(message){$('photo-error').textContent=message;$('photo-error').hidden=!message;}
 function renderPhotos(){
  const list=$('photo-previews');list.replaceChildren();
  photos.forEach(({file,url},index)=>{const item=document.createElement('figure');item.className='photo-thumbnail';const image=document.createElement('img');image.src=url;image.alt='参考照片 '+(index+1)+'：'+file.name;const caption=document.createElement('figcaption');caption.textContent=(index+1)+' · '+file.name;const remove=document.createElement('button');remove.type='button';remove.dataset.removePhoto=index;remove.textContent='×';remove.setAttribute('aria-label','移除照片 '+(index+1)+'：'+file.name);remove.onclick=()=>{if(submitting)return;URL.revokeObjectURL(photos[index].url);photos.splice(index,1);selectionChanged();};item.append(image,caption,remove);list.append(item);});
  $('photo-filename').textContent=photos.length?'已选 '+photos.length+' / 5 张 · '+(photos.reduce((sum,item)=>sum+item.file.size,0)/1024/1024).toFixed(1)+' MB':'尚未选择照片 · 最多 5 张';
 }
 function selectionChanged(){requestId=photos.length?crypto.randomUUID():null;lookedUpId=null;$('photo-consent').checked=false;showError('');renderPhotos();updateSubmit();}
 function queuePlacement(id,order){
  if(order>(removedThrough.get(id)||0)&&order>(placements.get(id)||0))placements.set(id,order);
 }
 function flushImports(){
  if(submitting||dialog.open||importing.size)return;
  for(const id of placements.keys()){
   const job=jobs.get(id);
   if(job?.status!=='ready')continue;
   if(scenePhotos.has(id)){placements.delete(id);preparedFiles.delete(id);continue;}
   void importJob(job);break;
  }
 }
 async function importJob(job){
  importing.add(job.id);renderJobs();
  try{
   let file=preparedFiles.get(job.id);
   if(!file){
    const response=await fetch(job.modelUrl);if(!response.ok)throw new Error('GLB 尚未下载完成。');
    file=new File([await response.blob()],'DeskVerse-'+job.id+'.glb',{type:'model/gltf-binary'});
   }
   if(!placements.has(job.id)||scenePhotos.has(job.id)){placements.delete(job.id);preparedFiles.delete(job.id);return;}
   // 下载完成不等于可以入场：先等用户结束照片操作，再使用同组照片的最新意图。
   if(submitting||dialog.open){preparedFiles.set(job.id,file);return;}
   preparedFiles.delete(job.id);
   const intent=latestIntent.get(jobGroups.get(job.id)),saved=photoCategories.get(job.id);
   const preference=intent&&(!saved||intent.order>saved.order)?intent:saved;
   const categoryId=preference?.categoryId??inferCategory(job.name);
   $('photo-open').disabled=true;
   if(!await importModel(file,{...job,categoryId}))throw new Error('模型暂未导入，请稍后点击放入场景重试。');
   if(preference&&preference.order>(photoCategories.get(job.id)?.order||0))photoCategories.set(job.id,preference);
   placements.delete(job.id);toast(job.name+' 已放入场景，请确认真实尺寸。');
  }catch(error){placements.delete(job.id);toast(error.message);}finally{$('photo-open').disabled=false;importing.delete(job.id);renderJobs();flushImports();}
 }
 function renderJobs(){
  const list=$('generation-jobs');list.replaceChildren();
  for(const job of jobs.values()){
   const placed=scenePhotos.has(job.id);
   const row=document.createElement('div');row.className='generation-job';
   const title=document.createElement('strong');title.textContent=job.name;
   const status=document.createElement('span');status.className='generation-job-status';status.textContent=importing.has(job.id)?'正在放入场景':placed?'已在场景中':labels[job.status]||'等待查询';
   row.append(title,status);
   const views=document.createElement('small');views.textContent=(job.imageCount||1)+' 张参考照片 · 一个模型';row.append(views);
   if(job.consumed!==null&&job.consumed!==undefined){const credits=document.createElement('small');credits.textContent='已消耗 '+job.consumed+' 积分';row.append(credits);}
   if(job.error){const error=document.createElement('small');error.className='generation-job-error';error.textContent=job.error;row.append(error);}
   if(running(job))row.setAttribute('aria-busy','true');
   if(job.status==='ready'){
    const actions=document.createElement('div');actions.className='generation-job-actions';
    const add=document.createElement('button');add.type='button';add.className='text-button';add.textContent=placed?'已放置':'放入场景';add.disabled=importing.has(job.id)||placed;add.onclick=()=>{queuePlacement(job.id,nextPhotoAction());flushImports();};
    const download=document.createElement('a');download.href=job.modelUrl;download.download='DeskVerse-'+job.id+'.glb';download.textContent='下载 GLB';actions.append(add,download);row.append(actions);
   }
   if(job.status==='uncertain'){const note=document.createElement('small');note.textContent='请在 Rodin 控制台核对，避免重复扣费。';row.append(note);}
   list.append(row);
  }
 }
 function renderConfig(){
  $('generation-config').textContent=config.configured?(config.sessionKey?'本次自定义密钥已启用':'Rodin 已配置')+' · 生成按账户 API 价格计费':'没有可用的 Rodin 密钥。仍可用原照片查找本机任务，不上传到 Rodin，也不扣费。';
  if(!config.configured)$('generation-key-settings').open=true;updateSubmit();
 }
 async function loadConfig(){
  if(savingKey)return;
  const version=++configVersion;
  try{const latest=await api('config');if(version!==configVersion)return;config=latest;renderConfig();}
  catch(error){if(version!==configVersion)return;config=null;$('generation-config').textContent=error.message;updateSubmit();}
 }
 function showSubmissionResult(job,reuseOnly=false){
  if(job.status==='uncertain'){showError(job.error+' 请在 Rodin 控制台核对，本站不会自动重新提交。');}
  else if(job.status==='failed'){showError(job.error||'生成失败，请核对账户后重新选择照片。');}
  else{showError('');if(dialog.open)dialog.close();toast(reuseOnly?'已找到本机任务，可在当前页面查看进度或结果。':'任务已受理，可在当前页面查看进度或结果。');}
 }
 async function poll(){
  if(polling)return;polling=true;
  try{for(const job of [...jobs.values()]){
   if(jobs.get(job.id)!==job||!running(job))continue;
   try{
    let current=await api('jobs/'+job.id);
    // 前台操作先确认任务及类别；后台快照可以在下一轮重新读取。
    if(submitting||jobs.get(job.id)!==job)continue;
    const pending=pendingSubmissions.get(job.id),isCurrentForm=(pending?.reuseOnly?lookedUpId:requestId)===job.id;
    if(current.id!==job.id){
     jobs.delete(job.id);
     if(requestId===job.id)requestId=current.id;
     if(lookedUpId===job.id)lookedUpId=current.id;
     const order=placements.get(job.id);placements.delete(job.id);
     if(order)queuePlacement(current.id,order);
     const known=jobs.get(current.id);
     if(known&&!running(known))current=known;
    }
    if(pending){
     pendingSubmissions.delete(job.id);
     jobGroups.set(current.id,pending.group);
    }
    jobs.set(current.id,current);renderJobs();updateSubmit();
    if(pending&&isCurrentForm&&dialog.open&&pending.dialogVersion===dialogVersion)showSubmissionResult(current,pending.reuseOnly);
    if(['failed','uncertain'].includes(current.status))placements.delete(current.id);
   }
   catch(error){
    if(submitting||jobs.get(job.id)!==job)continue;
    const pending=pendingSubmissions.get(job.id);
    if(error.status===404&&pending?.reuseOnly){
     pendingSubmissions.delete(job.id);jobs.delete(job.id);placements.delete(job.id);
     if(lookedUpId===job.id){lookedUpId=null;updateSubmit();if(dialog.open&&pending.dialogVersion===dialogVersion)showError('未找到本次查找记录，可重新查找原照片。');}
    }else if(error.status===404)job.error='暂未找到此任务，仍会查询原编号，不会重发。';
    else job.error=error.message;
    renderJobs();
   }
  }}finally{polling=false;flushImports();}
 }
 $('photo-open').onclick=()=>{dialogVersion++;$('generation-key').value='';showError('');dialog.showModal();loadConfig();};
 $('photo-close').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{if(!dialog.open){$('generation-key').value='';flushImports();}});
 $('generation-key-form').onsubmit=async event=>{
  event.preventDefault();if(!config?.csrf||submitting||savingKey)return;
  const apiKey=$('generation-key').value.trim();const message=$('generation-key-message');
  if(!apiKey||apiKey.length>4096||/[^\x21-\x7e]/.test(apiKey)){message.textContent='请输入不含空白的有效 API Key。';return;}
  savingKey=true;++configVersion;message.textContent='正在配置本机服务…';updateSubmit();
  try{config=await api('config',{method:'POST',headers:{'Content-Type':'application/json','X-DeskVerse-Token':config.csrf},body:JSON.stringify({apiKey})});$('generation-key').value='';renderConfig();message.textContent='已启用，仅本次服务运行有效；密钥权限和额度将在生成时由 Rodin 校验。';}
  catch(error){message.textContent=error.message;}
  finally{savingKey=false;updateSubmit();}
 };
 $('photo-choose').onclick=()=>$('photo-input').click();
 $('photo-input').onchange=event=>{
  const files=Array.from(event.target.files||[]);event.target.value='';if(!files.length||submitting)return;
  if(photos.length+files.length>5){showError('同一物品最多选择 5 张照片，请先移除不需要的视角。');return;}
  if(files.some(file=>!['image/png','image/jpeg','image/webp'].includes(file.type)||!file.size||file.size>20*1024*1024)){showError('请选择 20 MB 以内的 PNG、JPG 或 WebP 照片。');return;}
  if([...photos.map(item=>item.file),...files].reduce((sum,file)=>sum+file.size,0)>40*1024*1024){showError('所选照片合计不能超过 40 MB，请压缩照片或移除部分视角。');return;}
  if(!photos.length&&!$('photo-name').value.trim()){$('photo-name').value=files[0].name.replace(/\.[^.]+$/,'');category.value='auto';updateReference();}
  photos.push(...files.map(file=>({file,url:URL.createObjectURL(file)})));selectionChanged();
 };
 $('photo-name').oninput=()=>{updateSubmit();updateReference();};$('photo-consent').onchange=updateSubmit;
 $('photo-form').onsubmit=event=>{event.preventDefault();return submitPhotos(false);};
 lookup.onclick=()=>submitPhotos(true);
 async function submitPhotos(reuseOnly){
  if((reuseOnly?lookup:submit).disabled)return;
  submitting=reuseOnly?'lookup':'generate';updateSubmit();showError('');
  // 本机查找的别名不能用于发起新的付费任务。
  const id=reuseOnly?crypto.randomUUID():requestId,csrf=config.csrf,name=$('photo-name').value.trim(),opened=dialogVersion;
  const intent={categoryId:resolveCategory(category.value,name),order:nextPhotoAction()};let sent=false,group;
  try{
   const images=[];for(const {file} of photos)images.push(await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(new Error('照片读取失败。'));reader.readAsDataURL(file);}));
   const imageHashes=[],encoder=new TextEncoder();
   for(const image of images){const digest=await crypto.subtle.digest('SHA-256',encoder.encode(image));imageHashes.push(Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join(''));}
   group=imageHashes.join(':');
   const options={method:'POST',headers:{'Content-Type':'application/json','X-DeskVerse-Token':csrf},body:JSON.stringify({id,name,images,...(reuseOnly?{reuseOnly:true}:{confirmed:true})})};
   sent=true;const job=await api('jobs',options);
   latestIntent.set(group,intent);
   pendingSubmissions.delete(job.id);
   if(reuseOnly)lookedUpId=job.id;else requestId=job.id;
   const known=jobs.get(job.id);
   if(known&&!running(known)&&running(job)){
    if(dialog.open&&opened===dialogVersion)showSubmissionResult(known,reuseOnly);
    return;
   }
   jobGroups.set(job.id,group);
   jobs.set(job.id,job);if(running(job)||job.status==='ready')queuePlacement(job.id,intent.order);renderJobs();
   if(dialog.open&&opened===dialogVersion)showSubmissionResult(job,reuseOnly);
   // 同一组照片不自动创建新编号，重复点击只查询已有任务，避免重复扣费。
  }catch(error){
   if(sent&&(!error.status||error.status>=500&&error.status!==503)){
    latestIntent.set(group,intent);
    if(reuseOnly)lookedUpId=id;
    const message=reuseOnly?'查找结果待核对；此页面只查询本次编号。':'提交结果待核对；此页面只查询本次任务，不会自动重发。';
    jobs.set(id,{id,name,status:'submitting',imageCount:photos.length,error:message});
    pendingSubmissions.set(id,{group,reuseOnly,dialogVersion:opened});queuePlacement(id,intent.order);renderJobs();
    if(dialog.open&&opened===dialogVersion)showError(error.message+' '+message);
   }else{if(dialog.open&&opened===dialogVersion)showError(error.message);if(!reuseOnly&&error.status===503)await loadConfig();}
  }
  finally{submitting=false;updateSubmit();if(pendingSubmissions.has(id))void poll();flushImports();}
 }
 window.addEventListener('deskverse:change',({detail})=>{
  const current=new Set();
  for(const {sourceFile} of detail.objects){
   const match=/^DeskVerse-([a-f0-9-]{36})\.glb$/.exec(sourceFile);
   if(match)current.add(match[1]);
  }
  // 比较同一方案的对象，包含通过布局恢复、尚未出现在任务列表中的模型。
  const sameWorkspace=workspaceId===detail.workspace.id;
  let changed=scenePhotos.size!==current.size;
  for(const id of scenePhotos){
   if(current.has(id))continue;
   changed=true;
   if(sameWorkspace){removedThrough.set(id,nextPhotoAction());placements.delete(id);preparedFiles.delete(id);}
  }
  workspaceId=detail.workspace.id;scenePhotos=current;
  if(changed)renderJobs();
 });
 window.addEventListener('beforeunload',()=>{for(const {url} of photos)URL.revokeObjectURL(url);});
 await loadConfig();
 const interval=setInterval(poll,6000);window.addEventListener('pagehide',()=>clearInterval(interval),{once:true});
}
