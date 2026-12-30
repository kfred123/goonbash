import { getAbilityDefinition, getRequiredXpForNextLevel, isRole, MAX_ABILITY_LEVEL, ROLE_ABILITY_IDS } from 'shared';
import type { AbilityId } from 'shared';
import { ABILITY_KEYS, ABILITY_SELECTIONS, getAbilityHudStatus, isTargetedAbility } from './abilityControls';
import type { AbilityHudProgress, WeaponSelection } from './abilityControls';
import { applyWeaponCursor } from './weaponTargeting';
import './abilityHud.css';

const ABILITY_ICONS: Record<AbilityId, string> = {
  'damagedealer-rapidfire': 'M4 8l11-4M5 13l15-5M8 18l12-4',
  'damagedealer-homing-rocket': 'M7 13c1-5 7-10 14-10 0 7-5 13-10 14l-4-4zM7 13l-4 3 4 1 1 4 3-4m4-8h.01',
  'damagedealer-mortar': 'M3 20h18M8 20l9-13 3 2-7 11m6-16 2-2',
  'tank-shield': 'M12 2l8 3v6c0 5-4 8-8 11-4-3-8-6-8-11V5l8-3z',
  'tank-barricade': 'M2 7h20v10H2zM2 12h20M8 7v5m8-5v5m-4 0v5',
  'tank-protection-dome': 'M2 19h20M3 16a9 9 0 0118 0M8 16a4 4 0 018 0',
  'healer-aura': 'M21 3l-4 4-3-3 4-3a6 6 0 00-7 8L3 17a2.8 2.8 0 004 4l8-8a6 6 0 006-10z',
  'healer-speed': 'M13 2L5 13h6l-1 9 9-12h-6l1-8z',
  'healer-rescue-impulse': 'M12 2a10 10 0 100 20 10 10 0 000-20zM12 7v10M7 12h10',
  'scout-weitsicht': 'M2 16l2-8h5l1 8m4 0l1-8h5l2 8M9 10h6M6 12a4 4 0 100 8 4 4 0 000-8zm12 0a4 4 0 100 8 4 4 0 000-8z',
  'scout-offroad': 'M2 19l7-12 4 6 3-4 6 10H2zM7 11l2 2 2-2',
  'scout-shockshot': 'M12 2v3m0 14v3M2 12h3m14 0h3m-6-6l-6 7h5l-3 5'
};
const ARROW = 'M12 20V4m-6 6 6-6 6 6';
const LOCK = 'M6 11h12v10H6zm2 0V7a4 4 0 018 0v4';

function icon(shape: string) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', shape);
  svg.append(path);
  return svg;
}

function text(element: HTMLElement, value: string) {
  if (element.textContent !== value) element.textContent = value;
}

export interface AbilityHudState {
  role: string;
  level: number;
  xp: number;
  skillPoints: number;
  abilities: Map<AbilityId, AbilityHudProgress>;
}

interface HudActions {
  activate: (id: AbilityId) => void;
  upgrade: (id: AbilityId) => void;
  cancelTargeting: () => boolean;
  cancelArenaTouches: () => void;
  android?: {
    confirm: () => void;
    leave: () => void;
  };
}

export class AbilityHud {
  private readonly element = document.createElement('div');
  private readonly xp = document.createElement('progress');
  private readonly xpText = document.createElement('span');
  private readonly level = document.createElement('span');
  private readonly points = document.createElement('span');
  private readonly slots = document.createElement('div');
  private readonly upgradeMenu = document.createElement('div');
  private readonly upgradeTrigger: HTMLButtonElement;
  private readonly upgradeLabel = document.createElement('span');
  private readonly closeLabel = document.createElement('span');
  private readonly aim?: {
    hint: HTMLDivElement;
    cancel: HTMLButtonElement;
    confirm: HTMLButtonElement;
    leave: HTMLButtonElement;
  };
  private role = '';
  private controls: Array<{
    id: AbilityId;
    name: string;
    activate: HTMLButtonElement;
    upgrade: HTMLButtonElement;
    level: HTMLSpanElement;
    status: HTMLSpanElement;
    lock: SVGSVGElement;
  }> = [];
  private readonly touches = new Set<number>();
  private multipleTouches = false;
  private touchedHud = false;
  private ignoreMouseUntil = 0;
  private readonly startTouch = (event: PointerEvent) => {
    if (event.pointerType !== 'touch' || !(event.target instanceof Node)) return;
    if (!this.touches.size && !this.container.contains(event.target)) return;
    this.touches.add(event.pointerId);
    this.touchedHud ||= this.element.contains(event.target);
    if (this.touches.size > 1) {
      this.multipleTouches = true;
      if (this.touchedHud) this.actions.cancelArenaTouches();
    }
    this.ignoreMouseUntil = Date.now() + 500;
  };
  private readonly endTouch = (event: PointerEvent) => {
    if (!this.touches.delete(event.pointerId)) return;
    this.ignoreMouseUntil = Date.now() + 500;
    if (!this.touches.size) this.multipleTouches = this.touchedHud = false;
  };

