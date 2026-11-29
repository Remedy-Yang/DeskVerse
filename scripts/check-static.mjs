import {readFile,access} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {MODEL_ASSETS} from '../dist/model-catalog.js';
const base=path.resolve('dist');const visited=new Set();
async function walk(file){file=path.normalize(file);if(visited.has(file))return;visited.add(file);const code=(await readFile(file,'utf8')).replace(/\/\*[\s\S]*?\*\//g,'').replace(/^\s*\/\/.*$/gm,'');for(const m of code.matchAll(/(?:^\s*(?:import|export)\s+(?:[\w*$,\s{}]+?\s+from\s*)?|\bimport\(\s*)['"]([^'"]+)['"]/gm)){let target=m[1];if(target==='three')target=base+'/vendor/three/three.module.js';else if(target.startsWith('three/addons/'))target=base+'/vendor/three/addons/'+target.slice(13);else if(target.startsWith('.'))target=path.resolve(path.dirname(file),target);else throw new Error('Unexpected external module '+target);await walk(target);}}
await walk(base+'/app.js');
const html=await readFile(base+'/index.html','utf8');const ids=[...html.matchAll(/id="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size,'duplicate element ids');for(const file of visited){if(file.includes('/vendor/'))continue;const code=await readFile(file,'utf8');for(const m of code.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),'missing id '+m[1]);}
for(const file of ['style.css','feature.css','assets/demo-lamp.glb','assets/demo-monitor.glb','assets/desk-real.glb','assets/monitor-real.glb','assets/monitor-loop.mp4','vendor/three/addons/libs/draco/gltf/draco_wasm_wrapper.js','vendor/three/addons/libs/draco/gltf/draco_decoder.wasm','vendor/three/addons/libs/basis/basis_transcoder.js','vendor/three/addons/libs/basis/basis_transcoder.wasm','vendor/ocr/tesseract.esm.min.js','vendor/ocr/worker.min.js','vendor/ocr/core/worker.min.js','vendor/ocr/core/tesseract-core-lstm.wasm.js','vendor/ocr/core/tesseract-core-lstm.wasm','vendor/ocr/lang/chi_sim.traineddata'])await access(base+'/'+file);
for(const file of ['layout-default.json','layout-lenovo.json'])await access(base+'/assets/'+file);
const previewPaths=new Set();
for(const {id,path:assetPath,previewPath} of MODEL_ASSETS){
 assert.equal(previewPath,`./assets/model-previews/${id}.webp`);
 assert.ok(!previewPaths.has(previewPath),'duplicate model preview '+previewPath);
 previewPaths.add(previewPath);
 await access(path.resolve(base,previewPath));
 await access(path.resolve(assetPath.startsWith('/models/')?'.':base,assetPath.slice(1)));
}
console.log('Static dependencies verified:',visited.size,'JS modules;',ids.length,'unique UI IDs;',previewPaths.size,'model previews; GLB assets, decoders, and offline OCR files present.');
