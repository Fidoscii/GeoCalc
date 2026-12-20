// Surveying calculations use azimuth measured clockwise from north.
window.GeoCalc = window.GeoCalc || {};
window.GeoCalc.calculations = window.GeoCalc.calculations || {};

(() => {
  'use strict';

  function normalizeAngle(angle, unit) {
    const fullCircle = unit === 'grad' ? 400 : 360;
    return ((angle % fullCircle) + fullCircle) % fullCircle;
  }

  function toRadians(angle, unit) {
    return unit === 'grad' ? angle * Math.PI / 200 : angle * Math.PI / 180;
  }

  function quadrantFor(deltaEasting, deltaNorthing, language) {
    const componentScale = Math.max(Math.abs(deltaEasting), Math.abs(deltaNorthing));
    if (componentScale === 0) return '—';

    // Snap only near-zero direction components, such as sin(π), before classifying axes.
    const axisTolerance = 1e-12;
    const scaledEasting = deltaEasting / componentScale;
    const scaledNorthing = deltaNorthing / componentScale;
    const eastSign = Math.abs(scaledEasting) <= axisTolerance ? 0 : Math.sign(scaledEasting);
    const northSign = Math.abs(scaledNorthing) <= axisTolerance ? 0 : Math.sign(scaledNorthing);
    const labels = {
      en: {
        north: 'N', south: 'S', east: 'E', west: 'W',
        quadrants: ['NE', 'SE', 'SW', 'NW']
      },
      tr: {
        north: 'Kuzey', south: 'Güney', east: 'Doğu', west: 'Batı',
        quadrants: ['Kuzeydoğu', 'Güneydoğu', 'Güneybatı', 'Kuzeybatı']
      }
    };
    const direction = labels[language] || labels.en;

    if (eastSign === 0) return northSign > 0 ? direction.north : direction.south;
    if (northSign === 0) return eastSign > 0 ? direction.east : direction.west;

    const quadrantIndex = eastSign > 0
      ? (northSign > 0 ? 0 : 1)
      : (northSign < 0 ? 2 : 3);
    return direction.quadrants[quadrantIndex];
  }

  function calculateForward({ e0, n0, distance, azimuth, unit = 'degree', language = 'en' }) {
    if (![e0, n0, distance, azimuth].every(Number.isFinite)) {
      throw new Error('msg-invalid-number');
    }
    if (distance < 0) throw new Error('msg-distance-negative');

    const normalizedAzimuth = normalizeAngle(azimuth, unit);
    const azimuthRadians = toRadians(normalizedAzimuth, unit);

    // With azimuth α clockwise from north: ΔE = s sin(α), ΔN = s cos(α).
    const deltaEasting = distance * Math.sin(azimuthRadians);
    const deltaNorthing = distance * Math.cos(azimuthRadians);

    return {
      e0,
      n0,
      distance,
      azimuth: normalizedAzimuth,
      dE: deltaEasting,
      dN: deltaNorthing,
      e2: e0 + deltaEasting,
      n2: n0 + deltaNorthing,
      quadrant: quadrantFor(deltaEasting, deltaNorthing, language),
      unit
    };
  }

  function calculateInverse({ e1, n1, e2, n2, unit = 'degree', language = 'en' }) {
    if (![e1, n1, e2, n2].every(Number.isFinite)) {
      throw new Error('msg-invalid-number');
    }

    const deltaEasting = e2 - e1;
    const deltaNorthing = n2 - n1;
    if (deltaEasting === 0 && deltaNorthing === 0) {
      throw new Error('msg-same-point');
    }

    // Distance is Euclidean; atan2(ΔE, ΔN) keeps the north-based azimuth quadrant-safe.
    const distance = Math.hypot(deltaEasting, deltaNorthing);
    const anglePerRadian = unit === 'grad' ? 200 : 180;
    const azimuth = normalizeAngle(
      Math.atan2(deltaEasting, deltaNorthing) * anglePerRadian / Math.PI,
      unit
    );

    return {
      e0: e1,
      n0: n1,
      e2,
      n2,
      dE: deltaEasting,
      dN: deltaNorthing,
      distance,
      azimuth,
      quadrant: quadrantFor(deltaEasting, deltaNorthing, language),
      unit
    };
  }

  window.GeoCalc.calculations.surveying = {
    calculateForward,
    calculateInverse,
    normalizeAngle
  };
})();
