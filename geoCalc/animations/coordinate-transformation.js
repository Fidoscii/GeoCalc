// Playback and intermediate geometry for the three-stage Helmert animation.
window.GeoCalc = window.GeoCalc || {};
window.GeoCalc.animations = window.GeoCalc.animations || {};

(() => {
  'use strict';

  function currentPointAtStage(point, parameters, stage) {
    const offsetX = point.x - parameters.sourceCenter.x;
    const offsetY = point.y - parameters.sourceCenter.y;

    if (stage < 1) {
      const partialScale = 1 + (parameters.scale - 1) * stage;
      return {
        x: parameters.sourceCenter.x + offsetX * partialScale,
        y: parameters.sourceCenter.y + offsetY * partialScale
      };
    }

    // During rotation, apply the fitted scale and a fraction of θ about the source centroid.
    const partialRotation = parameters.rotation * Math.min(1, stage - 1);
    const scaledX = parameters.scale * (
      offsetX * Math.cos(partialRotation) - offsetY * Math.sin(partialRotation)
    );
    const scaledY = parameters.scale * (
      offsetX * Math.sin(partialRotation) + offsetY * Math.cos(partialRotation)
    );
    const rotatedPoint = {
      x: parameters.sourceCenter.x + scaledX,
      y: parameters.sourceCenter.y + scaledY
    };

    if (stage < 2) return rotatedPoint;

    // Translation moves the scaled and rotated source centroid to the target centroid.
    const translationFraction = Math.min(1, stage - 2);
    return {
      x: rotatedPoint.x + (parameters.targetCenter.x - parameters.sourceCenter.x) * translationFraction,
      y: rotatedPoint.y + (parameters.targetCenter.y - parameters.sourceCenter.y) * translationFraction
    };
  }

  function createTransformationAnimation({ getResult, onProgress, getSpeed, reducedMotion }) {
    let progress = 0;
    let timerId = 0;
    let running = false;

    function pause() {
      clearInterval(timerId);
      timerId = 0;
      running = false;
    }

    function setProgress(nextProgress) {
      progress = Math.max(0, Math.min(3, nextProgress));
      onProgress(progress);
    }

    function reset() {
      pause();
      setProgress(0);
    }

    function step() {
      pause();
      setProgress(Math.min(3, Math.floor(progress) + 1));
    }

    function play(replay = false) {
      if (!getResult()) return;

      pause();
      if (replay || progress >= 3) progress = 0;

      if (reducedMotion()) {
        setProgress(Math.min(3, progress + 1));
        return;
      }

      running = true;
      timerId = setInterval(() => {
        const requestedSpeed = Number(getSpeed());
        const speed = Number.isFinite(requestedSpeed) && requestedSpeed > 0 ? requestedSpeed : 1;
        setProgress(progress + 0.025 * speed);
        if (progress >= 3) pause();
      }, 30);
    }

    return {
      get progress() { return progress; },
      get running() { return running; },
      play,
      pause,
      reset,
      step,
      setProgress
    };
  }

  window.GeoCalc.animations.transformation = {
    createTransformationAnimation,
    currentPointAtStage
  };
})();
