import Phaser from 'phaser';
import { Client, Room } from 'colyseus.js';
import {
  GameState,
  BARRICADE_THICKNESS,
  ARENA_LANES,
  LANE_BORDER_WIDTH,
  WORLD_WIDTH,
  WORLD_HEIGHT,
  WORLD_SCALE,
  WORLD_DIMENSIONS,
  TeamVision,
  getVisionEntities,
  INVALID_TARGET_MESSAGE,
  LANE_ROAD_WIDTH,
  getAbilityDefinition,
  barricadePlacementAt,
  barricadePointRejection,
  getRequiredXpForNextLevel,
  LobbyInfo,
  MatchPlayerStats,
  ROLE_ABILITY_IDS,
  MAX_ABILITY_LEVEL,
  ROLE_VISUALS,
  Role,
  isRole
} from 'shared';
import { isPreMatch, LOBBY_ACTION_ERROR, LOBBY_NAME_ERROR, normalizeLobbyName } from 'shared';
import { BOT_DIFFICULTIES, LOBBY_CAPACITY, LOBBY_ROW_HEIGHT, canManageBots, clampRosterOffset, getBotAddRequest, getBotDropdownBounds, getBotMoveRequest, getBotRemoveRequest, getBotSettingsRequest, getLobbyControls, getWaitingLobbyLayout } from './lobbyPresentation.js';
import type { AbilityId, AbilityActivationRequest, Barricade, Base, LobbyTeam, Minion, Tank, Tower, VisionEntity, InvalidTargetMessage, MortarImpactMessage, Projectile } from 'shared';
import { MORTAR_IMPACT_MESSAGE, mortarPointRejection } from 'shared';
import { FogPresentation } from './FogPresentation.js';
import { isEntityPresented, isProjectilePresented, WORLD_FOG_DEPTH } from './visionPresentation.js';
import { formatPlayerNameTag } from './nameFormatter.js';
import { ABILITY_KEYS, getAbilitySlotDesignX, getAbilityHudStatus, getRoleAbilityAtIndex, nextWeaponSelection, resolveArenaClick, shouldCancelRocketTargetSelection, shouldHandleAbilityKeydown } from './abilityControls.js';
import type { RocketClickTarget, WeaponSelection } from './abilityControls.js';
import { applyWeaponCursor, mortarShellHeight, BARRICADE_REJECTION_TEXT, MORTAR_REJECTION_TEXT, RESCUE_REJECTION_TEXT } from './weaponTargeting.js';
import './weaponTargeting.css';
import { getBaseCannonRotation, getBaseCannonShotFeedback } from './baseCannonVisuals.js';
import { getTowerCannonRotation, getTowerCannonShotFeedback } from './towerCannonVisuals.js';
import { getMatchResultsPage, MatchResultsSort, nextMatchResultsSort, sortMatchResults, SortableMatchStat } from './matchResults.js';
import { createRoleTank, RoleTank } from './roleTank.js';
import { getSmoothedHeading, getVehicleHeading } from './roleTankVisuals.js';
import { drawWrench } from './wrenchVisuals.js';
import { drawBinocularIcon, drawOffroadIcon, drawShockIcon } from './scoutVisuals.js';
import { createMinionBeetle, MinionBeetle } from './minionBeetle.js';
import { getRespawnCountdown, getTankPresentation } from './respawnPresentation.js';
import { clampZoom, DEFAULT_ZOOM, wheelZoom } from './cameraZoom.js';
import { TouchZoomController } from './cameraZoomInput.js';
import { drawBarricade, isBarricadePresented } from './barricadeVisuals.js';
import { reconnectWithinDeadline } from './reconnectAttempt.js';
import { backendEndpoints, isAndroid } from './backendConfig.js';
import { App } from '@capacitor/app';
import { AndroidAbilityHud, setAndroidPresentation } from './androidPresentation.js';

const ROLE_ORDER: Role[] = ['healer', 'tank', 'damagedealer', 'scout'];

export class GameScene extends Phaser.Scene {
  private client!: Client;
  private room!: Room<GameState>;
  private tankSprites: Map<string, RoleTank> = new Map();
  private tankTargets: Map<string, { x: number; y: number }> = new Map();
  private tankNameTexts: Map<string, Phaser.GameObjects.Text> = new Map();
  private respawnCountdown?: Phaser.GameObjects.Text;
  private minionSprites: Map<string, MinionBeetle> = new Map();
  private baseProtectionLabels: Map<string, Phaser.GameObjects.Text> = new Map();
  private baseSprites: Map<string, { fort: Phaser.GameObjects.Container; cannon: Phaser.GameObjects.Container }> = new Map();
  private baseMuzzleFlashes: Map<string, Phaser.GameObjects.Arc> = new Map();
  private baseShotCounts: Map<string, number> = new Map();
  private towerSprites: Map<string, {
    outpost?: Phaser.GameObjects.Container;
    cannon?: Phaser.GameObjects.Container;
    ruin?: Phaser.GameObjects.Graphics;
  }> = new Map();
  private towerMuzzleFlashes: Map<string, Phaser.GameObjects.Arc> = new Map();
  private towerShotCounts: Map<string, number> = new Map();
  private projectileSprites: Map<string, Phaser.GameObjects.Arc> = new Map();
  private protectionDomeGraphics = new Map<string, Phaser.GameObjects.Graphics>();
  private barricadeGraphics = new Map<string, Phaser.GameObjects.Graphics>();
  private mortarShadows = new Map<string, Phaser.GameObjects.Ellipse>();
  private mortarLandingMarkers = new Map<string, Phaser.GameObjects.Arc>();
  private mortarImpacts = new Map<string, Phaser.GameObjects.Arc>();
  private seenMortarImpacts = new Set<string>();
  private healthBars: Map<string, { bg: Phaser.GameObjects.Rectangle; fill: Phaser.GameObjects.Rectangle; width: number }> = new Map();
  private attackMarkers: Array<{ graphics: Phaser.GameObjects.Graphics; targetId: string }> = [];
  private statusText!: Phaser.GameObjects.Text;
  private menuElements: Array<
    Phaser.GameObjects.GameObject &
    Phaser.GameObjects.Components.Transform
  > = [];
  private menuBackground?: Phaser.GameObjects.Rectangle;
  private arenaBackgroundObjects: Phaser.GameObjects.GameObject[] = [];
  private arenaTitle?: Phaser.GameObjects.Text;
  private fog?: FogPresentation;
  private uiCamera?: Phaser.Cameras.Scene2D.Camera;
  private readonly touchZoom = new TouchZoomController();
  private vision = new TeamVision('', []);
  private visibleEntities = new Set<string>();
  private viewportWidth = 800;
  private viewportHeight = 600;
  private nameInputEl: HTMLInputElement | null = null;
  private menuRevision = 0;
  private lobbyRenderKey = '';
  private lobbyError = '';
  private botDropdown: { botId: string; field: 'role' | 'difficulty'; page: number } | null = null;
  private rosterOffsets: Record<LobbyTeam, number> = { red: 0, blue: 0 };
  private waitingLayout?: ReturnType<typeof getWaitingLobbyLayout>;
  private lobbyScroll = 0;
  private playerName = '';
  private leavingRoom = false;
  private reconnecting = false;
  private reconnectController?: AbortController;
  private arenaStarted = false;
  private foreground = true;
  private menuScreen: 'main' | 'lobbies' | 'create' | 'waiting' | 'results' = 'main';
  private androidHud?: AndroidAbilityHud;
  private touchAim?: { x: number; y: number };
  private resultsShown = false;
  private resultSorts: Record<'red' | 'blue', MatchResultsSort> = {
    red: { stat: 'kills', direction: 'desc' },
    blue: { stat: 'kills', direction: 'desc' }
  };
  private resultPages: Record<'red' | 'blue', number> = { red: 0, blue: 0 };
  private static readonly RESULTS_PAGE_SIZE = 6;
  private abilityHud?: {
    bar: Phaser.GameObjects.Rectangle;
    barBorder: Phaser.GameObjects.Rectangle;
    levelText: Phaser.GameObjects.Text;
    xpBarBg: Phaser.GameObjects.Rectangle;
    xpBarFill: Phaser.GameObjects.Rectangle;
    xpText: Phaser.GameObjects.Text;
    skillPointsText: Phaser.GameObjects.Text;
    slots: Array<{
      abilityId: AbilityId;
      slotBg: Phaser.GameObjects.Rectangle;
      icon: Phaser.GameObjects.Graphics;
      cooldownOverlay: Phaser.GameObjects.Rectangle;
      titleText: Phaser.GameObjects.Text;
      statusText: Phaser.GameObjects.Text;
      abilityLevelText: Phaser.GameObjects.Text;
      upgradeButtonBg: Phaser.GameObjects.Rectangle;
      upgradeButtonText: Phaser.GameObjects.Text;
      slotSize: number;
      slotTop: number;
      slotCenterX: number;
      abilityLearned: boolean | null;
    }>;
  };
  private myAbilityState: {
    role: string;
    level: number;
    xp: number;
    skillPoints: number;
    abilities: Map<AbilityId, { level: number; cooldownEndsAt: number; cooldownMax: number; activeUntil: number }>;
  } | null = null;
  private weaponSelection: WeaponSelection = null;
  private mortarPreview?: Phaser.GameObjects.Graphics;
  private rocketTargetHint?: Phaser.GameObjects.Text;
  private healEffectIcons: Map<string, Phaser.GameObjects.Graphics> = new Map();
  private static readonly NAME_STORAGE_KEY = 'goonbash_player_name';
  private static readonly MAX_NAME_LENGTH = 20;
  private static readonly CLICK_HIT_RADIUS_TANK = 24 * WORLD_SCALE.entity;
  private static readonly CLICK_HIT_RADIUS_MINION = 14 * WORLD_SCALE.entity;
  private static readonly CLICK_HIT_RADIUS_BASE = 40 * WORLD_SCALE.entity;
  private static readonly CLICK_HIT_RADIUS_TOWER = 20 * WORLD_SCALE.entity;
  private static readonly CLICK_HIT_RADIUS_BARRICADE = 18 * WORLD_SCALE.entity;
  private static readonly TANK_NAME_OFFSET = 38 * WORLD_SCALE.entity;
  private static readonly TANK_HEALTH_OFFSET = 49 * WORLD_SCALE.entity;
  private static readonly MINION_HEALTH_OFFSET = 16 * WORLD_SCALE.entity;
  private static readonly BASE_HEALTH_OFFSET = 44 * WORLD_SCALE.entity;
  private static readonly TOWER_HEALTH_OFFSET = 22 * WORLD_SCALE.entity;
  private static readonly CLICK_MARKER_DURATION_MS = 1000;
  private static readonly HUD_BAR_HEIGHT = 92;
  // World is 3x the 800x600 viewport (matching backend GameRoom's WORLD_WIDTH/WORLD_HEIGHT)
  // so the camera only ever shows a portion of the map at once.
  private static readonly WORLD_WIDTH = WORLD_WIDTH;
  private static readonly WORLD_HEIGHT = WORLD_HEIGHT;
  private static readonly CAMERA_LERP = 0.1;
  private readonly backendHttpUrl = backendEndpoints.http;
  private readonly backendWsUrl = backendEndpoints.ws;

  constructor() {
    super({ key: 'GameScene' });
  }

  preload() {
    this.load.image('grass', '/assets/textures/grass_texture.jpg');
    this.load.image('cobblestone', '/assets/textures/cobblestone_texture.jpg');
    this.load.tilemapTiledJSON('arena-map', '/assets/maps/arena.json');
  }

