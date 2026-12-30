export const skillButtons = () => [...document.querySelectorAll('.ability-hud-slots button')];
export const upgradeButtons = () => [...document.querySelectorAll('#ability-hud-upgrade-menu button')];
export const levelUpButton = () => document.querySelector('.ability-hud-upgrade-trigger');

export function canvasPoint(element, scale) {
  const { left, top, width, height } = element.getBoundingClientRect();
  return {
    x: scale.transformX(left + width / 2 + window.scrollX),
    y: scale.transformY(top + height / 2 + window.scrollY)
  };
}

export function controlsFitCanvas(canvas, controls) {
  const bounds = canvas.getBoundingClientRect();
  const regions = controls.map(control => control.getBoundingClientRect());
  return regions.every((region, index) =>
    region.width >= 48 && region.height >= 48 &&
    region.left >= bounds.left && region.right <= bounds.right &&
    region.top >= bounds.top && region.bottom <= bounds.bottom &&
    regions.slice(index + 1).every(other =>
      region.right <= other.left || region.left >= other.right ||
      region.bottom <= other.top || region.top >= other.bottom));
}
