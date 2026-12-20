// Angle conversion and trigonometric values for degree and grad input.
window.GeoCalc = window.GeoCalc || {};
window.GeoCalc.calculations = window.GeoCalc.calculations || {};

(() => {
  'use strict';

  function normalizeAngle(angle, unit) {
    const fullCircle = unit === 'grad' ? 400 : 360;
    return ((angle % fullCircle) + fullCircle) % fullCircle;
  }

  function convertAngleToDegrees(angle, unit) {
    return unit === 'grad' ? angle * 0.9 : angle;
  }

  function convertDegreesToGrads(angleInDegrees) {
    return angleInDegrees * 10 / 9;
  }

  function isTangentSingularity(angleInDegrees) {
    // Match Excel's exact MOD(angle, 180) = 90 rule without normalizing table values.
    return Math.abs(angleInDegrees % 180) === 90;
  }

  function valuesAtRadians(angleInRadians, angleInDegrees) {
    const sine = Math.sin(angleInRadians);
    const cosine = Math.cos(angleInRadians);
    const tangent = isTangentSingularity(angleInDegrees) ? null : Math.tan(angleInRadians);
    return { sine, cosine, tangent };
  }

  function calculateTrigonometryValues(angles, unit) {
    return angles.map((inputAngle) => {
      // One grad is 0.9 degrees; radians then drive all trigonometric functions.
      const angleInDegrees = convertAngleToDegrees(inputAngle, unit);
      const angleInRadians = angleInDegrees * Math.PI / 180;
      const angleInGrads = convertDegreesToGrads(angleInDegrees);
      const degreeValues = valuesAtRadians(angleInRadians, angleInDegrees);
      const gradValues = valuesAtRadians(angleInGrads * Math.PI / 200, angleInDegrees);

      return {
        input: inputAngle,
        // Keep full conversion values in the result table; the unit-circle view normalizes separately.
        degree: angleInDegrees,
        grad: angleInGrads,
        // sin θ, cos θ, and tan θ are evaluated in radians; tan θ is undefined when cos θ = 0.
        sin: degreeValues.sine,
        cos: degreeValues.cosine,
        tan: degreeValues.tangent,
        degreeValues,
        gradValues
      };
    });
  }

  function calculateUnitCircleGeometry(angleInDegrees, radius, centerX, centerY) {
    const normalizedDegrees = normalizeAngle(angleInDegrees, 'degree');
    const angleInRadians = normalizedDegrees * Math.PI / 180;
    const sine = Math.sin(angleInRadians);
    const cosine = Math.cos(angleInRadians);
    const tangentDefined = !isTangentSingularity(normalizedDegrees);

    return {
      angleInDegrees: normalizedDegrees,
      angleInGrads: normalizeAngle(convertDegreesToGrads(normalizedDegrees), 'grad'),
      angleInRadians,
      pointX: centerX + radius * cosine,
      pointY: centerY - radius * sine,
      sine,
      cosine,
      tangent: tangentDefined ? Math.tan(angleInRadians) : null,
      tangentDefined
    };
  }

  window.GeoCalc.calculations.trigonometry = {
    calculateTrigonometryValues,
    calculateUnitCircleGeometry,
    convertAngleToDegrees,
    convertDegreesToGrads,
    normalizeAngle
  };
})();
