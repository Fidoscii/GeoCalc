// Least-squares fit and application of a 2D similarity (Helmert) transformation.
window.GeoCalc = window.GeoCalc || {};
window.GeoCalc.calculations = window.GeoCalc.calculations || {};

(() => {
  'use strict';

  function applyHelmert(point, parameters) {
    const { a, b, tx, ty } = parameters;

    // X′ = aX − bY + tₓ and Y′ = bX + aY + tᵧ, where a=s cos θ, b=s sin θ.
    return {
      x: a * point.x - b * point.y + tx,
      y: b * point.x + a * point.y + ty
    };
  }

  function fitHelmert(referencePoints) {
    if (referencePoints.length < 2) throw new Error('msg-ref-min');

    const pointCount = referencePoints.length;
    const sourceCenter = referencePoints.reduce((center, point) => ({
      x: center.x + point.sourceX / pointCount,
      y: center.y + point.sourceY / pointCount
    }), { x: 0, y: 0 });
    const targetCenter = referencePoints.reduce((center, point) => ({
      x: center.x + point.targetX / pointCount,
      y: center.y + point.targetY / pointCount
    }), { x: 0, y: 0 });

    let sourceSpread = 0;
    let numeratorA = 0;
    let numeratorB = 0;

    referencePoints.forEach((point) => {
      const centeredSourceX = point.sourceX - sourceCenter.x;
      const centeredSourceY = point.sourceY - sourceCenter.y;
      const centeredTargetX = point.targetX - targetCenter.x;
      const centeredTargetY = point.targetY - targetCenter.y;

      sourceSpread += centeredSourceX ** 2 + centeredSourceY ** 2;
      numeratorA += centeredSourceX * centeredTargetX + centeredSourceY * centeredTargetY;
      numeratorB += centeredSourceX * centeredTargetY - centeredSourceY * centeredTargetX;
    });

    if (sourceSpread <= Number.EPSILON) throw new Error('msg-ref-duplicate-source');

    // Least-squares similarity coefficients use centered coordinates to separate
    // rotation/scale from translation and to reduce sensitivity to large offsets.
    const a = numeratorA / sourceSpread;
    const b = numeratorB / sourceSpread;
    const scale = Math.hypot(a, b);
    if (!Number.isFinite(scale) || scale <= Number.EPSILON) {
      throw new Error('msg-ref-degenerate');
    }

    const parameters = {
      a,
      b,
      scale,
      rotation: Math.atan2(b, a),
      tx: targetCenter.x - (a * sourceCenter.x - b * sourceCenter.y),
      ty: targetCenter.y - (b * sourceCenter.x + a * sourceCenter.y),
      sourceCenter,
      targetCenter
    };

    const residuals = referencePoints.map((point) => {
      const predicted = applyHelmert({ x: point.sourceX, y: point.sourceY }, parameters);
      const dx = point.targetX - predicted.x;
      const dy = point.targetY - predicted.y;
      return { name: point.name, dx, dy, residual: Math.hypot(dx, dy) };
    });

    return { parameters, residuals };
  }

  window.GeoCalc.calculations.helmert = { applyHelmert, fitHelmert };
})();
