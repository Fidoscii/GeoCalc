GEOCALC — PROJECT GUIDE
=======================

GeoCalc is a bilingual (Turkish and English) set of geomatics calculators.
The project uses plain HTML, CSS, and JavaScript. It has no build step and no
third-party packages. Keep the folders together when copying the project to
another computer because the page loads its files through relative paths.

PROJECT FILES
-------------

index_tw.html
    Main page and calculator interface. It loads the local style sheet,
    calculation files, animation files, translations, and the main script.
    JavaScript files are loaded with defer in dependency order.

style.css
    Page layout, typography, colors, responsive rules, calculator controls,
    plots, and light/dark theme styles.

theme-init.js
    Reads saved theme and language settings before the style sheet is drawn.

script.js
    Interface behavior: form input, result rendering, validation messages,
    language and theme controls, sample data, and connections to the
    calculation and animation modules.

translations.js
    English and Turkish labels, descriptions, accessibility text, and
    calculation messages.

calculations/surveying.js
    Forward and inverse surveying calculations. Azimuth is measured clockwise
    from north; the formulas and angle conversions are documented beside the
    calculations.

calculations/matrix.js
    Matrix multiplication and the row-by-column terms used by the step view.

calculations/helmert.js
    Least-squares fitting and application of the two-dimensional Helmert
    similarity transformation, including reference point residuals.

calculations/trigonometry.js
    Degree/grad conversion and sine, cosine, and tangent values.

animations/surveying.js
    Playback state for the surveying coordinate plot.

animations/matrix.js
    Playback state for revealing matrix product cells one at a time.

animations/coordinate-transformation.js
    Scaling, rotation, and translation stages in the Helmert plot animation.

animations/unit-circle.js
    Unit-circle angle transitions and play, pause, and replay controls.

images/geocalc-mark.svg
    GeoCalc logo used by the page header, footer, and browser tab icon.

Data/formulas.xlsx
    Standalone Excel reference with Read Me, Fundamental 1, Fundamental 2,
    Matrix, Transformation, and Trigonometry sheets. It is prepared for
    independent mathematical formula review and validation of GeoCalc results;
    it is not the website's calculation engine. The workbook's Helmert sheet
    uses exactly two common points. The website accepts two or more common
    points and estimates Helmert parameters by least squares from all points.
    In the workbook, X corresponds to website N (northing) and Y corresponds
    to website E (easting).

RUNNING THE PROJECT
-------------------

1. Copy or extract the whole project folder, preserving its folder structure.
2. Open index_tw.html in a current web browser.

The page can run directly from the local file. A small static web server is
also suitable if the browser or the computer's local-file policy restricts
local storage. For example, with Python 3 installed:

    Windows:       py -m http.server 8000
    macOS/Linux:   python3 -m http.server 8000

Run the command from the project folder, then open:

    http://localhost:8000/index_tw.html

No installation, compilation, or network connection is required by GeoCalc.
The language and theme selections are saved locally in the browser when that
storage is available.

The project keeps its existing browser-based calculation methods. It does not
include an Excel calculation engine or an Excel integration.
