import * as T from 'three';
import {OBB} from 'three/addons/math/OBB.js';
import {boundsOf} from './core.js';

const colliderCache=new WeakMap();
const includeAll=()=>false;
const directionX=new T.Vector3(),directionY=new T.Vector3(),directionZ=new T.Vector3();
const worldBoundsScratch=new T.Box3(),centerScratch=new T.Vector3();

function colliderFor(mesh,box){
 const matrix=mesh.matrixWorld;
 let cached=colliderCache.get(mesh);
 if(cached?.geometry===mesh.geometry&&cached.box.equals(box)&&cached.matrix.equals(matrix))return cached;
 if(!cached){cached={box:new T.Box3(),matrix:new T.Matrix4(),obb:new OBB(),geometry:null,worldBox:false};colliderCache.set(mesh,cached);}
 const e=matrix.elements,x=directionX.set(e[0],e[1],e[2]).normalize(),y=directionY.set(e[4],e[5],e[6]).normalize(),z=directionZ.set(e[8],e[9],e[10]).normalize();
 cached.geometry=mesh.geometry;cached.matrix.copy(matrix);cached.box.copy(box);
 cached.worldBox=matrix.determinant()<0||Math.max(Math.abs(x.dot(y)),Math.abs(x.dot(z)),Math.abs(y.dot(z)))>1e-5;
 if(cached.worldBox)cached.obb.fromBox3(worldBoundsScratch.copy(box).applyMatrix4(matrix));
 else{
  cached.obb.fromBox3(box);
  const center=centerScratch.copy(cached.obb.center).applyMatrix4(matrix);
  cached.obb.applyMatrix4(matrix);cached.obb.center.copy(center);
 }
 return cached;
}

// Per-part OBBs keep furniture cavities usable. Imported single-mesh assets
// deliberately use a conservative box rather than pretending to know cavities.
export function colliders(root,exclude=includeAll){
 root.updateWorldMatrix(true,true);const result=[];
 root.traverse(mesh=>{
  if(!mesh.isMesh||exclude(mesh)||mesh.userData.noCollision)return;
  if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
  const {obb,worldBox}=colliderFor(mesh,mesh.geometry.boundingBox);
  result.push({obb:obb.clone(),mesh,name:mesh.name||(!worldBox&&root.name)||'物体'});
 });
 return result;
}
const sweepBasisA=[new T.Vector3(),new T.Vector3(),new T.Vector3()];
const sweepBasisB=[new T.Vector3(),new T.Vector3(),new T.Vector3()];
const sweepAxis=new T.Vector3(),sweepCrossAxis=new T.Vector3(),sweepSeparation=new T.Vector3();
const radius=(obb,basis,axis)=>Math.abs(basis[0].dot(axis))*obb.halfSize.x+Math.abs(basis[1].dot(axis))*obb.halfSize.y+Math.abs(basis[2].dot(axis))*obb.halfSize.z;

