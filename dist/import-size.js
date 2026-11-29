import {Matrix4,Quaternion} from 'three';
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

export function restoreImportSize(record){
 const baseline=record.importSize;
 if(!baseline)throw new Error('没有可恢复的导入尺寸，已保持现状。');
 const currentScale=record.root.scale.toArray();
 if(!currentScale.every(positive))throw new Error('当前缩放无效，已保持现状。');
 const relative=new Quaternion();
 if(record.orientationRoot)relative.copy(record.orientationRoot.quaternion).normalize();
 if(baseline.orientation)relative.multiply(new Quaternion().fromArray(baseline.orientation).normalize().invert());
 const rotation=new Matrix4().makeRotationFromQuaternion(relative).elements;
 const targetScale=[];
 let changed=false;
 for(let row=0;row<3;row++){
  let dominant=0,weight=0,source=-1,sourceWeight=0;
  for(let col=0;col<3;col++){
   const component=Math.abs(rotation[col*4+row]);
   if(component>weight){dominant=col;weight=component;}
   // 当前轴混合了多个有尺寸的原轴时，这些原轴必须具有相同缩放。
   if(component<=EPSILON||baseline.dimensions[col]===0)continue;
   if(source!==-1&&!sameScale(baseline.scale[source],baseline.scale[col]))throw new Error('当前朝向无法在保持物理尺寸的情况下恢复导入缩放，已保持现状。');
   if(component>sourceWeight){source=col;sourceWeight=component;}
  }
  const scale=baseline.scale[source===-1?dominant:source];
  if(!positive(scale)||!dimension(record.baseSize.getComponent(row)*scale))throw new Error('恢复后的尺寸或缩放无效，已保持现状。');
  targetScale.push(scale);
  // 零尺寸轴的缩放差异不会改变尺寸。
  if(source!==-1&&!sameScale(currentScale[row],scale))changed=true;
 }
 if(!changed)return false;
 record.root.scale.fromArray(targetScale);
 record.calibrated=baseline.calibrated;
 record.referenceSizeIndex=baseline.referenceSizeIndex;
 if(baseline.referenceSizeIndex!==null)record.referenceCategoryId=baseline.referenceCategoryId;
 record.activeSizeVariantId=null;
 return true;
}
