import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {inspectGLB,MAX_FILE_SIZE} from './core.js';
import {MODEL_PREVIEW_WIDTH,MODEL_PREVIEW_HEIGHT} from './model-catalog.js';

import {releaseModelResources} from './model-resources.js';

function createPreviewStudio(){
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
 let environment;
 try{
  renderer.setPixelRatio(1);renderer.setSize(MODEL_PREVIEW_WIDTH,MODEL_PREVIEW_HEIGHT,false);
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
  const scene=new THREE.Scene();scene.background=new THREE.Color('#eee8dc');
  const generator=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment();
  try{environment=generator.fromScene(room,.04);}finally{room.dispose();generator.dispose();}
  scene.environment=environment.texture;scene.environmentIntensity=.65;
  scene.add(new THREE.HemisphereLight('#fff8e9','#8c99a8',1.6));
  const key=new THREE.DirectionalLight('#fff4df',2.5);key.position.set(-3,5,4);scene.add(key);
  const fill=new THREE.DirectionalLight('#e7f0ff',1.2);fill.position.set(4,2,-3);scene.add(fill);
  const studio={renderer,scene,environment,camera:new THREE.PerspectiveCamera(36,MODEL_PREVIEW_WIDTH/MODEL_PREVIEW_HEIGHT,.01,30),lost:false};
  renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();studio.lost=true;});
  return studio;
 }catch(error){environment?.dispose();renderer.dispose();renderer.forceContextLoss();throw error;}
}
function releaseStudio(studio){
 if(!studio)return;
 studio.scene.environment=null;studio.environment.dispose();studio.renderer.dispose();studio.renderer.forceContextLoss();
}

function frameModel(model,asset,studio){
 // 只应用已核对的目录姿态修正；等比归一化不改写模型几何或材质。
 const root=new THREE.Group();root.add(model);
 if(asset.options.rotationDeg)root.rotation.set(...asset.options.rotationDeg.map(THREE.MathUtils.degToRad));
 root.updateMatrixWorld(true);
 const box=new THREE.Box3().setFromObject(root,true),size=box.getSize(new THREE.Vector3());
 let hasMesh=false;model.traverse(object=>{if(object.isMesh)hasMesh=true;});
 const longest=Math.max(size.x,size.y,size.z);
 if(!hasMesh||box.isEmpty()||!Number.isFinite(longest)||longest<1e-8)throw new Error('模型没有可预览的有效几何。');
 const center=box.getCenter(new THREE.Vector3()),scale=2/longest;
 root.scale.setScalar(scale);root.position.copy(center).multiplyScalar(-scale);root.updateMatrixWorld(true);
 box.min.sub(center).multiplyScalar(scale);box.max.sub(center).multiplyScalar(scale);
 const camera=studio.camera,direction=new THREE.Vector3(...(asset.previewDirection||[1,.72,1.2])).normalize();
 camera.position.copy(direction);camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
 const inverse=camera.quaternion.clone().invert(),tanY=Math.tan(THREE.MathUtils.degToRad(camera.fov/2)),tanX=tanY*camera.aspect;
 let distance=0;
 for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
  const corner=new THREE.Vector3(x,y,z).applyQuaternion(inverse);
  distance=Math.max(distance,corner.z+1.15*Math.max(Math.abs(corner.x)/tanX,Math.abs(corner.y)/tanY));
 }
 const radius=box.getSize(size).length()/2;
 camera.position.copy(direction).multiplyScalar(distance);camera.near=Math.max(.01,distance-radius*1.5);camera.far=distance+radius*2+1;
 camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
 return root;
}

// 资源生成脚本和自定义模型预览共用取景、灯光和释放逻辑；调用方逐个渲染。
export function createModelPreviewRenderer(loader){
 let studio;
 function dispose(){releaseStudio(studio);studio=null;}
 return {
  async render(asset,buffer,{type='image/png',quality,signal}={}){
   let gltf,root;
   try{
    signal?.throwIfAborted();
    if(buffer.byteLength>MAX_FILE_SIZE)throw new Error('预览文件超过 80 MB。');
    inspectGLB(buffer);gltf=await loader.parseAsync(buffer,'');
    signal?.throwIfAborted();
    studio??=createPreviewStudio();
    if(studio.lost)throw new Error('缩略图图形上下文已丢失，请重试。');
    root=frameModel(gltf.scene,asset,studio);studio.scene.add(root);
    studio.renderer.toneMappingExposure=asset.previewExposure??1;
    studio.renderer.render(studio.scene,studio.camera);
    const blob=await new Promise((resolve,reject)=>studio.renderer.domElement.toBlob(value=>value?resolve(value):reject(new Error('无法生成模型预览。')),type,quality));
    signal?.throwIfAborted();
    if(studio.lost)throw new Error('缩略图图形上下文已丢失，请重试。');
    return blob;
   }catch(error){dispose();throw error;}
   finally{root?.removeFromParent();if(gltf)releaseModelResources(gltf.scenes);studio?.renderer.renderLists.dispose();}
  },
  dispose
 };
}
