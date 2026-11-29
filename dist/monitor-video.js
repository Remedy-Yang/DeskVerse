import * as THREE from 'three';

const defaultClip = {kind: 'video', src: './assets/monitor-loop.mp4', name: 'DeskVerse 演示片'};
const wallpaper = {kind: 'wallpaper', name: '默认壁纸'};
// 坐标基于仓库内置的 monitor-real.glb，位于模型原始局部坐标系。
const panel = {left: -.938, right: .931, bottom: .474, top: 1.553, depth: .162};
const panelWidth = panel.right - panel.left;
const panelHeight = panel.top - panel.bottom;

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

function screenGeometry(source, left, right, bottom, top) {
  const position = source.getAttribute('position'), index = source.getIndex();
  const outside = new Uint8Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i);
    outside[i] = (x < left ? 1 : x > right ? 2 : 0) | (y < bottom ? 4 : y > top ? 8 : 0);
  }
  const triangles = [], count = index?.count ?? position.count;
  for (let i = 0; i < count; i += 3) {
    const a = index ? index.getX(i) : i;
    const b = index ? index.getX(i + 1) : i + 1;
    const c = index ? index.getX(i + 2) : i + 2;
    // 保留跨过屏幕边界的三角形，让着色器精确裁剪。
    if (!(outside[a] & outside[b] & outside[c])) triangles.push(a, b, c);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setIndex(triangles);
  return geometry;
}

