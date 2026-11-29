const SVG_NS='http://www.w3.org/2000/svg';
let nextClipId=0;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const planStates=new WeakMap();
const DRAG_THRESHOLD=4;

function setAttribute(node,name,value){
 const text=String(value);if(node.getAttribute(name)!==text)node.setAttribute(name,text);
}

function setText(node,text){if(node.textContent!==text)node.textContent=text;}

function element(document,tag,attributes={},text=null){
 const node=document.createElementNS(SVG_NS,tag);
 for(const [key,value] of Object.entries(attributes))node.setAttribute(key,String(value));
 if(text!==null)node.textContent=text;
 return node;
}

function planNodes(document){
 const create=(tag,attributes,text)=>element(document,tag,attributes,text);
 const clipId='plan-clip-'+(++nextClipId),defs=create('defs'),clip=create('clipPath',{id:clipId});
 clip.append(create('rect',{x:18,y:20,width:324,height:176}));defs.append(clip);
 const title=create('title'),plot=create('g',{'clip-path':`url(#${clipId})`});
 const surface=create('path',{'fill-rule':'evenodd','clip-rule':'evenodd',class:'plan-surface'}),surfaceTitle=create('title');
 surface.append(surfaceTitle);plot.append(surface);
 const axis=create('line',{x1:26,y1:211,x2:74,y2:211,class:'plan-axis axis-x'});
 const caption=create('text',{x:336,y:220,'text-anchor':'end',class:'plan-caption'});
 const shell=[defs,title,plot,axis,create('text',{x:80,y:215,class:'plan-axis-label axis-x'},'+X'),
  create('line',{x1:26,y1:211,x2:26,y2:232,class:'plan-axis axis-z'}),create('text',{x:34,y:234,class:'plan-axis-label axis-z'},'+Z'),caption];
 return {title,surface,surfaceTitle,axis,caption,shell,empty:create('text',{x:180,'text-anchor':'middle',class:'plan-empty'})};
}

function placeAfter(previous,node){
 const next=previous.nextSibling;if(next===node)return;
 const parent=previous.parentNode;
 // 仅在顺序改变时移动节点，支持时用原子移动保留键盘焦点。
 if(node.parentNode===parent&&typeof parent.moveBefore==='function')parent.moveBefore(node,next);
 else parent.insertBefore(node,next);
}

function removeStale(entries,revision){
 for(const [id,entry] of entries)if(entry.revision!==revision){entry.node.remove();entries.delete(id);}
}

function objectId(svg,target){
 const group=target?.closest?.('[data-object-id]');
 return group&&svg.contains(group)?group.getAttribute('data-object-id'):null;
}

function focusObject(svg,id){
 planStates.get(svg)?.objects.get(String(id))?.node.focus({preventScroll:true});
}

function markDragging(svg,state){
 const gesture=state.gesture,dragging=Boolean(gesture?.started);
 svg.classList.toggle('plan-dragging',dragging);setAttribute(svg,'data-plan-dragging',dragging);
 if(dragging)setAttribute(svg,'data-dragging-object-id',gesture.id);else delete svg.dataset.draggingObjectId;
 const group=dragging?state.objects.get(String(gesture.id))?.node:null;
 if(state.draggingGroup===group)return;
 if(state.draggingGroup){state.draggingGroup.classList.remove('is-dragging');state.draggingGroup.dataset.dragging='false';}
 if(group){group.classList.add('is-dragging');group.dataset.dragging='true';}
 state.draggingGroup=group;
}

