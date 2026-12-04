export const $ = (id) => document.getElementById(id);
export const TESTING = new URLSearchParams(location.search).get('test') === '1';
export function clampFrame(now, previous) {
  return Math.max(0, Math.min(0.05, (now - previous) / 1000));
}
