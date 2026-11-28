import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {readFile} from 'node:fs/promises';
import {inspectGLB,normalizeModel,boundsOf,placeOnSurface,getDimensions,setDimension,setDimensions,parseSizeChart,estimateSeatHeight,recordState,History,sceneModelBytes} from '../dist/core.js';
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-5,`${actual} ≠ ${expected}`);
const record=()=>{const m=new T.Mesh(new T.BoxGeometry(2,4,6),new T.MeshStandardMaterial());m.position.set(9,10,-4);const n=normalizeModel(m,60);return {...n,id:'test',name:'test',sourceFile:'test.glb',role:'item',grounded:true,calibrated:false};};
test('Scene bytes follow active records and count shared model parts once',()=>{
 const desk={id:'desk',layoutSource:{key:'assembly',bytes:80}},chair={id:'chair',bytes:0,layoutSource:desk.layoutSource};
 const first={id:'first',layoutSource:{key:'first-copy',bytes:30}},second={id:'second',layoutSource:{key:'second-copy',bytes:30}};
 const retained=new Map([desk,chair,first,second].map(r=>[r.id,r]));
 const size=ids=>sceneModelBytes(ids.map(id=>retained.get(id)));
 assert.equal(size([]),0);assert.equal(size(['desk','chair','first','second']),140);
 assert.equal(size(['chair','second']),110);
 assert.equal(size(['first']),30);assert.equal(size(['desk','chair']),80);
});
test('Normalize translated model: bottom center pivot and maximum dimension in cm',()=>{const r=record(),b=boundsOf(r.root);near(b.min.y,0);near(b.getCenter(new T.Vector3()).x,0);near(b.getCenter(new T.Vector3()).z,0);assert.deepEqual(getDimensions(r).toArray(),[20,40,60]);});
test('Ground after arbitrary rotation and nonuniform scale, without changing X/Z',()=>{const r=record();r.root.position.set(12,70,-8);r.root.rotation.set(.7,1.2,-.4);r.root.scale.set(8,13,4);placeOnSurface(r.root,75);near(boundsOf(r.root).min.y,75);near(r.root.position.x,12);near(r.root.position.z,-8);placeOnSurface(r.root,75);near(boundsOf(r.root).min.y,75);});
test('Grounding and exported bounds exclude hidden render-only geometry',()=>{
 const r=record(),overlay=new T.Group();overlay.visible=false;overlay.userData.renderOnly=true;
 overlay.add(new T.Mesh(new T.BoxGeometry(200,200,200)));r.root.add(overlay);
 r.root.rotation.x=Math.PI/2;placeOnSurface(r.root,0);
 near(r.root.position.y,30);near(recordState(r).worldBoundsCm.max[1],60);
});
test('Uniform size calibration preserves proportions',()=>{const r=record();setDimension(r,'x',40,true);assert.deepEqual(getDimensions(r).toArray(),[40,80,120]);});
test('Independent dimension calibration changes one local dimension',()=>{const r=record();setDimension(r,'y',15,false);assert.deepEqual(getDimensions(r).toArray(),[20,15,60]);});
test('Product size variants apply exact dimensions without partial invalid updates',()=>{const r=record();setDimensions(r,[7.1,22.3,7.1]);assert.deepEqual(getDimensions(r).toArray(),[7.1,22.3,7.1]);assert.throws(()=>setDimensions(r,[8,31.5,Infinity]));assert.deepEqual(getDimensions(r).toArray(),[7.1,22.3,7.1]);});
test('Size-chart parser extracts product variants and ignores package measurements',()=>{const variants=parseSizeChart('容量：350ML 500ML 750ML 1000ML\n产品尺寸：7.1*22.3CM 7.1*27CM 8*31.5CM 8*35CM\n彩盒尺寸：7.4*7.4*23.3CM 7.4*7.4*28CM 8.5*8.5*32.5CM 8.5*8.5*36CM');assert.deepEqual(variants.map(item=>item.name),['350 ml','500 ml','750 ml','1000 ml']);assert.deepEqual(variants.map(item=>item.dimensions),[[7.1,22.3,7.1],[7.1,27,7.1],[8,31.5,8],[8,35,8]]);});
test('Size-chart parser converts millimeters and maps labeled axes',()=>{assert.deepEqual(parseSizeChart('尺寸：320(长)*117(宽)*40(高)mm')[0].dimensions,[11.7,4,32]);assert.deepEqual(parseSizeChart('外箱尺寸：77*39*25cm'),[]);});
test('Invalid size and empty geometry are rejected',()=>{const r=record();for(const n of [NaN,Infinity,0,-1,100001])assert.throws(()=>setDimension(r,'x',n));assert.throws(()=>normalizeModel(new T.Group(),30));});
test('Public state uses XYZ dimensions, degrees and world bounds',()=>{const r=record();r.root.rotation.y=Math.PI/2;placeOnSurface(r.root,0);const s=recordState(r);near(s.rotation[1],90);assert.deepEqual(s.dimensionsCm,[20,40,60]);near(s.worldBoundsCm.max[0]-s.worldBoundsCm.min[0],60);near(s.worldBoundsCm.max[2]-s.worldBoundsCm.min[2],20);near(s.worldBoundsCm.min[1],0);});
test('Public state preserves fixed-asset status',()=>{const r=record();r.locked=true;assert.equal(recordState(r).locked,true);});
test('Seat-height estimate follows stature and bounds user adjustment',()=>{const average=estimateSeatHeight(170);near(average.cm,44.5);near(average.minCm,41.1);near(average.maxCm,47.9);const taller=estimateSeatHeight(190,average.ratio);near(taller.cm,49.5);assert.ok(taller.cm>average.cm);assert.ok(estimateSeatHeight(170,.9).cm<=average.maxCm);});
test('History supports add/delete/transform snapshots and truncates redo after edits',()=>{const h=new History(5);h.push({ids:[]});h.push({ids:['a']});h.push({ids:[]});assert.deepEqual(h.undo(),{ids:['a']});assert.deepEqual(h.redo(),{ids:[]});h.undo();h.push({ids:['a','b']});assert.equal(h.redo(),null);assert.deepEqual(h.undo(),{ids:['a']});});
test('History keeps at most the configured number of immutable snapshots',()=>{const h=new History(3);const s={x:0};h.push(s);s.x=99;assert.equal(JSON.parse(h.entries[0]).x,0);for(let i=1;i<=5;i++)h.push({x:i});assert.equal(h.entries.length,3);assert.deepEqual(h.undo(),{x:4});assert.deepEqual(h.undo(),{x:3});assert.equal(h.undo(),null);});
for(const name of ['demo-lamp','demo-monitor','demo-table'])test('Load actual binary GLB: '+name,async()=>{const b=await readFile(new URL('../dist/assets/'+name+'.glb',import.meta.url));const buffer=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);const json=inspectGLB(buffer);assert.equal(json.asset.version,'2.0');const gltf=await new GLTFLoader().parseAsync(buffer,'');let count=0;gltf.scene.traverse(n=>{if(n.isMesh)count++;});assert.ok(count>0);const {root}=normalizeModel(gltf.scene,40);placeOnSurface(root,0);near(boundsOf(root).min.y,0);assert.ok(boundsOf(root).getSize(new T.Vector3()).length()>0);});
function makeGLB(json){let text=JSON.stringify(json);while(text.length%4)text+=' ';const buf=new ArrayBuffer(20+text.length);const v=new DataView(buf);[0x46546c67,2,buf.byteLength,text.length,0x4e4f534a].forEach((n,i)=>v.setUint32(i*4,n,true));new Uint8Array(buf,20).set(new TextEncoder().encode(text));return buf;}
test('Reject corrupt binary and nonembedded external resources',()=>{assert.throws(()=>inspectGLB(new ArrayBuffer(50)));assert.throws(()=>inspectGLB(makeGLB({asset:{version:'2.0'},images:[{uri:'https://example.com/image.png'}]})));assert.doesNotThrow(()=>inspectGLB(makeGLB({asset:{version:'2.0'},images:[{uri:'data:image/png;base64,AAAA'}]})));});
