// Windows Ninja 1.10 cannot read pnpm's deeply nested generated C++ paths.
// Junctions shorten only native autolinking paths; no dependency files are copied.
// Keep the default config on other platforms.
const fs = require('node:fs');
const path = require('node:path');

const dependencies = {};
if (process.platform === 'win32') {
  const modules = [
    ['react-native-safe-area-context', 'a', 'src/main/jni/CMakeLists.txt'],
    ['react-native-screens', 's', 'src/main/jni/CMakeLists.txt'],
    ['react-native-webview', 'w', 'build/generated/source/codegen/jni/CMakeLists.txt'],
  ];
  fs.mkdirSync(path.join(__dirname, '.native'), { recursive: true });
  for (const [name, shortName, cmakeListsPath] of modules) {
    const root = path.dirname(require.resolve(`${name}/package.json`));
    const alias = path.join(__dirname, '.native', shortName);
    try {
      const stat = fs.lstatSync(alias);
      if (!stat.isSymbolicLink()) throw new Error(`Native alias must be a junction: ${alias}`);
      if (fs.readlinkSync(alias).replace(/^\\\\\?\\/, '') !== root) fs.unlinkSync(alias);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (!fs.existsSync(alias)) fs.symlinkSync(root, alias, 'junction');
    dependencies[name] = {
      platforms: {
        android: {
          sourceDir: path.relative(root, path.join(alias, 'android')),
          cmakeListsPath,
        },
      },
    };
  }
}

module.exports = { dependencies };