function planState(svg){
 let state=planStates.get(svg);if(state)return state;
 const document=svg.ownerDocument,keyboardTarget=document.defaultView||document;
 state={onSelect:null,dragCallbacks:null,projection:null,gesture:null,clickCandidate:null,suppressClick:false,
  nodes:planNodes(document),objects:new Map(),supports:new Map(),hasSurface:null,revision:0,draggingGroup:null};
 planStates.set(svg,state);
 const finish=cancelled=>{
  const gesture=state.gesture;if(!gesture)return;
  // 先清空手势，主动释放捕获产生的 lostpointercapture 才不会重复结束。
  state.gesture=null;keyboardTarget.removeEventListener('keydown',escape,true);
  state.clickCandidate=!cancelled&&!gesture.started?gesture.id:null;
  if(gesture.started||cancelled)state.suppressClick=true;
  markDragging(svg,state);
  try{if(svg.hasPointerCapture(gesture.pointerId))svg.releasePointerCapture(gesture.pointerId);}catch{}
  if(gesture.started)gesture.callbacks.onEnd(gesture.id,cancelled);
 };
 const escape=event=>{
  if(event.key!=='Escape'||!state.gesture)return;
  event.preventDefault();event.stopPropagation();finish(true);
 };
 const move=event=>{
  const gesture=state.gesture;if(!gesture||event.pointerId!==gesture.pointerId)return;
  if(!gesture.started&&Math.hypot(event.clientX-gesture.clientX,event.clientY-gesture.clientY)<DRAG_THRESHOLD)return;
  event.preventDefault();
  if(!gesture.started){
   state.suppressClick=true;
   if(!gesture.callbacks.onStart(gesture.id)){finish(true);return;}
   gesture.started=true;markDragging(svg,state);
  }
  const point=svg.createSVGPoint();point.x=event.clientX;point.y=event.clientY;
  const local=point.matrixTransform(gesture.inverse),dx=(local.x-gesture.origin.x)/gesture.projection.scale,dz=(local.y-gesture.origin.y)/gesture.projection.scale;
  if(dx===gesture.dx&&dz===gesture.dz)return;
  gesture.dx=dx;gesture.dz=dz;gesture.callbacks.onMove(gesture.id,dx,dz);
 };
 svg.addEventListener('pointerdown',event=>{
  if(state.gesture||event.button!==0||event.isPrimary===false)return;
  state.clickCandidate=null;state.suppressClick=false;
  const id=objectId(svg,event.target),entry=state.objects.get(id),callbacks=state.dragCallbacks;
  if(!entry?.draggable||event.target!==entry.polygon||!state.projection||!callbacks)return;
  const {item}=entry;
  const ctm=svg.getScreenCTM();if(!ctm)return;
  let inverse;try{inverse=ctm.inverse();}catch{return;}
  if(![inverse.a,inverse.b,inverse.c,inverse.d,inverse.e,inverse.f].every(Number.isFinite))return;
  const point=svg.createSVGPoint();point.x=event.clientX;point.y=event.clientY;
  // 屏幕到 SVG 的矩阵和世界投影同时冻结，重绘、留白和 CSS 缩放都不会改变拖动基准。
  state.gesture={id:item.id,pointerId:event.pointerId,clientX:event.clientX,clientY:event.clientY,inverse,origin:point.matrixTransform(inverse),projection:state.projection,callbacks,started:false,dx:0,dz:0};
  try{svg.setPointerCapture(event.pointerId);}catch{state.gesture=null;return;}
  keyboardTarget.addEventListener('keydown',escape,true);event.preventDefault();
  // 鼠标可从按下的位置获得键盘焦点，触摸拖动结束时不移动焦点。
  if(event.pointerType==='mouse')focusObject(svg,item.id);
 });
 svg.addEventListener('pointermove',move);
 svg.addEventListener('pointerup',event=>{
  if(event.pointerId!==state.gesture?.pointerId)return;
  move(event);finish(false);
 });
 svg.addEventListener('pointercancel',event=>{if(event.pointerId===state.gesture?.pointerId)finish(true);});
 svg.addEventListener('lostpointercapture',event=>{if(event.pointerId===state.gesture?.pointerId)finish(true);});
 svg.addEventListener('click',event=>{
  if(event.button!==0||state.gesture)return;
  if(state.suppressClick){state.suppressClick=false;state.clickCandidate=null;event.preventDefault();return;}
  const id=objectId(svg,event.target)??state.clickCandidate;state.clickCandidate=null;
  const item=state.objects.get(String(id))?.item;
  if(!item)return;
  state.onSelect(item.id);
  if(event.pointerType!=='touch')focusObject(svg,item.id);
 });
 svg.addEventListener('keydown',event=>{
  if(state.gesture||event.key!=='Enter'&&event.key!==' ')return;
  const id=objectId(svg,event.target),item=state.objects.get(id)?.item;
  if(!item)return;
  event.preventDefault();state.suppressClick=false;state.onSelect(item.id);
 });
 return state;
}

