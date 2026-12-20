// Playback controller for unit-circle angle changes and the play/replay controls.
window.GeoCalc = window.GeoCalc || {};
window.GeoCalc.animations = window.GeoCalc.animations || {};

(() => {
  'use strict';

  function createUnitCircleAnimation({ render, normalizeAngle, getSpeed, reducedMotion }) {
    let angle = 30;
    let targetAngle = 30;
    let timerId = 0;
    let running = false;

    function pause() {
      clearInterval(timerId);
      timerId = 0;
      running = false;
    }

    function setTarget(nextTarget, instant = false) {
      targetAngle = normalizeAngle(nextTarget, 'degree');

      if (instant || reducedMotion() || !Number.isFinite(angle)) {
        pause();
        angle = targetAngle;
        render(angle);
        return;
      }

      if (Math.abs(targetAngle - angle) < 1e-8) {
        render(angle);
        return;
      }

      pause();
      // Use the shortest signed angular difference so updates do not spin around the long arc.
      const delta = ((targetAngle - angle + 540) % 360) - 180;
      const startAngle = angle;
      let progress = 0;
      running = true;
      timerId = setInterval(() => {
        const requestedSpeed = Number(getSpeed());
        const speed = Number.isFinite(requestedSpeed) && requestedSpeed > 0 ? requestedSpeed : 1;
        progress = Math.min(1, progress + speed / 16);
        const easedProgress = progress * progress * (3 - 2 * progress);
        angle = normalizeAngle(startAngle + delta * easedProgress, 'degree');
        render(angle);

        if (progress >= 1) {
          pause();
          angle = targetAngle;
          render(angle);
        }
      }, 16);
    }

    function play(replay = false) {
      pause();
      if (replay) {
        angle = 0;
        render(angle);
      }

      if (reducedMotion()) {
        angle = targetAngle;
        render(angle);
        return;
      }

      // Linear playback retains the existing 45-frame transition used by the circle controls.
      const startAngle = angle;
      const delta = ((targetAngle - startAngle + 540) % 360) - 180;
      let progress = 0;
      running = true;
      timerId = setInterval(() => {
        const requestedSpeed = Number(getSpeed());
        const speed = Number.isFinite(requestedSpeed) && requestedSpeed > 0 ? requestedSpeed : 1;
        progress = Math.min(1, progress + speed / 45);
        angle = normalizeAngle(startAngle + delta * progress, 'degree');
        render(angle);

        if (progress >= 1) {
          pause();
          angle = targetAngle;
          render(angle);
        }
      }, 20);
    }

    return {
      get angle() { return angle; },
      get running() { return running; },
      setTarget,
      play,
      pause
    };
  }

  window.GeoCalc.animations.unitCircle = { createUnitCircleAnimation };
})();
