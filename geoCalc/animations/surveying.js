// Playback controller for the surveying coordinate plot.
window.GeoCalc = window.GeoCalc || {};
window.GeoCalc.animations = window.GeoCalc.animations || {};

(() => {
  'use strict';

  function createSurveyingAnimation({ getResult, render, reducedMotion }) {
    let progress = 0;
    let timerId = 0;

    function pause() {
      clearInterval(timerId);
      timerId = 0;
    }

    function reset() {
      pause();
      progress = 0;
    }

    function play(replay = false) {
      if (!getResult()) return;

      pause();
      if (replay || progress >= 1) progress = 0;
      render();

      if (reducedMotion()) {
        progress = 1;
        render();
        return;
      }

      timerId = setInterval(() => {
        progress = Math.min(1, progress + 0.025);
        render();
        if (progress >= 1) pause();
      }, 25);
    }

    return {
      get progress() { return progress; },
      play,
      pause,
      reset
    };
  }

  window.GeoCalc.animations.surveying = { createSurveyingAnimation };
})();
