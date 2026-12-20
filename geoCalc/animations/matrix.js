// Playback controller for revealing matrix-product cells in order.
window.GeoCalc = window.GeoCalc || {};
window.GeoCalc.animations = window.GeoCalc.animations || {};

(() => {
  'use strict';

  function createMatrixAnimation({ getResult, setStep, getSpeed, reducedMotion }) {
    let timerId = 0;
    let running = false;

    function pause() {
      clearInterval(timerId);
      timerId = 0;
      running = false;
    }

    function play(restart = false) {
      const result = getResult();
      if (!result) return;

      pause();
      if (restart || result.step >= result.steps.length - 1) result.step = -1;

      if (reducedMotion()) {
        setStep(result.step + 1);
        return;
      }

      running = true;
      const intervalMs = Math.max(170, 850 / getSpeed());
      timerId = setInterval(() => {
        const currentResult = getResult();
        if (!currentResult) {
          pause();
          return;
        }

        setStep(currentResult.step + 1);
        if (currentResult.step >= currentResult.steps.length - 1) pause();
      }, intervalMs);
    }

    return {
      get running() { return running; },
      play,
      pause
    };
  }

  window.GeoCalc.animations.matrix = { createMatrixAnimation };
})();
