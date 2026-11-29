// 资产按物品或型号命名，旧布局可通过历史路径定位。
export const MODEL_PREVIEW_WIDTH=320,MODEL_PREVIEW_HEIGHT=240;
function model(id,name,folder,previousDirectory,targetSize,categoryId='generic',rotationDeg,monitorScreen){
 return {id,name,category:folder.slice(3),path:`/models/${folder}/${name}.glb`,previousPath:`/models/${previousDirectory}/base_basic_pbr.glb`,options:{name,targetSize,categoryId,...(rotationDeg?{rotationDeg}:{}),...(monitorScreen?{monitorScreen}:{})}};
}
function lenovo(id,name,productType,targetSize,rotationDeg,monitorScreen){
 const categoryId=productType==='显示器'?'monitor':productType==='鼠标'?'mouse':'generic';
 return {
  id:`lenovo-${id}`,name,category:'联想专区',productType,path:`/models/05-联想/${id}.glb`,
  options:{name,targetSize,categoryId,...(rotationDeg?{rotationDeg}:{}),...(monitorScreen?{monitorScreen}:{})}
 };
}
export const MODEL_ASSETS=[
 // 屏幕矩形和深度阈值使用 GLB 原始坐标。facing 默认为 +Z，curve 是曲面边缘深度增量。
 lenovo('legion-pro-32ud-10','Legion Pro 32UD-10','显示器',71,null,{left:-.920,right:.912,bottom:.480,top:1.536,bottomDepth:.084,topDepth:-.029}),
 lenovo('legion-r27qe','Legion R27qe','显示器',61,null,{left:-.920,right:.920,bottom:.464,top:1.480,bottomDepth:.145,topDepth:.140}),
 lenovo('l24i-4b','Lenovo L24i-4b','显示器',54,null,{left:-.928,right:.928,bottom:.472,top:1.512,bottomDepth:.082,topDepth:-.269}),
 lenovo('thinkvision-e27-40','ThinkVision E27-40','显示器',61,null,{left:-.920,right:.928,bottom:.528,top:1.536,bottomDepth:.139,topDepth:-.062}),
 lenovo('thinkvision-e27q-40','ThinkVision E27Q-40','显示器',61,null,{left:-.928,right:.920,bottom:.512,top:1.504,bottomDepth:.139,topDepth:-.090}),
 lenovo('thinkvision-m16','ThinkVision M16','显示器',36,null,{left:-.920,right:.912,bottom:.152,top:1.272,bottomDepth:.259,topDepth:.041}),
 lenovo('thinkvision-m14t-gen2','ThinkVision M14t 第二代','显示器',32,[0,180,0],{left:-.912,right:.912,bottom:.168,top:1.368,bottomDepth:.272,topDepth:.272,facing:-1}),
 lenovo('thinkvision-p32pz-30','ThinkVision P32pz-30','显示器',71,null,{left:-.928,right:.920,bottom:.432,top:1.464,bottomDepth:.269,topDepth:.004}),
 lenovo('thinkvision-p49w-30','ThinkVision P49w-30','显示器',119,null,{left:-.928,right:.920,bottom:.368,top:.872,bottomDepth:.036,topDepth:.036,curve:.092}),
 lenovo('thinkvision-s24-4e','ThinkVision S24-4e','显示器',54,null,{left:-.928,right:.928,bottom:.368,top:1.416,bottomDepth:.063,topDepth:-.145}),
 lenovo('thinkvision-t27qd-40','ThinkVision T27QD-40','显示器',61,null,{left:-.928,right:.920,bottom:.520,top:1.496,bottomDepth:.126,topDepth:.098}),
 lenovo('thinkbook-14-g9-ipl','ThinkBook 14 G9 IPL','笔记本',32,null,{left:-.888,right:.896,bottom:.216,top:1.346,bottomDepth:-.687,topDepth:-.688}),
 lenovo('thinkbook-14-plus-2026','ThinkBook 14+ 2026 酷睿 Ultra 5 AI','笔记本',32,null,{left:-.928,right:.922,bottom:.232,top:1.436,bottomDepth:-.554,topDepth:-.866,frontDepthRange:.15}),
 lenovo('thinkpad-e14-gen7-intel','ThinkPad E14 Gen 7 Intel','笔记本',32,null,{left:-.896,right:.896,bottom:.161,top:1.392,bottomDepth:-.694,topDepth:-.699}),
 lenovo('y7000p-2026-1','拯救者 Y7000P 2026（版本 1）','笔记本',36,null,{left:-.888,right:.888,bottom:.152,top:1.227,bottomDepth:-.570,topDepth:-.570}),
 lenovo('y7000p-2026-2','拯救者 Y7000P 2026（版本 2）','笔记本',36,null,{left:-.920,right:.916,bottom:.701,top:1.549,bottomDepth:-.313,topDepth:.348}),
 lenovo('y9000p-2026','拯救者 Y9000P 2026','笔记本',36,null,{left:-.898,right:.896,bottom:.235,top:1.265,bottomDepth:-.427,topDepth:-.899}),
 lenovo('yoga-air-14-ultra-aura-2026','YOGA Air 14 Ultra Aura 2026','笔记本',32,null,{left:-.928,right:.928,bottom:.150,top:1.226,bottomDepth:-.502,topDepth:-.890}),
 lenovo('yoga-pro-16-aura','YOGA Pro 16 Aura','笔记本',36,null,{left:-.896,right:.908,bottom:.182,top:1.217,bottomDepth:-.518,topDepth:-.892}),
 lenovo('xiaoxin-air14','联想小新 Air 14','笔记本',32,null,{left:-.928,right:.928,bottom:.166,top:1.231,bottomDepth:-.487,topDepth:-.849}),
 lenovo('legion-m6xs','拯救者 M6XS 无线游戏鼠标','鼠标',12,[-90,0,0]),
 lenovo('thinkpad-bluetooth-silent-mouse','ThinkPad 蓝牙静音鼠标','鼠标',11,[90,0,0]),
 lenovo('yoga-bluetooth-silent-mouse','YOGA 蓝牙静音鼠标','鼠标',11),
 lenovo('xiaoxin-m600','小新 M600 人体工学垂直鼠标','鼠标',12),
 lenovo('xiaoxin-m1','小新 M1 轻音鼠标','鼠标',11),
 model('keyboard-pbr','键盘','02-数码外设','02-数码外设/键盘',32,'keyboard',[-90,0,0]),
 {id:'monitor',name:'显示器',category:'数码外设',path:'/assets/monitor-real.glb',previewDirection:[-1,.6,-1.2],previewExposure:.65,options:{name:'显示器',targetSize:53.9,dimensions:[53.9,40.7,16.3],calibrated:false,categoryId:'monitor',icon:'monitor',monitorVideo:true}},
 model('headphones-pbr','耳机','02-数码外设','02-数码外设/耳机',22),
 model('laptop-pbr','笔记本','02-数码外设','02-数码外设/笔记本',36,'generic',null,{left:-.852,right:.884,bottom:.173,top:1.154,bottomDepth:-.606,topDepth:-.606}),
 model('camera-pbr','相机','02-数码外设','02-数码外设/相机',24),
 model('monitor-arm-pbr','显示器支架','02-数码外设','02-数码外设/显示器支架',45),
 model('controller-pbr','手柄','02-数码外设','02-数码外设/手柄',16),
 model('phone-pbr','手机','02-数码外设','02-数码外设/手机',15.5,'phone'),
 model('mouse-legacy-pbr','鼠标','02-数码外设','02-数码外设/鼠标/旧目录版本-待核对',12,'mouse'),
 model('cup-pbr','杯子','04-生活摆件','04-生活摆件/杯子',27,'cup'),
 model('book-pbr','假书','04-生活摆件','04-生活摆件/假书',26,'book'),
 model('ornament-pbr','小摆件','04-生活摆件','04-生活摆件/小摆件',18),
 model('figurine-pbr','手办','04-生活摆件','04-生活摆件/手办',20),
 model('iced-tea','冰红茶','04-生活摆件','02-数码外设/鼠标/压缩包版本',12),
 {id:'floor-lamp',name:'立灯',category:'照明',path:'/models/03-照明/立灯.glb',previousPath:'/models/03-照明/立灯/立灯.glb',options:{name:'立灯',targetSize:40,categoryId:'lamp',lightEffect:'floor-lamp'}},
 {id:'light-strip',name:'灯带',category:'照明',path:'/models/03-照明/灯带.glb',previousPath:'/models/03-照明/灯带/灯带.glb',options:{name:'灯带',targetSize:50,categoryId:'generic',lightEffect:'light-strip'}},
 {id:'mattress',name:'床垫',category:'家具',path:'/models/01-家具/床垫.glb',previousPath:'/models/01-家具/床垫/床垫.glb',placement:'upper-bed',options:{name:'床垫',targetSize:190,dimensions:[190,20,80],rotationDeg:[0,90,0],calibrated:false,categoryId:'generic'}},
 {id:'desk-fixed',name:'固定桌柜',category:'家具',path:'/models/01-家具/固定桌柜.glb',previousPath:'/models/01-家具/桌柜/固定资产-桌柜.glb',fixed:true,options:{name:'固定桌柜'}}
].map(asset=>({
 ...asset,
 previewPath:`./assets/model-previews/${asset.id}.webp`,
 sizeLabel:asset.fixed?'默认场景固定资产':asset.options.dimensions?`参考 ${asset.options.dimensions.join(' × ')} cm`:`参考最长边 ${asset.options.targetSize} cm`,
 sizeNote:asset.fixed?'默认场景已提供桌柜，不重复添加。':asset.id==='mattress'?'上铺单人床参考尺寸，非实测；默认放在床板上，可继续校准。':asset.options.dimensions?'采用默认显示器规格参考，非新实测；导入后可校准。':'参考预设，非实测；保持原始比例，导入后可校准尺寸。'
}));
