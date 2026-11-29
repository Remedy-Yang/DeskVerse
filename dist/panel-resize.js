const MAX_WIDTH = 480;

export function initPanelResize({ panel, handle, side, minWidth, defaultWidth, direction = 1 }) {
  const root = document.documentElement;
  const singlePanel = window.matchMedia('(max-width: 1100px)');
  const widthProperty = `--${side}-width`;
  const storageKey = `deskverse.${side}-width`;
  let preferredWidth = defaultWidth;
  let width = defaultWidth;
  let pointerId = null;
  let startX = 0;
  let startWidth = 0;

  try {
    const saved = Number(localStorage.getItem(storageKey));
    if (saved >= minWidth && saved <= MAX_WIDTH) preferredWidth = saved;
  } catch {
    // 禁用本地存储时仍可在本次会话调整。
  }

  function maximumWidth() {
    const viewportWidth = root.clientWidth;
    // 单栏浮层给画布留空间，左栏额外避让右上控件及其边距。
    const available = singlePanel.matches
      ? viewportWidth - (side === 'assets' ? 288 : 200)
      : (viewportWidth - 300) / 2;
    return Math.max(minWidth, Math.min(MAX_WIDTH, Math.floor(available)));
  }

  function applyWidth(value) {
    const maxWidth = maximumWidth();
    width = Math.round(Math.max(minWidth, Math.min(maxWidth, value)));
    root.style.setProperty(widthProperty, `${width}px`);
    handle.setAttribute('aria-valuemin', String(minWidth));
    handle.setAttribute('aria-valuemax', String(maxWidth));
    handle.setAttribute('aria-valuenow', String(width));
    handle.setAttribute('aria-valuetext', `${width} 像素`);
  }

  function rememberWidth() {
    preferredWidth = width;
    try {
      localStorage.setItem(storageKey, String(width));
    } catch {
      // 存储不可用不影响拖拽和键盘操作。
    }
  }

  function isAvailable() {
    return !handle.hidden && getComputedStyle(handle).display !== 'none';
  }

  function finishDrag() {
    if (pointerId === null) return;
    const capturedPointer = pointerId;
    pointerId = null;
    document.body.classList.remove('is-resizing-panel');
    handle.classList.remove('is-resizing');
    if (handle.hasPointerCapture(capturedPointer)) handle.releasePointerCapture(capturedPointer);
    rememberWidth();
  }

  function onPointerDown(event) {
    if (event.button !== 0 || !event.isPrimary || pointerId !== null || !isAvailable()) return;
    event.preventDefault();
    event.stopPropagation();
    pointerId = event.pointerId;
    startX = event.clientX;
    startWidth = panel.getBoundingClientRect().width;
    handle.setPointerCapture(pointerId);
    handle.focus({ preventScroll: true });
    document.body.classList.add('is-resizing-panel');
    handle.classList.add('is-resizing');
  }

  function onPointerMove(event) {
    if (event.pointerId !== pointerId) return;
    if (!isAvailable()) {
      finishDrag();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    applyWidth(startWidth + (event.clientX - startX) * direction);
  }

  function onPointerEnd(event) {
    if (event.pointerId !== pointerId) return;
    event.stopPropagation();
    finishDrag();
  }

  function onKeyDown(event) {
    if (event.target !== handle || !isAvailable() || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    let nextWidth;
    switch (event.key) {
      case 'ArrowLeft': nextWidth = width - 10 * direction; break;
      case 'ArrowRight': nextWidth = width + 10 * direction; break;
      case 'Home': nextWidth = minWidth; break;
      case 'End': nextWidth = maximumWidth(); break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
    applyWidth(nextWidth);
    rememberWidth();
  }

  function onResize() {
    finishDrag();
    applyWidth(preferredWidth);
  }

  handle.addEventListener('pointerdown', onPointerDown);
  handle.addEventListener('pointermove', onPointerMove);
  handle.addEventListener('pointerup', onPointerEnd);
  handle.addEventListener('pointercancel', onPointerEnd);
  handle.addEventListener('lostpointercapture', onPointerEnd);
  handle.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', onResize);
  window.addEventListener('blur', finishDrag);
  applyWidth(preferredWidth);
  handle.hidden = false;

  return function dispose() {
    finishDrag();
    handle.removeEventListener('pointerdown', onPointerDown);
    handle.removeEventListener('pointermove', onPointerMove);
    handle.removeEventListener('pointerup', onPointerEnd);
    handle.removeEventListener('pointercancel', onPointerEnd);
    handle.removeEventListener('lostpointercapture', onPointerEnd);
    handle.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('blur', finishDrag);
  };
}
