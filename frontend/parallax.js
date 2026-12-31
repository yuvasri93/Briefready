/* ==========================================================================
   BRIEFREADY — Lightweight CSS 3D Mouse Parallax
   Pure Vanilla JS · No WebGL · Touch & Reduced-Motion Aware
   ========================================================================== */

(function () {
  'use strict';

  const MAX_ROTATE_DEG = 6.5;   // Capped within 5–8 degrees
  const MAX_SHIFT_PX = 18;      // Lateral parallax for foreground sheet
  const LERP_FACTOR = 0.085;    // Smooth ease-out damping
  const RESET_EPSILON = 0.015;  // Stop RAF loop once settled

  const stage = document.querySelector('[data-parallax-stage]');
  if (!stage) return;

  const stack = stage.querySelector('[data-parallax-stack]');
  if (!stack) return;

  const layers = Array.from(stack.querySelectorAll('[data-depth]')).map((el) => ({
    el,
    depth: parseFloat(el.getAttribute('data-depth')) || 0,
    baseZ: parseFloat(el.getAttribute('data-z')) || 0,
    baseR: el.getAttribute('data-r') || '0deg'
  }));

  const coarseQuery = window.matchMedia('(pointer: coarse)');
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  let enabled = false;
  let rafId = null;

  // Target & current normalized pointer values in [-1, 1]
  let targetX = 0;
  let targetY = 0;
  let currentX = 0;
  let currentY = 0;

  // Slight resting angle so the paper stack reads with tactile depth on load
  const REST_RX = 2.8;
  const REST_RY = -3.8;

  function canRunParallax() {
    return !coarseQuery.matches && !reducedMotionQuery.matches;
  }

  function applyTransforms(nx, ny) {
    // Rotate stage subtly around its center
    const rx = (REST_RX + (-ny * MAX_ROTATE_DEG)).toFixed(3);
    const ry = (REST_RY + (nx * MAX_ROTATE_DEG)).toFixed(3);
    stack.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;

    // Apply proportional lateral shift & preserve each sheet's distinct translateZ depth
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      const tx = (nx * MAX_SHIFT_PX * layer.depth).toFixed(2);
      const ty = (ny * MAX_SHIFT_PX * 0.72 * layer.depth).toFixed(2);
      layer.el.style.transform =
        `translate3d(${tx}px, ${ty}px, ${layer.baseZ}px) rotate(${layer.baseR})`;
    }
  }

  function resetToFlatOrRest() {
    targetX = 0;
    targetY = 0;
    currentX = 0;
    currentY = 0;

    if (reducedMotionQuery.matches || coarseQuery.matches) {
      stack.style.transform = '';
      for (let i = 0; i < layers.length; i++) {
        const layer = layers[i];
        layer.el.style.transform = '';
      }
      return;
    }

    applyTransforms(0, 0);
  }

  function tick() {
    currentX += (targetX - currentX) * LERP_FACTOR;
    currentY += (targetY - currentY) * LERP_FACTOR;

    applyTransforms(currentX, currentY);

    const dx = Math.abs(targetX - currentX);
    const dy = Math.abs(targetY - currentY);

    if (dx > RESET_EPSILON || dy > RESET_EPSILON) {
      rafId = window.requestAnimationFrame(tick);
    } else {
      currentX = targetX;
      currentY = targetY;
      applyTransforms(currentX, currentY);
      rafId = null;
    }
  }

  function scheduleTick() {
    if (rafId === null && enabled) {
      rafId = window.requestAnimationFrame(tick);
    }
  }

  function onPointerMove(event) {
    if (!enabled) return;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const normX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const normY = ((event.clientY - rect.top) / rect.height) * 2 - 1;

    // Clamp to [-1, 1]
    targetX = Math.max(-1, Math.min(1, normX));
    targetY = Math.max(-1, Math.min(1, normY));
    scheduleTick();
  }

  function onPointerLeave() {
    if (!enabled) return;
    targetX = 0;
    targetY = 0;
    scheduleTick();
  }

  function syncState() {
    const shouldEnable = canRunParallax();

    if (shouldEnable && !enabled) {
      enabled = true;
      stage.addEventListener('pointermove', onPointerMove, { passive: true });
      stage.addEventListener('pointerleave', onPointerLeave, { passive: true });
      applyTransforms(0, 0);
    } else if (!shouldEnable && enabled) {
      enabled = false;
      stage.removeEventListener('pointermove', onPointerMove);
      stage.removeEventListener('pointerleave', onPointerLeave);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      resetToFlatOrRest();
    } else if (!shouldEnable) {
      resetToFlatOrRest();
    }
  }

  // Subscribe to media query changes (modern + legacy fallback)
  function listenMedia(mq, handler) {
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handler);
    } else if (typeof mq.addListener === 'function') {
      mq.addListener(handler);
    }
  }

  listenMedia(coarseQuery, syncState);
  listenMedia(reducedMotionQuery, syncState);

  syncState();
})();