// Continuous SAT: intersect time intervals on the 15 OBB separating axes.
// This catches thin panels even when a pointer or numeric edit jumps past them.
export function sweepTime(a,b,delta,clearance=1e-6){
 const aa=sweepBasisA,bb=sweepBasisB,separation=sweepSeparation.subVectors(b.center,a.center);
 a.rotation.extractBasis(...aa);b.rotation.extractBasis(...bb);
 let enter=-Infinity,exit=Infinity;
 for(let i=0;i<15;i++){
  // 主轴按原顺序归一化；叉积仍取归一化前的轴。
  let axis;
  if(i<3)axis=aa[i];
  else if(i<6)axis=bb[i-3];
  else{
   axis=sweepAxis.setFromMatrix3Column(a.rotation,Math.floor((i-6)/3));
   axis.cross(sweepCrossAxis.setFromMatrix3Column(b.rotation,(i-6)%3));
  }
  if(axis.lengthSq()<1e-12)continue;axis.normalize();
  const extent=Math.max(0,radius(a,aa,axis)+radius(b,bb,axis)-clearance),distance=separation.dot(axis),speed=delta.dot(axis);
  if(Math.abs(speed)<1e-10){if(Math.abs(distance)>=extent)return null;continue;}
  const t1=(distance-extent)/speed,t2=(distance+extent)/speed;
  enter=Math.max(enter,Math.min(t1,t2));exit=Math.min(exit,Math.max(t1,t2));
  // 后续轴只能缩小时间窗口，已错过整段移动的候选无需再做叉积。
  if(enter>=exit||exit<=0||enter>=1)return null;
 }
 return Math.max(0,enter);
}
const reducedOverlapBox=new OBB();
export function overlaps(a,b,tolerance=.015){
 reducedOverlapBox.center.copy(a.center);reducedOverlapBox.rotation.copy(a.rotation);
 reducedOverlapBox.halfSize.set(Math.max(.00001,a.halfSize.x-tolerance),Math.max(.00001,a.halfSize.y-tolerance),Math.max(.00001,a.halfSize.z-tolerance));
 return reducedOverlapBox.intersectsOBB(b,1e-8);
}
export function firstOverlap(moving,obstacles){
 for(const a of moving)for(const b of obstacles)if(overlaps(a.obb,b.obb))return {a,b};
 return null;
}
export function sweep(moving,obstacles,delta){
 let fraction=1,contact=null;
 for(const a of moving)for(const b of obstacles){const time=sweepTime(a.obb,b.obb,delta);if(time!==null&&time<fraction){fraction=Math.max(0,time-1e-5);contact={a,b};}}
 return {fraction,contact};
}
export const capturePose=root=>({position:root.position.clone(),quaternion:root.quaternion.clone(),scale:root.scale.clone()});
export function applyPose(root,pose){root.position.copy(pose.position);root.quaternion.copy(pose.quaternion);root.scale.copy(pose.scale);root.updateWorldMatrix(true,true);}

export function assessTransform(root,previous,obstacles,{floorY=-Infinity,path=true}={}){
 const moving=colliders(root),contact=firstOverlap(moving,obstacles);
 if(contact)return {detected:true,blocked:false,kind:'overlap',contact};
 if(floorY!==-Infinity&&boundsOf(root).min.y<floorY-.015)return {detected:true,blocked:false,kind:'floor',contact:{floor:true}};
 if(obstacles.length!==0&&previous&&path&&previous.quaternion.angleTo(root.quaternion)<1e-8&&previous.scale.distanceTo(root.scale)<1e-8){
  const delta=root.position.clone().sub(previous.position);
  const before=moving.map(part=>{const obb=part.obb.clone();obb.center.sub(delta);return {...part,obb};});
  const crossed=sweep(before,obstacles,delta);
  if(crossed.contact)return {detected:true,blocked:false,kind:'path',contact:crossed.contact};
 }
 return {detected:false,blocked:false,kind:null,contact:null};
}

// Ignore assembly contacts within a fixed desk, except independently articulated
// drawers/doors. Warnings are read-only and remain visible after deselection.
export function sceneContact(records,{floorY=-Infinity}={}){
 const parts=records.flatMap(record=>colliders(record.root).map(part=>({...part,ownerId:record.id,ownerName:record.name,locked:record.locked,componentId:part.mesh.userData.drawerId||part.mesh.userData.doorId||null})));
 for(let i=0;i<parts.length;i++)for(let j=i+1;j<parts.length;j++){
  const a=parts[i],b=parts[j];
  if(a.ownerId===b.ownerId){
   const articulatedPair=(a.componentId==='cupboard-door'&&b.componentId?.includes('drawer'))||(b.componentId==='cupboard-door'&&a.componentId?.includes('drawer'));
   if(!articulatedPair)continue;
  }
  if(overlaps(a.obb,b.obb))return {detected:true,blocked:false,kind:'overlap',contact:{a,b}};
 }
 if(floorY!==-Infinity)for(const record of records)if(!record.locked&&boundsOf(record.root).min.y<floorY-.015)return {detected:true,blocked:false,kind:'floor',contact:{floor:true,a:{ownerId:record.id,ownerName:record.name}}};
 return {detected:false,blocked:false,kind:null,contact:null};
}
