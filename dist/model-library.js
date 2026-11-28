import {inspectGLB,MAX_FILE_SIZE} from './core.js';
import {MODEL_ASSETS,MODEL_PREVIEW_WIDTH,MODEL_PREVIEW_HEIGHT} from './model-catalog.js';
export {MODEL_ASSETS} from './model-catalog.js';

function node(tag,className,text){
 const element=document.createElement(tag);if(className)element.className=className;if(text)element.textContent=text;return element;
}

export function initModelLibrary({container,loader,onAdd,onError}){
 const cards=[],groups=new Map(),assets=new Map(MODEL_ASSETS.map(asset=>[asset.name,asset])),imports=new Map();
 let disposed=false,started=false,busy=false,adding=null,running=false,scheduled=null,previewRenderer=null,controller=null,customId=0,observer=null;
 const report=(error,asset,phase)=>onError?.(error,asset,phase);
 function syncButtons(){
  for(const card of cards){
   card.add.disabled=disposed||!!card.asset.fixed||busy||!!adding;
   card.add.textContent=card.asset.fixed?'固定场景':adding===card.asset.id?'正在添加…':'＋ 添加';
   card.retry.disabled=disposed||busy||!!adding;
  }
 }
 function setPreview(card,state,message){
  card.state=state;card.element.dataset.preview=state;
  card.image.hidden=state!=='ready';card.status.hidden=state==='ready';
  card.status.textContent=message||({idle:'滚动到此处加载预览',loading:card.asset.previewPath?'正在加载预览…':'正在渲染模型…',error:'预览失败，可重试'}[state]||'');
  card.retry.hidden=state!=='error';card.preview.setAttribute('aria-busy',String(state==='loading'));
 }
 function updateCount(){const count=document.getElementById('model-library-count');if(count)count.textContent=String(assets.size);}
 function addCard(asset){
  let grid=groups.get(asset.category);
  if(!grid){
   const section=node('section','model-library-group'),heading=node('h3','model-library-category',asset.category);grid=node('div','model-library-grid');
   section.setAttribute('aria-label',asset.category);section.append(heading,grid);container.append(section);groups.set(asset.category,grid);
  }
   const element=node('article','model-library-card');element.dataset.assetId=asset.id;
   const preview=node('div','model-library-preview'),image=node('img','model-library-image');
   image.width=MODEL_PREVIEW_WIDTH;image.height=MODEL_PREVIEW_HEIGHT;image.alt=`${asset.name}模型预览`;image.decoding='async';
   if(asset.previewPath)image.fetchPriority='low';
   const status=node('span','model-library-preview-status'),retry=node('button','model-library-retry','重试预览');
   retry.type='button';retry.setAttribute('aria-label',`重新加载${asset.name}的预览`);
   preview.append(image,status,retry);
   const body=node('div','model-library-body'),name=node('h4','model-library-name',asset.name),size=node('p','model-library-size',asset.sizeLabel);
   size.title=asset.sizeNote;
   const add=node('button','model-library-add');add.type='button';
   add.setAttribute('aria-label',asset.fixed?'固定桌柜已由默认场景提供，不可重复添加':`添加${asset.name}，${asset.sizeLabel}`);
   body.append(name,size);
   if(asset.fixed)body.append(node('p','model-library-fixed-note','默认场景已提供，不重复添加。'));
   body.append(add);element.append(preview,body);grid.append(element);
   const card={asset,element,preview,image,status,retry,add,state:'idle',visible:false,retryCount:0};cards.push(card);setPreview(card,'idle');
   retry.addEventListener('click',()=>{if(disposed||busy||adding)return;card.retryCount++;setPreview(card,'idle');schedule();});
   add.addEventListener('click',async()=>{
    if(disposed||busy||adding||asset.fixed)return;
    adding=asset.id;syncButtons();
    try{await onAdd(asset);}catch(error){if(!disposed)report(error,asset,'add');}
    finally{adding=null;if(!disposed){syncButtons();schedule();}}
   });
   element.addEventListener('click',event=>{if(!event.target.closest('button'))add.click();});
   observer?.observe(element);syncButtons();schedule();
 }
 for(const asset of MODEL_ASSETS)addCard(asset);
 observer=new IntersectionObserver(entries=>{
  for(const entry of entries){const card=cards.find(item=>item.element===entry.target);if(card)card.visible=entry.isIntersecting;}
  schedule();
 },{root:null,rootMargin:'60px 0px',threshold:0});
 for(const card of cards)observer.observe(card.element);
 syncButtons();updateCount();

 async function loadStaticPreview(card){
  setPreview(card,'loading');
  card.image.src=card.asset.previewPath+(card.retryCount?`?retry=${card.retryCount}`:'');
  try{
   await card.image.decode();
   if(!disposed)setPreview(card,'ready');
  }catch{
   if(disposed)return;
   const error=new Error('无法加载预览图片。');
   setPreview(card,'error',`预览失败：${error.message}`);report(error,card.asset,'preview');
  }
 }

 function schedule(){
  if(disposed||!started||busy||adding)return;
  for(const card of cards)if(card.visible&&card.state==='idle'&&card.asset.previewPath)void loadStaticPreview(card);
  if(running||scheduled!==null||!cards.some(card=>card.visible&&card.state==='idle'&&!card.asset.previewPath))return;
  const run=()=>{scheduled=null;void next();};
  scheduled=typeof requestIdleCallback==='function'?requestIdleCallback(run,{timeout:800}):setTimeout(run,40);
 }
 async function next(){
  if(disposed||busy||adding||running)return;
  const card=cards.find(item=>item.visible&&item.state==='idle'&&!item.asset.previewPath);if(!card)return;
  running=true;setPreview(card,'loading');
  try{
   if(!previewRenderer){
    const {createModelPreviewRenderer}=await import('./model-preview.js');
    if(disposed)return;
    previewRenderer=createModelPreviewRenderer(loader);
    controller=new AbortController();
   }
   const blob=await previewRenderer.render(card.asset,card.asset.buffer,{signal:controller.signal});
   if(disposed)return;
   card.image.src=URL.createObjectURL(blob);setPreview(card,'ready');
  }catch(error){
   if(!disposed){setPreview(card,'error',`预览失败：${error.message||'无法渲染模型'}`);report(error,card.asset,'preview');}
  }finally{
   running=false;
   if(disposed)previewRenderer?.dispose();else schedule();
  }
 }
 return {
  find(name){return assets.get(name);},
  async register({name,sourceFile,buffer,options={},role}){
   if(disposed)throw new Error('模型资产库已关闭。');
   if(buffer.byteLength>MAX_FILE_SIZE)throw new Error('模型文件超过 80 MB。');
   inspectGLB(buffer);
   const digest=await crypto.subtle.digest('SHA-256',buffer);
   if(disposed)throw new Error('模型资产库已关闭。');
   const hash=Array.from(new Uint8Array(digest),value=>value.toString(16).padStart(2,'0')).join(''),key=JSON.stringify([sourceFile,hash]);
   if(imports.has(key))return imports.get(key);
   const base=String(name||sourceFile||'自定义模型').replace(/\.glb$/i,'').trim()||'自定义模型';
   let unique=base,suffix=2;
   while(assets.has(unique))unique=`${base} (${suffix++})`;
   let id;
   do{id=`custom-${++customId}`;}while(cards.some(card=>card.asset.id===id));
   const asset={id,name:unique,sourceFile,buffer,options:options||{},role,category:'自定义模型',sizeLabel:'自定义尺寸',sizeNote:'本次会话导入的模型'};
   assets.set(unique,asset);imports.set(key,asset);addCard(asset);updateCount();
   return asset;
  },
  setBusy(value){if(disposed)return;busy=!!value;syncButtons();if(!busy)schedule();},
  // 主场景载入结束后显式启动，避免首屏与大模型并发抢占解码和显存。
  startPreviews(){if(disposed)return;started=true;schedule();},
  dispose(){
   if(disposed)return;disposed=true;observer.disconnect();controller?.abort();
   if(scheduled!==null){if(typeof cancelIdleCallback==='function')cancelIdleCallback(scheduled);else clearTimeout(scheduled);scheduled=null;}
   for(const card of cards){
    card.element.remove();
    if(card.asset.buffer){if(card.state==='ready')URL.revokeObjectURL(card.image.src);delete card.asset.buffer;}
    else if(card.state==='loading')card.image.removeAttribute('src');
   }
   cards.length=0;imports.clear();assets.clear();groups.clear();
   for(const section of container.querySelectorAll('.model-library-group'))section.remove();
   if(!running)previewRenderer?.dispose();
  }
 };
}
