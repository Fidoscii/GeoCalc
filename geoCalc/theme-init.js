// Apply saved appearance preferences before the style sheet is drawn.
(() => {
  'use strict';

  try {
    const savedTheme = localStorage.getItem('geocalc-theme');
    const savedLanguage = localStorage.getItem('geocalc-language');
    if (savedTheme === 'dark') document.documentElement.dataset.theme = 'dark';
    if (savedLanguage === 'tr' || savedLanguage === 'en') {
      document.documentElement.lang = savedLanguage;
    }
  } catch (_) {
    // The default light theme and English copy work when browser storage is unavailable.
  }
})();
