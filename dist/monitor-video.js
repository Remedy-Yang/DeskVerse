import * as THREE from 'three';

const defaultClip = {kind: 'video', src: './assets/monitor-loop.mp4', name: 'DeskVerse 演示片'};
const wallpaper = {kind: 'wallpaper', name: '默认壁纸'};
// 坐标基于仓库内置的 monitor-real.glb，位于模型原始局部坐标系。
const panel = {left: -.938, right: .931, bottom: .474, top: 1.553, depth: .162};
const panelWidth = panel.right - panel.left;
const panelHeight = panel.top - panel.bottom;

function createScreen(model) {
  // 给平面贴图腾出空间，同时保留原始网格供默认壁纸使用。
  const screenMeshes = [];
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
    screenMeshes.push({mesh, original: mesh.geometry, flattened: geometry});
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
  return {
    setTexture(texture, aspect) {
      const visible = Boolean(texture);
      if (screen.visible !== visible) {
        for (const {mesh, original, flattened} of screenMeshes) {
          mesh.geometry = visible ? flattened : original;
        }
      }
      picture.material.map = texture;
      picture.material.needsUpdate = true;
      if (visible) {
        const panelAspect = panelWidth / panelHeight;
        picture.scale.set(Math.min(1, aspect / panelAspect), Math.min(1, panelAspect / aspect), 1);
      }
      screen.visible = visible;
    },
  };
}

function waitForMedia(media, src, event, message) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(failed, 12000);
    function cleanup() {
      clearTimeout(timer);
      media.removeEventListener(event, ready);
      media.removeEventListener('error', failed);
    }
    function ready() {cleanup(); resolve();}
    function failed() {cleanup(); reject(new Error(message));}
    media.addEventListener(event, ready);
    media.addEventListener('error', failed);
    media.src = src;
  });
}

function releaseMedia(media) {
  if (!media) return;
  media.texture?.dispose();
  if (media.video) {
    media.video.pause();
    media.video.removeAttribute('src');
    media.video.load();
  }
  if (media.objectUrl) URL.revokeObjectURL(media.src);
}

async function prepareMedia(media) {
  if (media.kind === 'video') {
    const video = document.createElement('video');
    media.video = video;
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'auto';
    const message = '无法读取视频，请试用 H.264 编码的 MP4。';
    await waitForMedia(video, media.src, 'loadeddata', message);
    if (!video.videoWidth || !video.videoHeight) throw new Error(message);
    media.aspect = video.videoWidth / video.videoHeight;
    media.texture = new THREE.VideoTexture(video);
  } else {
    const image = new Image();
    await waitForMedia(image, media.src, 'load', '无法读取照片，请选择 JPG、PNG 或 WebP 图片。');
    media.aspect = image.naturalWidth / image.naturalHeight;
    media.texture = new THREE.Texture(image);
    media.texture.needsUpdate = true;
  }
  media.texture.colorSpace = THREE.SRGBColorSpace;
}

