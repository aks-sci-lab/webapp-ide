export const fileURLToPath = (u) => {
  const s = String(u?.href ?? u);
  if (s.startsWith('file://')) return decodeURIComponent(new URL(s).pathname);
  return '/app/engine.js';
};
export const pathToFileURL = (p) => new URL('file://' + encodeURI(String(p)));
const URL0 = globalThis.URL;
const USP = globalThis.URLSearchParams;
export { URL0 as URL, USP as URLSearchParams };
export default { fileURLToPath, pathToFileURL, URL: URL0, URLSearchParams: USP };
