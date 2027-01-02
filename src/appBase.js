// Base URL of the installed app (the folder that holds index.html, vendor/ and connector/), e.g.
// https://server/api/apps/Signal-management/. Static files in public/ are served from here.
export const APP_BASE = (() => {
  const u = new URL(window.location.href);
  u.hash = ''; u.search = '';
  return u.href.replace(/[^/]*$/, '');
})();

const loaded = {};
export function loadScript(path) {
  if (!loaded[path]) loaded[path] = new Promise((resolve, reject) => {
    const s = document.createElement('script'); s.src = APP_BASE + path; s.onload = resolve; s.onerror = () => reject(new Error('Could not load ' + path)); document.head.appendChild(s);
  });
  return loaded[path];
}
export function loadCss(path) {
  if (document.querySelector(`link[data-src="${path}"]`)) return;
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = APP_BASE + path; l.dataset.src = path; document.head.appendChild(l);
}
