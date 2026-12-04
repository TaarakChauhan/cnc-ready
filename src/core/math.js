function faceYaw(dx, dz) {
  const len = Math.hypot(dx, dz);
  if (len < 1e-5) return null;
  // Local forward is -z. rotation.y = atan2(-dir.x, -dir.z) turns -z onto dir.
  return Math.atan2(-dx / len, -dz / len);
}
function damp(a, b, lambda, dt) {
  return a + (b - a) * (1 - Math.exp(-lambda * dt));
}
function money(n) {
  return '$' + Math.floor(n).toLocaleString('en-US');
}

export { faceYaw, damp, money };
