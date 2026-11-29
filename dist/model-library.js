import {inspectGLB,MAX_FILE_SIZE} from './core.js';
import {MODEL_ASSETS,MODEL_PREVIEW_WIDTH,MODEL_PREVIEW_HEIGHT} from './model-catalog.js';
export {MODEL_ASSETS} from './model-catalog.js';

const partnerCategory='联想专区';
export const MODEL_ASSET_DRAG_TYPE='application/x-deskverse-asset';
const $=id=>document.getElementById(id);
const searchKey=text=>text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}+]/gu,'').replaceAll('thinkversion','thinkvision');
function node(tag,className,text){
 const element=document.createElement(tag);element.className=className;if(text)element.textContent=text;return element;
}
function button(className,text){const element=node('button',className,text);element.type='button';return element;}

export function initModelLibrary({container,dropTargets,loader,onAdd,onError}){
 const cards=new Map(),groups=new Map(),assets=new Map(MODEL_ASSETS.map(asset=>[asset.name,asset])),imports=new Map();
 const search=$('model-library-search'),clear=$('model-library-search-clear'),filters=$('model-library-filters'),status=$('model-library-status'),reset=$('model-library-reset');
 const ui=new AbortController(),listener={signal:ui.signal};
 let disposed=false,started=false,busy=false,adding=null,running=false,scheduled=null,previewRenderer=null,controller=null,customId=0;
 let category='',productType=null,draggedAsset=null;
 const empty=node('div','model-library-empty');empty.id='model-library-empty';
 empty.append(node('p','model-library-empty-title','没有找到匹配的模型'));
 const emptyReset=button('model-library-empty-action','清空搜索和筛选');empty.append(emptyReset);
 container.append(empty);

 function filterButton(parent,key,label,kind,select){
  const element=button(kind),counter=node('span','model-library-chip-count');
  element.append(node('span','model-library-chip-label',label),counter);
  element.addEventListener('click',()=>select(key),listener);parent.append(element);
  return {element,counter};
 }
 function updateFilter(filter,isActive,count){
  filter.element.setAttribute('aria-pressed',String(isActive));
  filter.counter.textContent=String(count);
 }
 function chooseCategory(key){
  category=key;productType=null;
  for(const group of groups.values())if(!key||group.key===key)group.collapsed=false;
  applyFilters();
 }
 const allCategories=filterButton(filters,'','全部','model-library-chip',chooseCategory);
 allCategories.element.dataset.filterCategory='all';
 function createGroup(key){
  const partner=key===partnerCategory,section=node('section',`model-library-group${partner?' model-library-group--partner':''}`);
  section.dataset.category=key;
  if(partner)section.dataset.partner='lenovo';
  const header=node('div','model-library-group-header'),heading=node('div','model-library-group-heading');
  const title=node('div','model-library-group-title-row'),count=node('span','model-library-group-count');
  title.append(node('h3','model-library-category',key),count);heading.append(title);
  const toggle=button('model-library-group-toggle'),grid=node('div','model-library-grid');
  header.append(heading,toggle);section.append(header);
  const chip=filterButton(filters,key,key,'model-library-chip',chooseCategory);chip.element.dataset.filterCategory=key;
  const group={key,section,count,grid,toggle,chip,cards:[],collapsed:false};
  if(partner){
   chip.element.dataset.partnerChip='true';
   const types=node('div','model-library-subfilters');
   types.id=`model-library-types-${groups.size+1}`;
   types.setAttribute('role','group');types.setAttribute('aria-label','联想设备类型');
   group.types=types;
   group.typeFilters=new Map([['','全部'],['显示器','显示器'],['笔记本','笔记本'],['鼠标','鼠标']].map(([type,label])=>{
    const option=filterButton(types,type,label,'model-library-subfilter',value=>{productType=value;applyFilters();});
    option.element.dataset.partnerSubtype=type||'all';return [type,option];
   }));
   section.append(types);
  }
  grid.id=`model-library-grid-${groups.size+1}`;
  toggle.setAttribute('aria-controls',group.types?`${group.types.id} ${grid.id}`:grid.id);
  section.append(grid);container.insertBefore(section,empty);groups.set(key,group);
  toggle.addEventListener('click',()=>{group.collapsed=!group.collapsed;syncGroup(group);schedule();},listener);
  return group;
 }
 function syncGroup(group){
  const {key,collapsed,toggle,grid,types}=group;
  grid.hidden=collapsed;
  if(types)types.hidden=collapsed;
  toggle.textContent=collapsed?'展开':'收起';toggle.setAttribute('aria-expanded',String(!collapsed));
  toggle.setAttribute('aria-label',`${toggle.textContent}${key}分组`);
 }
 function applyFilters(){
  const tokens=search.value.trim().split(/\s+/).map(searchKey).filter(Boolean);
  const filtered=Boolean(tokens.length||category||productType);
  clear.hidden=!search.value;reset.hidden=!filtered;
  let matches=0,visible=0;
  for(const group of groups.values()){
   const inScope=!category||category===group.key,byType=new Map();
   let groupMatches=0,groupVisible=0;
   for(const card of group.cards){
    const match=tokens.every(token=>card.searchIndex.some(key=>key.includes(token)));
    if(match){
     groupMatches++;
     const type=card.asset.productType;
     if(type)byType.set(type,(byType.get(type)||0)+1);
    }
    const show=match&&inScope&&(!group.types||!productType||card.asset.productType===productType);
    card.element.hidden=!show;
    if(show)groupVisible++;
   }
   matches+=groupMatches;visible+=groupVisible;
   updateFilter(group.chip,category===group.key,groupMatches);
   if(group.typeFilters)for(const [type,option] of group.typeFilters)updateFilter(option,(productType??'')===type,type?(byType.get(type)||0):groupMatches);
   const keepTypes=group.types&&(productType!==null||category===group.key);
   group.section.hidden=!inScope||(!groupVisible&&!keepTypes);
   group.count.textContent=filtered?`${groupVisible} / ${group.cards.length}`:String(group.cards.length);
   syncGroup(group);
  }
  updateFilter(allCategories,!category,matches);
  status.textContent=filtered?`匹配 ${visible} / ${assets.size} 个模型`:`共 ${assets.size} 个模型`;
  empty.hidden=visible!==0;schedule();
 }
 function clearSearch(){search.value='';applyFilters();search.focus();}
 function resetFilters(){search.value='';chooseCategory('');search.focus();}
 search.addEventListener('input',()=>{
  if(search.value.trim())for(const group of groups.values())group.collapsed=false;
  applyFilters();
 },listener);
 search.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&search.value&&!event.isComposing){event.preventDefault();event.stopPropagation();clearSearch();}
 },listener);
 clear.addEventListener('click',clearSearch,listener);
 reset.addEventListener('click',resetFilters,listener);
 emptyReset.addEventListener('click',resetFilters,listener);

 function syncButtons(){
  for(const card of cards.values()){
   const isAdding=adding===card.asset.id;
   card.add.disabled=disposed||!!card.asset.fixed||busy||!!adding;
   card.add.textContent=card.asset.fixed?'固定场景':isAdding?'正在添加…':'添加';
   card.add.setAttribute('aria-busy',String(isAdding));
   card.retry.disabled=disposed||busy||!!adding;
  }
 }
 function setPreview(card,state,message){
  card.state=state;card.element.dataset.preview=state;
  card.image.hidden=state!=='ready';card.status.hidden=state==='ready';
  card.status.textContent=message||({idle:'滚动到此处加载预览',loading:card.asset.previewPath?'正在加载预览…':'正在渲染模型…'}[state]||'');
  card.retry.hidden=state!=='error';card.preview.setAttribute('aria-busy',String(state==='loading'));
 }
 function refresh(){
  $('model-library-count').textContent=String(assets.size);
  syncButtons();applyFilters();
 }
 async function addAsset(asset){
  if(!asset||disposed||busy||adding||asset.fixed)return;
  adding=asset.id;syncButtons();
  try{await onAdd(asset);}catch(error){if(!disposed)onError?.(error,asset,'add');}
  finally{adding=null;if(!disposed){syncButtons();schedule();}}
 }
 for(const target of dropTargets){
  target.addEventListener('dragover',event=>{
   const transfer=event.dataTransfer;
   if(!draggedAsset||busy||adding||!transfer?.types.includes(MODEL_ASSET_DRAG_TYPE))return;
   event.preventDefault();transfer.dropEffect='copy';
  },listener);
  target.addEventListener('drop',event=>{
   const transfer=event.dataTransfer;
   if(!draggedAsset||transfer?.getData(MODEL_ASSET_DRAG_TYPE)!==draggedAsset.name)return;
   event.preventDefault();
   const asset=draggedAsset;draggedAsset=null;
   void addAsset(asset);
  },listener);
 }
 function addCard(asset){
  const group=groups.get(asset.category)||createGroup(asset.category);
  const element=node('article','model-library-card');element.dataset.assetId=asset.id;
  element.draggable=!asset.fixed;
  const preview=node('div','model-library-preview'),image=node('img','model-library-image');
  image.width=MODEL_PREVIEW_WIDTH;image.height=MODEL_PREVIEW_HEIGHT;image.alt=`${asset.name}模型预览`;image.decoding='async';
  image.draggable=false;
  if(asset.previewPath)image.fetchPriority='low';
  const loading=node('span','model-library-preview-status'),retry=button('model-library-retry','重试预览');
  retry.setAttribute('aria-label',`重新加载${asset.name}的预览`);preview.append(image,loading,retry);
  const body=node('div','model-library-body'),name=node('h4','model-library-name',asset.name),size=node('p','model-library-size',asset.sizeLabel);
  if(asset.productType)body.append(node('span','model-library-card-tag',asset.productType));
  size.title=asset.sizeNote;body.append(name,size);
  if(asset.fixed)body.append(node('p','model-library-fixed-note','默认场景已提供，不重复添加。'));
  const add=button('model-library-add');add.setAttribute('aria-label',asset.fixed?'固定桌柜已由默认场景提供，不可重复添加':`添加 ${asset.name}`);
  body.append(add);element.append(preview,body);group.grid.append(element);
  const searchIndex=[asset.name,asset.id,asset.category,asset.productType,asset.sourceFile,group.types&&'Lenovo'].filter(Boolean).map(searchKey);
  const card={asset,group,searchIndex,element,preview,image,status:loading,retry,add,state:'idle',visible:false,retryCount:0};
  cards.set(element,card);group.cards.push(card);setPreview(card,'idle');
  retry.addEventListener('click',()=>{if(disposed||busy||adding)return;card.retryCount++;setPreview(card,'idle');schedule();},listener);
  add.addEventListener('click',()=>void addAsset(asset),listener);
  element.addEventListener('dragstart',event=>{
   const transfer=event.dataTransfer;
   if(add.disabled||!transfer){event.preventDefault();return;}
   // 清除浏览器预填的图片文件和链接，只传递库内模型引用。
   transfer.items.clear();
   transfer.effectAllowed='copy';
   transfer.setData(MODEL_ASSET_DRAG_TYPE,asset.name);
   draggedAsset=asset;
  },listener);
  element.addEventListener('dragend',()=>{draggedAsset=null;},listener);
  element.addEventListener('click',event=>{if(!event.target.closest('button'))add.click();},listener);
  observer.observe(element);
 }
 const observer=new IntersectionObserver(entries=>{
  for(const entry of entries){const card=cards.get(entry.target);if(card)card.visible=entry.isIntersecting;}
  schedule();
 },{rootMargin:'60px 0px'});
 for(const asset of MODEL_ASSETS)addCard(asset);
 refresh();

 const canLoad=card=>card.visible&&card.state==='idle'&&!card.element.hidden&&!card.group.section.hidden&&!card.group.collapsed;
 async function loadStaticPreview(card){
  setPreview(card,'loading');
  card.image.src=card.asset.previewPath+(card.retryCount?`?retry=${card.retryCount}`:'');
  try{await card.image.decode();if(!disposed)setPreview(card,'ready');}
  catch{if(!disposed)failPreview(card,new Error('无法加载预览图片。'));}
 }
 function failPreview(card,error){
  setPreview(card,'error',`预览失败：${error.message||'无法渲染模型'}`);onError?.(error,card.asset,'preview');
 }
 function schedule(){
  if(disposed||!started||busy||adding)return;
  let customVisible=false;
  for(const card of cards.values())if(canLoad(card)){
   if(card.asset.previewPath)void loadStaticPreview(card);else customVisible=true;
  }
  if(!customVisible||running||scheduled!==null)return;
  const run=()=>{scheduled=null;void next();};
  scheduled=typeof requestIdleCallback==='function'?requestIdleCallback(run,{timeout:800}):setTimeout(run,40);
 }
 async function next(){
  if(disposed||busy||adding||running)return;
  const card=Array.from(cards.values()).find(card=>canLoad(card)&&!card.asset.previewPath);if(!card)return;
  running=true;setPreview(card,'loading');
  try{
   if(!previewRenderer){
    const {createModelPreviewRenderer}=await import('./model-preview.js');
    if(disposed)return;
    previewRenderer=createModelPreviewRenderer(loader);controller=new AbortController();
   }
   const blob=await previewRenderer.render(card.asset,card.asset.buffer,{signal:controller.signal});
   if(disposed)return;
   card.image.src=URL.createObjectURL(blob);setPreview(card,'ready');
  }catch(error){if(!disposed)failPreview(card,error);}
  finally{running=false;if(disposed)previewRenderer?.dispose();else schedule();}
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
   const asset={id:`custom-${++customId}`,name:unique,sourceFile,buffer,options:options||{},role,category:'自定义模型',sizeLabel:'自定义尺寸',sizeNote:'本次会话导入的模型'};
   assets.set(unique,asset);imports.set(key,asset);addCard(asset);refresh();
   return asset;
  },
  setBusy(value){if(disposed)return;busy=!!value;syncButtons();if(!busy)schedule();},
  // 主场景载入后再加载预览，避免与首屏争抢资源。
  startPreviews(){if(disposed)return;started=true;schedule();},
  dispose(){
   if(disposed)return;disposed=true;observer.disconnect();controller?.abort();ui.abort();
   if(scheduled!==null){if(typeof cancelIdleCallback==='function')cancelIdleCallback(scheduled);else clearTimeout(scheduled);}
   for(const card of cards.values()){
    if(card.asset.buffer){if(card.state==='ready')URL.revokeObjectURL(card.image.src);delete card.asset.buffer;}
    else if(card.state==='loading')card.image.removeAttribute('src');
   }
   container.replaceChildren();filters.replaceChildren();
   cards.clear();imports.clear();assets.clear();groups.clear();
   if(!running)previewRenderer?.dispose();
  }
 };
}