export function createMonitorVideo(model, root, onChange) {
  root.updateMatrixWorld(true);
  const screen = createScreen(model);
  let current = null;
  let loading = false;
  let error = '';
  let wantsPlayback = true;

  async function playIfVisible() {
    const video = current?.video;
    if (!video || !root.parent || !wantsPlayback) return;
    try {
      await video.play();
    } catch {
      if (current?.video === video && root.parent && wantsPlayback && video.paused) {
        error = '浏览器未能开始播放，请点击「播放」。';
        onChange();
      }
    }
  }

  function showMedia(next) {
    const previous = current;
    current = next;
    screen.setTexture(next.texture ?? null, next.aspect);
    releaseMedia(previous);
    if (next.video) {
      wantsPlayback = true;
      for (const event of ['playing', 'pause', 'timeupdate', 'volumechange']) {
        next.video.addEventListener(event, () => {
          if (current === next && root.parent) onChange();
        });
      }
      void playIfVisible();
    }
  }

  async function loadMedia(source) {
    if (loading) return;
    loading = true;
    error = '';
    onChange();
    const next = {...source};
    try {
      await prepareMedia(next);
      showMedia(next);
    } catch (failure) {
      releaseMedia(next);
      error = failure.message;
    } finally {
      loading = false;
      onChange();
    }
  }

  // 被撤销、删除或切换到另一方案时暂停音画，重新进入方案时恢复播放意图。
  function syncVisibility() {
    queueMicrotask(() => {
      if (!root.parent) current?.video?.pause();
      else if (current) void playIfVisible();
      else if (!error) void loadMedia(defaultClip);
    });
  }
  root.addEventListener('added', syncVisibility);
  root.addEventListener('removed', syncVisibility);

  return {
    get state() {
      const video = current?.video;
      return {
        kind: current?.kind, name: current?.name || defaultClip.name,
        time: video?.currentTime ?? 0, playing: !!video && !video.paused,
        muted: video?.muted ?? true, isDemo: current?.src === defaultClip.src,
        loading, error,
      };
    },
    toggle() {
      const video = current?.video;
      if (!video || loading) return;
      error = '';
      wantsPlayback = video.paused;
      if (wantsPlayback) void playIfVisible();
      else video.pause();
      onChange();
    },
    toggleSound() {
      const video = current?.video;
      if (!video || loading) return;
      error = '';
      // 原声由用于屏幕贴图的同一个 video 播放，音画共享进度和暂停状态。
      video.muted = !video.muted;
      if (wantsPlayback && video.paused) void playIfVisible();
      onChange();
    },
    choose(file, kind) {
      if (!file || loading) return;
      void loadMedia({kind, src: URL.createObjectURL(file), name: file.name, objectUrl: true});
    },
    showWallpaper() {
      if (loading || current === wallpaper) return;
      error = '';
      showMedia(wallpaper);
      onChange();
    },
    showDemo() {
      if (current?.src !== defaultClip.src) void loadMedia(defaultClip);
    },
  };
}

export function bindMonitorVideoPanel() {
  const $ = id => document.getElementById(id);
  const panel = $('monitor-video');
  const toggle = $('monitor-video-toggle');
  const sound = $('monitor-video-sound');
  const chooseVideo = $('monitor-video-choose');
  const choosePhoto = $('monitor-photo-choose');
  const wallpaperButton = $('monitor-wallpaper');
  const demo = $('monitor-demo-video');
  const videoFile = $('monitor-video-file');
  const photoFile = $('monitor-photo-file');
  const label = $('monitor-video-name');
  const time = $('monitor-video-time');
  const status = $('monitor-video-status');
  let selected;

  function bindPicker(button, file, kind) {
    let pickingFor;
    button.addEventListener('click', () => {pickingFor = selected; file.click();});
    file.addEventListener('change', () => {
      if (selected === pickingFor) selected?.choose(file.files[0], kind);
      file.value = '';
      pickingFor = null;
    });
  }
  bindPicker(chooseVideo, videoFile, 'video');
  bindPicker(choosePhoto, photoFile, 'photo');
  toggle.addEventListener('click', () => selected?.toggle());
  sound.addEventListener('click', () => selected?.toggleSound());
  wallpaperButton.addEventListener('click', () => selected?.showWallpaper());
  demo.addEventListener('click', () => selected?.showDemo());

  return {
    show(player) {
      selected = player;
      panel.hidden = !player;
      if (!player) return;
      const state = player.state;
      const hasVideo = state.kind === 'video';
      const seconds = Math.floor(state.time);
      const clock = `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
      if (label.textContent !== state.name) label.textContent = state.name;
      if (time.textContent !== clock) time.textContent = clock;
      time.hidden = !hasVideo;
      toggle.hidden = sound.hidden = !hasVideo;
      const toggleText = state.playing ? '暂停' : '播放';
      const soundText = state.muted ? '开启声音' : '静音';
      if (toggle.textContent !== toggleText) toggle.textContent = toggleText;
      if (sound.textContent !== soundText) sound.textContent = soundText;
      for (const control of [toggle, sound, chooseVideo, choosePhoto, wallpaperButton, demo]) {
        control.disabled = state.loading || (control === wallpaperButton && state.kind === 'wallpaper');
      }
      demo.hidden = state.isDemo;
      const message = state.error || (state.loading ? '正在载入屏幕内容…' : '');
      if (status.textContent !== message) status.textContent = message;
      status.hidden = !message;
    },
  };
}
