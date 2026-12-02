// Learn more https://docs.expo.dev/guides/customizing-metro
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The Apps in Toss review rejects any eval() in the bundle. Two Expo modules contain one on paths the
// production web build never runs; `npm run build:ait` sets PETGYEBU_AIT_BUILD=1 so the web bundle
// gets eval-free replacements. Native builds and the web dev server are untouched.
if (process.env.PETGYEBU_AIT_BUILD === '1') {
  const replacements = {
    [path.join('expo', 'build', 'async-require', 'fetchThenEvalJs.js')]: path.join(
      __dirname,
      'web-shims',
      'fetch-then-eval-js.js',
    ),
    [path.join('expo-modules-core', 'build', 'uuid', 'index.web.js')]: path.join(__dirname, 'web-shims', 'uuid.web.js'),
  };
  const shimDir = path.join(__dirname, 'web-shims');
  const upstream = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, moduleName, platform) => {
    const resolve = upstream ?? context.resolveRequest;
    const result = resolve(context, moduleName, platform);
    if (platform !== 'web' || result.type !== 'sourceFile' || context.originModulePath.startsWith(shimDir)) {
      return result;
    }
    const match = Object.keys(replacements).find((suffix) => result.filePath.endsWith(suffix));
    return match ? { type: 'sourceFile', filePath: replacements[match] } : result;
  };
}

module.exports = config;
