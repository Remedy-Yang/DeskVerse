import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry,InstancedMesh,Mesh,MeshStandardMaterial,Texture} from 'three';
import {DeskWireframe} from '../dist/desk-view.js';
import {releaseModelResources} from '../dist/model-resources.js';

test('Releasing a model preserves geometry, material and image still in use by a wireframe desk',()=>{
  let closed=0;
  const image={close(){closed++;}},texture=new Texture(image),geometry=new BoxGeometry();
  const source=new MeshStandardMaterial({map:texture});
  const desk=new Mesh(geometry,source),chair=new Mesh(geometry,source),view=new DeskWireframe(),disposed=[];
  for(const resource of [geometry,source,texture])resource.addEventListener('dispose',()=>disposed.push(resource));
  view.set(desk,true);
  releaseModelResources([chair],[desk],object=>view.originalMaterial(object));
  assert.deepEqual(disposed,[]);assert.equal(closed,0);
  view.release(desk);
  releaseModelResources([desk]);
  assert.deepEqual(disposed,[geometry,source,texture]);assert.equal(closed,1);
});

test('An instanced mesh releases its private buffers without disposing shared geometry or material',()=>{
  const geometry=new BoxGeometry(),material=new MeshStandardMaterial();
  const retiring=new InstancedMesh(geometry,material,2),retained=new InstancedMesh(geometry,material,2),disposed=[];
  for(const resource of [retiring,retained,geometry,material])resource.addEventListener('dispose',()=>disposed.push(resource));
  releaseModelResources([retiring],[retained]);
  assert.deepEqual(disposed,[retiring]);
  releaseModelResources([retained]);
  assert.deepEqual(disposed,[retiring,retained,geometry,material]);
});
