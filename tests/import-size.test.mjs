import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {getDimensions,normalizeModel,setDimensions} from '../dist/core.js';
import {applyReferenceSize,prepareReferenceModel,rotateRecord,setModelOrientation} from '../dist/reference.js';
import {captureImportSize,restoreImportSize} from '../dist/import-size.js';

function makeRecord(dimensions=[2,4,6],{orientation,targetSize=60,photo=false}={}){
 const mesh=new T.Mesh(new T.BoxGeometry(...dimensions));
 const reference=prepareReferenceModel(mesh,{category:'can',automatic:photo});
 if(orientation)reference.orientationRoot.quaternion.copy(orientation);
 return {...reference,...normalizeModel(reference.model,targetSize),calibrated:false,referenceCategoryId:reference.categoryId,referenceSizeIndex:null,activeSizeVariantId:null};
}
function turn(axis,degrees){
 const direction=new T.Vector3();direction[axis]=1;
 return new T.Quaternion().setFromAxisAngle(direction,T.MathUtils.degToRad(degrees));
}
function nearArray(actual,expected){
 for(const [index,value] of actual.entries())assert.ok(Math.abs(value-expected[index])<1e-5,`${actual} != ${expected}`);
}
function pose(record){
 return {position:record.root.position.toArray(),rotation:record.root.rotation.toArray(),orientation:record.orientationRoot?.quaternion.toArray()};
}
function state(record){
 return {...pose(record),scale:record.root.scale.toArray(),baseSize:record.baseSize.toArray(),calibrated:record.calibrated,category:record.referenceCategoryId,index:record.referenceSizeIndex,variant:record.activeSizeVariantId};
}

test('A large raw model restores its exact positive import scale below 0.00001',()=>{
 const record=makeRecord([4e6,8e6,12e6],{targetSize:96});
 record.importSize=captureImportSize(record);
 assert.deepEqual(record.importSize.dimensions,[32,64,96]);
 assert.deepEqual(record.importSize.scale,[8e-6,8e-6,8e-6]);
 record.root.scale.multiplyScalar(3);
 assert.equal(restoreImportSize(record),true);
 assert.deepEqual(record.root.scale.toArray(),[8e-6,8e-6,8e-6]);
 assert.equal(restoreImportSize(record),false);
});

test('A quarter turn restores calibrated dimensions on the corresponding physical axes',()=>{
 const record=makeRecord([2,4,6],{orientation:turn('y',90)});
 setDimensions(record,[24,20,6]);
 record.calibrated=true;
 record.importSize=captureImportSize(record);
 rotateRecord(record,'z');
 record.root.position.set(10,13,-7);record.root.rotation.set(.2,.4,.6);
 record.root.scale.set(7,8,9);
 record.calibrated=false;
 record.referenceCategoryId='book';record.referenceSizeIndex=2;
 record.activeSizeVariantId='merchant-size';
 const before=pose(record);
 assert.equal(restoreImportSize(record),true);
 nearArray(getDimensions(record).toArray(),[20,24,6]);
 nearArray(record.importSize.dimensions,[24,20,6]);
 assert.deepEqual(pose(record),before);
 assert.equal(record.calibrated,true);
 assert.equal(record.referenceCategoryId,'book');
 assert.equal(record.referenceSizeIndex,null);
 assert.equal(record.activeSizeVariantId,null);
});

test('A uniform import scale can be restored at a 96 degree layout orientation',()=>{
 const record=makeRecord();
 record.importSize=captureImportSize(record);
 setModelOrientation(record,turn('z',96));
 record.root.scale.set(2,3,4);
 const before=pose(record);
 assert.equal(restoreImportSize(record),true);
 assert.deepEqual(record.root.scale.toArray(),[10,10,10]);
 assert.deepEqual(pose(record),before);
});

test('An incompatible anisotropic scale at 96 degrees fails atomically',()=>{
 const record=makeRecord();
 setDimensions(record,[8,20,36]);
 record.importSize=captureImportSize(record);
 setModelOrientation(record,turn('z',96));
 record.root.scale.set(2,3,4);record.root.position.set(5,6,7);
 record.calibrated=true;record.referenceCategoryId='book';record.referenceSizeIndex=2;record.activeSizeVariantId='merchant-size';
 const before=state(record);
 assert.throws(()=>restoreImportSize(record),/当前朝向.*保持现状/);
 assert.deepEqual(state(record),before);
});

test('An arbitrary turn within equally scaled axes preserves a nonuniform import scale',()=>{
 const record=makeRecord();
 record.root.scale.set(2,3,2);
 record.importSize=captureImportSize(record);
 setModelOrientation(record,turn('y',37));
 record.root.scale.setScalar(4);
 const before=pose(record);
 assert.equal(restoreImportSize(record),true);
 assert.deepEqual(record.root.scale.toArray(),[2,3,2]);
 assert.deepEqual(pose(record),before);
});

test('A flat model keeps its zero thickness and positive scales after an axis swap',()=>{
 const record=makeRecord([2,0,6]);
 record.root.scale.set(2,3,4);
 record.importSize=captureImportSize(record);
 assert.deepEqual(record.importSize.dimensions,[4,0,24]);
 rotateRecord(record,'x');
 record.root.scale.setScalar(9);
 const before=pose(record);
 assert.equal(restoreImportSize(record),true);
 nearArray(getDimensions(record).toArray(),[4,24,0]);
 assert.deepEqual(record.root.scale.toArray(),[2,4,3]);
 assert.deepEqual(pose(record),before);
});

