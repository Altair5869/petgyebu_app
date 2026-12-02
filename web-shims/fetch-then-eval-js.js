// Apps in Toss build only (see metro.config.js). Expo's fetchThenEvalJs loads split bundles with
// eval(), which the Apps in Toss review rejects. The production web build never calls it (bundles
// load through <script> tags), so this replacement only fails loudly if something ever does.
export function fetchThenEvalAsync(url) {
  return Promise.reject(new Error(`Loading code with fetch + eval is disabled in the mini app: ${url}`));
}
