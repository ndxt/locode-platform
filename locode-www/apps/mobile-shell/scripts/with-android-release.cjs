// Keep generated Android sources disposable; all build customizations live here.
const { withAppBuildGradle, withStringsXml } = require('expo/config-plugins');

module.exports = function withAndroidRelease(config) {
  config = withAppBuildGradle(config, (mod) => {
    const line = 'apply from: "../../scripts/android-release.gradle"';
    if (!mod.modResults.contents.includes(line)) mod.modResults.contents += `\n${line}\n`;
    return mod;
  });
  return withStringsXml(config, (mod) => {
    // Gradle resValue owns the label for both debug and release, including its default.
    mod.modResults.resources.string = mod.modResults.resources.string.filter(
      (item) => item.$.name !== 'app_name',
    );
    return mod;
  });
};
