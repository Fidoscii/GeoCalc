// Matrix operations used by the matrix calculator.
window.GeoCalc = window.GeoCalc || {};
window.GeoCalc.calculations = window.GeoCalc.calculations || {};

(() => {
  'use strict';

  function calculateMatrixProduct(matrixA, matrixB) {
    if (!matrixA.length || !matrixB.length || matrixA[0].length !== matrixB.length) {
      throw new Error('msg-matrix-dimensions');
    }

    const rowCount = matrixA.length;
    const sharedDimension = matrixB.length;
    const columnCount = matrixB[0].length;

    // Cᵢⱼ = Σₖ Aᵢₖ Bₖⱼ: each product cell is one row-column dot product.
    const product = Array.from({ length: rowCount }, (_, rowIndex) =>
      Array.from({ length: columnCount }, (_, columnIndex) => {
        let cellTotal = 0;
        for (let sharedIndex = 0; sharedIndex < sharedDimension; sharedIndex += 1) {
          cellTotal += matrixA[rowIndex][sharedIndex] * matrixB[sharedIndex][columnIndex];
        }
        return cellTotal;
      })
    );

    const steps = [];
    product.forEach((row, rowIndex) => {
      row.forEach((value, columnIndex) => {
        const terms = matrixA[rowIndex].map((valueA, sharedIndex) => ({
          a: valueA,
          b: matrixB[sharedIndex][columnIndex]
        }));
        steps.push({ i: rowIndex, j: columnIndex, value, terms });
      });
    });

    return { product, steps };
  }

  window.GeoCalc.calculations.matrix = { calculateMatrixProduct };
})();
