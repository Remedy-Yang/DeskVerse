import {Matrix4,Quaternion,Vector3} from 'three';
import {getDimensions} from './core.js';

// 忽略四元数运算在直角轴映射中产生的舍入噪声。
const EPSILON=64*Number.EPSILON;
const positive=value=>Number.isFinite(value)&&value>0;
const dimension=value=>Number.isFinite(value)&&value>=0;
const sameScale=(a,b)=>Math.abs(a-b)/Math.max(a,b)<=EPSILON;

export function captureImportSize(record){
 const dimensions=getDimensions(record).toArray();
 const scale=record.root.scale.toArray();
 if(!scale.every(positive)||!dimensions.every(dimension))throw new Error('无法记录有效的导入尺寸。');
 return {
  dimensions,scale,orientation:record.orientationRoot?.quaternion.toArray()??null,
  calibrated:record.calibrated,referenceCategoryId:record.referenceCategoryId,
  referenceSizeIndex:record.calibrated?null:record.referenceSizeIndex??null
 };
}

// 斜薄片等退化几何可能仍能精确匹配。仅在轴映射无解时，检查完整顶点的线性关系。
function scaleOnGeometry(record,baseline,relative){
 const orientation=record.orientationRoot,point=new Vector3(),origin=new Vector3(),desired=new Vector3();
 const scaled=new Vector3().fromArray(baseline.scale),inverse=relative.clone().invert();
 const cross=new Vector3(),sourceSquared=new Vector3(),targetSquared=new Vector3();
 const local=new Matrix4(),instance=new Matrix4(),matrix=new Matrix4();
 let first=true;
 record.root.updateMatrixWorld(true);
 orientation.traverse(mesh=>{
  const positions=mesh.geometry?.getAttribute('position');
  if(!positions||mesh.userData.renderOnly)return;
  local.identity();
  for(let node=mesh;node!==orientation.parent;node=node.parent)local.premultiply(node.matrix);
  const count=mesh.isInstancedMesh?mesh.count:1;
  for(let index=0;index<count;index++){
   matrix.copy(local);
   if(mesh.isInstancedMesh){mesh.getMatrixAt(index,instance);matrix.multiply(instance);}
   for(let vertex=0;vertex<positions.count;vertex++){
    if(mesh.isMesh)mesh.getVertexPosition(vertex,point);
    else point.fromBufferAttribute(positions,vertex);
    point.applyMatrix4(matrix);
    if(first){origin.copy(point);first=false;continue;}
    point.sub(origin);desired.copy(point).applyQuaternion(inverse).multiply(scaled).applyQuaternion(relative);
    for(let axis=0;axis<3;axis++){
     const from=point.getComponent(axis),to=desired.getComponent(axis);
     cross.setComponent(axis,cross.getComponent(axis)+from*to);
     sourceSquared.setComponent(axis,sourceSquared.getComponent(axis)+from*from);
     targetSquared.setComponent(axis,targetSquared.getComponent(axis)+to*to);
    }
   }
  }
 });
 if(first)return null;
 const result=[];
 for(let axis=0;axis<3;axis++){
  const source=sourceSquared.getComponent(axis),target=targetSquared.getComponent(axis),sum=cross.getComponent(axis);
  if(source===0&&target===0){result.push(baseline.scale[axis]);continue;}
  const scale=sum/source;
  if(!positive(scale)||target-sum*scale>target*1e-12)return null;
  result.push(scale);
 }
 return result;
}

export function restoreImportSize(record){
 const baseline=record.importSize;
 if(!baseline)throw new Error('没有可恢复的导入尺寸，已保持现状。');
 const currentScale=record.root.scale.toArray();
 if(!currentScale.every(positive))throw new Error('当前缩放无效，已保持现状。');
 const relative=new Quaternion();
 if(record.orientationRoot)relative.copy(record.orientationRoot.quaternion).normalize();
 if(baseline.orientation)relative.multiply(new Quaternion().fromArray(baseline.orientation).normalize().invert());
 const rotation=new Matrix4().makeRotationFromQuaternion(relative).elements;
 let targetScale=[];
 const collapsedAxes=new Set();
 axes: for(let row=0;row<3;row++){
  let dominant=0,weight=0,source=-1,sourceWeight=0;
  for(let col=0;col<3;col++){
   const component=Math.abs(rotation[col*4+row]);
   if(component>weight){dominant=col;weight=component;}
   // 当前轴混合了多个有尺寸的原轴时，这些原轴必须具有相同缩放。
   if(component<=EPSILON||baseline.dimensions[col]===0)continue;
   if(source!==-1&&!sameScale(baseline.scale[source],baseline.scale[col])){
    targetScale=scaleOnGeometry(record,baseline,relative);
    if(!targetScale)throw new Error('当前朝向无法在保持物理尺寸的情况下恢复导入缩放，已保持现状。');
    collapsedAxes.clear();
    break axes;
   }
   if(component>sourceWeight){source=col;sourceWeight=component;}
  }
  targetScale.push(baseline.scale[source===-1?dominant:source]);
  if(source===-1)collapsedAxes.add(row);
 }
 let changed=false;
 for(const [axis,scale] of targetScale.entries()){
  const size=record.baseSize.getComponent(axis);
  if(!positive(scale)||!dimension(size*scale))throw new Error('恢复后的尺寸或缩放无效，已保持现状。');
  if(!collapsedAxes.has(axis)&&size>0&&!sameScale(currentScale[axis],scale))changed=true;
 }
 if(!changed)return false;
 record.root.scale.fromArray(targetScale);
 record.calibrated=baseline.calibrated;
 record.referenceSizeIndex=baseline.referenceSizeIndex;
 if(baseline.referenceSizeIndex!==null)record.referenceCategoryId=baseline.referenceCategoryId;
 record.activeSizeVariantId=null;
 return true;
}