function projectionFor(surface,items,supports){
 const width=Math.max(1,surface.max[0]-surface.min[0]),depth=Math.max(1,surface.max[2]-surface.min[2]);
 const centerX=(surface.min[0]+surface.max[0])/2,centerZ=(surface.min[2]+surface.max[2])/2;
 // 限制最远视野，并将抽屉内腔纳入居中。
 const limit={minX:centerX-width,maxX:centerX+width,minZ:centerZ-depth,maxZ:centerZ+depth};
 let minX=surface.min[0],maxX=surface.max[0],minZ=surface.min[2],maxZ=surface.max[2];
 for(const shapes of [items,supports])for(const shape of shapes)for(const [x,z] of shape.polygon){
  const cx=clamp(x,limit.minX,limit.maxX),cz=clamp(z,limit.minZ,limit.maxZ);
  minX=Math.min(minX,cx);maxX=Math.max(maxX,cx);minZ=Math.min(minZ,cz);maxZ=Math.max(maxZ,cz);
 }
 const scale=Math.min(308/Math.max(1,maxX-minX),164/Math.max(1,maxZ-minZ));
 return {scale,offsetX:180-(minX+maxX)*scale/2,offsetZ:106-(minZ+maxZ)*scale/2};
}

function renderItem(entry,item,projection,conflicts,description){
 const {node,title,polygon,label,draggable}=entry;
 setAttribute(node,'aria-label',`${item.name}${item.selected?'，已选中':''}`);
 setAttribute(node,'aria-pressed',item.selected?'true':'false');setAttribute(node,'aria-description',description);
 setText(title,`${item.name} · ${item.scope==='desktop'?'桌面':item.scope==='drawer'?'抽屉':item.scope==='floor'?'地面':'支撑面未知'}`);
 setAttribute(polygon,'class','plan-item'+(draggable?' is-draggable':'')+(item.selected?' selected':'')+(conflicts.has(item.id)||item.selected&&conflicts.size?' conflict':''));
 let points='',minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
 for(const [x,z] of item.polygon){
  const px=x*projection.scale+projection.offsetX,pz=z*projection.scale+projection.offsetZ;
  points+=(points?' ':'')+px+','+pz;
  minX=Math.min(minX,px);maxX=Math.max(maxX,px);minZ=Math.min(minZ,pz);maxZ=Math.max(maxZ,pz);
 }
 setAttribute(polygon,'points',points);
 const offscreen=maxX<18||minX>342||maxZ<20||minZ>196;
 if(offscreen||item.selected){
  setAttribute(label,'x',clamp((minX+maxX)/2,64,296));setAttribute(label,'y',clamp((minZ+maxZ)/2,34,184));
  setAttribute(label,'class',offscreen?'plan-label plan-offscreen':'plan-label');setText(label,item.name+(offscreen?' · 超出视图':''));
  if(label.parentNode!==node)node.append(label);
 }else if(label.parentNode===node)label.remove();
}

