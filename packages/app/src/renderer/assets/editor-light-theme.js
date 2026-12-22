ace.define(
  'ace/theme/editor-light-theme',
  ['require', 'exports', 'module', 'ace/theme/editor-theme'],
  function (acequire, exports) {
    const theme = acequire('./editor-theme');
    exports.isDark = false;
    exports.cssClass = theme.cssClass;
    exports.cssText = theme.cssText;
  }
);