  constructor(private readonly container: HTMLElement, private readonly actions: HudActions) {
    this.element.id = 'ability-hud';
    if (!actions.android) {
      this.element.addEventListener('contextmenu', event => {
        if (actions.cancelTargeting()) event.preventDefault();
      });
    }
    const progress = document.createElement('div');
    progress.className = 'ability-hud-progress';
    this.xp.setAttribute('aria-label', 'Experience toward next level');
    progress.append(this.level, this.xp, this.xpText, this.points);
    this.slots.className = 'ability-hud-slots';
    this.slots.setAttribute('role', 'group');
    this.slots.setAttribute('aria-label', 'Abilities');

    const upgrades = document.createElement('div');
    upgrades.className = 'ability-hud-upgrades';
    this.upgradeTrigger = this.button('Open level-up menu', () => this.setMenuOpen(this.upgradeMenu.hidden));
    this.upgradeTrigger.className = 'ability-hud-upgrade-trigger';
    this.upgradeTrigger.setAttribute('aria-controls', 'ability-hud-upgrade-menu');
    this.upgradeLabel.append(icon(ARROW), 'LVL');
    this.closeLabel.textContent = 'X';
    this.upgradeTrigger.append(this.upgradeLabel, this.closeLabel);
    this.upgradeMenu.id = 'ability-hud-upgrade-menu';
    this.upgradeMenu.setAttribute('role', 'group');
    this.upgradeMenu.setAttribute('aria-label', 'Choose ability to level up');
    upgrades.append(this.upgradeTrigger, this.upgradeMenu);
    this.setMenuOpen(false);
    this.upgradeTrigger.hidden = true;
    this.element.append(progress, this.slots, upgrades);

    if (actions.android) {
      const { confirm, leave } = actions.android;
      const aiming = document.createElement('div');
      aiming.className = 'ability-hud-aim';
      const hint = document.createElement('div');
      const cancelButton = this.button('Cancel targeting', actions.cancelTargeting, 'Cancel');
      const confirmButton = this.button('Confirm ground target', confirm, 'Confirm');
      const leaveButton = this.button('Leave match', leave, 'Leave');
      cancelButton.hidden = confirmButton.hidden = hint.hidden = true;
      aiming.append(hint, cancelButton, confirmButton);
      leaveButton.className = 'ability-hud-leave';
      this.aim = { hint, cancel: cancelButton, confirm: confirmButton, leave: leaveButton };
      this.element.append(aiming, leaveButton);
    }

    container.append(this.element);
    window.addEventListener('pointerdown', this.startTouch, true);
    window.addEventListener('pointerup', this.endTouch);
    window.addEventListener('pointercancel', this.endTouch);
    window.addEventListener('blur', this.cancelTouches);
  }