  create() {
    this.leavingRoom = false;
    this.arenaStarted = false;
    this.resultsShown = false;
    this.viewportWidth = this.scale.width;
    this.viewportHeight = this.scale.height;
    const androidScroll = isAndroid ? document.getElementById('android-scroll') : null;
    if (isAndroid && !androidScroll) throw new Error('Android scroll viewport is not initialized');
    const updateAndroidBounds = () => {
      this.scale.updateBounds();
      this.touchZoom.reset();
      if (this.waitingLayout && this.botDropdown && this.room) {
        this.botDropdown = null;
        this.showWaitingLobby(this.room.state);
      }
    };
    androidScroll?.addEventListener('scroll', updateAndroidBounds);
    const touch = this.input.manager.touch;
    const previousTouchCapture = touch?.capture;
    this.scale.on(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    this.cameras.main.setBounds(0, 0, GameScene.WORLD_WIDTH, GameScene.WORLD_HEIGHT);
    this.uiCamera = this.cameras.add(0, 0, this.scale.width, this.scale.height, false, 'ui');
    this.events.on(Phaser.Scenes.Events.PRE_RENDER, this.updateCameraFilters, this);
    this.statusText = this.add.text(10, 10, 'Lobby menu', {
      color: '#aaaaff', fontSize: '14px',
      backgroundColor: '#00000088', padding: { x: 6, y: 4 }
    }).setScrollFactor(0).setDepth(2200);
    const mouse = this.input.mouse;
    const previousPreventDefaultWheel = mouse?.preventDefaultWheel;
    if (mouse) mouse.preventDefaultWheel = false;
    this.game.canvas.addEventListener('wheel', this.handleCanvasWheel, { passive: false });
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
      this.game.canvas.addEventListener(type, this.handleCanvasGesture, { passive: false });
    }
    const additionalPointers = 10 - this.input.manager.pointersTotal;
    if (additionalPointers > 0) this.input.addPointer(additionalPointers);
    this.input.on('pointerdown', this.handlePointerDown, this);
    this.input.on('pointerdownoutside', this.handlePointerDownOutside, this);
    this.input.on('pointermove', this.handlePointerMove, this);
    this.input.on('pointerup', this.handlePointerUp, this);
    this.input.on('pointerupoutside', this.handlePointerUpOutside, this);
    this.input.keyboard?.on('keydown-SPACE', (event: KeyboardEvent) => {
      if (shouldHandleAbilityKeydown(event)) this.activateRoleAbility(0);
    });
    this.input.keyboard?.on('keydown-E', (event: KeyboardEvent) => {
      if (shouldHandleAbilityKeydown(event)) this.activateRoleAbility(1);
    });
    this.input.keyboard?.on('keydown-R', (event: KeyboardEvent) => {
      if (shouldHandleAbilityKeydown(event)) this.activateRoleAbility(2);
    });
    this.input.mouse?.disableContextMenu();
    this.input.keyboard?.on('keydown-ESC', (event: KeyboardEvent) => {
      if (this.botDropdown && this.room) {
        this.botDropdown = null;
        this.showWaitingLobby(this.room.state);
        return;
      }
      if (shouldCancelRocketTargetSelection(-1, event.key)) this.cancelRocketTargetSelection();
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.arenaStarted = false;
      this.leavingRoom = true;
      this.reconnecting = false;
      this.botDropdown = null;
      this.reconnectController?.abort();
      this.reconnectController = undefined;
      this.room?.removeAllListeners();
      if (this.room) void this.room.leave().catch((error) => console.error('[GameScene] Failed to leave room on shutdown', error));
      this.clearArenaPresentation();
      this.destroyMenuElements();
      androidScroll?.removeEventListener('scroll', updateAndroidBounds);
      if (isAndroid && touch && previousTouchCapture !== undefined) touch.capture = previousTouchCapture;
      this.scale.off(Phaser.Scale.Events.RESIZE, this.handleResize, this);
      this.events.off(Phaser.Scenes.Events.PRE_RENDER, this.updateCameraFilters, this);
      this.game.canvas.removeEventListener('wheel', this.handleCanvasWheel);
      for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
        this.game.canvas.removeEventListener(type, this.handleCanvasGesture);
      }
      if (mouse && previousPreventDefaultWheel !== undefined) mouse.preventDefaultWheel = previousPreventDefaultWheel;
    });
    this.showMainMenu();
    if (isAndroid) {
      void Promise.all([
        App.addListener('backButton', () => this.handleAndroidBack()),
        App.addListener('appStateChange', ({ isActive }) => this.handleAndroidState(isActive))
      ]).then(listeners => {
        const dispose = () => {
          for (const listener of listeners) {
            void listener.remove().catch(error => console.error('[GameScene] Failed to remove Android listener', error));
          }
        };
        if (!this.sys.isActive()) dispose();
        else this.events.once(Phaser.Scenes.Events.SHUTDOWN, dispose);
      }).catch(error => {
        console.error('[GameScene] Failed to initialize Android lifecycle', error);
        this.statusText.setText('Android lifecycle initialization failed. Restart the app.').setColor('#ff8888');
      });
    }
  }

  private handleAndroidState(active: boolean) {
    this.foreground = active;
    this.touchZoom.reset();
    this.androidHud?.cancelTouches();
    this.cancelRocketTargetSelection();
    if (active && this.room?.connection && !this.room.connection.isOpen && !this.reconnecting) {
      if (this.room.state.phase === 'started') void this.reconnectToRoom(this.room);
      else this.backToMainMenu('Connection lost. Please join the lobby again.');
    }
  }

  private handleAndroidBack() {
    if (document.activeElement instanceof HTMLInputElement) {
      document.activeElement.blur();
      return;
    }
    if (this.weaponSelection) {
      this.cancelRocketTargetSelection();
      return;
    }
    if (this.botDropdown && this.room) {
      this.botDropdown = null;
      this.showWaitingLobby(this.room.state);
      return;
    }
    if (this.isMatchActive()) {
      if (window.confirm('Leave this match?')) this.backToMainMenu();
    } else if (this.room) this.backToMainMenu();
    else if (this.menuScreen === 'create') this.showLobbyMenu();
    else if (this.menuScreen !== 'main') this.showMainMenu();
    else void App.exitApp().catch(error => console.error('[GameScene] Failed to close Android app', error));
  }

  private setAndroidLayout(arena: boolean, menuHeight = 760, waiting = false) {
    if (!isAndroid) return;
    setAndroidPresentation(arena, menuHeight, waiting);
    if (this.input.manager.touch) this.input.manager.touch.capture = arena;
    const container = document.getElementById('game-container')!;
    this.scale.getParentBounds();
    this.scale.resize(container.clientWidth, container.clientHeight);
  }

  /** Stops the camera following the local player and resets it to the origin, for menu/lobby screens with no arena. */
  private resetCamera() {
    this.cameras.main.stopFollow();
    this.cameras.main.setZoom(DEFAULT_ZOOM);
    this.cameras.main.setScroll(0, 0);
    this.touchZoom.reset();
  }

  private isMatchActive() {
    return this.foreground && this.arenaStarted && !this.resultsShown && this.room?.state.phase === 'started';
  }

  private isZoomablePoint(point: { x: number; y: number }) {
    if (point.x < 0 || point.x >= this.scale.width || point.y < 0 ||
        point.y >= this.scale.height - (isAndroid ? 0 : GameScene.HUD_BAR_HEIGHT) || this.fog?.contains(point)) return false;
    return ![this.statusText, this.arenaTitle, this.rocketTargetHint].some(
      element => element?.visible && element.getBounds().contains(point.x, point.y)
    );
  }

  private readonly handleCanvasWheel = (event: WheelEvent) => {
    if (this.waitingLayout && !this.botDropdown && !event.ctrlKey && event.deltaY !== 0) {
      const direction = Math.sign(event.deltaY);
      if (this.waitingLayout.scrollLimit > 0) {
        this.scrollWaitingLobby(direction * LOBBY_ROW_HEIGHT);
      } else {
        const x = this.scale.transformX(event.pageX);
        const y = this.scale.transformY(event.pageY);
        const { panels, panelWidth, panelHeight } = this.waitingLayout;
        const team = (['red', 'blue'] as const).find(team => {
          const panel = panels[team];
          return x >= panel.x && x <= panel.x + panelWidth && y >= panel.y && y <= panel.y + panelHeight;
        });
        if (!team) return;
        this.scrollRoster(team, direction);
      }
      event.preventDefault();
      return;
    }
    if (!this.isMatchActive() || event.ctrlKey || event.deltaY === 0) return;
    const point = { x: this.scale.transformX(event.pageX), y: this.scale.transformY(event.pageY) };
    if (!this.isZoomablePoint(point)) return;
    this.cameras.main.setZoom(wheelZoom(this.cameras.main.zoom, event.deltaY, this.scale));
    event.preventDefault();
  };

  private readonly handleCanvasGesture = (event: Event) => {
    if (this.isMatchActive()) event.preventDefault();
  };

  private handlePointerDown(pointer: Phaser.Input.Pointer) {
    if (!pointer.wasTouch) {
      this.handlePointerClick(pointer);
      return;
    }
    if (!this.isMatchActive() && !isAndroid) return;
    const touchCount = 'touches' in pointer.event ? pointer.event.touches.length : 1;
    this.touchZoom.start(pointer.id, pointer, this.isMatchActive() && this.isZoomablePoint(pointer), this.cameras.main.zoom, touchCount);
  }

  private handlePointerDownOutside(pointer: Phaser.Input.Pointer) {
    if (!pointer.wasTouch || (!this.isMatchActive() && !isAndroid)) return;
    const touchCount = 'touches' in pointer.event ? pointer.event.touches.length : 1;
    this.touchZoom.start(pointer.id, pointer, false, this.cameras.main.zoom, touchCount);
  }

  private handlePointerMove(pointer: Phaser.Input.Pointer) {
    if (!pointer.wasTouch || !this.isMatchActive()) return;
    const zoom = this.touchZoom.move(pointer.id, pointer, this.isZoomablePoint(pointer), this.cameras.main.zoom, this.scale);
    if (zoom !== null) this.cameras.main.setZoom(zoom);
  }

  private handlePointerUp(pointer: Phaser.Input.Pointer) {
    this.finishTouch(pointer, false);
  }

  private handlePointerUpOutside(pointer: Phaser.Input.Pointer) {
    this.finishTouch(pointer, true);
  }

  private finishTouch(pointer: Phaser.Input.Pointer, outside: boolean) {
    if (!pointer.wasTouch) return;
    const remaining = 'touches' in pointer.event ? pointer.event.touches.length : 0;
    const tap = this.touchZoom.end(pointer.id, outside || pointer.wasCanceled, remaining);
    if (tap && this.isMatchActive() && this.isZoomablePoint(pointer)) this.handlePointerClick(pointer);
  }

  private isHudTouchTap(pointer: Phaser.Input.Pointer, target: Phaser.GameObjects.Rectangle) {
    return pointer.wasTouch && !pointer.wasCanceled && this.touchZoom.canTap(pointer.id) &&
      target.getBounds().contains(pointer.downX, pointer.downY);
  }

  private updateCameraFilters() {
    const uiCamera = this.uiCamera;
    if (!uiCamera) return;
    const worldCamera = this.cameras.main;
    const cameraMask = worldCamera.id | uiCamera.id;
    const menuElements = new Set<Phaser.GameObjects.GameObject>(this.menuElements);
    for (const object of this.children.list) {
      const screenSpace = menuElements.has(object) ||
        ('scrollFactorX' in object && object.scrollFactorX === 0 &&
         'scrollFactorY' in object && object.scrollFactorY === 0);
      const ignoredCamera = screenSpace ? worldCamera.id : uiCamera.id;
      object.cameraFilter = (object.cameraFilter & ~cameraMask) | ignoredCamera;
    }
  }

  private loadStoredName(): string {
    try {
      return window.localStorage.getItem(GameScene.NAME_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  }

  private saveStoredName(name: string) {
    try {
      window.localStorage.setItem(GameScene.NAME_STORAGE_KEY, name);
    } catch {
      // ignore storage errors (private mode, quota, etc.)
    }
  }

  private showMainMenu(message = '') {
    this.menuScreen = 'main';
    this.setAndroidLayout(false);
    this.resetCamera();
    this.destroyMenuElements();
    if (!this.playerName) this.playerName = this.loadStoredName();
    this.addMenuText(400, 140, 'GOONBASH', 42, '#ffffff', true);
    this.addMenuText(400, 195, 'Enter your name to continue', 18, '#aaaaff');
    this.createNameInput(this.playerName);
    const validationText = this.addMenuText(400, 300, message, 16, '#ff8888');
    this.addButton(400, 360, 200, 44, 'CONTINUE', () => {
      const name = (this.nameInputEl?.value ?? '').trim().slice(0, GameScene.MAX_NAME_LENGTH);
      if (!name) {
        validationText.setText('Please enter a name to continue.');
        return;
      }
      this.playerName = name;
      this.saveStoredName(name);
      this.showLobbyMenu();
    });
  }

  private createNameInput(initialValue: string, gameName = false) {
    const container = document.getElementById('game-container');
    if (!container) throw new Error('Missing game-container for name input');
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = gameName ? 48 : GameScene.MAX_NAME_LENGTH;
    input.value = initialValue;
    input.placeholder = gameName ? 'Game name' : 'Your name';
    input.setAttribute('aria-label', input.placeholder);
    Object.assign(input.style, {
      position: 'absolute',
      left: '50%',
      top: 'calc(50% - 40px)',
      transform: 'translateX(-50%)',
      width: gameName ? '280px' : '200px',
      height: '32px',
      fontSize: '16px',
      padding: '4px 8px',
      boxSizing: 'border-box'
    });
    if (isAndroid) {
      input.style.top = '236px';
      input.style.height = '48px';
      input.enterKeyHint = gameName ? 'done' : 'next';
    }
    container.appendChild(input);
    input.focus();
    this.nameInputEl = input;
  }

  private removeNameInput() {
    this.nameInputEl?.remove();
    this.nameInputEl = null;
  }

  private backToMainMenu(message = '') {
    if (this.leavingRoom) return;
    this.leavingRoom = true;
    this.reconnecting = false;
    this.reconnectController?.abort();
    this.reconnectController = undefined;
    const room = this.room;
    if (room) {
      room.removeAllListeners();
      void room.leave().catch((error) => console.error('[GameScene] Failed to leave game room', error));
    }
    this.arenaStarted = false;
    this.resultsShown = false;
    this.botDropdown = null;
    this.rosterOffsets = { red: 0, blue: 0 };
    this.lobbyScroll = 0;
    this.resultPages = { red: 0, blue: 0 };
    this.clearArenaPresentation();
    this.room = undefined as unknown as Room<GameState>;
    this.leavingRoom = false;
    this.showMainMenu(message);
  }

  private showLobbyMenu(message = '') {
    this.menuScreen = 'lobbies';
    this.setAndroidLayout(false);
    this.resetCamera();
    this.destroyMenuElements();
    this.addMenuText(400, 90, 'GOONBASH', 42, '#ffffff', true);
    this.addMenuText(400, 140, 'Choose a game or create your own', 18, '#aaaaff');
    this.addMenuText(245, 205, 'AVAILABLE GAMES', 16, '#00ff88', true);
    this.addButton(700, 205, 190, 44, 'CREATE GAME', () => this.showCreateLobby());
    this.addButton(520, 205, 100, 36, 'REFRESH', () => this.showLobbyMenu());
    this.addButton(730, 30, 130, 34, 'MAIN MENU', () => this.showMainMenu());
    const listStatus = this.addMenuText(400, 275, message || 'Loading games...', 18, '#c8c8d8');
    void this.loadLobbies(listStatus, this.menuRevision, message);
  }

  private async loadLobbies(listStatus: Phaser.GameObjects.Text, revision: number, message: string) {
    try {
      const response = await fetch(`${this.backendHttpUrl}/lobbies`);
      if (!response.ok) throw new Error(`Lobby request failed (${response.status})`);
      const data = await response.json() as { lobbies: LobbyInfo[] };
      if (revision !== this.menuRevision) return;
      if (isAndroid) this.setAndroidLayout(false, Math.max(760, 320 + data.lobbies.length * 58));
      listStatus.destroy();
      if (message) this.addMenuText(400, 245, message, 13, '#ffaaaa');
      if (data.lobbies.length === 0) {
        this.addMenuText(400, 285, 'No games available yet.', 18, '#c8c8d8');
        return;
      }
      data.lobbies.forEach((lobby, index) => {
        const y = 275 + index * 58;
        this.addMenuText(220, y, lobby.name, 18, '#ffffff');
        this.addMenuText(470, y, `${lobby.players}/${lobby.maxPlayers} players`, 16, '#aaaaff');
        this.addButton(700, y, 130, 36, 'JOIN', () => void this.joinLobby(lobby), lobby.status === 'waiting');
      });
    } catch (error) {
      console.error('[GameScene] Failed to load lobbies', error);
      if (revision !== this.menuRevision) return;
      listStatus.setText('Could not load games. Is the server running?');
      listStatus.setColor('#ff8888');
      this.addButton(400, 330, 140, 36, 'RETRY', () => this.showLobbyMenu());
    }
  }

  private showCreateLobby(initialName = '', message = '') {
    this.menuScreen = 'create';
    this.setAndroidLayout(false);
    this.resetCamera();
    this.destroyMenuElements();
    this.addMenuText(400, 140, 'CREATE GAME', 32, '#ffffff', true);
    this.addMenuText(400, 195, 'Choose a name. It cannot be changed later.', 17, '#aaaaff');
    this.createNameInput(initialName, true);
    const validation = this.addMenuText(400, 305, message, 15, '#ffaaaa');
    let submitting = false;
    const confirm = this.addButton(400, 360, 220, 44, 'CREATE GAME', () => {
      if (submitting) return;
      const name = normalizeLobbyName(this.nameInputEl?.value);
      if (!name) {
        validation.setText(LOBBY_NAME_ERROR);
        return;
      }
      submitting = true;
      confirm.disableInteractive();
      cancel.disableInteractive();
      if (this.nameInputEl) this.nameInputEl.disabled = true;
      validation.setText('Creating game...').setColor('#aaaaff');
      void this.createLobby(name);
    });
    const cancel = this.addButton(400, 420, 220, 38, 'CANCEL', () => {
      if (!submitting) this.showLobbyMenu();
    });
  }

  private async createLobby(name: string) {
    const revision = this.menuRevision;
    try {
      const response = await fetch(`${this.backendHttpUrl}/lobbies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      });
      if (!response.ok) {
        const error = await response.json() as { error: string };
        throw new Error(error.error || `Create lobby failed (${response.status})`);
      }
      const data = await response.json() as { lobby: LobbyInfo };
      if (revision !== this.menuRevision) return;
      await this.connectToLobby(data.lobby);
    } catch (error) {
      console.error('[GameScene] Failed to create lobby', error);
      if (revision === this.menuRevision) this.showCreateLobby(name, error instanceof Error ? error.message : 'Could not create the game. Please try again.');
    }
  }

  private async joinLobby(lobby: LobbyInfo) {
    try {
      await this.connectToLobby(lobby);
    } catch (error) {
      console.error('[GameScene] Failed to join lobby', error);
      this.showLobbyMenu('This game is no longer available. Refresh and try again.');
    }
  }

  private async connectToLobby(lobby: LobbyInfo) {
    this.resultsShown = false;
    this.lobbyError = '';
    this.resultPages = { red: 0, blue: 0 };
    this.resultSorts = {
      red: { stat: 'kills', direction: 'desc' },
      blue: { stat: 'kills', direction: 'desc' }
    };
    this.client = new Client(this.backendWsUrl);
    this.room = await this.client.joinOrCreate<GameState>('game_room', { lobbyId: lobby.id, playerName: this.playerName });
    this.attachRoom(this.room);
  }

  private attachRoom(room: Room<GameState>, showLobbyImmediately = true) {
    const connectedRoom = room;
    room.onLeave(() => {
      if (this.room !== connectedRoom || this.leavingRoom || !this.sys.isActive()) return;
      if (this.arenaStarted && connectedRoom.state.phase === 'started') {
        void this.reconnectToRoom(connectedRoom);
      } else {
        this.backToMainMenu('Connection lost. Please join the lobby again.');
      }
    });
    room.onMessage(INVALID_TARGET_MESSAGE, (message: InvalidTargetMessage) => {
      if (this.room !== connectedRoom) return;
      if (message.action === 'rescue') {
        this.statusText.setText(RESCUE_REJECTION_TEXT[message.reason]).setColor('#ffbb88');
        return;
      }
      if (message.action === 'mortar') {
        this.statusText.setText(MORTAR_REJECTION_TEXT[message.reason]).setColor('#ffbb88');
        return;
      }
      if (message.action === 'barricade') {
        this.statusText.setText(BARRICADE_REJECTION_TEXT[message.reason]).setColor('#ffbb88');
        return;
      }
      if (message.action === 'shockshot') {
        this.statusText.setText('Choose a visible living enemy within 650 range.').setColor('#ffbb88');
        return;
      }
      this.attackMarkers.forEach(({ graphics }) => {
        this.tweens.killTweensOf(graphics);
        graphics.destroy();
      });
      this.attackMarkers = [];
      this.cancelRocketTargetSelection();
      this.statusText.setText('Target is no longer visible or valid.').setColor('#ffbb88');
    });
    room.onMessage(MORTAR_IMPACT_MESSAGE, (message: MortarImpactMessage) => {
      if (this.room === connectedRoom && this.arenaStarted && !this.resultsShown) this.showMortarImpact(message);
    });
    room.onMessage(LOBBY_ACTION_ERROR, (error: { message: string }) => {
      if (this.room !== connectedRoom) return;
      this.lobbyError = error.message;
      this.statusText.setText(error.message).setColor('#ffbb88');
      if (isPreMatch(this.room.state.phase)) this.showWaitingLobby(this.room.state);
    });
    this.statusText.setText(`Connected | ${room.sessionId}`);
    this.statusText.setColor('#44ff88');
    this.destroyMenuElements();
    room.state.tanks.onAdd((tank, sessionId) => {
      if (this.room === connectedRoom && this.arenaStarted) this.upsertTank(tank, sessionId);
    });
    room.state.tanks.onRemove((_tank, sessionId) => {
      if (this.room === connectedRoom && this.arenaStarted) this.removeTank(sessionId);
    });
    room.state.minions.forEach((minion, id) => this.upsertMinion(minion, id));
    room.state.minions.onAdd((minion, id) => {
      if (this.room === connectedRoom && this.arenaStarted) this.upsertMinion(minion, id);
    });
    room.state.minions.onRemove((_minion, id) => {
      if (this.room === connectedRoom && this.arenaStarted) this.removeMinion(id);
    });
    room.state.towers.onAdd((tower, id) => {
      if (this.room === connectedRoom && this.arenaStarted) this.upsertTower(tower, id);
    });
    room.state.towers.onRemove((_tower, id) => {
      if (this.room === connectedRoom && this.arenaStarted) this.removeTower(id);
    });
    room.state.bases.onAdd((base, id) => {
      if (this.room === connectedRoom && this.arenaStarted) this.upsertBase(base, id);
    });
    room.state.bases.onRemove((_base, id) => {
      if (this.room === connectedRoom && this.arenaStarted) this.removeBase(id);
    });
    room.state.projectiles.forEach((projectile, id) => this.upsertProjectile(projectile, id));
    room.state.projectiles.onAdd((projectile, id) => {
      if (this.room === connectedRoom && this.arenaStarted) this.upsertProjectile(projectile, id);
    });
    room.state.projectiles.onRemove((_projectile, id) => {
      if (this.room === connectedRoom && this.arenaStarted) this.removeProjectile(id);
    });
    room.state.protectionDomes.onAdd((dome, id) => {
      if (this.room === connectedRoom && this.arenaStarted) this.upsertProtectionDome(dome, id);
    });
    room.state.protectionDomes.onRemove((_dome, id) => {
      if (this.room === connectedRoom && this.arenaStarted) this.removeProtectionDome(id);
    });
    room.state.barricades.forEach((barricade, id) => this.upsertBarricade(barricade, id));
    room.state.barricades.onAdd((barricade, id) => {
      if (this.room === connectedRoom && this.arenaStarted) this.upsertBarricade(barricade, id);
    });
    room.state.barricades.onRemove((_barricade, id) => {
      if (this.room === connectedRoom && this.arenaStarted) this.removeBarricade(id);
    });
    room.onStateChange((state) => {
      if (this.room !== connectedRoom) return;
      if (this.resultsShown) return;
      if (isPreMatch(state.phase)) {
        this.showWaitingLobby(state);
        return;
      }
      this.botDropdown = null;
      if (state.phase === 'ended') {
        this.showMatchResults(state);
        return;
      }
      this.rebuildVision();
      if (state.phase === 'started' && !this.arenaStarted) {
        this.createArena(state.lobbyName);
        this.arenaStarted = true;
        state.tanks?.forEach((tank: any, sessionId: string) => this.upsertTank(tank, sessionId));
        state.bases?.forEach((base: any, id: string) => this.upsertBase(base, id));
        state.towers?.forEach((tower: any, id: string) => this.upsertTower(tower, id));
        state.barricades?.forEach((barricade: Barricade, id: string) => this.upsertBarricade(barricade, id));
      }
      if (this.arenaStarted && state.tanks && typeof state.tanks.forEach === 'function') {
        state.tanks.forEach((tank: any, sessionId: string) => this.upsertTank(tank, sessionId));
      }
      if (this.arenaStarted && state.minions && typeof state.minions.forEach === 'function') {
        state.minions.forEach((minion: any, id: string) => this.upsertMinion(minion, id));
      }
      if (this.arenaStarted && state.projectiles && typeof state.projectiles.forEach === 'function') {
        state.projectiles.forEach((projectile: any, id: string) => this.upsertProjectile(projectile, id));
      }
      if (this.arenaStarted && state.protectionDomes && typeof state.protectionDomes.forEach === 'function') {
        state.protectionDomes.forEach((dome: any, id: string) => this.upsertProtectionDome(dome, id));
      }
      if (this.arenaStarted && state.barricades && typeof state.barricades.forEach === 'function') {
        state.barricades.forEach((barricade: Barricade, id: string) => this.upsertBarricade(barricade, id));
      }
      if (this.arenaStarted && state.bases && typeof state.bases.forEach === 'function') {
        state.bases.forEach((base: any, id: string) => this.upsertBase(base, id));
      }
      if (this.arenaStarted && state.towers && typeof state.towers.forEach === 'function') {
        state.towers.forEach((tower: any, id: string) => this.upsertTower(tower, id));
      }
      this.applyVisibility();
      this.refreshFog();
    });
    if (showLobbyImmediately && isPreMatch(room.state.phase)) this.showWaitingLobby(room.state);
  }

  private async reconnectToRoom(disconnectedRoom: Room<GameState>) {
    if (this.reconnecting) return;
    this.reconnecting = true;
    const controller = new AbortController();
    this.reconnectController = controller;
    const token = disconnectedRoom.reconnectionToken;
    const deadline = Date.now() + 29_000;
    let delay = 250;
    this.clearArenaPresentation();
    this.arenaStarted = false;
    this.statusText.setText('Connection lost. Reconnecting...');
    this.statusText.setColor('#ffcc77');

    while (this.reconnecting && !controller.signal.aborted && !this.leavingRoom && this.sys.isActive() && Date.now() < deadline) {
      try {
        const attemptDeadline = Math.min(deadline, Date.now() + 2000);
        const room = await reconnectWithinDeadline(
          () => this.client.reconnect<GameState>(token, GameState),
          attemptDeadline,
          controller.signal,
          lateRoom => void lateRoom.leave().catch(error => console.error('[GameScene] Failed to close late reconnect', error))
        );
        if (controller.signal.aborted || this.leavingRoom || !this.sys.isActive() || this.room !== disconnectedRoom) {
          void room.leave().catch(error => console.error('[GameScene] Failed to close stale reconnect', error));
          this.reconnecting = false;
          if (this.reconnectController === controller) this.reconnectController = undefined;
          return;
        }
        this.room = room;
        this.reconnecting = false;
        this.reconnectController = undefined;
        this.attachRoom(room, false);
        return;
      } catch {
        if (controller.signal.aborted || Date.now() + delay >= deadline) break;
        await new Promise<void>(resolve => globalThis.setTimeout(resolve, Math.min(delay, deadline - Date.now())));
        delay = Math.min(delay * 2, 2000);
      }
    }

    const shouldReturnToMenu = this.reconnecting && !controller.signal.aborted && !this.leavingRoom
      && this.sys.isActive() && this.room === disconnectedRoom;
    this.reconnecting = false;
    if (this.reconnectController === controller) this.reconnectController = undefined;
    if (shouldReturnToMenu) {
      this.statusText.setText('Reconnection failed. Returning to the main menu.');
      this.statusText.setColor('#ff8888');
      this.backToMainMenu('Reconnection failed. Please join a game again.');
    }
  }

  private createArena(lobbyName: string) {
    this.setAndroidLayout(true);
    this.clearArenaPresentation();
    this.resetCamera();
    this.cameras.main.setZoom(clampZoom(DEFAULT_ZOOM, this.scale));
    this.destroyMenuElements();
    this.createTilemap();
    this.arenaTitle = this.add.text(this.viewportX(400), isAndroid ? 50 : 20, lobbyName, {
      color: '#ffffff', fontSize: isAndroid ? '16px' : '24px', fontStyle: 'bold'
    })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(1500)
      .setScale(this.viewportScale());
    if (isAndroid) this.fitMenuText(this.arenaTitle, lobbyName, Math.max(0, this.scale.width - 180));
    this.createAbilityHud();
    this.fog = new FogPresentation(this);
    this.rebuildVision();
    this.refreshFog();
  }

  /** Creates the tilemap-based arena background from the preloaded Tiled JSON and texture assets. */
  private createTilemap() {
    const map = this.make.tilemap({ key: 'arena-map' });
    const grassTileset = map.addTilesetImage('grass', 'grass');
    if (grassTileset) {
      const layer = map.createLayer('ground', grassTileset);
      if (layer) {
        layer.setDepth(-1);
        this.arenaBackgroundObjects.push(layer);
      }
    }
    this.drawLaneStreets();
  }

  private drawLaneStreets() {
    const lanes = ARENA_LANES;
    const roadWidth = LANE_ROAD_WIDTH;
    const borderWidth = LANE_BORDER_WIDTH;
    const textureKey = 'lane-roads';
    if (this.textures.exists(textureKey)) this.textures.remove(textureKey);
    const roadTexture = this.textures.createCanvas(textureKey, GameScene.WORLD_WIDTH, GameScene.WORLD_HEIGHT);
    if (!roadTexture) throw new Error('Could not create lane road texture');

    const stoneSource = this.textures.get('cobblestone').getSourceImage();
    if (!(stoneSource instanceof HTMLImageElement) && !(stoneSource instanceof HTMLCanvasElement)) {
      throw new Error('Cobblestone texture source is not a drawable image');
    }
    const tileCanvas = document.createElement('canvas');
    tileCanvas.width = 64;
    tileCanvas.height = 64;
    const tileContext = tileCanvas.getContext('2d');
    if (!tileContext) throw new Error('Could not create cobblestone pattern canvas');
    tileContext.drawImage(stoneSource, 0, 0, 64, 64, 0, 0, 64, 64);

    const context = roadTexture.context;
    const cobblestonePattern = context.createPattern(tileCanvas, 'repeat');
    if (!cobblestonePattern) throw new Error('Could not create repeating cobblestone pattern');

    const traceLanes = () => {
      for (const lane of lanes) {
        context.moveTo(lane[0].x, lane[0].y);
        for (let index = 1; index < lane.length; index += 1) {
          context.lineTo(lane[index].x, lane[index].y);
        }
      }
    };

    context.beginPath();
    traceLanes();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.lineWidth = borderWidth;
    context.strokeStyle = '#403a32';
    context.stroke();

    context.beginPath();
    traceLanes();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.lineWidth = roadWidth;
    context.strokeStyle = cobblestonePattern;
    context.stroke();

    roadTexture.refresh();
    this.arenaBackgroundObjects.push(
      this.add.image(GameScene.WORLD_WIDTH / 2, GameScene.WORLD_HEIGHT / 2, textureKey).setDepth(-0.5)
    );
  }

  private clearArenaPresentation() {
    this.destroyRespawnCountdown();
    this.fog?.destroy();
    this.fog = undefined;
    this.vision = new TeamVision('', []);
    this.visibleEntities.clear();
    this.destroyAbilityHud();
    this.arenaTitle?.destroy();
    this.arenaTitle = undefined;
    this.arenaBackgroundObjects.forEach((object) => object.destroy());
    this.arenaBackgroundObjects = [];
    if (this.textures.exists('lane-roads')) this.textures.remove('lane-roads');
    this.tankSprites.forEach((sprite) => sprite.destroy());
    this.tankSprites.clear();
    this.tankTargets.clear();
    this.tankNameTexts.forEach((text) => text.destroy());
    this.tankNameTexts.clear();
    this.minionSprites.forEach((sprite) => sprite.destroy());
    this.minionSprites.clear();
    this.baseSprites.forEach(({ fort }) => fort.destroy());
    this.baseSprites.clear();
    this.baseProtectionLabels.forEach((label) => label.destroy());
    this.baseProtectionLabels.clear();
    this.baseMuzzleFlashes.forEach((flash) => {
      this.tweens.killTweensOf(flash);
      flash.destroy();
    });
    this.baseMuzzleFlashes.clear();
    this.baseShotCounts.clear();
    this.towerSprites.forEach(({ outpost, ruin }) => {
      outpost?.destroy();
      ruin?.destroy();
    });
    this.towerSprites.clear();
    this.towerMuzzleFlashes.forEach((flash) => {
      this.tweens.killTweensOf(flash);
      flash.destroy();
    });
    this.towerMuzzleFlashes.clear();
    this.towerShotCounts.clear();
    this.projectileSprites.forEach((sprite) => sprite.destroy());
    this.projectileSprites.clear();
    this.clearMortarPresentation();
    this.clearProtectionDomePresentation();
    this.clearBarricadePresentation();
    this.healthBars.forEach(({ bg, fill }) => {
      bg.destroy();
      fill.destroy();
    });
    this.healthBars.clear();
    this.attackMarkers.forEach(({ graphics }) => {
      this.tweens.killTweensOf(graphics);
      graphics.destroy();
    });
    this.attackMarkers = [];
  }

  private showMatchResults(state: GameState) {
    if (!this.room) return;
    this.menuScreen = 'results';
    this.setAndroidLayout(false);
    this.destroyRespawnCountdown();
    this.resultsShown = true;
    this.arenaStarted = true;
    this.resetCamera();
    this.destroyAbilityHud();
    this.clearMortarPresentation();
    this.clearProtectionDomePresentation();
    this.clearBarricadePresentation();
    this.fog?.destroy();
    this.fog = undefined;
    this.destroyMenuElements();

    const background = this.add.rectangle(0, 0, this.scale.width, this.scale.height, 0x0a0d13, 0.97)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(3000);
    this.menuBackground = background;
    this.menuElements.push(background);

    const localStats = state.playerStats.get(this.room.sessionId);
    const localTank = state.tanks.get(this.room.sessionId);
    const localTeam = localStats?.team ?? localTank?.team;
    const isVictory = localTeam === state.winnerTeam;
    this.addMenuText(400, 58, isVictory ? 'VICTORY' : 'DEFEAT', 38, isVictory ? '#7dff9b' : '#ff8585', true);
    this.addMenuText(400, 105, `${state.lobbyName} · Winner: ${String(state.winnerTeam).toUpperCase()}`, 16, '#c8d4e2');
    this.addMenuText(400, 133, 'Select a column to sort; select it again to reverse the order', 13, '#9ba9bb');

    const teamPlayers: Record<'red' | 'blue', MatchPlayerStats[]> = { red: [], blue: [] };
    state.playerStats.forEach((player) => {
      if (player.team === 'red' || player.team === 'blue') teamPlayers[player.team].push(player);
    });

    this.renderTeamResults('red', teamPlayers.red, 200, localStats);
    this.renderTeamResults('blue', teamPlayers.blue, 600, localStats);
    this.addButton(400, 550, 210, 42, 'RETURN TO MAIN MENU', () => this.backToMainMenu());
  }

  private renderTeamResults(
    team: 'red' | 'blue',
    players: MatchPlayerStats[],
    centerX: number,
    localStats?: MatchPlayerStats
  ) {
    const color = team === 'red' ? '#ff8585' : '#87aaff';
    const sort = this.resultSorts[team];
    const sortedPlayers = sortMatchResults(players, sort);
    this.addMenuText(centerX, 168, `${team.toUpperCase()} TEAM`, 17, color, true);
    const columns: Array<{ stat: SortableMatchStat; label: string; offsetX: number }> = [
      { stat: 'kills', label: 'KILLS', offsetX: 25 },
      { stat: 'level', label: 'LEVEL', offsetX: 95 },
      { stat: 'damageDealt', label: 'DAMAGE', offsetX: 165 }
    ];
    this.addMenuText(centerX - 125, 198, 'PLAYER', 12, '#c8d4e2', true);
    columns.forEach(({ stat, label, offsetX }) => {
      const active = sort.stat === stat;
      const direction = sort.direction === 'desc' ? ' DESC' : ' ASC';
      const heading = this.add.text(this.viewportX(centerX + offsetX), this.viewportY(198), `${label}${active ? direction : ''}`, {
        color: active ? '#ffffff' : '#9ba9bb',
        fontSize: '11px',
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(3002).setScale(this.viewportScale()).setInteractive({ useHandCursor: true });
      heading.on('pointerdown', () => {
        if (isAndroid) return;
        this.resultSorts[team] = nextMatchResultsSort(this.resultSorts[team], stat);
        this.showMatchResults(this.room.state);
      });
      if (isAndroid) {
        heading.setInteractive(new Phaser.Geom.Rectangle(
          heading.width / 2 - 28, heading.height / 2 - 24, 56, 48
        ), Phaser.Geom.Rectangle.Contains);
        heading.on('pointerup', (pointer: Phaser.Input.Pointer) => {
          const hitBounds = new Phaser.Geom.Rectangle(heading.x - 28, heading.y - 24, 56, 48);
          if (!pointer.wasCanceled && this.touchZoom.canTap(pointer.id) &&
            hitBounds.contains(pointer.downX, pointer.downY)) {
            this.resultSorts[team] = nextMatchResultsSort(this.resultSorts[team], stat);
            this.showMatchResults(this.room.state);
          }
        });
      }
      this.menuElements.push(heading);
    });

    if (sortedPlayers.length === 0) {
      this.addMenuText(centerX, 230, 'No players', 13, '#9ba9bb');
      return;
    }

    const resultPage = getMatchResultsPage(sortedPlayers, this.resultPages[team], GameScene.RESULTS_PAGE_SIZE);
    this.resultPages[team] = resultPage.page;
    resultPage.items.forEach((player, index) => {
      const y = 230 + index * 42;
      const isLocalPlayer = player === localStats;
      const rowColor = isLocalPlayer ? '#ffffff' : '#d6deea';
      this.addMenuText(centerX - 125, y, `${player.name}${isLocalPlayer ? ' (You)' : ''}`, 12, rowColor);
      this.addMenuText(centerX + 25, y, String(player.kills), 12, '#ffffff');
      this.addMenuText(centerX + 95, y, String(player.level), 12, '#ffffff');
      this.addMenuText(centerX + 165, y, String(player.damageDealt), 12, '#ffffff');
    });

    if (resultPage.pageCount > 1) {
      this.addButton(centerX - 90, 486, 64, 30, 'PREV', () => {
        this.resultPages[team] = Math.max(0, this.resultPages[team] - 1);
        this.showMatchResults(this.room.state);
      });
      this.addMenuText(centerX, 486, `${resultPage.page + 1} / ${resultPage.pageCount}`, 12, '#c8d4e2');
      this.addButton(centerX + 90, 486, 64, 30, 'NEXT', () => {
        this.resultPages[team] = Math.min(resultPage.pageCount - 1, this.resultPages[team] + 1);
        this.showMatchResults(this.room.state);
      });
    }
  }

  private showWaitingLobby(state: GameState) {
    if (this.arenaStarted || !this.room) return;
    if (this.menuScreen !== 'waiting') this.setAndroidLayout(false, 760, true);
    const managesBots = canManageBots(state, this.room.sessionId);
    if (!managesBots
      || (this.botDropdown && state.tanks.get(this.botDropdown.botId)?.controllerType !== 'bot')) this.botDropdown = null;
    this.menuScreen = 'waiting';
    const { width, height } = this.scale;
    const layout = getWaitingLobbyLayout(width, height);
    const { panelWidth, panelHeight, pageSize, footerTop, scrollBarHeight, scrollLimit } = layout;
    this.lobbyScroll = Math.min(this.lobbyScroll, scrollLimit);
    for (const team of ['red', 'blue'] as const) {
      const count = [...state.tanks.values()].filter(tank => tank.team === team).length;
      this.rosterOffsets[team] = clampRosterOffset(this.rosterOffsets[team], count, pageSize);
    }
    const renderKey = JSON.stringify([
      state.lobbyName, state.phase, state.hostSessionId, state.countdownSeconds, state.countdownCancelReason,
      width, height, this.lobbyScroll, this.lobbyError, this.botDropdown, this.rosterOffsets,
      [...state.tanks].map(([id, tank]) => [id, tank.name, tank.team, tank.role, tank.ready, tank.controllerType, tank.botDifficulty])
    ]);
    if (this.lobbyRenderKey === renderKey) return;
    this.resetCamera();
    this.destroyMenuElements();
    this.waitingLayout = layout;
    this.lobbyRenderKey = renderKey;
    const myTank = state.tanks.get(this.room.sessionId);
    const controls = getLobbyControls(state, this.room.sessionId);
    const countdown = state.phase === 'countdown';
    let dropdownAnchor: { x: number; y: number } | null = null;
    const center = width / 2;
    const title = this.addMenuText(center, 70, state.lobbyName, 24, '#ffffff', true);
    this.fitMenuText(title, state.lobbyName, width - 16);
    this.addMenuText(center, 100, countdown ? `Start in ${state.countdownSeconds}` : 'Choose team and role, then select Bereit', countdown ? 22 : 13, countdown ? '#66ffbb' : '#aaaaff', countdown);
    for (const team of ['red', 'blue'] as const) {
      const { x: left, y: top } = layout.panels[team];
      const x = left + panelWidth / 2;
      const color = team === 'red' ? 0xff6666 : 0x6699ff;
      const players = [...state.tanks].filter(([, tank]) => tank.team === team);
      const panel = this.add.rectangle(x, this.viewportY(top + panelHeight / 2), panelWidth, panelHeight, color, 0.08)
        .setStrokeStyle(2, color, 0.8).setDepth(3000);
      this.menuElements.push(panel);
      this.addMenuText(x, top + 18, `TEAM ${team.toUpperCase()}  (${players.length})`, 17, team === 'red' ? '#ff9999' : '#99bbff', true);
      if (players.length === 0) this.addMenuText(x, top + 60, 'No players yet', 14, '#8899aa');
      const offset = this.rosterOffsets[team];
      players.slice(offset, offset + pageSize).forEach(([id, tank], index) => {
        const y = top + 34 + (index + 0.5) * LOBBY_ROW_HEIGHT;
        const bot = tank.controllerType === 'bot';
        const managedBot = bot && managesBots;
        const right = left + panelWidth - 4;
        const removeX = right - 24;
        const moveX = removeX - 50;
        const statusRight = managedBot ? moveX - 26 : right;
        const roleWidth = panelWidth < 350 ? 72 : 82;
        const roleX = statusRight - 36 - roleWidth / 2;
        const difficultyX = roleX - roleWidth / 2 - 26;
        const name = tank.name.replace(/\s+/g, ' ') + (id === this.room.sessionId ? ' (You)' : '');
        const nameX = left + 4;
        const nameEnd = bot ? difficultyX - 26 : roleX - roleWidth / 2 - 2;
        const nameText = this.addMenuText(nameX, y, name, 12, '#e0e7ef').setOrigin(0, 0.5);
        this.fitMenuText(nameText, name, Math.max(0, nameEnd - nameX));
        const role = this.resolveRoleVisual(tank.role).label;
        if (!managedBot) {
          this.addMenuText(roleX, y, role, 11, '#b4c6da');
          if (bot) this.addMenuText(difficultyX, y, tank.botDifficulty, 11, '#b4c6da');
        }
        this.addMenuText(statusRight, y, tank.ready ? 'Bereit' : 'Wartet', 10, tank.ready ? '#44ff88' : '#8899aa').setOrigin(1, 0.5);
        if (tank.ready) {
          const check = this.add.graphics({ x: statusRight - 29, y: this.viewportY(y) })
            .lineStyle(1.5, 0x44ff88).beginPath().moveTo(-4, 0).lineTo(-1, 3).lineTo(4, -3).strokePath().setDepth(3002);
          this.menuElements.push(check);
        }
        if (managedBot) {
          for (const [field, label, buttonX, width] of [
            ['difficulty', `${tank.botDifficulty} v`, difficultyX, 48],
            ['role', `${role} v`, roleX, roleWidth]
          ] as const) {
            this.addButton(buttonX, y, width, 48, label, () => {
              const current = this.room.state.tanks.get(id);
              if (!canManageBots(this.room.state, this.room.sessionId) || current?.controllerType !== 'bot') return;
              this.botDropdown = this.botDropdown?.botId === id && this.botDropdown.field === field ? null : { botId: id, field, page: 0 };
              this.showWaitingLobby(this.room.state);
            }, true, 10);
            if (this.botDropdown?.botId === id && this.botDropdown.field === field) dropdownAnchor = { x: buttonX, y: this.viewportY(y) };
          }
          const move = this.addButton(moveX, y, 48, 48, team === 'red' ? '>>' : '<<', () => {
            const request = getBotMoveRequest(this.room.state, this.room.sessionId, id);
            if (!request) return;
            this.lobbyError = '';
            this.room.send('change_bot_team', request);
          });
          this.describeLobbyAction(move, team === 'red' ? 'Zu Team Blau wechseln' : 'Zu Team Rot wechseln', team === 'red' ? 'Zu Blau' : 'Zu Rot');
          const remove = this.addButton(removeX, y, 48, 48, '', () => {
            const request = getBotRemoveRequest(this.room.state, this.room.sessionId, id);
            if (!request) return;
            this.lobbyError = '';
            this.room.send('remove_bot', request);
          });
          this.describeLobbyAction(remove, 'Bot entfernen', 'Entfernen');
          const trash = this.add.graphics({ x: remove.x, y: remove.y - (isAndroid ? 7 : 0) }).setDepth(3002).lineStyle(2, 0xffffff);
          trash.strokeRect(-6, -4, 12, 12).beginPath().moveTo(-8, -5).lineTo(8, -5)
            .moveTo(-3, -5).lineTo(-3, -8).lineTo(3, -8).lineTo(3, -5).strokePath();
          this.menuElements.push(trash);
        }
      });
      if (players.length > pageSize) {
        const y = top + 60 + pageSize * LOBBY_ROW_HEIGHT;
        this.addButton(x - 90, y, 64, 48, 'UP', () => this.scrollRoster(team, -1), offset > 0, 11);
        this.addMenuText(x, y, `${offset + 1}-${Math.min(offset + pageSize, players.length)} / ${players.length}`, 11, '#c8d4e2');
        this.addButton(x + 90, y, 64, 48, 'DOWN', () => this.scrollRoster(team, 1), offset + pageSize < players.length, 11);
      }
      if (managesBots) {
        this.addButton(x, top + 112 + pageSize * LOBBY_ROW_HEIGHT, 140, 48, 'Hinzufuegen', () => {
          const request = getBotAddRequest(this.room.state, this.room.sessionId, team);
          if (!request) return;
          this.lobbyError = '';
          this.room.send('add_bot', request);
        }, state.tanks.size < LOBBY_CAPACITY, 12);
      }
    }
    const sendChoice = (type: string, value: string) => {
      if (getLobbyControls(state, this.room.sessionId).canChoose) {
        this.lobbyError = '';
        this.room.send(type, value);
      }
    };
    const groupWidth = Math.min(width - 16, 600);
    const actionWidth = Math.min(190, groupWidth / 2 - 8);
    this.addButton(center - groupWidth / 4, footerTop + 28, actionWidth, 48, 'JOIN RED', () => sendChoice('change_team', 'red'), controls.canChoose);
    this.addButton(center + groupWidth / 4, footerTop + 28, actionWidth, 48, 'JOIN BLUE', () => sendChoice('change_team', 'blue'), controls.canChoose);
    this.addMenuText(center, footerTop + 64, myTank?.ready ? 'ROLE LOCKED WHILE READY' : 'CHOOSE YOUR ROLE', 14, '#aaaaff', true);
    ROLE_ORDER.forEach((role, index) => {
      const x = center + (index - 1.5) * groupWidth / 4;
      const teamColor = myTank?.team === 'blue' ? 0x4d8dff : 0xff4444;
      this.addRoleCard(x, footerTop + 114, role, myTank?.role === role, teamColor, () => sendChoice('select_role', role), controls.canChoose, Math.min(130, groupWidth / 4 - 4), 72);
    });

    this.addButton(width - 73, 28, 130, 48, 'LEAVE GAME', () => this.backToMainMenu());
    this.addButton(center - groupWidth / 4, footerTop + 178, actionWidth, 48, myTank?.ready ? 'Nicht bereit' : 'Bereit', () => {
      if (getLobbyControls(state, this.room.sessionId).canReady && myTank) {
        this.lobbyError = '';
        this.room.send('set_ready', !myTank.ready);
      }
    }, controls.canReady);
    if (controls.isHost) {
      this.addButton(center + groupWidth / 4, footerTop + 178, actionWidth, 48, 'START GAME', () => {
        if (getLobbyControls(state, this.room.sessionId).canStart) {
          this.lobbyError = '';
          this.room.send('start_game');
        }
      }, controls.canStart);
    } else {
      const host = state.tanks.get(state.hostSessionId)?.name ?? 'Host';
      const label = this.addMenuText(center + groupWidth / 4, footerTop + 178, `Host: ${host}`, 14, '#c8c8d8');
      this.fitMenuText(label, `Host: ${host}`, actionWidth);
    }
    const message = this.lobbyError || (countdown ? 'All choices locked. Leaving cancels the countdown.'
      : state.countdownCancelReason === 'player_left' ? 'Countdown cancelled: a player left. The host must start again.'
      : managesBots && state.tanks.size >= LOBBY_CAPACITY ? 'Lobby is full. Remove a participant to add a bot.'
      : controls.canStart ? 'Everyone is ready. The host can start the countdown.' : 'Waiting for every player, including the host, to be ready.');
    const hint = this.addMenuText(center, footerTop + 215, message, 13, this.lobbyError ? '#ffaaaa' : '#c8c8d8');
    this.fitMenuText(hint, message, width - 16);
    if (scrollBarHeight > 0) {
      const y = height - scrollBarHeight / 2;
      const bar = this.add.rectangle(center, y, width, scrollBarHeight, 0x182431).setDepth(3006).setInteractive();
      this.menuElements.push(bar);
      const step = Math.max(1, height - scrollBarHeight - LOBBY_ROW_HEIGHT);
      this.addButton(center - 75, y + this.lobbyScroll, 136, 48, 'LOBBY UP', () => this.scrollWaitingLobby(-step), this.lobbyScroll > 0, 12, 3007);
      this.addButton(center + 75, y + this.lobbyScroll, 136, 48, 'LOBBY DOWN', () => this.scrollWaitingLobby(step), this.lobbyScroll < scrollLimit, 12, 3007);
    }
    if (this.botDropdown && dropdownAnchor) this.showBotDropdown(this.botDropdown, dropdownAnchor);
    else if (this.botDropdown) this.botDropdown = null;
  }

  private scrollRoster(team: LobbyTeam, delta: number) {
    if (!this.room || !this.waitingLayout) return;
    this.botDropdown = null;
    const count = [...this.room.state.tanks.values()].filter(tank => tank.team === team).length;
    this.rosterOffsets[team] = clampRosterOffset(this.rosterOffsets[team] + delta, count, this.waitingLayout.pageSize);
    this.showWaitingLobby(this.room.state);
  }

  private scrollWaitingLobby(delta: number) {
    if (!this.waitingLayout || !this.room) return;
    this.botDropdown = null;
    this.lobbyScroll = Phaser.Math.Clamp(this.lobbyScroll + delta, 0, this.waitingLayout.scrollLimit);
    this.showWaitingLobby(this.room.state);
  }

  private describeLobbyAction(button: Phaser.GameObjects.Rectangle, label: string, touchLabel: string) {
    button.setName(label);
    if (isAndroid) {
      this.addMenuText(button.x, button.y + this.lobbyScroll + 15, touchLabel, 10, '#ffffff').setDepth(3002);
      return;
    }
    const x = Phaser.Math.Clamp(button.x, 100, this.scale.width - 100);
    const y = button.y >= 45 ? button.y - 36 : button.y + 36;
    const tooltip = this.addMenuText(x, y + this.lobbyScroll, label, 12, '#ffffff');
    tooltip.setBackgroundColor('#182431').setPadding(6, 4).setDepth(3005).setVisible(false);
    button.on('pointerover', () => tooltip.setVisible(true));
    button.on('pointerout', () => tooltip.setVisible(false));
  }

  private showBotDropdown(dropdown: NonNullable<GameScene['botDropdown']>, anchor: { x: number; y: number }) {
    const { width, height } = this.scale;
    const backdrop = this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.2)
      .setDepth(3010).setInteractive();
    this.bindControlAction(backdrop, () => {
      this.botDropdown = null;
      this.showWaitingLobby(this.room.state);
    });
    this.menuElements.push(backdrop);
    const options = dropdown.field === 'role'
      ? ROLE_ORDER.map(role => ({ label: ROLE_VISUALS[role].label, setting: { role } }))
      : BOT_DIFFICULTIES.map(difficulty => ({ label: difficulty, setting: { difficulty } }));
    const scroll = isAndroid ? document.getElementById('android-scroll') : null;
    const canvas = this.game.canvas.getBoundingClientRect();
    const viewport = scroll?.getBoundingClientRect();
    const ratio = canvas.height > 0 ? height / canvas.height : 1;
    const visibleTop = viewport ? Math.max(0, (viewport.top - canvas.top) * ratio) : 0;
    const visibleBottom = viewport ? Math.min(height, (viewport.bottom - canvas.top) * ratio) : height;
    const bounds = getBotDropdownBounds(anchor.x, anchor.y - visibleTop, options.length, width, visibleBottom - visibleTop);
    const page = Math.min(dropdown.page, bounds.pageCount - 1);
    const offset = page * bounds.pageSize;
    const y = visibleTop + bounds.y + this.lobbyScroll;
    options.slice(offset, offset + bounds.pageSize).forEach((option, index) => {
      this.addButton(bounds.x, y + index * bounds.step, bounds.menuWidth, bounds.optionHeight, option.label, () => {
        const request = getBotSettingsRequest(this.room.state, this.room.sessionId, dropdown.botId, option.setting);
        this.botDropdown = null;
        if (request) {
          this.lobbyError = '';
          this.room.send('change_bot_settings', request);
        }
        this.showWaitingLobby(this.room.state);
      }, true, 11, 3012);
    });
    if (bounds.pageCount > 1) {
      for (const [delta, label] of [[-1, 'PREV'], [1, 'NEXT']] as const) {
        const nextPage = page + delta;
        this.addButton(bounds.x + delta * bounds.pagerOffset, y, 48, bounds.optionHeight, label, () => {
          this.botDropdown = { ...dropdown, page: nextPage };
          this.showWaitingLobby(this.room.state);
        }, nextPage >= 0 && nextPage < bounds.pageCount, 11, 3012);
      }
    }
  }

  private fitMenuText(text: Phaser.GameObjects.Text, value: string, width: number) {
    if (text.width <= width) return;
    const chars = Array.from(value);
    while (text.width > width && chars.length > 0) {
      chars.pop();
      text.setText(`${chars.join('')}...`);
    }
    if (text.width > width) text.setText('');
  }

  private addMenuText(x: number, y: number, text: string, fontSize: number, color: string, bold = false) {
    const element = this.add.text(this.viewportX(x), this.viewportY(y), text, {
      color, fontSize: `${fontSize}px`, fontStyle: bold ? 'bold' : 'normal',
      ...(this.waitingLayout ? { fontFamily: 'Arial, sans-serif' } : {})
    }).setOrigin(0.5).setDepth(3001).setScale(this.viewportScale());
    this.menuElements.push(element);
    return element;
  }

  private addButton(x: number, y: number, width: number, height: number, label: string, action: () => void, enabled = true, fontSize = 15, depth = 3001) {
    if (isAndroid) {
      width = Math.max(48, width);
      height = Math.max(48, height);
    }
    x = this.viewportX(x);
    y = this.viewportY(y);
    const button = this.add.rectangle(x, y, width, height, enabled ? 0x245c52 : 0x303b48).setDepth(depth).setScale(this.viewportScale());
    const text = this.add.text(x, y, label, {
      color: enabled ? '#ffffff' : '#8a99aa', fontSize: `${fontSize}px`, fontStyle: 'bold',
      ...(this.waitingLayout ? { fontFamily: 'Arial, sans-serif' } : {})
    }).setOrigin(0.5).setDepth(depth + 1).setScale(this.viewportScale());
    if (enabled) {
      button.setInteractive({ useHandCursor: true });
      button.on('pointerover', () => button.setFillStyle(0x347d6c));
      button.on('pointerout', () => button.setFillStyle(0x245c52));
      this.bindControlAction(button, action);
    }
    this.menuElements.push(button, text);
    return button;
  }

  /** Renders a selectable role preview in the player's team color. */
  private addRoleCard(x: number, y: number, role: Role, selected: boolean, teamColor: number, action: () => void, enabled = true, width = 130, height = 84) {
    x = this.viewportX(x);
    y = this.viewportY(y);
    const visual = ROLE_VISUALS[role];
    const card = this.add.rectangle(x, y, width, height, teamColor, selected ? 0.85 : 0.25).setScale(this.viewportScale());
    card.setStrokeStyle(selected ? 4 : 2, teamColor, selected ? 1 : 0.6);
    const icon = this.createRoleShape(x, y - 10 * this.viewportScale(), role, 32, teamColor);
    icon.setAlpha(selected ? 1 : 0.85).setScale(this.viewportScale());
    const text = this.add.text(x, y + (height / 2 - 15) * this.viewportScale(), visual.label, {
      color: '#ffffff', fontSize: this.waitingLayout ? '11px' : '13px', fontStyle: 'bold',
      ...(this.waitingLayout ? { fontFamily: 'Arial, sans-serif' } : {})
    }).setOrigin(0.5).setScale(this.viewportScale());
    if (this.waitingLayout) this.fitMenuText(text, visual.label, width - 4);
    if (enabled) {
      card.setInteractive({ useHandCursor: true });
      card.on('pointerover', () => card.setFillStyle(teamColor, selected ? 0.85 : 0.45));
      card.on('pointerout', () => card.setFillStyle(teamColor, selected ? 0.85 : 0.25));
      this.bindControlAction(card, action);
    } else {
      card.setAlpha(0.5);
      icon.setAlpha(0.5);
      text.setAlpha(0.5);
    }
    this.menuElements.push(card, icon, text);
    return card;
  }

  private resolveRoleVisual(role: unknown) {
    return ROLE_VISUALS[isRole(role) ? role : 'tank'];
  }

  private bindControlAction(control: Phaser.GameObjects.Rectangle, action: () => void) {
    if (!isAndroid) {
      control.on('pointerdown', action);
      return;
    }
    control.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (this.isHudTouchTap(pointer, control)) action();
    });
  }

  private createRoleShape(x: number, y: number, role: Role, size: number, color: number): RoleTank {
    return createRoleTank(this, x, y, role, size, color);
  }

  private destroyMenuElements() {
    this.menuRevision++;
    this.lobbyRenderKey = '';
    this.menuElements.forEach((element) => element.destroy());
    this.menuElements = [];
    this.waitingLayout = undefined;
    this.menuBackground = undefined;
    this.removeNameInput();
  }

  private viewportX(designX: number) {
    if (this.waitingLayout) return designX;
    return this.scale.width / 2 + (designX - 400) * this.viewportScale();
  }

  private viewportY(designY: number) {
    if (this.waitingLayout) return designY - this.lobbyScroll;
    if (isAndroid) return designY;
    return this.scale.height / 2 + (designY - 300) * this.viewportScale();
  }

  private viewportScale() {
    if (isAndroid || this.waitingLayout) return 1;
    return Math.min(1, this.scale.width / 800, this.scale.height / 600);
  }

  private handleResize() {
    this.uiCamera?.setSize(this.scale.width, this.scale.height);
    if (this.isMatchActive()) {
      this.cameras.main.setZoom(clampZoom(this.cameras.main.zoom, this.scale));
    }
    const waiting = !!this.waitingLayout;
    const scaleRatio = isAndroid || waiting ? 1 : this.viewportScale() / Math.min(1, this.viewportWidth / 800, this.viewportHeight / 600);
    const deltaY = this.scale.height - this.viewportHeight;
    if (!waiting) this.menuElements.forEach((element) => {
      if (element === this.menuBackground) {
        this.menuBackground?.setSize(this.scale.width, this.scale.height);
      } else {
        element.setPosition(
          this.scale.width / 2 + (element.x - this.viewportWidth / 2) * scaleRatio,
          isAndroid ? element.y : this.scale.height / 2 + (element.y - this.viewportHeight / 2) * scaleRatio
        ).setScale(element.scaleX * scaleRatio, element.scaleY * scaleRatio);
      }
    });
    this.arenaTitle?.setPosition(
      this.scale.width / 2 + (this.arenaTitle.x - this.viewportWidth / 2) * scaleRatio,
      this.arenaTitle.y
    ).setScale(scaleRatio);
    if (isAndroid && this.arenaTitle && this.room) {
      this.fitMenuText(this.arenaTitle, this.room.state.lobbyName, Math.max(0, this.scale.width - 180));
    }
    this.resizeAbilityHud(scaleRatio, deltaY);
    this.fog?.resize();
    this.refreshFog();
    this.viewportWidth = this.scale.width;
    this.viewportHeight = this.scale.height;
    if (waiting && this.menuScreen === 'waiting' && this.room) {
      this.botDropdown = null;
      this.showWaitingLobby(this.room.state);
    }
  }

  private resizeAbilityHud(scaleRatio: number, deltaY: number) {
    if (!this.abilityHud) return;
    const width = this.scale.width;
    const height = this.scale.height;
    const barTop = height - GameScene.HUD_BAR_HEIGHT;
    this.abilityHud.bar.setPosition(width / 2, barTop + GameScene.HUD_BAR_HEIGHT / 2).setSize(width, GameScene.HUD_BAR_HEIGHT);
    this.abilityHud.barBorder.setPosition(width / 2, barTop).setSize(width, 3);
    const resizeElement = (element: Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform, yDelta: number) => {
      element.setPosition(
        width / 2 + (element.x - this.viewportWidth / 2) * scaleRatio,
        element.y + yDelta
      ).setScale(element.scaleX * scaleRatio, element.scaleY * scaleRatio);
    };
    resizeElement(this.abilityHud.levelText, deltaY);
    resizeElement(this.abilityHud.xpBarBg, deltaY);
    resizeElement(this.abilityHud.xpBarFill, deltaY);
    resizeElement(this.abilityHud.xpText, deltaY);
    resizeElement(this.abilityHud.skillPointsText, deltaY);
    this.abilityHud.slots.forEach((slot) => {
      slot.slotCenterX = width / 2 + (slot.slotCenterX - this.viewportWidth / 2) * scaleRatio;
      slot.slotTop += deltaY;
      resizeElement(slot.slotBg, deltaY);
      resizeElement(slot.cooldownOverlay, deltaY);
      resizeElement(slot.titleText, deltaY);
      resizeElement(slot.statusText, deltaY);
      resizeElement(slot.abilityLevelText, deltaY);
      resizeElement(slot.upgradeButtonBg, deltaY);
      resizeElement(slot.upgradeButtonText, deltaY);
      slot.slotTop = slot.slotBg.y - slot.slotSize * this.viewportScale() / 2;
      slot.cooldownOverlay.setY(slot.slotTop);
    });
    this.rocketTargetHint?.setX(width / 2).setScale(this.viewportScale());
  }

  private upsertTank(tank: Tank, sessionId: string) {
    if (!tank) return;

    const x = tank.x ?? 200;
    const y = tank.y ?? 200;
    const isDead = tank.state === 'dead';
    const role = isRole(tank.role) ? tank.role : 'tank';
    const teamColor = tank.team === 'blue' ? 0x4d8dff : 0xff4444;

    const isMe = sessionId === this.room.sessionId;
    const fullDisplayName = formatPlayerNameTag(tank.name, tank.level, isMe);

    if (this.tankSprites.has(sessionId)) {
      this.tankTargets.set(sessionId, { x, y });
      const sprite = this.tankSprites.get(sessionId)!;
      if (isDead) sprite.setPosition(x, y);
      sprite.setVisible(!isDead);
      const nameText = this.tankNameTexts.get(sessionId);
      if (nameText) {
        nameText.setText(fullDisplayName);
        if (isDead) nameText.setPosition(x, y - GameScene.TANK_NAME_OFFSET);
        nameText.setVisible(!isDead);
      }
    } else {
      // Spawn new
      const sprite = this.createRoleShape(x, y, role, WORLD_DIMENSIONS.playerSize, teamColor);
      sprite.chassis.rotation = sprite.turret.rotation = tank.team === 'blue' ? Math.PI / 2 : -Math.PI / 2;
      const nameText = this.add.text(x, y - GameScene.TANK_NAME_OFFSET, fullDisplayName, {
        color: tank.team === 'blue' ? '#4d8dff' : '#ff4444',
        fontSize: '11px'
      }).setOrigin(0.5);
      sprite.setVisible(!isDead);
      nameText.setVisible(!isDead);
      this.tankSprites.set(sessionId, sprite);
      this.tankNameTexts.set(sessionId, nameText);
      console.log(`Spawned tank for ${sessionId} at ${x},${y}`);
      if (isMe) {
        this.cameras.main.startFollow(sprite, true, GameScene.CAMERA_LERP, GameScene.CAMERA_LERP);
      }
    }

    this.updateHealthBar(sessionId, x, y - GameScene.TANK_HEALTH_OFFSET, tank.hp, tank.maxHp, !isDead);

    if (sessionId === this.room.sessionId) {
      if (isDead) this.cancelRocketTargetSelection();
      const abilities = new Map<AbilityId, { level: number; cooldownEndsAt: number; cooldownMax: number; activeUntil: number }>();
      tank.abilities?.forEach((ability: any, abilityId: AbilityId) => {
        abilities.set(abilityId, {
          level: ability.level ?? 0,
          cooldownEndsAt: ability.cooldownEndsAt ?? 0,
          cooldownMax: ability.cooldownMax ?? 0,
          activeUntil: ability.activeUntil ?? 0
        });
      });
      this.myAbilityState = {
        role: tank.role,
        level: tank.level ?? 1,
        xp: tank.xp ?? 0,
        skillPoints: tank.skillPoints ?? 0,
        abilities
      };
    }
    if (isDead) {
      this.tankSprites.get(sessionId)?.updateAbilityVisuals(true, () => 0, Date.now(), this.time.now);
      this.removeTargetFeedback(sessionId);
      if (isMe) this.cancelRocketTargetSelection();
    }
    this.applyTankVisibility(tank, sessionId);
    if (isMe) this.refreshRespawnCountdown();
  }

  private removeTank(sessionId: string) {
    this.visibleEntities.delete(sessionId);
    this.removeTargetFeedback(sessionId);
    if (sessionId === this.room?.sessionId) {
      this.cancelRocketTargetSelection();
      this.cameras.main.stopFollow();
      this.destroyRespawnCountdown();
    }
    this.tankSprites.get(sessionId)?.destroy();
    this.tankSprites.delete(sessionId);
    this.tankTargets.delete(sessionId);
    this.tankNameTexts.get(sessionId)?.destroy();
    this.tankNameTexts.delete(sessionId);
    const healthBar = this.healthBars.get(sessionId);
    healthBar?.bg.destroy();
    healthBar?.fill.destroy();
    this.healthBars.delete(sessionId);
    this.healEffectIcons.get(sessionId)?.destroy();
    this.healEffectIcons.delete(sessionId);
  }

  private upsertProtectionDome(dome: { x: number; y: number; radius: number; team: string }, id: string) {
    if (this.protectionDomeGraphics.has(id)) return;
    const color = dome.team === 'blue' ? 0x4d8dff : 0xff4444;
    const graphic = this.add.graphics()
      .setPosition(dome.x, dome.y)
      .setDepth(-0.25);
    graphic.fillStyle(color, 0.13).fillCircle(0, 0, dome.radius);
    graphic.lineStyle(4, color, 0.8).strokeCircle(0, 0, dome.radius);
    this.protectionDomeGraphics.set(id, graphic);
  }

  private removeProtectionDome(id: string) {
    this.protectionDomeGraphics.get(id)?.destroy();
    this.protectionDomeGraphics.delete(id);
  }

  private clearProtectionDomePresentation() {
    this.protectionDomeGraphics.forEach((graphic) => graphic.destroy());
    this.protectionDomeGraphics.clear();
  }

  private upsertBarricade(barricade: Barricade, id: string) {
    let graphic = this.barricadeGraphics.get(id);
    if (!graphic) {
      graphic = this.add.graphics().setDepth(0.2);
      this.barricadeGraphics.set(id, graphic);
    }
    const teamColor = barricade.team === 'blue' ? 0x4d8dff : 0xff4444;
    graphic.clear().setPosition(barricade.x, barricade.y).setRotation(barricade.angle);
    drawBarricade(graphic, barricade.length, teamColor);
    const team = this.room?.state.tanks.get(this.room.sessionId)?.team ?? '';
    const visible = isBarricadePresented(barricade, team, this.vision);
    this.updateHealthBar(id, barricade.x, barricade.y - 20, barricade.hp, barricade.maxHp, visible);
    this.setEntityVisibility(id, visible);
  }

  private removeBarricade(id: string) {
    this.barricadeGraphics.get(id)?.destroy();
    this.barricadeGraphics.delete(id);
    this.removeHealthBar(id);
    this.visibleEntities.delete(id);
  }

  private clearBarricadePresentation() {
    for (const id of this.barricadeGraphics.keys()) this.removeBarricade(id);
    this.barricadeGraphics.clear();
  }

  private upsertMinion(minion: Minion, id: string) {
    if (!minion) return;
    const x = minion.x ?? 0;
    const y = minion.y ?? 0;
    const sprite = this.minionSprites.get(id) ?? createMinionBeetle(
      this, x, y, minion.team === 'blue' ? 0x4d8dff : 0xff4444,
      getVehicleHeading({ x, y }, { x: minion.waypointX, y: minion.waypointY }, 0),
      minion.level ?? 0
    );
    sprite.setDestination(x, y);
    this.minionSprites.set(id, sprite);
    this.updateHealthBar(id, sprite.x, sprite.y - GameScene.MINION_HEALTH_OFFSET, minion.hp, minion.maxHp, true);
    this.setEntityVisibility(id, this.canPresent(minion, sprite));
  }

  private upsertBase(base: Base, id: string) {
    if (!base) return;
    const x = base.x ?? 0;
    const y = base.y ?? 0;
    const sprite = this.baseSprites.get(id) ?? this.createBaseFortress(x, y, base.team);
    sprite.fort.setPosition(x, y);
    const target = base.targetId ? this.findEntityPosition(base.targetId) : null;
    sprite.cannon.rotation = getBaseCannonRotation(base.team, base, target);
    this.baseSprites.set(id, sprite);
    this.updateHealthBar(id, x, y - GameScene.BASE_HEALTH_OFFSET, base.hp, base.maxHp, true);
    this.updateBaseProtection(id, x, y - GameScene.BASE_HEALTH_OFFSET - 12, base.protection ?? 0, this.canPresent(base));
    const shot = getBaseCannonShotFeedback(base, this.baseShotCounts.get(id));
    this.baseShotCounts.set(id, base.shotCount);
    if (shot && this.visibleEntities.has(id) && this.canPresent(base)) {
      sprite.cannon.rotation = shot.angle;
      this.showBaseMuzzleFlash(id, shot.muzzle);
    }
    this.setEntityVisibility(id, this.canPresent(base));
  }

  private updateBaseProtection(id: string, x: number, y: number, protection: number, visible: boolean) {
    let label = this.baseProtectionLabels.get(id);
    if (!label) {
      label = this.add.text(x, y, '', { fontSize: '12px', color: '#9fd8ff', stroke: '#0a1a2a', strokeThickness: 3 })
        .setOrigin(0.5).setDepth(4);
      this.baseProtectionLabels.set(id, label);
    }
    label.setPosition(x, y).setText(`Shield ${Math.round(protection * 100)}%`)
      .setVisible(visible && protection > 0);
  }

  private showBaseMuzzleFlash(id: string, muzzle: { x: number; y: number }) {
    const previous = this.baseMuzzleFlashes.get(id);
    if (previous) {
      this.tweens.killTweensOf(previous);
      previous.destroy();
    }
    const flash = this.add.circle(muzzle.x, muzzle.y, 10 * WORLD_SCALE.entity, 0xffe38a, 0.9).setDepth(3);
    this.baseMuzzleFlashes.set(id, flash);
    this.tweens.add({
      targets: flash,
      alpha: 0,
      scale: 1.8,
      duration: 110,
      onComplete: () => {
        if (this.baseMuzzleFlashes.get(id) === flash) this.baseMuzzleFlashes.delete(id);
        flash.destroy();
      }
    });
  }

  private removeBase(id: string) {
    this.visibleEntities.delete(id);
    this.removeTargetFeedback(id);
    this.baseSprites.get(id)?.fort.destroy();
    this.baseSprites.delete(id);
    this.baseProtectionLabels.get(id)?.destroy();
    this.baseProtectionLabels.delete(id);
    this.baseShotCounts.delete(id);
    const flash = this.baseMuzzleFlashes.get(id);
    if (flash) {
      this.tweens.killTweensOf(flash);
      flash.destroy();
      this.baseMuzzleFlashes.delete(id);
    }
    this.removeHealthBar(id);
  }

  private createBaseFortress(
    x: number,
    y: number,
    team: string
  ): { fort: Phaser.GameObjects.Container; cannon: Phaser.GameObjects.Container } {
    const teamColor = team === 'blue' ? 0x4d8dff : 0xff554d;
    const fort = this.add.container(x, y).setScale(WORLD_SCALE.entity);
    const stonePieces = [
      this.add.rectangle(0, 3, 76, 70, 0x292720).setStrokeStyle(3, 0x171613),
      this.add.rectangle(0, 0, 68, 62, 0x625b50).setStrokeStyle(2, 0x302c27),
      this.add.rectangle(0, 0, 42, 38, teamColor, 0.78).setStrokeStyle(2, 0x3b352e)
    ];
    for (const offsetX of [-24, 24]) {
      for (const offsetY of [-21, 21]) {
        stonePieces.push(
          this.add.rectangle(offsetX, offsetY, 18, 18, 0x81796b).setStrokeStyle(2, 0x39342d),
          this.add.rectangle(offsetX, offsetY, 11, 4, teamColor)
        );
      }
    }

    const cannon = this.add.container(0, 0);
    cannon.add([
      this.add.circle(0, 0, 18, 0x37342f).setStrokeStyle(3, 0x171613),
      this.add.circle(0, 0, 13, 0x9b8a69).setStrokeStyle(2, 0xd0bd91),
      this.add.rectangle(17, 0, 36, 11, 0x343638).setStrokeStyle(2, 0x17191a),
      this.add.rectangle(9, 0, 4, 14, teamColor),
      this.add.rectangle(34, 0, 5, 13, 0x1b1c1d)
    ]);
    fort.add([...stonePieces, cannon]);
    return { fort, cannon };
  }

  private upsertTower(tower: any, id: string) {
    if (!tower) return;
    const x = tower.x ?? 0;
    const y = tower.y ?? 0;
    const visual = this.towerSprites.get(id) ?? {};
    if (tower.hp <= 0) {
      visual.outpost?.destroy();
      visual.outpost = undefined;
      visual.cannon = undefined;
      this.removeHealthBar(id);
      const flash = this.towerMuzzleFlashes.get(id);
      if (flash) {
        this.tweens.killTweensOf(flash);
        flash.destroy();
        this.towerMuzzleFlashes.delete(id);
      }
      if (!visual.ruin) visual.ruin = this.createTowerRuin(x, y);
      else visual.ruin.setPosition(x, y);
      this.towerSprites.set(id, visual);
      this.towerShotCounts.set(id, tower.shotCount ?? 0);
      this.setEntityVisibility(id, this.canPresent(tower, undefined, true));
      return;
    }
    if (visual.ruin) {
      visual.ruin.destroy();
      visual.ruin = undefined;
    }
    if (!visual.outpost || !visual.cannon) {
      const created = this.createTowerOutpost(x, y, tower.team);
      visual.outpost = created.outpost;
      visual.cannon = created.cannon;
    }
    visual.outpost.setPosition(x, y);
    const target = tower.targetId ? this.findEntityPosition(tower.targetId) : null;
    visual.cannon.rotation = getTowerCannonRotation(tower.team, tower, target);
    this.towerSprites.set(id, visual);
    this.updateHealthBar(id, x, y - GameScene.TOWER_HEALTH_OFFSET, tower.hp, tower.maxHp, true);
    const shot = getTowerCannonShotFeedback(tower, this.towerShotCounts.get(id));
    this.towerShotCounts.set(id, tower.shotCount ?? 0);
    if (shot && this.visibleEntities.has(id) && this.canPresent(tower)) {
      visual.cannon.rotation = shot.angle;
      this.showTowerMuzzleFlash(id, shot.muzzle);
    }
    this.setEntityVisibility(id, this.canPresent(tower));
  }

  private createTowerOutpost(
    x: number,
    y: number,
    team: string
  ): { outpost: Phaser.GameObjects.Container; cannon: Phaser.GameObjects.Container } {
    const teamColor = team === 'blue' ? 0x4d8dff : 0xff554d;
    const outpost = this.add.container(x, y).setScale(WORLD_SCALE.entity);
    const stonePieces = [
      this.add.rectangle(0, 2, 42, 38, 0x292720).setStrokeStyle(2, 0x171613),
      this.add.rectangle(0, 0, 36, 32, 0x625b50).setStrokeStyle(1, 0x302c27),
      this.add.rectangle(0, 0, 24, 22, teamColor, 0.78).setStrokeStyle(1, 0x3b352e)
    ];
    for (const offsetX of [-13, 13]) {
      for (const offsetY of [-11, 11]) {
        stonePieces.push(
          this.add.rectangle(offsetX, offsetY, 10, 9, 0x81796b).setStrokeStyle(1, 0x39342d),
          this.add.rectangle(offsetX, offsetY, 7, 2, teamColor)
        );
      }
    }
    const cannon = this.add.container(0, 0);
    cannon.add([
      this.add.circle(0, 0, 9, 0x37342f).setStrokeStyle(2, 0x171613),
      this.add.circle(0, 0, 6, 0x9b8a69).setStrokeStyle(1, 0xd0bd91),
      this.add.rectangle(10, 0, 21, 6, 0x343638).setStrokeStyle(1, 0x17191a),
      this.add.rectangle(5, 0, 3, 9, teamColor),
      this.add.rectangle(20, 0, 3, 8, 0x1b1c1d)
    ]);
    outpost.add([...stonePieces, cannon]);
    return { outpost, cannon };
  }

  private createTowerRuin(x: number, y: number): Phaser.GameObjects.Graphics {
    const ruin = this.add.graphics().setPosition(x, y).setDepth(-0.25).setScale(WORLD_SCALE.entity);
    ruin.fillStyle(0x35332f, 0.95);
    ruin.fillRect(-19, -8, 38, 18);
    ruin.fillStyle(0x625b50, 1);
    ruin.fillRect(-15, -13, 11, 11);
    ruin.fillRect(3, -12, 13, 9);
    ruin.fillRect(-7, 2, 14, 8);
    ruin.fillStyle(0x292720, 1);
    ruin.fillRect(-18, 7, 12, 5);
    ruin.fillRect(8, -2, 10, 5);
    ruin.lineStyle(2, 0x171613, 0.9);
    ruin.beginPath();
    ruin.moveTo(-4, -8);
    ruin.lineTo(0, -2);
    ruin.lineTo(-3, 3);
    ruin.strokePath();
    return ruin;
  }

  private showTowerMuzzleFlash(id: string, muzzle: { x: number; y: number }) {
    const previous = this.towerMuzzleFlashes.get(id);
    if (previous) {
      this.tweens.killTweensOf(previous);
      previous.destroy();
    }
    const flash = this.add.circle(muzzle.x, muzzle.y, 6 * WORLD_SCALE.entity, 0xffe38a, 0.9).setDepth(3);
    this.towerMuzzleFlashes.set(id, flash);
    this.tweens.add({
      targets: flash,
      alpha: 0,
      scale: 1.8,
      duration: 110,
      onComplete: () => {
        if (this.towerMuzzleFlashes.get(id) === flash) this.towerMuzzleFlashes.delete(id);
        flash.destroy();
      }
    });
  }

  private removeMinion(id: string) {
    this.visibleEntities.delete(id);
    this.removeTargetFeedback(id);
    this.minionSprites.get(id)?.destroy();
    this.minionSprites.delete(id);
    this.removeHealthBar(id);
    this.healEffectIcons.get(id)?.destroy();
    this.healEffectIcons.delete(id);
  }

  private removeTower(id: string) {
    this.visibleEntities.delete(id);
    this.removeTargetFeedback(id);
    const visual = this.towerSprites.get(id);
    visual?.outpost?.destroy();
    visual?.ruin?.destroy();
    this.towerSprites.delete(id);
    this.towerShotCounts.delete(id);
    const flash = this.towerMuzzleFlashes.get(id);
    if (flash) {
      this.tweens.killTweensOf(flash);
      flash.destroy();
      this.towerMuzzleFlashes.delete(id);
    }
    this.removeHealthBar(id);
  }

  private removeTargetFeedback(id: string) {
    this.attackMarkers = this.attackMarkers.filter(marker => {
      if (marker.targetId !== id) return true;
      this.tweens.killTweensOf(marker.graphics);
      marker.graphics.destroy();
      return false;
    });
  }

  private upsertProjectile(projectile: Projectile, id: string) {
    if (!projectile) return;
    const x = projectile.x ?? 0;
    const y = projectile.y ?? 0;
    const sprite = this.projectileSprites.get(id) ?? this.add.circle(
      x,
      y,
      projectile.isMortar ? 12 : projectile.isShockshot ? 6 : 4,
      projectile.isMortar ? 0x202632 : projectile.isShockshot ? 0x72e8ff : projectile.team === 'blue' ? 0x99ccff : 0xffcc99
    ).setDepth(projectile.isMortar ? 910 : 2);
    if (projectile.isShockshot) sprite.setStrokeStyle(2, 0xffffff);
    if (projectile.isMortar) {
      sprite.setStrokeStyle(2, 0xffdd88);
      const shadow = this.mortarShadows.get(id) ?? this.add.ellipse(x, y, 22, 10, 0x000000, 0.5).setDepth(901);
      shadow.setPosition(x, y).setVisible(isProjectilePresented(projectile, this.vision));
      this.mortarShadows.set(id, shadow);
      if (projectile.team === this.vision.team) {
        const marker = this.mortarLandingMarkers.get(id) ?? this.add.circle(
          projectile.landingX, projectile.landingY, projectile.blastRadius, 0xff7744, 0.04
        ).setStrokeStyle(2, 0xffaa66, 0.6).setDepth(902);
        marker.setPosition(projectile.landingX, projectile.landingY);
        this.mortarLandingMarkers.set(id, marker);
      }
    }
    sprite.x = x;
    sprite.y = y - (projectile.isMortar ? mortarShellHeight(projectile.flightProgress) : 0);
    this.projectileSprites.set(id, sprite);
    sprite.setVisible(isProjectilePresented(projectile, this.vision));
  }

  private removeProjectile(id: string) {
    this.projectileSprites.get(id)?.destroy();
    this.projectileSprites.delete(id);
    this.mortarShadows.get(id)?.destroy();
    this.mortarShadows.delete(id);
    this.mortarLandingMarkers.get(id)?.destroy();
    this.mortarLandingMarkers.delete(id);
  }

  private showMortarImpact(impact: MortarImpactMessage) {
    if (this.seenMortarImpacts.has(impact.shotId)) return;
    this.seenMortarImpacts.add(impact.shotId);
    const blast = this.add.circle(impact.x, impact.y, impact.radius, 0xffa23a, 0.35)
      .setStrokeStyle(4, 0xffe6a0).setDepth(920);
    this.mortarImpacts.set(impact.shotId, blast);
    this.tweens.add({
      targets: blast, alpha: 0, duration: 450,
      onComplete: () => {
        blast.destroy();
        this.mortarImpacts.delete(impact.shotId);
      }
    });
  }

  private clearMortarPresentation() {
    for (const id of [...this.mortarShadows.keys()]) this.removeProjectile(id);
    this.mortarLandingMarkers.forEach((marker) => marker.destroy());
    this.mortarLandingMarkers.clear();
    this.mortarImpacts.forEach((blast) => {
      this.tweens.killTweensOf(blast);
      blast.destroy();
    });
    this.mortarImpacts.clear();
    this.seenMortarImpacts.clear();
  }

  private hpRatio(hp: number, maxHp: number): number {
    if (!maxHp) return 0;
    return Math.max(0, Math.min(1, hp / maxHp));
  }

  /** Repositions an existing health bar to follow its tank's current (interpolated) screen position, without altering fill/visibility. */
  private updateHealthBarPosition(id: string, x: number, y: number) {
    const bar = this.healthBars.get(id);
    if (!bar) return;
    bar.bg.setPosition(x, y);
    bar.fill.setPosition(x - bar.width / 2, y);
  }

  private updateHealthBar(id: string, x: number, y: number, hp: number, maxHp: number, visible: boolean) {
    const barWidth = 36;
    const bar = this.healthBars.get(id);
    const fillWidth = barWidth * this.hpRatio(hp, maxHp);
    if (bar) {
      bar.bg.setPosition(x, y);
      bar.fill.setPosition(x - barWidth / 2, y);
      bar.fill.width = fillWidth;
      bar.bg.setVisible(visible);
      bar.fill.setVisible(visible);
      return;
    }
    const bg = this.add.rectangle(x, y, barWidth, 5, 0x330000).setOrigin(0.5).setVisible(visible);
    const fill = this.add.rectangle(x - barWidth / 2, y, fillWidth, 5, 0x33cc33).setOrigin(0, 0.5).setVisible(visible);
    this.healthBars.set(id, { bg, fill, width: barWidth });
  }

  private removeHealthBar(id: string) {
    const bar = this.healthBars.get(id);
    bar?.bg.destroy();
    bar?.fill.destroy();
    this.healthBars.delete(id);
  }

  private hitTestClick(worldX: number, worldY: number, unitsOnly = false): RocketClickTarget | null {
    let closest: (RocketClickTarget & { distSq: number }) | null = null;
    const consider = (target: RocketClickTarget & { id: string }, radius: number) => {
      const displayed = this.findEntityPosition(target.id);
      if (!displayed) return;
      const dx = displayed.x - worldX;
      const dy = displayed.y - worldY;
      const distSq = dx * dx + dy * dy;
      if (distSq > radius * radius) return;
      if (!closest || distSq < closest.distSq) closest = { ...target, distSq };
    };
    this.room.state.tanks.forEach((tank: Tank, sessionId: string) => {
      if (tank.state === 'dead' || tank.hp <= 0) return;
      consider({ id: sessionId, team: tank.team, x: tank.x, y: tank.y, hp: tank.hp, state: tank.state, kind: 'tank' },
        GameScene.CLICK_HIT_RADIUS_TANK);
    });
    this.room.state.minions.forEach((minion: Minion, id: string) => {
      consider({ id, team: minion.team, x: minion.x, y: minion.y, hp: minion.hp, kind: 'minion' },
        GameScene.CLICK_HIT_RADIUS_MINION);
    });
    if (unitsOnly) return closest;
    this.room.state.bases.forEach((base: Base, id: string) => {
      if (base.hp <= 0) return;
      consider({ id, team: base.team, x: base.x, y: base.y, hp: base.hp, kind: 'base' }, GameScene.CLICK_HIT_RADIUS_BASE);
    });
    this.room.state.towers.forEach((tower: Tower, id: string) => {
      if (tower.hp <= 0) return;
      consider({ id, team: tower.team, x: tower.x, y: tower.y, hp: tower.hp, kind: 'tower' }, GameScene.CLICK_HIT_RADIUS_TOWER);
    });
    this.room.state.barricades.forEach((barricade: Barricade, id: string) => {
      if (barricade.hp <= 0) return;
      const displayed = this.findEntityPosition(id);
      if (!displayed) return;
      const dx = worldX - displayed.x;
      const dy = worldY - displayed.y;
      const along = dx * Math.cos(barricade.angle) + dy * Math.sin(barricade.angle);
      const across = -dx * Math.sin(barricade.angle) + dy * Math.cos(barricade.angle);
      const outsideLength = Math.max(0, Math.abs(along) - barricade.length / 2);
      const distSq = outsideLength * outsideLength + across * across;
      if (distSq <= GameScene.CLICK_HIT_RADIUS_BARRICADE ** 2
        && (!closest || distSq < closest.distSq)) {
        closest = { id, team: barricade.team, x: barricade.x, y: barricade.y, hp: barricade.hp, kind: 'barricade', distSq };
      }
    });
    return closest;
  }

  /** Tank targets follow their rendered center, including positional interpolation. */
  private findEntityPosition(id: string): { x: number; y: number } | null {
    if (!this.visibleEntities.has(id)) return null;
    const tank = this.room.state.tanks.get(id) as any;
    if (tank) {
      if (tank.state === 'dead') return null;
      const sprite = this.tankSprites.get(id);
      return sprite ? { x: sprite.x, y: sprite.y } : { x: tank.x, y: tank.y };
    }
    const minion = this.room.state.minions.get(id) as any;
    if (minion) {
      const sprite = this.minionSprites.get(id);
      return sprite ? { x: sprite.x, y: sprite.y } : { x: minion.x, y: minion.y };
    }
    const base = this.room.state.bases.get(id) as any;
    if (base && base.hp > 0) return { x: base.x, y: base.y };
    const tower = this.room.state.towers.get(id) as any;
    if (tower && tower.hp > 0) return { x: tower.x, y: tower.y };
    const barricade = this.room.state.barricades.get(id) as any;
    if (barricade && barricade.hp > 0) return { x: barricade.x, y: barricade.y };
    return null;
  }

  private createCrossGraphics(color: number): Phaser.GameObjects.Graphics {
    const size = 10;
    const marker = this.add.graphics().setDepth(1000);
    marker.lineStyle(3, color, 1);
    marker.beginPath();
    marker.moveTo(-size, -size);
    marker.lineTo(size, size);
    marker.moveTo(size, -size);
    marker.lineTo(-size, size);
    marker.strokePath();
    return marker;
  }

  /** Draws a short-lived cross at a fixed point (used for a move command) that fades out after ~1 second. */
  private showClickMarker(x: number, y: number, color: number) {
    const marker = this.createCrossGraphics(color).setPosition(x, y);
    this.tweens.add({
      targets: marker,
      alpha: 0,
      duration: GameScene.CLICK_MARKER_DURATION_MS,
      onComplete: () => marker.destroy()
    });
  }

  /** Draws a short-lived cross centered on an attack target, that re-centers on the target's live position every frame until it fades out after ~1 second. */
  private showAttackMarker(targetId: string, x: number, y: number, color: number) {
    const marker = this.createCrossGraphics(color).setPosition(x, y).setScale(WORLD_SCALE.entity);
    const entry = { graphics: marker, targetId };
    this.attackMarkers.push(entry);
    this.tweens.add({
      targets: marker,
      alpha: 0,
      duration: GameScene.CLICK_MARKER_DURATION_MS,
      onComplete: () => {
        marker.destroy();
        this.attackMarkers = this.attackMarkers.filter((m) => m !== entry);
      }
    });
  }

  private handlePointerClick(pointer: Phaser.Input.Pointer) {
    if (this.weaponSelection && shouldCancelRocketTargetSelection(pointer.button)) {
      this.cancelRocketTargetSelection();
      return;
    }
    if (this.fog?.contains(pointer)) return;
    if (pointer.button !== 0 || !this.isMatchActive() || !this.room) return;
    if (!isAndroid && pointer.y >= this.scale.height - GameScene.HUD_BAR_HEIGHT) return;
    if (isAndroid && !this.room.connection?.isOpen) return;
    const myTank = this.room.state.tanks.get(this.room.sessionId) as any;
    if (!myTank || myTank.state === 'dead') return;
    pointer.updateWorldPoint?.(this.cameras.main);
    const worldX = pointer.worldX;
    const worldY = pointer.worldY;
    if (isAndroid && (this.weaponSelection === 'mortar' || this.weaponSelection === 'barricade')) {
      this.touchAim = { x: worldX, y: worldY };
      this.refreshWeaponTargeting();
      return;
    }
    const hit = this.weaponSelection === 'mortar' || this.weaponSelection === 'barricade'
      ? null : this.hitTestClick(worldX, worldY, this.weaponSelection === 'rescue' || this.weaponSelection === 'shock');
    const action = resolveArenaClick(
      this.weaponSelection,
      { team: myTank.team, x: myTank.x, y: myTank.y },
      hit,
      { x: worldX, y: worldY },
      getAbilityDefinition('damagedealer-homing-rocket').config.range ?? 0,
      getAbilityDefinition('scout-shockshot').config.range ?? 0
    );
    if (action.type === 'rocket') {
      this.sendAbilityActivation({ abilityId: 'damagedealer-homing-rocket', targetId: action.targetId });
      this.cancelRocketTargetSelection();
    } else if (action.type === 'mortar') {
      this.sendAbilityActivation({ abilityId: 'damagedealer-mortar', targetX: action.x, targetY: action.y });
      this.cancelRocketTargetSelection();
    } else if (action.type === 'barricade') {
      this.sendAbilityActivation({ abilityId: 'tank-barricade', targetX: action.x, targetY: action.y });
      this.cancelRocketTargetSelection();
    } else if (action.type === 'shock') {
      this.sendAbilityActivation({ abilityId: 'scout-shockshot', targetId: action.targetId });
      this.cancelRocketTargetSelection();
    } else if (action.type === 'rescue') {
      this.sendAbilityActivation({ abilityId: 'healer-rescue-impulse', targetId: action.targetId });
      this.cancelRocketTargetSelection();
    } else if (action.type === 'attack') {
      this.room.send('command', { targetId: action.targetId });
      const displayed = this.findEntityPosition(action.targetId) ?? action;
      this.showAttackMarker(action.targetId, displayed.x, displayed.y, 0xff3333);
    } else if (action.type === 'move') {
      this.room.send('command', { x: action.x, y: action.y });
      this.showClickMarker(action.x, action.y, 0x33ff55);
    } else if (this.weaponSelection === 'mortar') {
      this.statusText.setText('Choose an arena point within 900 range.').setColor('#ffbb88');
    } else if (this.weaponSelection === 'barricade') {
      const reason = barricadePointRejection(myTank, worldX, worldY,
        getAbilityDefinition('tank-barricade').config.placementRange ?? 0);
      if (reason) this.statusText.setText(BARRICADE_REJECTION_TEXT[reason]).setColor('#ffbb88');
    } else if (this.weaponSelection === 'rescue') {
      this.statusText.setText(RESCUE_REJECTION_TEXT.invalid_target).setColor('#ffbb88');
    }
  }

  update(_time: number = 0, delta: number = 1000 / 60) {
    this.minionSprites.forEach((sprite, id) => {
      sprite.updateMotion(delta);
      this.updateHealthBarPosition(id, sprite.x, sprite.y - GameScene.MINION_HEALTH_OFFSET);
    });
    this.tankTargets.forEach((target, sessionId) => {
      const sprite = this.tankSprites.get(sessionId);
      if (sprite) {
        if (sprite.visible) {
          sprite.chassis.rotation = getVehicleHeading(sprite, target, sprite.chassis.rotation);
        }
        sprite.x = Phaser.Math.Linear(sprite.x, target.x, 0.25);
        sprite.y = Phaser.Math.Linear(sprite.y, target.y, 0.25);
        this.tankNameTexts.get(sessionId)?.setPosition(sprite.x, sprite.y - GameScene.TANK_NAME_OFFSET);
        this.updateHealthBarPosition(sessionId, sprite.x, sprite.y - GameScene.TANK_HEALTH_OFFSET);
      }
    });
    this.applyVisibility();
    if (this.arenaStarted && this.room) {
      this.room.state.minions.forEach((minion, id) => {
        const target = minion.targetId ? this.findEntityPosition(minion.targetId) : null;
        this.minionSprites.get(id)?.aimAt(target);
      });
      this.room.state.tanks.forEach((tank, sessionId) => {
        const sprite = this.tankSprites.get(sessionId);
        if (!sprite?.visible) return;
        const target = tank.targetId ? this.findEntityPosition(tank.targetId) : null;
        const heading = getVehicleHeading(sprite, target, sprite.chassis.rotation);
        sprite.turret.rotation = getSmoothedHeading(sprite.turret.rotation, heading, delta);
      });
    }
    this.attackMarkers.forEach(({ graphics, targetId }) => {
      const position = this.findEntityPosition(targetId);
      if (position) graphics.setPosition(position.x, position.y);
      else {
        this.tweens.killTweensOf(graphics);
        graphics.destroy();
      }
    });
    this.attackMarkers = this.attackMarkers.filter(({ graphics }) => graphics.active);
    this.refreshAbilityHud();
    this.refreshWeaponTargeting();
    this.applyRoleAbilityVisuals();
    this.applyVisibility();
    this.refreshRespawnCountdown();
  }

  private destroyRespawnCountdown() {
    this.respawnCountdown?.destroy();
    this.respawnCountdown = undefined;
  }

  private refreshRespawnCountdown() {
    const tank = this.room?.state.tanks.get(this.room.sessionId);
    const sprite = this.tankSprites.get(this.room?.sessionId);
    const text = getRespawnCountdown(tank, true, this.room?.state.phase ?? '', Date.now());
    if (!this.arenaStarted || this.resultsShown || text === null || !sprite?.visible) {
      this.destroyRespawnCountdown();
      return;
    }
    if (!this.respawnCountdown) {
      this.respawnCountdown = this.add.text(0, 0, '', {
        color: '#ffffff', fontSize: '16px', fontStyle: 'bold',
        backgroundColor: '#000000aa', padding: { x: 4, y: 2 }
      }).setOrigin(0.5).setDepth(WORLD_FOG_DEPTH + 3);
    }
    this.respawnCountdown.setText(text).setPosition(sprite.x, sprite.y - 68 * WORLD_SCALE.entity);
  }

  private rebuildVision() {
    if (!this.room) return;
    const team = this.room.state.tanks.get(this.room.sessionId)?.team
      ?? this.room.state.playerStats.get(this.room.sessionId)?.team ?? '';
    this.vision = new TeamVision(team, getVisionEntities(this.room.state));
  }

  private refreshFog() {
    if (!this.fog || !this.room) return;
    const state = this.room.state;
    this.fog.update(this.vision, [
      ...state.tanks.values(), ...state.minions.values(), ...state.towers.values(), ...state.bases.values()
    ], this.room.sessionId);
  }

  private canPresent(entity: VisionEntity, rendered?: { x: number; y: number }, ruin = false): boolean {
    return isEntityPresented(entity, this.vision, rendered, ruin);
  }

  private setEntityVisibility(id: string, visible: boolean) {
    this.tankSprites.get(id)?.setVisible(visible);
    this.tankNameTexts.get(id)?.setVisible(visible);
    this.minionSprites.get(id)?.setVisible(visible);
    this.baseSprites.get(id)?.fort.setVisible(visible);
    const tower = this.towerSprites.get(id);
    tower?.outpost?.setVisible(visible);
    tower?.ruin?.setVisible(visible);
    const bar = this.healthBars.get(id);
    bar?.bg.setVisible(visible);
    bar?.fill.setVisible(visible);
    this.healEffectIcons.get(id)?.setVisible(visible);
    this.barricadeGraphics.get(id)?.setVisible(visible);
    this.baseMuzzleFlashes.get(id)?.setVisible(visible);
    this.towerMuzzleFlashes.get(id)?.setVisible(visible);
    if (!visible) {
      for (const flashes of [this.baseMuzzleFlashes, this.towerMuzzleFlashes]) {
        const flash = flashes.get(id);
        if (!flash) continue;
        this.tweens.killTweensOf(flash);
        flash.destroy();
        flashes.delete(id);
      }
    }
    if (visible) this.visibleEntities.add(id);
    else this.visibleEntities.delete(id);
  }

  private applyVisibility() {
    if (!this.room || !this.arenaStarted || this.resultsShown) return;
    const state = this.room.state;
    state.tanks.forEach((tank, id) => this.applyTankVisibility(tank, id));
    state.minions.forEach((minion, id) => this.setEntityVisibility(id, this.canPresent(minion, this.minionSprites.get(id))));
    state.bases.forEach((base, id) => this.setEntityVisibility(id, this.canPresent(base)));
    state.towers.forEach((tower, id) => this.setEntityVisibility(id, this.canPresent(tower, undefined, tower.hp <= 0)));
    const team = state.tanks.get(this.room.sessionId)?.team ?? '';
    state.barricades.forEach((barricade, id) =>
      this.setEntityVisibility(id, isBarricadePresented(barricade, team, this.vision)));
    state.projectiles.forEach((projectile, id) => {
      const visible = isProjectilePresented(projectile, this.vision);
      this.projectileSprites.get(id)?.setVisible(visible);
      this.mortarShadows.get(id)?.setVisible(visible);
    });
  }

  private applyTankVisibility(tank: Tank, id: string) {
    const sprite = this.tankSprites.get(id);
    const presentation = getTankPresentation(tank, this.vision, sprite);
    const preview = presentation.visible && tank.state === 'dead';
    this.setEntityVisibility(id, presentation.combatVisible);
    sprite?.setVisible(presentation.visible).setAlpha(presentation.alpha).setDepth(preview ? WORLD_FOG_DEPTH + 1 : 0);
    this.tankNameTexts.get(id)?.setVisible(presentation.visible).setDepth(preview ? WORLD_FOG_DEPTH + 2 : 0);
  }

  /** Updates healer service marks, exhaust and the repair tool over healed allies without surrounding rings. */
  private applyRoleAbilityVisuals() {
    if (!this.arenaStarted || !this.room || this.resultsShown) return;
    const now = Date.now();
    const healRadius = getAbilityDefinition('healer-aura').config.radius ?? 0;
    const healedSessionIds = new Set<string>();

    this.room.state.tanks.forEach((healerTank: any, healerId: string) => {
      if (healerTank.role !== 'healer' || healerTank.state === 'dead') return;
      if (now >= (healerTank.abilities?.get('healer-aura')?.activeUntil ?? 0)) return;
      this.room.state.tanks.forEach((allyTank: any, allyId: string) => {
        if (allyTank.team !== healerTank.team || allyTank.state === 'dead') return;
        const dx = (allyTank.x ?? 0) - (healerTank.x ?? 0);
        const dy = (allyTank.y ?? 0) - (healerTank.y ?? 0);
        if (dx * dx + dy * dy <= healRadius * healRadius) healedSessionIds.add(allyId);
      });
      this.room.state.minions.forEach((minion: Minion, id: string) => {
        if (minion.team !== healerTank.team || minion.hp <= 0) return;
        const dx = minion.x - healerTank.x;
        const dy = minion.y - healerTank.y;
        if (dx * dx + dy * dy <= healRadius * healRadius) healedSessionIds.add(id);
      });
    });

    this.room.state.tanks.forEach((tank: any, sessionId: string) => {
      const sprite = this.tankSprites.get(sessionId);
      if (!sprite) return;
      sprite.updateAbilityVisuals(
        tank.state === 'dead',
        (abilityId) => tank.abilities?.get(abilityId)?.activeUntil ?? 0,
        now,
        this.time.now
      );
    });

    healedSessionIds.forEach((sessionId) => {
      if (this.healEffectIcons.has(sessionId)) return;
      const icon = this.add.graphics().setDepth(500).setScale(WORLD_SCALE.entity)
        .setVisible(this.visibleEntities.has(sessionId));
      drawWrench(icon, 0, 0, 22);
      this.healEffectIcons.set(sessionId, icon);
    });
    Array.from(this.healEffectIcons.keys()).forEach((sessionId) => {
      if (healedSessionIds.has(sessionId)) return;
      this.healEffectIcons.get(sessionId)?.destroy();
      this.healEffectIcons.delete(sessionId);
    });
    const t = this.time.now;
    this.healEffectIcons.forEach((icon, sessionId) => {
      const sprite = this.tankSprites.get(sessionId) ?? this.minionSprites.get(sessionId);
      if (!sprite) return;
      const bob = Math.sin((t + sessionId.length * 137) / 260) * 5 * WORLD_SCALE.entity;
      icon.setPosition(sprite.x, sprite.y - 68 * WORLD_SCALE.entity + bob);
    });
  }

  /** Sends the request to spend one skill point on a specific role ability. */
  private upgradeAbility(abilityId: AbilityId) {
    if (!this.isMatchActive() || !this.room || (isAndroid && !this.room.connection?.isOpen)) return;
    const myTank = this.room.state.tanks.get(this.room.sessionId) as any;
    if (!myTank || myTank.state === 'dead') return;
    if ((myTank.skillPoints ?? 0) < 1) return;
    const ability = myTank.abilities?.get(abilityId);
    if (!ability || ability.level >= MAX_ABILITY_LEVEL) return;
    this.room.send('upgrade_ability', { abilityId });
  }

  /** Creates the progression panel and each independent role-ability control. */
  private createAbilityHud() {
    if (isAndroid) {
      this.androidHud = new AndroidAbilityHud({
        activate: id => this.activateAbility(id),
        upgrade: id => this.upgradeAbility(id),
        cancel: () => this.cancelRocketTargetSelection(),
        confirm: () => this.confirmTouchAim(),
        leave: () => this.handleAndroidBack()
      });
      this.setAndroidLayout(true);
      return;
    }
    const gameWidth = this.scale.width;
    const gameHeight = this.scale.height;
    const uiScale = this.viewportScale();
    const barHeight = GameScene.HUD_BAR_HEIGHT;
    const barTop = gameHeight - barHeight;
    const barCenterY = barTop + barHeight / 2;
    const bar = this.add.rectangle(gameWidth / 2, barCenterY, gameWidth, barHeight, 0x0b0d10, 0.95).setDepth(2000).setScrollFactor(0);
    const barBorder = this.add.rectangle(gameWidth / 2, barTop, gameWidth, 3, 0x3a4a63, 1).setOrigin(0.5, 0).setDepth(2001).setScrollFactor(0);

    // Left section: Level, XP Progress Bar, and Unspent Skill Points
    const levelText = this.add.text(this.viewportX(20), barTop + 12, 'LVL 1', {
      color: '#ffdd55',
      fontSize: '18px',
      fontStyle: 'bold'
    }).setOrigin(0, 0).setDepth(2001).setScrollFactor(0).setScale(uiScale);

    const xpBarX = this.viewportX(20);
    const xpBarY = barTop + 42;
    const xpBarWidth = 150;
    const xpBarHeight = 14;

    const xpBarBg = this.add.rectangle(xpBarX, xpBarY, xpBarWidth, xpBarHeight, 0x1a2230, 0.9)
      .setOrigin(0, 0)
      .setStrokeStyle(1, 0x3a4a63)
      .setDepth(2001)
      .setScrollFactor(0)
      .setScale(uiScale);

    const xpBarFill = this.add.rectangle(xpBarX, xpBarY, 0, xpBarHeight, 0x00bbff, 1)
      .setOrigin(0, 0)
      .setDepth(2002)
      .setScrollFactor(0)
      .setScale(uiScale);

    const xpText = this.add.text(this.viewportX(176), xpBarY - 1, '0 / 100 XP', {
      color: '#cfe8ff',
      fontSize: '12px',
      fontStyle: 'bold'
    }).setOrigin(0, 0).setDepth(2001).setScrollFactor(0).setScale(uiScale);

    const skillPointsText = this.add.text(this.viewportX(20), barTop + 64, 'Skill Points: 0', {
      color: '#88ffaa',
      fontSize: '13px',
      fontStyle: 'bold'
    }).setOrigin(0, 0).setDepth(2001).setScrollFactor(0).setScale(uiScale);

    const role = this.room?.state.tanks.get(this.room.sessionId)?.role;
    const abilityIds = ROLE_ABILITY_IDS[isRole(role) ? role : 'healer'];
    const createSlot = (index: number, abilityId: AbilityId) => {
      const designX = getAbilitySlotDesignX(index, abilityIds.length);
      const slotCenterX = this.viewportX(designX);
      const slotSize = 42;
      const slotTop = barCenterY - slotSize * uiScale / 2;
      const slotBg = this.add.rectangle(this.viewportX(designX - 50), barCenterY, slotSize, slotSize, 0x1c2430, 0.9)
        .setStrokeStyle(2, 0xffffff).setDepth(2001).setScrollFactor(0).setScale(uiScale).setInteractive({ useHandCursor: true });
      const icon = this.add.graphics().setDepth(2002).setScrollFactor(0);
      const cooldownOverlay = this.add.rectangle(this.viewportX(designX - 50), slotTop, slotSize, 0, 0x000000, 0.65)
        .setOrigin(0.5, 0).setDepth(2003).setScrollFactor(0).setScale(uiScale);
      const titleText = this.add.text(slotCenterX, barTop + 4, '', {
        color: '#ffffff', fontSize: '11px', fontStyle: 'bold'
      }).setOrigin(0.5, 0).setDepth(2001).setScrollFactor(0).setScale(uiScale);
      const abilityLevelText = this.add.text(slotCenterX, barTop + 22, 'Locked', {
        color: '#aaaaaa', fontSize: '11px', fontStyle: 'bold'
      }).setOrigin(0.5, 0).setDepth(2001).setScrollFactor(0).setScale(uiScale);
      const statusText = this.add.text(slotCenterX, barTop + 40, '', {
        color: '#cfe8ff', fontSize: '10px'
      }).setOrigin(0.5, 0).setDepth(2001).setScrollFactor(0).setScale(uiScale);
      const upgradeButtonBg = this.add.rectangle(this.viewportX(designX + 25), barTop + 71, 104, 22, 0x225533, 0.9)
        .setStrokeStyle(1, 0x44bb66).setDepth(2001).setScrollFactor(0).setScale(uiScale).setInteractive({ useHandCursor: true });
      const upgradeButtonText = this.add.text(this.viewportX(designX + 25), barTop + 71, 'Learn (1 SP)', {
        color: '#ffffff', fontSize: '11px', fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(2002).setScrollFactor(0).setScale(uiScale);
      const slot = {
        abilityId, slotBg, icon, cooldownOverlay, titleText, statusText, abilityLevelText,
        upgradeButtonBg, upgradeButtonText, slotSize, slotTop, slotCenterX, abilityLearned: null as boolean | null
      };
      slotBg.on('pointerdown', (pointer?: Phaser.Input.Pointer) => {
        if (!pointer || (!pointer.wasTouch && pointer.button === 0)) this.activateAbility(slot.abilityId);
      });
      slotBg.on('pointerup', (pointer: Phaser.Input.Pointer) => {
        if (this.isHudTouchTap(pointer, slotBg)) this.activateAbility(slot.abilityId);
      });
      upgradeButtonBg.on('pointerdown', (pointer?: Phaser.Input.Pointer) => {
        if (!pointer || (!pointer.wasTouch && pointer.button === 0)) this.upgradeAbility(slot.abilityId);
      });
      upgradeButtonBg.on('pointerup', (pointer: Phaser.Input.Pointer) => {
        if (this.isHudTouchTap(pointer, upgradeButtonBg)) this.upgradeAbility(slot.abilityId);
      });
      return slot;
    };

    this.abilityHud = {
      bar,
      barBorder,
      levelText,
      xpBarBg,
      xpBarFill,
      xpText,
      skillPointsText,
      slots: abilityIds.map((abilityId, index) => createSlot(index, abilityId))
    };
    this.rocketTargetHint = this.add.text(gameWidth / 2, 26, 'Select a rocket target (Esc/right-click to cancel)', {
      color: '#ffffff', fontSize: '14px', fontStyle: 'bold', backgroundColor: '#7a251dcc', padding: { x: 8, y: 5 }
    }).setOrigin(0.5).setDepth(2001).setScrollFactor(0).setScale(uiScale).setVisible(false);
  }

  private destroyAbilityHud() {
    this.androidHud?.destroy();
    this.androidHud = undefined;
    this.healEffectIcons.forEach((icon) => icon.destroy());
    this.healEffectIcons.clear();
    this.cancelRocketTargetSelection();
    this.mortarPreview?.destroy();
    this.mortarPreview = undefined;
    this.rocketTargetHint?.destroy();
    this.rocketTargetHint = undefined;
    if (!this.abilityHud) return;
    this.abilityHud.bar.destroy();
    this.abilityHud.barBorder.destroy();
    this.abilityHud.levelText.destroy();
    this.abilityHud.xpBarBg.destroy();
    this.abilityHud.xpBarFill.destroy();
    this.abilityHud.xpText.destroy();
    this.abilityHud.skillPointsText.destroy();
    this.abilityHud.slots.forEach((slot) => {
      slot.slotBg.destroy();
      slot.icon.destroy();
      slot.cooldownOverlay.destroy();
      slot.titleText.destroy();
      slot.statusText.destroy();
      slot.abilityLevelText.destroy();
      slot.upgradeButtonBg.destroy();
      slot.upgradeButtonText.destroy();
    });
    this.abilityHud = undefined;
    this.myAbilityState = null;
  }

  /** Draws a stylized shield glyph (tank) centered at cx/cy within the given icon size. */
  private drawShieldIcon(g: Phaser.GameObjects.Graphics, cx: number, cy: number, size: number) {
    const w = size * 0.7;
    const h = size * 0.9;
    g.lineStyle(4, 0xffffff, 1);
    g.fillStyle(0xffffff, 0.15);
    g.beginPath();
    g.moveTo(cx - w / 2, cy - h / 2 + h * 0.15);
    g.lineTo(cx - w / 2, cy + h * 0.1);
    g.lineTo(cx, cy + h / 2);
    g.lineTo(cx + w / 2, cy + h * 0.1);
    g.lineTo(cx + w / 2, cy - h / 2 + h * 0.15);
    g.lineTo(cx, cy - h / 2);
    g.closePath();
    g.fillPath();
    g.strokePath();
  }

  /** Draws stacked dashed lines (damagedealer) symbolizing rapid shots, centered at cx/cy within the given icon size. */
  private drawRapidFireIcon(g: Phaser.GameObjects.Graphics, cx: number, cy: number, size: number) {
    g.lineStyle(4, 0xffffff, 1);
    const dashLen = size * 0.55;
    const gapY = size * 0.28;
    for (let i = -1; i <= 1; i++) {
      g.beginPath();
      g.moveTo(cx - dashLen / 2, cy + i * gapY);
      g.lineTo(cx + dashLen / 2, cy + i * gapY);
      g.strokePath();
    }
  }

  /** Draws a glyph for the selected ability. */
  private drawAbilityIcon(g: Phaser.GameObjects.Graphics, abilityId: AbilityId, cx: number, cy: number, size: number) {
    g.clear();
    if (abilityId === 'healer-aura') drawWrench(g, cx, cy, size);
    else if (abilityId === 'healer-rescue-impulse') {
      g.lineStyle(2, 0xffffff).strokeCircle(cx, cy, size * 0.38);
      g.fillStyle(0x44dd88);
      g.fillRect(cx - size * 0.08, cy - size * 0.26, size * 0.16, size * 0.52);
      g.fillRect(cx - size * 0.26, cy - size * 0.08, size * 0.52, size * 0.16);
    } else if (abilityId === 'healer-speed') {
      g.fillStyle(0xffffff, 1);
      g.beginPath();
      g.moveTo(cx + 2, cy - size * 0.45);
      g.lineTo(cx - size * 0.35, cy + 1);
      g.lineTo(cx - 1, cy + 1);
      g.lineTo(cx - 5, cy + size * 0.45);
      g.lineTo(cx + size * 0.35, cy - 4);
      g.lineTo(cx + 3, cy - 4);
      g.closePath();
      g.fillPath();
    } else if (abilityId === 'tank-shield') {
      this.drawShieldIcon(g, cx, cy, size);
    } else if (abilityId === 'tank-barricade') {
      g.fillStyle(0x9aa7ad, 1);
      g.fillRect(cx - size * 0.36, cy - size * 0.18, size * 0.72, size * 0.36);
      g.lineStyle(2, 0xffffff, 1);
      g.lineBetween(cx - size * 0.2, cy - size * 0.16, cx - size * 0.2, cy + size * 0.16);
      g.lineBetween(cx, cy - size * 0.16, cx, cy + size * 0.16);
      g.lineBetween(cx + size * 0.2, cy - size * 0.16, cx + size * 0.2, cy + size * 0.16);
    } else if (abilityId === 'tank-protection-dome') {
      g.fillStyle(0x71d9ff, 0.22).fillCircle(cx, cy, size * 0.36);
      g.lineStyle(3, 0xffffff, 1).strokeCircle(cx, cy, size * 0.36);
      g.lineStyle(2, 0xffffff, 0.9).lineBetween(cx - size * 0.28, cy + size * 0.2, cx + size * 0.28, cy + size * 0.2);
    } else if (abilityId === 'damagedealer-mortar') {
      const scale = size / 42;
      g.fillStyle(0x202632).fillCircle(cx, cy + 2 * scale, size * 0.3);
      g.lineStyle(2 * scale, 0xffdd88).strokeCircle(cx, cy + 2 * scale, size * 0.3);
      g.lineStyle(3 * scale, 0xffaa33).lineBetween(cx + 5 * scale, cy - 8 * scale, cx + 9 * scale, cy - 14 * scale);
      g.lineBetween(cx + 9 * scale, cy - 14 * scale, cx + 15 * scale, cy - 12 * scale);
    } else if (abilityId === 'damagedealer-rapidfire') this.drawRapidFireIcon(g, cx, cy, size);
    else if (abilityId === 'scout-weitsicht') drawBinocularIcon(g, cx, cy, size);
    else if (abilityId === 'scout-offroad') drawOffroadIcon(g, cx, cy, size);
    else if (abilityId === 'scout-shockshot') drawShockIcon(g, cx, cy, size);
    else {
      g.fillStyle(0xffffff, 1);
      g.beginPath();
      g.moveTo(cx + size * 0.45, cy);
      g.lineTo(cx - size * 0.35, cy - size * 0.25);
      g.lineTo(cx - size * 0.2, cy);
      g.lineTo(cx - size * 0.35, cy + size * 0.25);
      g.closePath();
      g.fillPath();
      g.lineStyle(3, 0xffffff, 1);
      g.lineBetween(cx - size * 0.15, cy, cx - size * 0.48, cy);
    }
  }

  private activateRoleAbility(index: number) {
    const state = this.myAbilityState;
    if (!state) return;
    const abilityId = getRoleAbilityAtIndex(state.role, index);
    if (abilityId) this.activateAbility(abilityId);
  }

  private sendAbilityActivation(request: AbilityActivationRequest) {
    this.room.send('activate_ability', request);
  }

  /** Targeted weapons select first; other learned abilities activate immediately. */
  private activateAbility(abilityId: AbilityId) {
    if (!this.isMatchActive() || !this.room || (isAndroid && !this.room.connection?.isOpen)) return;
    const myTank = this.room.state.tanks.get(this.room.sessionId) as any;
    if (!myTank || myTank.state === 'dead') return;
    const ability = myTank.abilities?.get(abilityId);
    if (!ability || ability.level <= 0 || Date.now() < ability.cooldownEndsAt) return;
    if (abilityId === 'damagedealer-homing-rocket' || abilityId === 'damagedealer-mortar'
      || abilityId === 'tank-barricade' || abilityId === 'scout-shockshot' || abilityId === 'healer-rescue-impulse') {
      const selection = abilityId === 'damagedealer-mortar' ? 'mortar'
        : abilityId === 'tank-barricade' ? 'barricade'
          : abilityId === 'scout-shockshot' ? 'shock'
            : abilityId === 'healer-rescue-impulse' ? 'rescue' : 'rocket';
      this.weaponSelection = nextWeaponSelection(this.weaponSelection, selection);
      this.touchAim = undefined;
      if (this.weaponSelection) this.refreshWeaponTargeting();
      else this.cancelRocketTargetSelection();
      return;
    }
    this.cancelRocketTargetSelection();
    this.sendAbilityActivation({ abilityId });
  }

  private cancelRocketTargetSelection() {
    this.weaponSelection = null;
    this.touchAim = undefined;
    this.rocketTargetHint?.setVisible(false);
    this.mortarPreview?.clear();
    applyWeaponCursor(this.game.canvas, null);
  }

  private canConfirmTouchAim() {
    const tank = this.room?.state.tanks.get(this.room.sessionId);
    if (!tank || tank.state === 'dead' || !this.touchAim || !this.isMatchActive()) return false;
    const { x, y } = this.touchAim;
    if (this.weaponSelection === 'mortar') {
      return mortarPointRejection(tank, x, y, getAbilityDefinition('damagedealer-mortar').config.range ?? 0) === null;
    }
    if (this.weaponSelection === 'barricade') {
      return barricadePointRejection(tank, x, y, getAbilityDefinition('tank-barricade').config.placementRange ?? 0) === null;
    }
    return false;
  }

  private confirmTouchAim() {
    if (!this.canConfirmTouchAim() || !this.room?.connection?.isOpen) {
      this.statusText.setText('Choose a valid ground point before confirming.').setColor('#ffbb88');
      return;
    }
    const abilityId = this.weaponSelection === 'mortar' ? 'damagedealer-mortar' : 'tank-barricade';
    const tank = this.room.state.tanks.get(this.room.sessionId);
    const ability = tank?.abilities.get(abilityId);
    if (!ability?.level || Date.now() < ability.cooldownEndsAt) {
      this.statusText.setText('The selected ability is not ready.').setColor('#ffbb88');
      return;
    }
    this.sendAbilityActivation({ abilityId, targetX: this.touchAim!.x, targetY: this.touchAim!.y });
    this.cancelRocketTargetSelection();
  }

  private refreshWeaponTargeting() {
    if (!this.weaponSelection) return;
    const tank = this.room?.state.tanks.get(this.room.sessionId);
    if (!this.arenaStarted || this.room?.state.phase !== 'started' || !tank || tank.state === 'dead') {
      this.cancelRocketTargetSelection();
      return;
    }
    applyWeaponCursor(this.game.canvas, isAndroid ? null : this.weaponSelection);
    this.rocketTargetHint?.setVisible(true).setText(this.weaponSelection === 'mortar'
      ? 'Select Mortar ground point (Esc/right-click to cancel)'
      : this.weaponSelection === 'barricade'
        ? 'Select a road point within 180 range (Esc/right-click to cancel)'
      : this.weaponSelection === 'shock'
        ? 'Select an enemy within 650 range (Esc/right-click to cancel)'
        : this.weaponSelection === 'rescue'
          ? 'Select an allied tank, minion, or yourself within 250 range (Esc/right-click to cancel)'
          : 'Select a rocket target (Esc/right-click to cancel)');
    this.mortarPreview?.clear();
    if (this.weaponSelection !== 'mortar' && this.weaponSelection !== 'barricade') return;
    const pointer = this.input.activePointer;
    const point = isAndroid
      ? this.touchAim && { worldX: this.touchAim.x, worldY: this.touchAim.y }
      : pointer.updateWorldPoint(this.cameras.main);
    const barricadeSelection = this.weaponSelection === 'barricade';
    const config = getAbilityDefinition(barricadeSelection ? 'tank-barricade' : 'damagedealer-mortar').config;
    const range = barricadeSelection ? config.placementRange ?? 0 : config.range ?? 0;
    const preview = this.mortarPreview ?? this.add.graphics().setDepth(950);
    this.mortarPreview = preview;
    preview.lineStyle(2, barricadeSelection ? 0x9ca9ad : 0xffdd88, 0.5).strokeCircle(tank.x, tank.y, range);
    if (!point || (!isAndroid && (!this.input.manager.isOver || this.fog?.contains(pointer)
      || pointer.y >= this.scale.height - GameScene.HUD_BAR_HEIGHT))) return;
    if (barricadeSelection) {
      const valid = barricadePointRejection(tank, point.worldX, point.worldY, range) === null;
      const placement = barricadePlacementAt({ x: point.worldX, y: point.worldY });
      if (!placement) return;
      const color = valid ? 0x8de0ad : 0xff3344;
      const halfLength = placement.length / 2;
      const dx = Math.cos(placement.angle) * halfLength;
      const dy = Math.sin(placement.angle) * halfLength;
      preview.lineStyle(BARRICADE_THICKNESS, color, 0.55)
        .lineBetween(point.worldX - dx, point.worldY - dy, point.worldX + dx, point.worldY + dy);
      preview.lineStyle(2, 0xffffff, 0.9)
        .lineBetween(point.worldX - dx, point.worldY - dy, point.worldX + dx, point.worldY + dy);
      return;
    }
    const valid = mortarPointRejection(tank, point.worldX, point.worldY, range) === null;
    const color = valid ? 0xffaa44 : 0xff3344;
    preview.fillStyle(color, 0.12).fillCircle(point.worldX, point.worldY, config.radius ?? 0);
    preview.lineStyle(2, color).strokeCircle(point.worldX, point.worldY, config.radius ?? 0);
  }

  /** Redraws each role ability's independent level, cooldown, and activation state. */
  private refreshAbilityHud() {
    if (isAndroid) {
      if (this.myAbilityState) {
        const alive = this.isMatchActive() && this.room?.state.tanks.get(this.room.sessionId)?.state !== 'dead'
          && this.room?.connection?.isOpen;
        this.androidHud?.update(this.myAbilityState, this.weaponSelection, this.canConfirmTouchAim(), !!alive);
      }
      return;
    }
    if (!this.abilityHud || !this.myAbilityState) return;
    const { role, level, xp, skillPoints, abilities } = this.myAbilityState;
    const roleAbilityIds = ROLE_ABILITY_IDS[role as Role];
    if (!roleAbilityIds) return;
    if (this.abilityHud.slots.length !== roleAbilityIds.length) {
      const currentState = this.myAbilityState;
      this.destroyAbilityHud();
      this.myAbilityState = currentState;
      this.createAbilityHud();
    }
    this.abilityHud.slots.forEach((slot, index) => {
      const abilityId = roleAbilityIds[index];
      if (abilityId) slot.abilityId = abilityId;
    });
    const now = Date.now();
    this.abilityHud.levelText.setText(`LVL ${level}`);
    const requiredXp = getRequiredXpForNextLevel(level);
    const xpFraction = requiredXp > 0 ? Math.min(1, Math.max(0, xp / requiredXp)) : 0;
    const xpBarMaxWidth = 150;
    this.abilityHud.xpBarFill.setSize(xpBarMaxWidth * xpFraction, 14);
    this.abilityHud.xpText.setText(`${xp} / ${requiredXp} XP`);
    this.abilityHud.skillPointsText.setText(`Skill Points: ${skillPoints}`);

    this.abilityHud.slots.forEach((slot, index) => {
      const abilityId = slot.abilityId;
      const definition = getAbilityDefinition(abilityId);
      const ability = abilities.get(abilityId) ?? { level: 0, cooldownEndsAt: 0, cooldownMax: 0, activeUntil: 0 };
      const keyLabel = ABILITY_KEYS[index];
      slot.titleText.setText(`${definition.name.toUpperCase()} (${keyLabel})`);
      slot.slotBg.setStrokeStyle(2, this.resolveRoleVisual(role).color);
      this.drawAbilityIcon(slot.icon, abilityId, slot.slotBg.x, slot.slotBg.y, slot.slotSize * this.viewportScale());

      const abilityStatus = getAbilityHudStatus(ability, now);
      const remainingMs = abilityStatus.remainingMs;
      slot.cooldownOverlay.setSize(slot.slotSize, slot.slotSize * abilityStatus.cooldownFraction);
      const learned = ability.level > 0;
      slot.statusText.setText(
        abilityStatus.state === 'locked' ? 'LOCKED' :
          abilityStatus.state === 'active' ? 'ACTIVE' :
            abilityStatus.state === 'cooldown' ? `${Math.ceil(remainingMs / 1000)}s` : 'READY'
      );
      if (slot.abilityLearned !== learned) {
        if (learned) {
          slot.slotBg.setInteractive({ useHandCursor: true }).setAlpha(1);
          slot.icon.setAlpha(1);
        } else {
          slot.slotBg.disableInteractive().setAlpha(0.55);
          slot.icon.setAlpha(0.45);
        }
        slot.abilityLearned = learned;
      }
      if (ability.level <= 0) {
        slot.abilityLevelText.setText('Locked').setColor('#aaaaaa');
      } else if (ability.level >= MAX_ABILITY_LEVEL) {
        slot.abilityLevelText.setText(`Lv. ${ability.level} (MAX)`).setColor('#ffdd55');
      } else {
        slot.abilityLevelText.setText(`Lv. ${ability.level} / ${MAX_ABILITY_LEVEL}`).setColor('#ffffff');
      }
      const canUpgrade = skillPoints > 0 && ability.level < MAX_ABILITY_LEVEL;
      slot.upgradeButtonText.setText(ability.level >= MAX_ABILITY_LEVEL ? 'Maxed' : ability.level <= 0 ? 'Learn (1 SP)' : '+ Upgrade');
      if (canUpgrade) {
        slot.upgradeButtonBg.setFillStyle(0x227744, 1).setStrokeStyle(1, 0x44ee77);
        if (slot.upgradeButtonBg.input) slot.upgradeButtonBg.input.cursor = 'pointer';
        slot.upgradeButtonText.setColor('#ffffff');
      } else {
        slot.upgradeButtonBg.setFillStyle(0x22262a, 0.8).setStrokeStyle(1, 0x444d58);
        if (slot.upgradeButtonBg.input) slot.upgradeButtonBg.input.cursor = 'default';
        slot.upgradeButtonText.setColor('#778899');
      }
    });
  }
}
