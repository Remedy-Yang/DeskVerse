import * as THREE from 'three';

const defaultClip = {src: './assets/monitor-loop.mp4', name: 'DeskVerse 演示片'};
// 坐标基于仓库内置的 monitor-real.glb，位于模型原始局部坐标系。
const panel = {left: -.938, right: .931, bottom: .474, top: 1.553, depth: .162};
const panelWidth = panel.right - panel.left;
const panelHeight = panel.top - panel.bottom;

function createScreen(model) {
  // Rodin 把原壁纸的标志扫成了凸起。仅调整屏幕内部的运行时网格。
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    const positions = mesh.geometry.getAttribute('position');
    const localToModel = new THREE.Matrix4().multiplyMatrices(model.matrixWorld.clone().invert(), mesh.matrixWorld);
    const modelToLocal = localToModel.clone().invert();
    const point = new THREE.Vector3();
    let geometry;
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(localToModel);
      if (point.x <= panel.left || point.x >= panel.right || point.y <= panel.bottom || point.y >= panel.top || point.z <= .157) continue;
      geometry ??= mesh.geometry.clone();
      point.z = .157;
      point.applyMatrix4(modelToLocal);
      geometry.getAttribute('position').setXYZ(i, point.x, point.y, point.z);
    }
    if (!geometry) return;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    mesh.geometry = geometry;
  });

  const screen = new THREE.Group();
  screen.name = 'deskverse-monitor-screen';
  screen.position.set((panel.left + panel.right) / 2, (panel.bottom + panel.top) / 2, panel.depth);
  const backing = new THREE.Mesh(new THREE.PlaneGeometry(panelWidth, panelHeight), new THREE.MeshBasicMaterial({color: 0x101413, toneMapped: false}));
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(panelWidth, panelHeight), new THREE.MeshBasicMaterial({toneMapped: false}));
  picture.position.z = .002;
  for (const mesh of [backing, picture]) {
    mesh.userData.noCollision = true;
    mesh.raycast = () => {};
  }
  screen.visible = false;
  screen.add(backing, picture);
  model.add(screen);
  return {screen, picture};
}

function waitForFrame(video, src) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(failed, 12000);
    function cleanup() {
      clearTimeout(timer);
      video.removeEventListener('loadeddata', ready);
      video.removeEventListener('error', failed);
    }
    function ready() {cleanup(); resolve();}
    function failed() {cleanup(); reject(new Error('无法读取视频，请试用 H.264 编码的 MP4。'));}
    video.addEventListener('loadeddata', ready);
    video.addEventListener('error', failed);
    video.src = src;
  });
}

function releaseClip(clip) {
  clip.texture?.dispose();
  clip.video.pause();
  clip.video.removeAttribute('src');
  clip.video.load();
  if (clip.objectUrl) URL.revokeObjectURL(clip.src);
}

export function createMonitorVideo(model, root, onChange) {
  root.updateMatrixWorld(true);
  const {screen, picture} = createScreen(model);
  let current = null;
  let loading = false;
  let error = '';
  let wantsPlayback = true;

  async function playIfVisible() {
    if (!current || !root.parent || !wantsPlayback) return;
    const {video} = current;
    try {
      await video.play();
    } catch {
      if (current?.video === video && root.parent && wantsPlayback) onChange();
    }
  }

  async function loadClip(source) {
    if (loading) return;
    loading = true;
    error = '';
    onChange();
    const video = document.createElement('video');
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'auto';
    const next = {...source, video};
    try {
      await waitForFrame(video, source.src);
      const aspect = video.videoWidth / video.videoHeight;
      if (!(aspect > 0)) throw new Error('请选择包含画面的视频文件。');
      next.texture = new THREE.VideoTexture(video);
      next.texture.colorSpace = THREE.SRGBColorSpace;
      if (current) releaseClip(current);
      current = next;
      picture.material.map = next.texture;
      picture.material.needsUpdate = true;
      const panelAspect = panelWidth / panelHeight;
      picture.scale.set(Math.min(1, aspect / panelAspect), Math.min(1, panelAspect / aspect), 1);
      screen.visible = true;
      wantsPlayback = true;
      for (const event of ['playing', 'pause', 'timeupdate', 'error']) {
        video.addEventListener(event, () => {if (current === next && root.parent) onChange();});
      }
      void playIfVisible();
    } catch (failure) {
      releaseClip(next);
      error = failure.message;
    } finally {
      loading = false;
      onChange();
    }
  }

  // 撤销、重做与方案切换会暂时移除场景节点，仍保留原播放器与进度。
  function syncVisibility() {
    queueMicrotask(() => {
      if (!root.parent) current?.video.pause();
      else if (current) void playIfVisible();
      else if (!error) void loadClip(defaultClip);
    });
  }
  root.addEventListener('added', syncVisibility);
  root.addEventListener('removed', syncVisibility);

  return {
    get state() {
      return {name: current?.name || defaultClip.name, time: current?.video.currentTime || 0, playing: Boolean(current && !current.video.paused), ready: Boolean(current), loading, error};
    },
    toggle() {
      if (!current || loading) return;
      wantsPlayback = current.video.paused;
      if (wantsPlayback) void playIfVisible();
      else current.video.pause();
      onChange();
    },
    choose(file) {
      if (!file || loading) return;
      void loadClip({src: URL.createObjectURL(file), name: file.name, objectUrl: true});
    },
  };
}

export function bindMonitorVideoPanel() {
  const $ = id => document.getElementById(id);
  const panel = $('monitor-video');
  const toggle = $('monitor-video-toggle');
  const choose = $('monitor-video-choose');
  const file = $('monitor-video-file');
  const label = $('monitor-video-name');
  const time = $('monitor-video-time');
  const status = $('monitor-video-status');
  let selected;
  let pickingFor;
  toggle.addEventListener('click', () => selected?.toggle());
  choose.addEventListener('click', () => {pickingFor = selected; file.click();});
  file.addEventListener('change', () => {
    if (selected === pickingFor) selected?.choose(file.files[0]);
    file.value = '';
    pickingFor = null;
  });
  return {
    show(player) {
      selected = player;
      panel.hidden = !player;
      if (!player) return;
      const state = player.state;
      const seconds = Math.floor(state.time);
      const clock = `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
      if (label.textContent !== state.name) label.textContent = state.name;
      if (time.textContent !== clock) time.textContent = clock;
      toggle.textContent = state.playing ? '暂停' : '播放';
      toggle.disabled = !state.ready || state.loading;
      choose.disabled = state.loading;
      const message = state.error || (state.loading ? '正在载入视频…' : '');
      if (status.textContent !== message) status.textContent = message;
      status.hidden = !message;
    },
  };
}
