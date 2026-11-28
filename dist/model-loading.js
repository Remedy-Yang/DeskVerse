import {inspectGLB,MAX_FILE_SIZE} from './core.js';
import {releaseModelResources} from './model-resources.js';

export async function fetchModelBuffer(path, message, signal) {
  const response = await fetch(path, {signal});
  if (!response.ok) throw new Error(message);
  if (Number(response.headers.get('Content-Length')) > MAX_FILE_SIZE) throw new Error('单个模型不能超过 80 MB。');
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > MAX_FILE_SIZE) throw new Error('单个模型不能超过 80 MB。');
  return buffer;
}

export async function parseModelScene(loader, buffer) {
  if (buffer.byteLength > MAX_FILE_SIZE) throw new Error('单个模型不能超过 80 MB，请先简化网格或贴图。');
  inspectGLB(buffer);
  const {scene, scenes} = await loader.parseAsync(buffer, '');
  releaseModelResources(scenes.filter(other => other !== scene), [scene]);
  return scene;
}

// 仅复用普通物品的静态几何和贴图。每个实例有自己的节点和材质，以支持扶正、灯具和屏幕。
export function cloneModelScene(template) {
  const scene = template.clone(true), materials = new Map();
  function materialClone(material) {
    if (!materials.has(material)) materials.set(material, material.clone());
    return materials.get(material);
  }
  scene.traverse(object => {
    if (object.material) object.material = Array.isArray(object.material) ? object.material.map(materialClone) : materialClone(object.material);
  });
  return scene;
}

export function canCloneModelScene(scene) {
  let canClone = true;
  scene.traverse(object => {
    if (object.isSkinnedMesh || object.isInstancedMesh) canClone = false;
  });
  return canClone;
}
