import * as THREE from 'three';

const defaultClip = {kind: 'video', src: './assets/monitor-loop.mp4', name: 'DeskVerse 演示片'};
const wallpaper = {kind: 'wallpaper', name: '默认壁纸'};
// 坐标基于仓库内置的 monitor-real.glb，位于模型原始局部坐标系。
const panel = {left: -.938, right: .931, bottom: .474, top: 1.553, depth: .162};
const panelWidth = panel.right - panel.left;
const panelHeight = panel.top - panel.bottom;

let demoBlob;
function loadDemoBlob() {
  // 本机静态服务不支持 Range；同一份演示片数据供各方案独立跳转。
  return demoBlob ??= fetch(defaultClip.src, {signal: AbortSignal.timeout(12000)}).then(response => {
    if (!response.ok) throw new Error();
    return response.blob();
  }).catch(() => {
    demoBlob = null;
    throw new Error('无法读取演示视频，请重试。');
  });
}

function createScreen(model) {
  // 原始网格用于拾取和物理测量，只有渲染副本会为贴图压平。
  const screenMeshes = [];
  const worldToModel = model.matrixWorld.clone().invert();
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    const positions = mesh.geometry.getAttribute('position');
    const localToModel = new THREE.Matrix4().multiplyMatrices(worldToModel, mesh.matrixWorld);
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
    const visual = mesh.clone(false);
    visual.geometry = geometry;
    visual.userData.renderOnly = true;
    visual.userData.noCollision = true;
    visual.raycast = () => {};
    screenMeshes.push({mesh, visual, originalVisible: mesh.visible});
  });
  for (const {mesh, visual} of screenMeshes) {
    visual.visible = false;
    mesh.parent.add(visual);
  }

  const screen = new THREE.Group();
  screen.name = 'deskverse-monitor-screen';
  screen.position.set((panel.left + panel.right) / 2, (panel.bottom + panel.top) / 2, panel.depth);
  const backing = new THREE.Mesh(new THREE.PlaneGeometry(panelWidth, panelHeight), new THREE.MeshBasicMaterial({color: 0x101413, toneMapped: false}));
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(panelWidth, panelHeight), new THREE.MeshBasicMaterial({toneMapped: false}));
  picture.position.z = .002;
  for (const mesh of [backing, picture]) {
    mesh.userData.noCollision = true;
    mesh.userData.renderOnly = true;
    mesh.raycast = () => {};
  }
  screen.visible = false;
  screen.add(backing, picture);
  model.add(screen);
  return {
    setTexture(texture, aspect) {
      const visible = Boolean(texture), changed = screen.visible !== visible;
      if (changed) {
        for (const {mesh, visual, originalVisible} of screenMeshes) {
          mesh.visible = !visible && originalVisible;
          visual.visible = visible && originalVisible;
        }
      }
      picture.material.map = texture;
      picture.material.needsUpdate = true;
      if (visible) {
        const panelAspect = panelWidth / panelHeight;
        picture.scale.set(Math.min(1, aspect / panelAspect), Math.min(1, panelAspect / aspect), 1);
      }
      screen.visible = visible;
      return changed && screenMeshes.length > 0;
    },
    dispose() {
      for (const {mesh, visual, originalVisible} of screenMeshes) {
        mesh.visible = originalVisible;
        visual.removeFromParent();
        visual.geometry.dispose();
      }
      screen.removeFromParent();
      for (const mesh of [backing, picture]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}

function waitForMedia(media, src, event, message, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(failed, 12000);
    function cleanup() {
      clearTimeout(timer);
      media.removeEventListener(event, ready);
      media.removeEventListener('error', failed);
      signal.removeEventListener('abort', failed);
    }
    function ready() {cleanup(); resolve();}
    function failed() {cleanup(); reject(new Error(message));}
    media.addEventListener(event, ready);
    media.addEventListener('error', failed);
    signal.addEventListener('abort', failed);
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

async function prepareMedia(media, signal) {
  if (media.kind === 'video') {
    const video = document.createElement('video');
    media.video = video;
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'auto';
    const message = '无法读取视频，请试用 H.264 编码的 MP4。';
    await waitForMedia(video, media.src, 'loadeddata', message, signal);
    if (!video.videoWidth || !video.videoHeight) throw new Error(message);
    media.aspect = video.videoWidth / video.videoHeight;
    media.texture = new THREE.VideoTexture(video);
  } else {
    const image = new Image();
    await waitForMedia(image, media.src, 'load', '无法读取照片，请选择 JPG、PNG 或 WebP 图片。', signal);
    media.aspect = image.naturalWidth / image.naturalHeight;
    media.texture = new THREE.Texture(image);
    media.texture.needsUpdate = true;
  }
  media.texture.colorSpace = THREE.SRGBColorSpace;
}

function createPlayer(updateScreen, onChange, onFrame, initial) {
  let current = null;
  let pending = null;
  let active = false;
  let error = '';
  let wantsPlayback = true;
  let seed = initial;
  const notify = () => {if (active) onChange();};
  let stopVideoFrames = null;

  function watchVideoFrames() {
    stopVideoFrames?.();
    stopVideoFrames = null;
    const video = current?.video;
    if (!active || !video) return;
    let frame;
    if (typeof video.requestVideoFrameCallback === 'function') {
      const next = () => {onFrame(); frame = video.requestVideoFrameCallback(next);};
      frame = video.requestVideoFrameCallback(next);
      stopVideoFrames = () => video.cancelVideoFrameCallback(frame);
    } else if (!video.paused && !video.ended && !video.error) {
      // 不支持视频帧回调时，仅在视频播放期间逐帧更新纹理。
      const next = () => {onFrame(); frame = requestAnimationFrame(next);};
      frame = requestAnimationFrame(next);
      stopVideoFrames = () => cancelAnimationFrame(frame);
    }
  }

  async function play() {
    const video = current?.video;
    if (!active || !wantsPlayback || !video?.paused || video.error) return;
    try {
      await video.play();
    } catch {
      if (current?.video === video && active && wantsPlayback && video.paused && !video.error) {
        error = '浏览器未能开始播放，请点击「播放」。';
        notify();
      }
    }
  }

  function show(next, playback) {
    const previous = current;
    current = next;
    error = '';
    if (active) updateScreen(next);
    watchVideoFrames();
    releaseMedia(previous);
    const video = next.video;
    if (!video) return;
    wantsPlayback = playback?.wantsPlayback ?? true;
    if (playback) {
      video.currentTime = playback.time;
      video.muted = playback.muted;
    }
    next.workspacePauses = 0;
    for (const event of ['playing', 'pause', 'timeupdate', 'volumechange', 'error', 'seeked', 'ended', 'durationchange']) {
      video.addEventListener(event, () => {
        if (current !== next) return;
        if (event === 'playing' && active && !video.paused) {
          wantsPlayback = true;
          if (!pending) error = '';
        } else if (event === 'pause') {
          if (next.workspacePauses) next.workspacePauses--;
          else if (video.paused) wantsPlayback = false;
        } else if (event === 'error') {
          wantsPlayback = false;
          error = '视频播放失败，请重新选择视频或切换屏幕内容。';
        }
        if (active && event !== 'timeupdate' && event !== 'volumechange' && event !== 'durationchange') {
          if (typeof video.requestVideoFrameCallback !== 'function') watchVideoFrames();
          onFrame();
        }
        notify();
      });
    }
    void play();
  }

  async function load(source, playback) {
    if (pending) return;
    if (source.kind === 'wallpaper') {
      seed = null;
      show(wallpaper);
      return;
    }
    const controller = pending = new AbortController();
    error = '';
    notify();
    const next = {...source, source};
    try {
      const blob = source === defaultClip ? await loadDemoBlob() : source.file;
      if (controller.signal.aborted) return;
      if (blob) {
        next.src = URL.createObjectURL(blob);
        next.objectUrl = true;
      }
      await prepareMedia(next, controller.signal);
      if (controller.signal.aborted) releaseMedia(next);
      else show(next, playback);
    } catch (failure) {
      releaseMedia(next);
      if (!controller.signal.aborted) error = failure.message;
    } finally {
      if (seed === playback) seed = null;
      pending = null;
      notify();
    }
  }

  return {
    setActive(value) {
      active = value;
      watchVideoFrames();
      if (!active) {
        if (current?.video && !current.video.paused) {
          current.workspacePauses++;
          current.video.pause();
        }
        return;
      }
      updateScreen(current);
      if (!current && !error && !pending) {
        void load(seed?.source ?? defaultClip, seed);
      } else {
        void play();
      }
      notify();
    },
    copyState() {
      if (!current) return seed;
      return {source: current.source ?? wallpaper, time: current.video?.currentTime ?? 0,
        muted: current.video?.muted ?? true, wantsPlayback};
    },
    dispose() {
      active = false;
      watchVideoFrames();
      pending?.abort();
      const previous = current;
      current = null;
      releaseMedia(previous);
    },
    get state() {
      const video = current?.video;
      return {
        kind: current?.kind, name: current?.name || defaultClip.name,
        time: video?.currentTime ?? 0, playing: !!video && !video.error && !video.paused,
        duration: Number.isFinite(video?.duration) ? video.duration : 0,
        muted: video?.muted ?? true, isDemo: current?.source === defaultClip,
        failed: !!video?.error, loading: !!pending, error,
      };
    },
    toggle() {
      const video = current?.video;
      if (!video || video.error) return;
      error = '';
      wantsPlayback = video.paused;
      if (wantsPlayback) void play();
      else video.pause();
      notify();
    },
    seek(time) {
      const video = current?.video;
      if (!active || !video || video.error || !Number.isFinite(video.duration) || video.duration <= 0) return;
      video.currentTime = Math.min(time, video.duration);
      notify();
    },
    toggleSound() {
      const video = current?.video;
      if (!video || video.error) return;
      error = '';
      // 原声和屏幕贴图使用同一个播放器，共享进度和暂停状态。
      video.muted = !video.muted;
      void play();
      notify();
    },
    choose(file, kind) {
      if (file) void load({kind, file, name: file.name});
    },
    showWallpaper() {
      if (pending || current === wallpaper) return;
      error = '';
      show(wallpaper);
      notify();
    },
    showDemo() {
      if (current?.source !== defaultClip || current.video.error) void load(defaultClip);
    },
  };
}

export function createMonitorVideo(model, root, getWorkspace, onChange, onFrame, onShadowChange) {
  let screen;
  let active = null;
  let scheduled = false;
  const players = new Map();
  const create = initial => createPlayer(media => {
    const changedCasters = screen.setTexture(media?.texture ?? null, media?.aspect);
    if (changedCasters) onShadowChange();
    else onFrame();
  }, onChange, onFrame, initial);

  // 撤销会在同一轮内重新挂接对象，只在实际离开当前方案时暂停。
  function syncVisibility() {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      const workspace = root.parent ? getWorkspace() : null;
      if (workspace === active) return;
      players.get(active)?.setActive(false);
      active = workspace;
      if (active) {
        if (!screen) {
          root.updateMatrixWorld(true);
          screen = createScreen(model);
        }
        if (!players.has(active)) players.set(active, create());
        players.get(active).setActive(true);
      }
    });
  }
  root.addEventListener('added', syncVisibility);
  root.addEventListener('removed', syncVisibility);

  return {
    get player() {return root.parent && players.get(getWorkspace());},
    has(workspace) {return players.has(workspace);},
    copy(from, to) {players.set(to, create(players.get(from)?.copyState()));},
    forget(workspace) {
      players.get(workspace)?.dispose();
      players.delete(workspace);
      if (active === workspace) active = null;
      if (players.size) return false;
      screen?.dispose();
      screen = undefined;
      return true;
    },
  };
}

function formatClock(time) {
  const seconds = Math.floor(time);
  const minutes = Math.floor(seconds / 60);
  const pad = value => String(value).padStart(2, '0');
  return `${minutes >= 60 ? `${Math.floor(minutes / 60)}:` : ''}${pad(minutes % 60)}:${pad(seconds % 60)}`;
}

function syncPlayerButton(button, alternate, label) {
  if (button.title === label) return;
  button.title = label;
  button.setAttribute('aria-label', label);
  button.firstElementChild.hidden = alternate;
  button.lastElementChild.hidden = !alternate;
}

export function bindMonitorVideoPanel() {
  const $ = id => document.getElementById(id);
  const panel = $('monitor-video');
  const controls = $('monitor-video-player');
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
  const duration = $('monitor-video-duration');
  const progress = $('monitor-video-progress');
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
  progress.addEventListener('input', () => selected?.seek(progress.valueAsNumber));
  wallpaperButton.addEventListener('click', () => selected?.showWallpaper());
  demo.addEventListener('click', () => selected?.showDemo());

  return {
    show(player) {
      selected = player;
      panel.hidden = !player;
      if (!player) return;
      const state = player.state;
      const hasVideo = state.kind === 'video';
      if (label.textContent !== state.name) label.textContent = state.name;
      controls.hidden = !hasVideo;
      if (hasVideo) {
        const canSeek = state.duration > 0 && !state.failed;
        const max = canSeek ? Math.ceil(state.duration * 10) / 10 : 0;
        if (Number(progress.max) !== max) progress.max = max;
        progress.disabled = !canSeek;
        // 不让播放时钟挪动正在拖动的滑块。
        const dragging = canSeek && progress.matches(':active');
        if (!dragging) progress.valueAsNumber = canSeek ? state.time : 0;
        const current = dragging ? Math.min(progress.valueAsNumber, state.duration) : state.time;
        const clock = formatClock(current);
        const total = state.duration > 0 ? formatClock(state.duration) : '--:--';
        if (time.textContent !== clock) time.textContent = clock;
        if (duration.textContent !== total) duration.textContent = total;
        const valueText = total === '--:--' ? clock : `${clock} / ${total}`;
        if (progress.getAttribute('aria-valuetext') !== valueText) progress.setAttribute('aria-valuetext', valueText);
        progress.style.setProperty('--video-progress', `${canSeek ? current / state.duration * 100 : 0}%`);
        syncPlayerButton(toggle, state.playing, state.playing ? '暂停' : '播放');
        syncPlayerButton(sound, !state.muted, state.muted ? '开启声音' : '静音');
      }
      toggle.disabled = sound.disabled = state.failed;
      chooseVideo.disabled = choosePhoto.disabled = demo.disabled = state.loading;
      wallpaperButton.disabled = state.loading || state.kind === 'wallpaper';
      demo.hidden = state.isDemo && !state.failed;
      const message = state.error || (state.loading ? '正在载入屏幕内容…' : '');
      if (status.textContent !== message) status.textContent = message;
      status.hidden = !message;
    },
  };
}