  private button(label: string, action: () => void, caption = '') {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = caption;
    button.setAttribute('aria-label', label);
    button.addEventListener('keydown', event => {
      // Space activates the focused HTML button, not the global skill shortcut.
      if (event.code === 'Space') event.stopPropagation();
    });
    button.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'touch') return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener('pointerup', event => {
      if (event.pointerType !== 'touch' || button.disabled || button.hidden || this.multipleTouches ||
        this.touches.size !== 1 || !this.touches.has(event.pointerId)) return;
      if (button.contains(document.elementFromPoint(event.clientX, event.clientY))) action();
    });
    button.addEventListener('click', event => {
      if (button.disabled || button.hidden || (event instanceof PointerEvent && event.pointerType === 'touch')) return;
      if (event.detail !== 0 && Date.now() < this.ignoreMouseUntil) return;
      if (event.detail !== 0) button.blur();
      action();
    });
    return button;
  }

  private setMenuOpen(open: boolean) {
    this.upgradeMenu.hidden = !open;
    this.upgradeLabel.hidden = open;
    this.closeLabel.hidden = !open;
    this.upgradeTrigger.setAttribute('aria-expanded', String(open));
    this.upgradeTrigger.setAttribute('aria-label', open ? 'Cancel level-up menu' : 'Open level-up menu');
  }

  closeUpgradeMenu() {
    if (this.upgradeMenu.hidden) return false;
    const wasFocused = this.upgradeMenu.contains(document.activeElement);
    this.setMenuOpen(false);
    if (wasFocused) this.upgradeTrigger.focus();
    return true;
  }

  readonly cancelTouches = () => {
    this.touches.clear();
    this.multipleTouches = this.touchedHud = false;
    this.ignoreMouseUntil = Date.now() + 500;
  };

  containsPoint(clientX: number, clientY: number) {
    return this.element.contains(document.elementFromPoint(clientX, clientY));
  }

  setWeaponCursor(selection: WeaponSelection) {
    applyWeaponCursor(this.element, selection);
  }

  private setRole(role: string) {
    if (!isRole(role)) throw new Error(`Unsupported HUD role: ${role}`);
    this.role = role;
    this.setMenuOpen(false);
    this.slots.textContent = '';
    this.upgradeMenu.textContent = '';
    this.controls = ROLE_ABILITY_IDS[role].map((id, index) => {
      const { name } = getAbilityDefinition(id);
      const activate = this.button(`Activate ${name}`, () => this.actions.activate(id));
      activate.title = name;
      activate.dataset.ability = id;
      const level = document.createElement('span');
      level.className = 'ability-hud-skill-level';
      const status = document.createElement('span');
      status.className = 'ability-hud-skill-status';
      const lock = icon(LOCK);
      lock.classList.add('ability-hud-skill-lock');
      activate.append(icon(ABILITY_ICONS[id]), level, status, lock);
      const key = ABILITY_KEYS[index];
      if (key && !this.actions.android) {
        const shortcut = document.createElement('kbd');
        shortcut.textContent = key;
        activate.setAttribute('aria-keyshortcuts', key === 'SPACE' ? 'Space' : key);
        activate.append(shortcut);
      }
      const upgrade = this.button(`Upgrade ${name}`, () => {
        if (!this.upgradeMenu.hidden) this.actions.upgrade(id);
      });
      upgrade.dataset.ability = id;
      upgrade.append(icon(ABILITY_ICONS[id]), '+ 1');
      this.slots.append(activate);
      this.upgradeMenu.append(upgrade);
      return { id, name, activate, upgrade, level, status, lock };
    });
  }

  update(state: AbilityHudState, selection: WeaponSelection, canConfirm: boolean, alive: boolean) {
    if (state.role !== this.role) this.setRole(state.role);
    const requiredXp = getRequiredXpForNextLevel(state.level);
    if (this.xp.max !== requiredXp) this.xp.max = requiredXp;
    if (this.xp.value !== state.xp) this.xp.value = state.xp;
    text(this.level, `LVL ${state.level}`);
    text(this.xpText, `${state.xp} / ${requiredXp} XP`);
    text(this.points, `Skill Points: ${state.skillPoints}`);

    if (this.aim) {
      const ground = selection === 'mortar' || selection === 'barricade';
      this.aim.hint.hidden = this.aim.cancel.hidden = !selection;
      this.aim.confirm.hidden = !ground;
      this.aim.confirm.disabled = !canConfirm || !alive;
      this.aim.leave.hidden = !!selection;
      if (selection) text(this.aim.hint, `${selection.toUpperCase()}: ${ground ? 'tap ground, then confirm' : 'tap a visible target'}`);
    }

    const now = Date.now();
    let canSpend = false;
    for (const { id, name, activate, upgrade, level, status, lock } of this.controls) {
      const ability = state.abilities.get(id);
      const abilityLevel = ability?.level ?? 0;
      const feedback = ability && getAbilityHudStatus(ability, now);
      const aiming = isTargetedAbility(id) && ABILITY_SELECTIONS[id] === selection;
      const stateLabel = aiming ? 'aiming' : feedback?.state ?? 'locked';
      if (activate.dataset.state !== stateLabel) activate.dataset.state = stateLabel;
      const cooldown = `${Math.ceil((feedback?.cooldownFraction ?? 0) * 100)}%`;
      if (activate.style.getPropertyValue('--skill-cooldown') !== cooldown) {
        activate.style.setProperty('--skill-cooldown', cooldown);
      }
      activate.disabled = !alive || abilityLevel === 0 || (ability?.cooldownEndsAt ?? 0) > now;
      lock.classList.toggle('is-hidden', abilityLevel > 0);
      text(level, abilityLevel > 0 ? String(abilityLevel) : '');
      text(status, aiming ? 'AIM' : feedback?.state === 'active' ? 'ON'
        : feedback?.state === 'cooldown' ? `${Math.ceil(feedback.remainingMs / 1000)}s` : '');

      const label = abilityLevel >= MAX_ABILITY_LEVEL ? `${name} (maximum level)`
        : abilityLevel > 0 ? `Upgrade ${name}` : `Learn ${name}`;
      if (upgrade.title !== label) {
        upgrade.title = label;
        upgrade.setAttribute('aria-label', label);
      }
      upgrade.disabled = !alive || state.skillPoints < 1 || !ability || abilityLevel >= MAX_ABILITY_LEVEL;
      canSpend ||= !upgrade.disabled;
    }
    if (!canSpend && !this.upgradeMenu.hidden) this.setMenuOpen(false);
    this.upgradeTrigger.hidden = !canSpend;
  }

  destroy() {
    window.removeEventListener('pointerdown', this.startTouch, true);
    window.removeEventListener('pointerup', this.endTouch);
    window.removeEventListener('pointercancel', this.endTouch);
    window.removeEventListener('blur', this.cancelTouches);
    this.element.remove();
  }
}