function createProjectedScreen(model, {left, right, bottom, top, bottomDepth, topDepth, facing = 1, curve = 0, frontDepthRange = 0}) {
  // 扫描模型的外壳、屏幕和原壁纸共用一个网格，只在屏幕正面投影媒体。
  const source = model.getObjectByProperty('isMesh', true);
  const width = right - left, height = top - bottom;
  const aspect = width / Math.hypot(height, topDepth - bottomDepth);
  const screenRect = {value: new THREE.Vector4(left, bottom, width, height)};
  const screenDepth = {value: new THREE.Vector4(bottomDepth, topDepth, facing, curve)};
  const depthRange = {value: frontDepthRange};
  const screenNormal = {value: new THREE.Vector3(0, (bottomDepth - topDepth) / height, facing)};
  const mediaSize = {value: new THREE.Vector2()};
  const material = new THREE.MeshBasicMaterial({toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1});
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {screenRect, screenDepth, depthRange, screenNormal, mediaSize});
    const screenVaryings = 'varying vec3 screenPosition;\nvarying vec3 screenViewPosition;\nvarying vec3 screenViewNormal;\n';
    shader.vertexShader = `uniform vec3 screenNormal;\n${screenVaryings}${shader.vertexShader}`
      .replace('#include <project_vertex>', '#include <project_vertex>\nscreenPosition = position;\nscreenViewPosition = mvPosition.xyz;\nscreenViewNormal = normalMatrix * screenNormal;');
    shader.fragmentShader = `
      ${screenVaryings}
      uniform vec4 screenRect;
      uniform vec4 screenDepth;
      uniform float depthRange;
      uniform vec2 mediaSize;
      ${shader.fragmentShader}`.replace('#include <map_fragment>', `
      vec2 screenUV = (screenPosition.xy - screenRect.xy) / screenRect.zw;
      float centeredX = 2.0 * screenUV.x - 1.0;
      float minDepth = mix(screenDepth.x, screenDepth.y, screenUV.y) + screenDepth.w * centeredX * centeredX;
      // 只投影面向屏幕正面的三角形，避免在背壳与侧边显示媒体。
      float faceZ = normalize(cross(dFdx(screenPosition), dFdy(screenPosition))).z;
      if (screenDepth.z < 0.0) screenUV.x = 1.0 - screenUV.x;
      vec2 mediaUV = (screenUV - 0.5) / mediaSize + 0.5;
      // 在裁剪和留黑边之前计算梯度，保证缩小时正确采样图片 mipmap。
      vec2 mediaDx = dFdx(mediaUV), mediaDy = dFdy(mediaUV);
      // 依据屏幕倾角排除背面，而非以机身坐标轴判断；倾斜屏仍可从俯视角观看。
      vec3 viewToCamera = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(-screenViewPosition);
      if (dot(normalize(screenViewNormal), viewToCamera) < -0.4) discard;
      float depthGap = screenPosition.z * screenDepth.z - minDepth;
      // 扫描有褶皱时保留屏幕深度区间内的三角形，并避开更靠前的机身。
      if (depthRange > 0.0 ? depthGap > depthRange : faceZ * screenDepth.z <= 0.0) discard;
      if (any(lessThan(screenUV, vec2(0.0))) || any(greaterThan(screenUV, vec2(1.0))) || depthGap < 0.0) discard;
      if (any(lessThan(mediaUV, vec2(0.0))) || any(greaterThan(mediaUV, vec2(1.0)))) {
        diffuseColor.rgb = vec3(0.006, 0.007, 0.006);
      } else {
        ${THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'textureGrad( map, mediaUV, mediaDx, mediaDy )')}
      }
    `);
  };
  const geometry = screenGeometry(source.geometry, left, right, bottom, top);
  const screen = new THREE.Mesh(geometry, material);
  screen.name = 'deskverse-monitor-screen';
  screen.userData.renderOnly = true;
  screen.userData.noCollision = true;
  screen.raycast = () => {};
  screen.renderOrder = 1;
  screen.visible = false;
  source.add(screen);
  return {
    setTexture(texture, mediaAspect) {
      if (texture) mediaSize.value.set(Math.min(1, mediaAspect / aspect), Math.min(1, aspect / mediaAspect));
      if (material.map?.isVideoTexture !== texture?.isVideoTexture || Boolean(material.map) !== Boolean(texture)) material.needsUpdate = true;
      material.map = texture;
      screen.visible = Boolean(texture);
      return false;
    },
    dispose() {
      screen.removeFromParent();
      // 只释放媒体层自己的索引，原模型拥有共享的顶点缓冲。
      geometry.deleteAttribute('position');
      geometry.dispose();
      material.dispose();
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
  if (media.texture) {
    media.texture.dispose();
    // 材质的缓存 uniform 可能还引用已释放的纹理，解除它对图片或视频元素的引用。
    media.texture.image = null;
  }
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
  let pendingSeek = null;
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
    if (!active || !wantsPlayback || pendingSeek?.restoring || !video?.paused || video.error) return;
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
    pendingSeek?.controller.abort();
    pendingSeek = null;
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
    if (playback?.time > 0) seek(playback.time, true);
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
      if (source.file) {
        next.src = URL.createObjectURL(source.file);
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

  async function prepareDemoSeek(previous, request) {
    const {signal} = request.controller;
    const next = {...previous.source, source: previous.source};
    const timeout = setTimeout(() => request.controller.abort(), 30000);
    try {
      // 无 Range 的服务也能渐进播放。只有需要跳到不可达位置时才下载完整文件。
      const response = await fetch(next.src, {signal});
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      if (signal.aborted) return;
      next.src = URL.createObjectURL(blob);
      next.objectUrl = true;
      await prepareMedia(next, signal);
      if (signal.aborted) return;
      const playback = {time: request.time, muted: previous.video.muted, wantsPlayback};
      pendingSeek = null;
      show(next, playback);
    } catch {
      if (pendingSeek === request) {
        if (request.restoring) wantsPlayback = false;
        error = '无法跳转演示视频，请重试。';
      }
    } finally {
      clearTimeout(timeout);
      if (current !== next) releaseMedia(next);
      if (pendingSeek === request) pendingSeek = null;
      notify();
    }
  }

  function seek(time, restoring = false) {
    const video = current?.video;
    if (!video || video.error || !Number.isFinite(time) || !Number.isFinite(video.duration) || video.duration <= 0) return;
    time = Math.min(time, video.duration);
    if (current.source === defaultClip && !current.objectUrl && time > 0) {
      const ranges = video.seekable;
      let canSeek = false;
      for (let i = 0; i < ranges.length; i++) {
        if (time >= ranges.start(i) && time <= ranges.end(i)) {canSeek = true; break;}
      }
      if (!canSeek) {
        if (pendingSeek) {
          pendingSeek.time = time;
          notify();
          return;
        }
        error = '';
        pendingSeek = {time, restoring, controller: new AbortController()};
        void prepareDemoSeek(current, pendingSeek);
        notify();
        return;
      }
    }
    const resume = pendingSeek?.restoring;
    const hadPendingSeek = !!pendingSeek;
    pendingSeek?.controller.abort();
    pendingSeek = null;
    if (hadPendingSeek) error = '';
    if (video.currentTime !== time) video.currentTime = time;
    if (resume) void play();
    notify();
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
      return {source: current.source ?? wallpaper, time: pendingSeek?.time ?? current.video?.currentTime ?? 0,
        muted: current.video?.muted ?? true, wantsPlayback};
    },
    dispose() {
      active = false;
      watchVideoFrames();
      pending?.abort();
      pendingSeek?.controller.abort();
      pendingSeek = null;
      const previous = current;
      current = null;
      releaseMedia(previous);
    },
    get state() {
      const video = current?.video;
      return {
        kind: current?.kind, name: current?.name || defaultClip.name,
        time: video?.currentTime ?? 0, playing: !!video && !video.error && !video.paused,
        seekTarget: pendingSeek?.time,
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
    seek,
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

export function createMonitorVideo(model, root, getWorkspace, onChange, onFrame, onShadowChange, screenProfile) {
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
          screen = screenProfile ? createProjectedScreen(model, screenProfile) : createScreen(model);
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

function formatClock(time, tenths = false) {
  const seconds = Math.floor(time);
  const minutes = Math.floor(seconds / 60);
  const pad = value => String(value).padStart(2, '0');
  const fraction = tenths ? `.${Math.floor(time * 10) % 10}` : '';
  return `${minutes >= 60 ? `${Math.floor(minutes / 60)}:` : ''}${pad(minutes % 60)}:${pad(seconds % 60)}${fraction}`;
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
  const seekFromProgress = () => selected?.seek(progress.valueAsNumber);
  progress.addEventListener('input', seekFromProgress);
  progress.addEventListener('change', seekFromProgress);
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
        const step = Number(progress.step);
        const max = canSeek ? Math.ceil(state.duration / step) * step : 0;
        if (Number(progress.max) !== max) progress.max = max;
        progress.disabled = !canSeek;
        // 不让播放时钟挪动正在拖动的滑块。
        const dragging = canSeek && progress.matches(':active');
        if (!dragging) progress.valueAsNumber = canSeek ? state.seekTarget ?? state.time : 0;
        const target = canSeek ? Math.min(progress.valueAsNumber, state.duration) : 0;
        const clock = formatClock(state.time);
        const total = state.duration > 0 ? formatClock(state.duration) : '--:--';
        if (time.textContent !== clock) time.textContent = clock;
        if (duration.textContent !== total) duration.textContent = total;
        const valueText = `${formatClock(target, true)} / ${total}`;
        if (progress.getAttribute('aria-valuetext') !== valueText) progress.setAttribute('aria-valuetext', valueText);
        progress.style.setProperty('--video-progress', `${canSeek ? target / state.duration * 100 : 0}%`);
        syncPlayerButton(toggle, state.playing, state.playing ? '暂停' : '播放');
        syncPlayerButton(sound, !state.muted, state.muted ? '开启声音' : '静音');
      }
      toggle.disabled = sound.disabled = state.failed;
      chooseVideo.disabled = choosePhoto.disabled = demo.disabled = state.loading;
      wallpaperButton.disabled = state.loading || state.kind === 'wallpaper';
      demo.hidden = state.isDemo && !state.failed;
      const message = state.error || (state.loading ? '正在载入屏幕内容…' : state.seekTarget !== undefined ? '正在定位视频…' : '');
      if (status.textContent !== message) status.textContent = message;
      status.hidden = !message;
    },
  };
}