test('Equivalent dimensions keep metadata even if scale changed along a collapsed axis',()=>{
 const record=makeRecord([2,0,6]);
 record.importSize=captureImportSize(record);
 record.root.scale.y=2;
 record.calibrated=true;record.referenceCategoryId='book';record.referenceSizeIndex=2;record.activeSizeVariantId='merchant-size';
 const before=state(record);
 assert.equal(restoreImportSize(record),false);
 assert.deepEqual(state(record),before);
});

test('Restoring a photo estimate rebinds its original category and reference choice',()=>{
 const record=makeRecord([9,4,4],{photo:true});
 applyReferenceSize(record,'can',0);
 record.importSize=captureImportSize(record);
 applyReferenceSize(record,'cup',2);
 record.calibrated=true;record.activeSizeVariantId='merchant-size';
 assert.equal(restoreImportSize(record),true);
 nearArray(getDimensions(record).toArray(),[5.3,10.5,5.3]);
 assert.equal(record.calibrated,false);
 assert.equal(record.referenceCategoryId,'can');
 assert.equal(record.referenceSizeIndex,0);
 assert.equal(record.activeSizeVariantId,null);
});

function meshRecord(vertices,orientation,indices){
 const geometry=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(vertices,3));
 if(indices)geometry.setIndex(indices);
 const reference=prepareReferenceModel(new T.Mesh(geometry));
 if(orientation)reference.orientationRoot.quaternion.copy(orientation);
 return {...reference,...normalizeModel(reference.model,60),calibrated:false,referenceSizeIndex:null,activeSizeVariantId:null};
}

test('An obliquely imported tetrahedron uses exact bounds after a quarter turn',()=>{
 const record=meshRecord([0,0,0,2,0,0,0,2,0,0,0,1],turn('z',45),[0,1,2,0,3,1,0,2,3,1,3,2]);
 setDimensions(record,[24,20,6]);record.calibrated=true;record.importSize=captureImportSize(record);
 rotateRecord(record,'x');record.root.scale.setScalar(7);record.calibrated=false;
 assert.equal(restoreImportSize(record),true);
 nearArray(getDimensions(record).toArray(),[24,6,20]);
 record.root.updateMatrixWorld(true);
 nearArray(new T.Box3().setFromObject(record.root,true).getSize(new T.Vector3()).toArray(),[24,6,20]);
 assert.equal(record.calibrated,true);
});

test('An oblique planar model restores its true calibrated extent when a solution exists',()=>{
 const record=meshRecord([0,0,0,2,2,0,0,0,3,2,2,3]);
 record.root.scale.set(3,2,4);record.importSize=captureImportSize(record);
 setModelOrientation(record,turn('z',T.MathUtils.radToDeg(Math.atan2(3,4))));
 const before=pose(record);record.root.scale.setScalar(1);
 assert.equal(restoreImportSize(record),true);
 nearArray(record.root.scale.toArray(),[6,17/7,4]);
 nearArray(getDimensions(record).toArray(),[2.4,6.8,12]);
 assert.deepEqual(pose(record),before);
});

test('A static skinned model measures both the joint and mesh in the same frame',()=>{
 const geometry=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute([0,0,0,2,0,0,0,1,0],3));
 geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(new Uint16Array(12),4));
 geometry.setAttribute('skinWeight',new T.Float32BufferAttribute([1,0,0,0,1,0,0,0,1,0,0,0],4));
 const model=new T.Group(),skin=new T.SkinnedMesh(geometry),joint=new T.Bone();
 model.add(joint,skin);model.updateMatrixWorld(true);skin.bind(new T.Skeleton([joint]));
 const reference=prepareReferenceModel(model);
 const record={...reference,...normalizeModel(reference.model,40)};
 record.root.position.set(5,10,15);record.root.updateMatrixWorld(true);
 setModelOrientation(record,turn('x',90));
 nearArray(getDimensions(record).toArray(),[40,0,20]);
 nearArray(new T.Box3().setFromObject(record.root,true).getSize(new T.Vector3()).toArray(),[40,0,20]);
});

test('Mixed primitives are part of the physical size compatibility check',()=>{
 for(const Primitive of [T.Line,T.Points]){
  const model=new T.Group();
  const plane=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute([0,0,0,2,2,0,0,0,3,2,2,3],3)).setIndex([0,1,2,1,3,2]);
  model.add(new T.Mesh(plane));
  model.add(new Primitive(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute([0,0,0,1,0,0],3))));
  const reference=prepareReferenceModel(model);
  const record={...reference,...normalizeModel(reference.model,60)};
  record.root.scale.set(3,2,4);record.importSize=captureImportSize(record);
  setModelOrientation(record,turn('z',T.MathUtils.radToDeg(Math.atan2(3,4))));
  const before=state(record);
  assert.throws(()=>restoreImportSize(record),/当前朝向.*保持现状/);
  assert.deepEqual(state(record),before);
 }
});

test('Quarter-turn roundoff on a collapsed axis does not invalidate calibration',()=>{
 const record=makeRecord([2,0,6]);
 record.importSize=captureImportSize(record);
 rotateRecord(record,'x');record.calibrated=true;record.root.scale.z*=2;
 const before=state(record);
 assert.equal(restoreImportSize(record),false);
 assert.deepEqual(state(record),before);
});
