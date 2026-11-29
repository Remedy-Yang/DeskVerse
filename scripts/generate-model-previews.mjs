import {mkdir,readFile,writeFile} from 'node:fs/promises';

// 启动 DeskVerse 后运行。PLAYWRIGHT_MODULE 可指向隔离安装的 Playwright 入口。
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.DESKVERSE_URL||'http://127.0.0.1:8000';
const dist=new URL('../dist/',import.meta.url);
const selectedIds=process.argv.slice(2);
const html=await readFile(new URL('index.html',dist),'utf8');
const importMap=html.match(/<script type="importmap">[\s\S]*?<\/script>/)?.[0];
if(!importMap)throw new Error('找不到 DeskVerse 的 import map。');
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const page=await browser.newPage();
 const generatorPage=new URL('/preview-generator.html',base).href;
 await page.route(generatorPage,route=>route.fulfill({contentType:'text/html',body:`<!doctype html>${importMap}`}));
 await page.goto(generatorPage);
 const previews=await page.evaluate(async ids=>{
  const [{MODEL_ASSETS,MODEL_PREVIEW_WIDTH,MODEL_PREVIEW_HEIGHT},{createModelPreviewRenderer},{WebGLRenderer},{GLTFLoader},{DRACOLoader},{KTX2Loader},{MeshoptDecoder}]=await Promise.all([
   import('/model-catalog.js'),import('/model-preview.js'),import('three'),import('three/addons/loaders/GLTFLoader.js'),
   import('three/addons/loaders/DRACOLoader.js'),import('three/addons/loaders/KTX2Loader.js'),import('three/addons/libs/meshopt_decoder.module.js')
  ]);
  const assets=ids.length?MODEL_ASSETS.filter(asset=>ids.includes(asset.id)):MODEL_ASSETS;
  if(ids.some(id=>!assets.some(asset=>asset.id===id)))throw new Error('找不到指定的模型资产 ID。');
  const capabilities=new WebGLRenderer();
  const draco=new DRACOLoader().setDecoderPath('/vendor/three/addons/libs/draco/gltf/').setWorkerLimit(2);
  const ktx2=new KTX2Loader().setTranscoderPath('/vendor/three/addons/libs/basis/').detectSupport(capabilities);
  capabilities.dispose();capabilities.forceContextLoss();
  const renderer=createModelPreviewRenderer(new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder));
  const canvas=new OffscreenCanvas(MODEL_PREVIEW_WIDTH,MODEL_PREVIEW_HEIGHT),context=canvas.getContext('2d');
  const previews=[];
  try{
   for(const asset of assets){
    try{
     const response=await fetch(asset.path);
     if(!response.ok)throw new Error(`模型请求失败（HTTP ${response.status}）`);
     const blob=await renderer.render(asset,await response.arrayBuffer(),{type:'image/webp',quality:.88});
     if(blob.type!=='image/webp')throw new Error('浏览器不支持生成 WebP');
     const bitmap=await createImageBitmap(blob);
     try{
      if(bitmap.width!==canvas.width||bitmap.height!==canvas.height)throw new Error('图片尺寸错误');
      context.drawImage(bitmap,0,0);
      const {data}=context.getImageData(0,0,canvas.width,canvas.height);
      let foreground=0;
      for(let i=0;i<data.length;i+=4){
       if(Math.abs(data[i]-data[0])+Math.abs(data[i+1]-data[1])+Math.abs(data[i+2]-data[2])>30)foreground++;
      }
      if(foreground<canvas.width*canvas.height/100)throw new Error('预览只有背景');
     }finally{bitmap.close();}
     const dataUrl=await new Promise((resolve,reject)=>{
      const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);
     });
     previews.push({path:asset.previewPath,base64:dataUrl.split(',')[1]});
    }catch(error){throw new Error(`${asset.id}：${error.message}`,{cause:error});}
   }
  }finally{renderer.dispose();ktx2.dispose();draco.dispose();}
  return previews;
 },selectedIds);
 await mkdir(new URL('assets/model-previews/',dist),{recursive:true});
 let total=0;
 for(const {path,base64} of previews){
  const bytes=Buffer.from(base64,'base64');
  await writeFile(new URL(path,dist),bytes);
  total+=bytes.length;
 }
 console.log(`Generated ${previews.length} WebP model previews (${total} bytes).`);
}finally{await browser.close();}