export function renderPlan(svg,report,onSelect,dragCallbacks=null){
 const state=planState(svg),document=svg.ownerDocument,{nodes,objects,supports}=state;
 const focusedId=objectId(svg,document.activeElement),revision=++state.revision;
 state.onSelect=onSelect;state.dragCallbacks=dragCallbacks;
 setAttribute(svg,'data-plan-draggable',Boolean(dragCallbacks));
 setAttribute(svg,'aria-description',dragCallbacks?'点击或按 Enter、空格选中物品；拖动物品沿 XZ 平面移动并保持高度，按 Escape 取消拖动。':'点击或按 Enter、空格选中物品。');
 setAttribute(svg,'viewBox','0 0 360 240');
 const hasSurface=Boolean(report?.surface);
 if(hasSurface!==state.hasSurface){
  if(hasSurface)svg.replaceChildren(...nodes.shell);
  else{
   setAttribute(nodes.empty,'y',110);setText(nodes.empty,'平面图等待场景数据');svg.replaceChildren(nodes.empty);
   removeStale(objects,revision);removeStale(supports,revision);state.projection=null;
  }
  state.hasSurface=hasSurface;
 }
 if(!hasSurface)return;

 const {surface,items,selected}=report,drawerSupports=report.supports||[];
 const projection=state.gesture?.projection||projectionFor(surface,items,drawerSupports);state.projection=projection;
 const project=([x,z])=>`${x*projection.scale+projection.offsetX},${z*projection.scale+projection.offsetZ}`;
 setText(nodes.title,`${surface.label}；X 向右，Z 向下；${surface.estimated?'桌面为估算范围':'桌面按实际轮廓'}，物品占地为保守投影凸包`);
 const outline=surface.polygon||[[surface.min[0],surface.min[2]],[surface.max[0],surface.min[2]],[surface.max[0],surface.max[2]],[surface.min[0],surface.max[2]]];
 const rings=surface.rings?.length?surface.rings:[outline];
 setAttribute(nodes.surface,'d',rings.filter(ring=>ring.length>=3).map(ring=>'M'+ring.map(project).join('L')+'Z').join(''));
 setText(nodes.surfaceTitle,surface.label+(surface.estimated?'（估算范围）':''));

 let previous=nodes.surface;
 for(const support of drawerSupports){
  let entry=supports.get(support.id);
  if(!entry){
   const node=element(document,'polygon',{class:'plan-support'}),title=element(document,'title');node.append(title);
   entry={node,title,revision};supports.set(support.id,entry);
  }
  entry.revision=revision;setAttribute(entry.node,'points',support.polygon.map(project).join(' '));
  setText(entry.title,support.label+(support.estimated?'（估算内腔）':''));
  placeAfter(previous,entry.node);previous=entry.node;
 }
 removeStale(supports,revision);

 const conflicts=new Set(selected?.conflict.ids||[]);
 const selectDescription='按 Enter 或空格选中。';
 const dragDescription='按 Enter 或空格选中；拖动可沿 XZ 平面移动，保持高度；Escape 取消拖动。';
 for(const item of items){
  if(!item.polygon.length)continue;
  const id=String(item.id);let entry=objects.get(id);
  if(!entry){
   const node=element(document,'g',{class:'plan-object',role:'button',tabindex:0,'data-object-id':item.id,'data-dragging':'false'});
   const title=element(document,'title'),polygon=element(document,'polygon'),label=element(document,'text',{'text-anchor':'middle'});
   node.append(title,polygon);entry={node,title,polygon,label,item,revision};objects.set(id,entry);
  }
  entry.item=item;entry.revision=revision;
  entry.draggable=Boolean(dragCallbacks?.canStart(item.id));
  renderItem(entry,item,projection,conflicts,entry.draggable?dragDescription:selectDescription);
  placeAfter(previous,entry.node);previous=entry.node;
 }
 removeStale(objects,revision);
 if(!items.length){
  setAttribute(nodes.empty,'y',106);setText(nodes.empty,'尚无物品，导入后显示占地');
  if(nodes.empty.parentNode!==svg)svg.insertBefore(nodes.empty,nodes.axis);
 }else if(nodes.empty.parentNode===svg)nodes.empty.remove();
 setText(nodes.caption,surface.estimated?'cm · 范围估算':'cm · 占地投影');
 markDragging(svg,state);
 // 旧浏览器的 insertBefore 可能清掉焦点，从原物品恢复。
 const focused=objects.get(focusedId)?.node;if(focused&&!state.gesture&&focused!==document.activeElement)focused.focus({preventScroll:true});
}
