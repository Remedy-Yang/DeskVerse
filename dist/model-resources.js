// 收集可独立释放的 Three.js 资源。桌柜和椅子、同源模型实例都可能共享底层对象。
function collect(roots, originalMaterial) {
  const geometries = new Set(), materials = new Set(), textures = new Set(), images = new Set(), skeletons = new Set(), instances = new Set();
  for (const root of roots) root.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.skeleton) skeletons.add(object.skeleton);
    if (object.isInstancedMesh) instances.add(object);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material) materials.add(material);
    }
    const original = originalMaterial?.(object);
    if (Array.isArray(original)) for (const material of original) materials.add(material);
    else if (original) materials.add(original);
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    for (const uniform of Object.values(material.uniforms || {})) if (uniform.value?.isTexture) textures.add(uniform.value);
  }
  for (const texture of textures) {
    const data = texture.source?.data;
    for (const image of Array.isArray(data) ? data : [data]) {
      if (typeof image?.close === 'function') images.add(image);
    }
  }
  return {geometries, materials, textures, images, skeletons, instances};
}

export function releaseModelResources(removed, retained = [], originalMaterial) {
  if (!removed.length) return;
  const candidates = collect(removed), live = collect(retained, originalMaterial);
  for (const name of ['instances', 'geometries', 'materials', 'textures', 'skeletons']) {
    for (const resource of candidates[name]) if (!live[name].has(resource)) resource.dispose();
  }
  for (const image of candidates.images) if (!live.images.has(image)) image.close();
}
