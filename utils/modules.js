// Leave FIELDY_MODULES empty to run every module after contact setup.
function isSelected(moduleName) {
  const selection = process.env.FIELDY_MODULES;
  if (!selection) return true;

  const names = selection.split(',').map((name) => name.trim());
  return names.includes(moduleName);
}

module.exports = { isSelected };
