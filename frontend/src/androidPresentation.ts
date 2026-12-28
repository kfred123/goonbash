import { getAbilityDefinition, isRole, MAX_ABILITY_LEVEL, ROLE_ABILITY_IDS } from 'shared';
import type { AbilityId } from 'shared';
import { getAbilityHudStatus } from './abilityControls';
import type { AbilityHudProgress, WeaponSelection } from './abilityControls';
import './androidPresentation.css';

export function initAndroidViewport() {
  const container = document.getElementById('game-container');
  if (!container) throw new Error('Missing game-container');
  document.body.classList.add('android');
  const viewport = document.createElement('div');
  viewport.id = 'android-viewport';
  const scroll = document.createElement('div');
  scroll.id = 'android-scroll';
  scroll.appendChild(container);
  viewport.appendChild(scroll);
  document.body.appendChild(viewport);
  window.addEventListener('resize', () => {
    const input = document.activeElement;
    if (input instanceof HTMLInputElement && container.contains(input)) {
      requestAnimationFrame(() => input.scrollIntoView({ block: 'center', inline: 'nearest' }));
    }
  });
}

export function setAndroidPresentation(arena: boolean, menuHeight = 760, waiting = false) {
  const container = document.getElementById('game-container');
  const scroll = document.getElementById('android-scroll');
  if (!container || !scroll) throw new Error('Android viewport is not initialized');
  document.body.classList.toggle('android-arena', arena);
  document.body.classList.toggle('android-waiting', waiting);
  container.style.height = arena || waiting ? '100%' : `${menuHeight}px`;
  if (!arena) scroll.scrollTo(0, 0);
}

interface HudState {
  role: string;
  level: number;
  xp: number;
  skillPoints: number;
  abilities: Map<AbilityId, AbilityHudProgress>;
}

export class AndroidAbilityHud {
  private readonly element = document.createElement('div');
  private readonly progress = document.createElement('span');
  private readonly cancel: HTMLButtonElement;
  private readonly confirm: HTMLButtonElement;
  private readonly leave: HTMLButtonElement;
  private readonly slots = document.createElement('div');
  private role = '';
  private controls: Array<{ id: AbilityId; activate: HTMLButtonElement; upgrade: HTMLButtonElement }> = [];
  private readonly touches = new Set<number>();
  private multipleTouches = false;
  private ignoreMouseUntil = 0;
  private readonly viewport: HTMLElement;
  private readonly startTouch = (event: PointerEvent) => {
    if (event.pointerType !== 'touch') return;
    this.touches.add(event.pointerId);
    if (this.touches.size > 1) this.multipleTouches = true;
    this.ignoreMouseUntil = Date.now() + 500;
  };
  private readonly endTouch = (event: PointerEvent) => {
    this.touches.delete(event.pointerId);
    if (event.pointerType === 'touch') this.ignoreMouseUntil = Date.now() + 500;
    if (this.touches.size === 0) this.multipleTouches = false;
  };

  constructor(private actions: {
    activate: (id: AbilityId) => void;
    upgrade: (id: AbilityId) => void;
    cancel: () => void;
    confirm: () => void;
    leave: () => void;
  }) {
    this.element.id = 'android-hud';
    const header = document.createElement('div');
    header.className = 'android-hud-header';
    this.cancel = this.button('Cancel', actions.cancel);
    this.confirm = this.button('Confirm', actions.confirm);
    this.leave = this.button('Leave', actions.leave);
    this.cancel.hidden = this.confirm.hidden = true;
    header.append(this.progress, this.cancel, this.confirm, this.leave);
    this.slots.className = 'android-ability-slots';
    this.element.append(header, this.slots);
    const viewport = document.getElementById('android-viewport');
    if (!viewport) throw new Error('Android viewport is not initialized');
    this.viewport = viewport;
    viewport.addEventListener('pointerdown', this.startTouch, true);
    viewport.addEventListener('pointerup', this.endTouch);
    viewport.addEventListener('pointercancel', this.endTouch);
    viewport.appendChild(this.element);
  }

  private button(text: string, action: () => void) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.addEventListener('pointerdown', event => {
      if (event.pointerType === 'touch') {
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
      }
    });
    button.addEventListener('pointerup', event => {
      if (event.pointerType !== 'touch' || button.disabled || this.multipleTouches || this.touches.size !== 1
        || !this.touches.has(event.pointerId)) return;
      const bounds = button.getBoundingClientRect();
      if (event.clientX >= bounds.left && event.clientX < bounds.right &&
        event.clientY >= bounds.top && event.clientY < bounds.bottom) action();
    });
    button.addEventListener('click', event => {
      if (event instanceof PointerEvent && event.pointerType === 'touch') return;
      if (event.detail === 0 || Date.now() >= this.ignoreMouseUntil) action();
    });
    return button;
  }

  cancelTouches() {
    this.touches.clear();
    this.multipleTouches = false;
    this.ignoreMouseUntil = Date.now() + 500;
  }

  update(state: HudState, selection: WeaponSelection, canConfirm: boolean, alive: boolean) {
    if (state.role !== this.role) {
      if (!isRole(state.role)) throw new Error(`Unsupported Android role: ${state.role}`);
      this.role = state.role;
      this.slots.textContent = '';
      this.controls = ROLE_ABILITY_IDS[state.role].map(id => {
        const activate = this.button('', () => this.actions.activate(id));
        const upgrade = this.button('', () => this.actions.upgrade(id));
        const slot = document.createElement('div');
        slot.append(activate, upgrade);
        this.slots.appendChild(slot);
        return { id, activate, upgrade };
      });
    }
    this.progress.textContent = selection
      ? `${selection.toUpperCase()}: ${selection === 'mortar' || selection === 'barricade' ? 'tap ground, then confirm' : 'tap a visible target'}`
      : `LVL ${state.level} | ${state.xp} XP | ${state.skillPoints} SP`;
    this.cancel.hidden = !selection;
    this.confirm.hidden = selection !== 'mortar' && selection !== 'barricade';
    this.confirm.disabled = !canConfirm || !alive;
    this.leave.hidden = !!selection;
    for (const { id, activate, upgrade } of this.controls) {
      const ability = state.abilities.get(id);
      const status = ability ? getAbilityHudStatus(ability, Date.now()) : { state: 'locked', remainingMs: 0 };
      activate.textContent = `${getAbilityDefinition(id).name} | Lv ${ability?.level ?? 0} | ${
        status.state === 'cooldown' ? `${Math.ceil(status.remainingMs / 1000)}s` : status.state.toUpperCase()}`;
      activate.disabled = !alive || !ability?.level || status.state === 'cooldown';
      const maxed = (ability?.level ?? 0) >= MAX_ABILITY_LEVEL;
      upgrade.textContent = maxed ? 'Maxed' : !ability?.level ? 'Learn (1 SP)' : 'Upgrade (1 SP)';
      upgrade.disabled = !alive || !state.skillPoints || maxed;
    }
  }

  destroy() {
    this.viewport.removeEventListener('pointerdown', this.startTouch, true);
    this.viewport.removeEventListener('pointerup', this.endTouch);
    this.viewport.removeEventListener('pointercancel', this.endTouch);
    this.element.remove();
  }
}
