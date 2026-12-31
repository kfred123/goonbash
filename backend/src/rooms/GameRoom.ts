import { Room, Client } from "colyseus";
import { Base, Barricade, barricadeOverlapsCircle, barricadePlacementAt, barricadePointRejection, barricadesOverlap, computeAbilityConfigForLevel, GameState, getLaneWaypoints, isAbilityId, MatchPlayerStats, Minion, ProtectionDome, Projectile, Tank, Tower } from "shared";
import { baseProtectionForTowers, isRole, minionLevelForDestroyedTowers, minionLevelMultiplier, resolveRoleStats } from "shared";
import { BLUE_BASE_POSITION, RED_BASE_POSITION, WORLD_WIDTH, WORLD_HEIGHT, TeamVision, getVisionEntities, INVALID_TARGET_MESSAGE, TOWER_COLLISION_RADIUS } from "shared";
import { lobbyRegistry } from "../lobbies/LobbyRegistry.js";
import { canChangeRole, canChangeTeam, canJoinRoom, canManageLobby, canUseGameplayActions, normalizePlayerName, resolveHostAfterLeave, selectBalancedTeam } from "./lobbyControls.js";
import { allPlayersReady, COUNTDOWN_DURATION_MS, isBotDifficulty, LOBBY_ACTION_ERROR } from "shared";
import { clampToBounds, createShotProjectile, findNearestEnemyInRange, getLivingTowers, hasDied, hasProjectileReachedTarget, isReadyToRespawn, isWithinRange, stepHomingProjectile, stepProjectileTowardTarget, stepToward, applyDamage as computeDamagedHp, nearBasePosition, respawnDelayMs, respawnTank, tickShooter } from "./combat.js";
import { activateAbility, applyDamageReduction, applyMovementDisable, canActivateRoleAbility, effectiveFireCooldown, effectiveMoveSpeed, healOverTick, homingRocketDamage, isAbilityActive, isMovementDisabled, isValidRocketTarget, isValidShockTarget, passiveHealOverTick } from "./ability.js";
import { getLaneTowerPlacements } from "./towerPlacement.js";
import { effectiveScoutTerrainMoveSpeed, effectiveTerrainMoveSpeed } from "./terrain.js";
import { applyTankProgressionStats, distributeKillXp, purchaseAbilityUpgrade } from "./progressionService.js";
import { endMatchAfterBaseDestroyed, recordPlayerDamage, recordPlayerKill, removeLeavingPlayerTank } from "./matchResults.js";
import { VisibilitySerializer } from "./VisibilitySerializer.js";
import { MORTAR_IMPACT_MESSAGE, mortarPointRejection } from "shared";
import type { BarricadePlacementRejectionReason, InvalidTargetMessage, MortarImpactMessage, MortarRejectionReason, RescueImpulseRejectionReason } from "shared";
import { mortarDamage } from "./ability.js";
import { byId, COLLISION_TOLERANCE, findClearNearBase, findLaneSpawn, movementBlockers, resolveMovement } from "./collision.js";
import { moveMinion, type MinionDetour } from "./minionMovement.js";
import { observeBot } from "./botObservation.js";
import { decideBot } from "./botPolicy.js";
import { chooseBotLane, towerLaneIndex, type LaneSituation } from "./botLanes.js";
import { ARENA_LANES, LANE_EDGE_Y } from "shared";

type AbilityPayload = { abilityId?: unknown; targetId?: unknown; targetX?: unknown; targetY?: unknown };

interface MortarFlight {
  originX: number;
  originY: number;
  elapsedMs: number;
  durationMs: number;
  buildingMultiplier: number;
}

interface PendingMinion {
  minion: Minion;
  base: Base;
  path: Array<{ x: number; y: number }>;
  logged: boolean;
}

const PROJECTILE_HIT_RADIUS = 12;
/** Each additional block of this many minions in a team lane adds one wave to that lane's spawn interval. */
export const MINION_SLOWDOWN_STEP = 3;
/** Hard cap on active plus pending minions per team lane; the lane pauses at this count. */
export const MAX_MINIONS_PER_TEAM_LANE = 8;
/** Maximum spawns per team lane that may wait for a clear activation position. */
export const MAX_PENDING_MINIONS_PER_TEAM_LANE = 2;
const PROJECTILE_MAX_LIFETIME_MS = 3000;

// World is 3x the original 800x600 arena so the camera only shows part of the map at once.
export { WORLD_WIDTH, WORLD_HEIGHT } from "shared";
const WORLD_MARGIN = 60;
const MIN_X = WORLD_MARGIN;
const MAX_X = WORLD_WIDTH - WORLD_MARGIN;
const MIN_Y = WORLD_MARGIN;
const MAX_Y = WORLD_HEIGHT - WORLD_MARGIN;
const WORLD_BOUNDS = { minX: MIN_X, maxX: MAX_X, minY: MIN_Y, maxY: MAX_Y };

export class GameRoom extends Room<GameState> {
  maxClients = 10;
  private readonly visibilitySerializer = new VisibilitySerializer();
  private spawnTimer = 0;
  private botDecisionTimer = 0;
  private projectileLifetimes = new Map<string, number>();
  private mortarFlights = new Map<string, MortarFlight>();
  private minionPaths = new Map<string, Array<{ x: number; y: number }>>();
  private minionDetours = new Map<string, MinionDetour>();
  private pendingMinions = new Map<string, PendingMinion>();
  /** Server-only team-lane key ("<team>:<laneIndex>") of every active or pending minion. */
  private minionLanes = new Map<string, string>();
  /** Lane index each living bot committed to; cleared when the bot dies. */
  private botLanes = new Map<string, number>();
  /** Per team: IDs of enemy tower ruins that team has seen. */
  private knownEnemyRuins = new Map<string, Set<string>>();
  private botLaneRandom: () => number = Math.random;
  /** Waves each team lane has sat out since it last spawned. */
  private laneWavesSinceSpawn = new Map<string, number>();
  private deferredTanks = new Set<string>();
  private nextMinionId = 0;
  private nextProtectionDomeId = 0;
  private nextBarricadeId = 0;
  private nextBotId = 0;
  private lobbyId!: string;
  private ownsLobby = false;
  private readonly connectedHumans = new Set<string>();
  private countdown?: { deadline: number; timer?: { clear(): void } };

  onCreate (options: any) {
    console.log("GameRoom created!", options);
    this.setMetadata({ lobbyId: options.lobbyId });
    const lobby = lobbyRegistry.get(options.lobbyId);
    if (!lobby) throw new Error("Lobby not found");
    lobbyRegistry.claimRoom(lobby.id);
    this.lobbyId = lobby.id;
    this.ownsLobby = true;
    const state = new GameState();
    state.lobbyName = lobby.name;
    this.setState(state);
    this.visibilitySerializer.reset(state);
    this.setSerializer(this.visibilitySerializer);
    this.createBase("blue", BLUE_BASE_POSITION.x, BLUE_BASE_POSITION.y);
    this.createBase("red", RED_BASE_POSITION.x, RED_BASE_POSITION.y);
    this.onMessage("command", (client, command: { x?: unknown; y?: unknown; targetId?: unknown }) => {
      const tank = this.state.tanks.get(client.sessionId);
      this.issueTankCommand(tank, command, () => client.send(INVALID_TARGET_MESSAGE, { action: "attack", reason: "invalid_target" }));
    });
    this.onMessage("change_team", (client, team: unknown) => {
      const tank = this.state.tanks.get(client.sessionId);
      if (!tank || !canChangeTeam(this.state.phase, team, tank.ready)) {
        this.rejectLobbyAction(client, "Team changes require a not-ready player in a waiting lobby.");
        return;
      }
      if (tank) {
        tank.team = team;
        const stats = this.state.playerStats.get(client.sessionId);
        if (stats) stats.team = team;
      }
    });
    this.onMessage("select_role", (client, role: unknown) => {
      const tank = this.state.tanks.get(client.sessionId);
      if (!tank || !canChangeRole(this.state.phase, role, tank.ready)) {
        this.rejectLobbyAction(client, "Role changes require a not-ready player in a waiting lobby.");
        return;
      }
      tank.role = role;
    });
    this.onMessage("set_ready", (client, ready: unknown) => {
      const tank = this.state.tanks.get(client.sessionId);
      if (!tank || this.state.phase !== "waiting" || typeof ready !== "boolean") {
        this.rejectLobbyAction(client, "Readiness can only be changed for yourself while waiting.");
        return;
      }
      tank.ready = ready;
    });
    this.onMessage("add_bot", (client, payload: { team?: unknown; role?: unknown; difficulty?: unknown }) => {
      const host = this.state.tanks.get(client.sessionId);
      if (!host || host.controllerType !== "human"
        || !canManageLobby(this.state.phase, client.sessionId, this.state.hostSessionId)
        || (payload?.team !== "red" && payload?.team !== "blue")
        || !isRole(payload?.role) || !isBotDifficulty(payload?.difficulty)
        || this.state.tanks.size >= this.maxClients) {
        this.rejectLobbyAction(client, "Only the host can add a valid bot to an available seat while waiting.");
        return;
      }
      const lobby = lobbyRegistry.get(this.lobbyId);
      if (!lobby || lobby.players >= lobby.maxPlayers) {
        this.rejectLobbyAction(client, "The lobby is full.");
        return;
      }
      lobbyRegistry.addBot(this.lobbyId);
      const tank = new Tank();
      tank.id = `bot-${crypto.randomUUID()}`;
      tank.name = `Bot ${++this.nextBotId}`;
      tank.team = payload.team;
      tank.role = payload.role;
      tank.controllerType = "bot";
      tank.botDifficulty = payload.difficulty;
      tank.ready = true;
      const base = this.state.bases.get(`${tank.team}-base`);
      if (!base) throw new Error(`Missing base for team ${tank.team}`);
      const spawnPoint = nearBasePosition(base.x, base.y, WORLD_BOUNDS);
      tank.x = spawnPoint.x;
      tank.y = spawnPoint.y;
      this.applyRoleStats(tank);
      this.activateTank(tank);
      this.state.tanks.set(tank.id, tank);
      const stats = new MatchPlayerStats();
      stats.name = tank.name;
      stats.team = payload.team;
      this.state.playerStats.set(tank.id, stats);
    });
    this.onMessage("remove_bot", (client, id: unknown) => {
      const host = this.state.tanks.get(client.sessionId);
      const bot = typeof id === "string" ? this.state.tanks.get(id) : undefined;
      if (!host || host.controllerType !== "human"
        || !canManageLobby(this.state.phase, client.sessionId, this.state.hostSessionId)
        || !bot || bot.controllerType !== "bot") {
        this.rejectLobbyAction(client, "Only the host can remove a bot while waiting.");
        return;
      }
      this.state.tanks.delete(bot.id);
      this.state.playerStats.delete(bot.id);
      this.deferredTanks.delete(bot.id);
      lobbyRegistry.removeBot(this.lobbyId);
    });
    this.onMessage("change_bot_team", (client, payload: { botId?: unknown; team?: unknown } | null) => {
      const host = this.state.tanks.get(client.sessionId);
      const bot = typeof payload?.botId === "string" ? this.state.tanks.get(payload.botId) : undefined;
      if (!host || host.controllerType !== "human"
        || !canManageLobby(this.state.phase, client.sessionId, this.state.hostSessionId)
        || !bot || bot.controllerType !== "bot"
        || (payload?.team !== "red" && payload?.team !== "blue")) {
        this.rejectLobbyAction(client, "Only the host can move a valid bot to a valid team while waiting.");
        return;
      }
      const stats = this.state.playerStats.get(bot.id);
      if (!stats) throw new Error(`Missing match statistics for bot ${bot.id}`);
      bot.team = payload.team;
      stats.team = payload.team;
    });
    this.onMessage("change_bot_settings", (client, payload: unknown) => {
      const host = this.state.tanks.get(client.sessionId);
      const settings = payload && typeof payload === "object" && !Array.isArray(payload)
        ? payload as Record<string, unknown> : null;
      const bot = typeof settings?.botId === "string" ? this.state.tanks.get(settings.botId) : undefined;
      const keys = settings ? Object.keys(settings) : [];
      const roleChange = keys.length === 2 && keys.includes("botId") && keys.includes("role") && isRole(settings?.role);
      const difficultyChange = keys.length === 2 && keys.includes("botId") && keys.includes("difficulty") && isBotDifficulty(settings?.difficulty);
      if (!host || host.controllerType !== "human"
        || !canManageLobby(this.state.phase, client.sessionId, this.state.hostSessionId)
        || !bot || bot.controllerType !== "bot" || (!roleChange && !difficultyChange)) {
        this.rejectLobbyAction(client, "Only the host can change a valid bot setting while waiting.");
        return;
      }
      if (isRole(settings?.role)) bot.role = settings.role;
      else if (isBotDifficulty(settings?.difficulty)) bot.botDifficulty = settings.difficulty;
    });
    this.onMessage("activate_ability", (client, payload: AbilityPayload) => {
      this.useTankAbility(this.state.tanks.get(client.sessionId), payload, error => client.send(INVALID_TARGET_MESSAGE, error));
    });
    this.onMessage("upgrade_ability", (client, payload: { abilityId?: unknown }) => {
      const tank = this.state.tanks.get(client.sessionId);
      if (!tank || this.state.phase !== "started" || tank.state === "dead") return;
      purchaseAbilityUpgrade(tank, payload?.abilityId);
    });
    this.onMessage("*", (client, type) => {
      this.rejectLobbyAction(client, type === "rename_lobby" ? "Game names cannot be changed after creation." : "Unknown action.");
    });
    this.onMessage("start_game", (client) => {
      if (!this.state.tanks.has(client.sessionId)
        || !canManageLobby(this.state.phase, client.sessionId, this.state.hostSessionId)
        || !allPlayersReady(this.state.tanks.values())) {
        this.rejectLobbyAction(client, "Only the host can start while waiting, and every player must be ready.");
        return;
      }
      this.beginCountdown();
    });

    // Fixed time-step game loop (60 FPS)
    this.setSimulationInterval((deltaTime) => this.update(deltaTime), 1000 / 60);
  }

  private issueTankCommand(
    tank: Tank | undefined, command: { x?: unknown; y?: unknown; targetId?: unknown }, reject: () => void
  ) {
    if (!tank || !canUseGameplayActions(this.state.phase) || tank.state === "dead"
      || this.isTankMovementLocked(tank, Date.now())) return;
    const targetId = typeof command?.targetId === "string" ? command.targetId : "";
    if (targetId) {
      const target = this.findLivingEntity(targetId);
      if (!target || !this.teamVision(tank.team).canSee(target)) {
        reject();
        return;
      }
      if (target.team !== tank.team) {
        tank.lockedTargetId = targetId;
        tank.hasMoveTarget = false;
        return;
      }
    }
    const x = typeof command?.x === "number" ? command.x : NaN;
    const y = typeof command?.y === "number" ? command.y : NaN;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const clamped = clampToBounds({ x, y }, MIN_X + tank.radius, MAX_X - tank.radius, MIN_Y + tank.radius, MAX_Y - tank.radius);
    tank.moveTargetX = clamped.x;
    tank.moveTargetY = clamped.y;
    tank.hasMoveTarget = true;
    tank.lockedTargetId = "";
  }

  private useTankAbility(tank: Tank | undefined, payload: AbilityPayload, reject: (message: InvalidTargetMessage) => void) {
    switch (payload?.abilityId) {
      case "healer-rescue-impulse":
        return this.activateRescueImpulse(tank, payload.targetId, reason => reject({ action: "rescue", reason }));
      case "damagedealer-mortar":
        return this.activateMortar(tank, payload.targetX, payload.targetY, reason => reject({ action: "mortar", reason }));
      case "tank-barricade":
        return this.activateBarricade(tank, payload.targetX, payload.targetY, reason => reject({ action: "barricade", reason }));
      default:
        return this.activateStandardAbility(tank, payload, action => reject({ action, reason: "invalid_target" }));
    }
  }

  private activateStandardAbility(
    tank: Tank | undefined, payload: { abilityId?: unknown; targetId?: unknown },
    reject: (action: "rocket" | "shockshot") => void
  ) {
      if (!tank || !canUseGameplayActions(this.state.phase) || tank.state === "dead") return;
      if (!isAbilityId(payload?.abilityId) || !isRole(tank.role)) return;
      const abilityId = payload.abilityId;
      const ability = tank.abilities.get(abilityId);
      const now = Date.now();
      if (!ability || !canActivateRoleAbility(now, tank.role, abilityId, ability)) return;
      const abilityConfig = computeAbilityConfigForLevel(abilityId, ability.level);
      if (abilityId === "damagedealer-homing-rocket") {
        if (typeof payload.targetId !== "string") return;
        const target = this.findLivingEntity(payload.targetId);
        if (!target || !this.teamVision(tank.team).canSee(target)
          || !isValidRocketTarget(tank, target, abilityConfig.range ?? 0)) {
          reject("rocket");
          return;
        }
        this.spawnHomingRocket(tank, target, homingRocketDamage(tank.fireDamage, ability.level), abilityConfig.projectileSpeed ?? 450);
      }
      if (abilityId === "scout-shockshot") {
        if (typeof payload.targetId !== "string") return;
        const target = this.findLivingEntity(payload.targetId);
        const shockTarget = target instanceof Tank || target instanceof Minion ? target : undefined;
        if (!shockTarget || !this.teamVision(tank.team).canSee(shockTarget)
          || !isValidShockTarget(tank, shockTarget, abilityConfig.range ?? 0)) {
          reject("shockshot");
          return;
        }
        const projectile = new Projectile();
        projectile.id = `shock-${now}-${Math.random()}`;
        projectile.team = tank.team;
        projectile.ownerId = tank.id;
        projectile.targetId = shockTarget.id;
        projectile.x = tank.x;
        projectile.y = tank.y;
        projectile.speed = abilityConfig.projectileSpeed ?? 550;
        projectile.effectDurationMs = abilityConfig.durationMs;
        projectile.isShockshot = true;
        this.state.projectiles.set(projectile.id, projectile);
        this.projectileLifetimes.set(projectile.id, 0);
      }
      const timing = activateAbility(now, abilityConfig);
      ability.cooldownEndsAt = timing.cooldownEndsAt;
      ability.cooldownMax = timing.cooldownMax;
      ability.activeUntil = timing.activeUntil;
      if (abilityId === "tank-protection-dome") {
        const dome = new ProtectionDome();
        dome.id = `dome-${this.nextProtectionDomeId++}`;
        dome.ownerId = tank.id;
        dome.team = tank.team;
        dome.x = tank.x;
        dome.y = tank.y;
        dome.radius = abilityConfig.radius ?? 180;
        dome.expiresAt = timing.activeUntil;
        dome.damageReduction = abilityConfig.magnitude;
        this.state.protectionDomes.set(dome.id, dome);
      }
      if (abilityId === "scout-weitsicht") {
        tank.sightRange = resolveRoleStats(tank.role).sightRange + abilityConfig.magnitude;
      }
  }

  private rejectLobbyAction(client: Client, message: string) {
    console.warn(`[Lobby] Rejected action from ${client.sessionId}: ${message}`);
    client.send(LOBBY_ACTION_ERROR, { message });
  }

  private beginCountdown() {
    lobbyRegistry.setCountdown(this.lobbyId, true);
    this.state.phase = "countdown";
    this.state.countdownSeconds = COUNTDOWN_DURATION_MS / 1000;
    this.state.countdownCancelReason = "";
    const countdown: { deadline: number; timer?: { clear(): void } } = {
      deadline: this.clock.elapsedTime + COUNTDOWN_DURATION_MS
    };
    this.countdown = countdown;
    const tick = () => {
      if (this.countdown !== countdown || this.state.phase !== "countdown") return;
      const remaining = countdown.deadline - this.clock.elapsedTime;
      if (remaining <= 0) {
        if (!allPlayersReady(this.state.tanks.values())) {
          this.cancelCountdown();
          return;
        }
        this.countdown = undefined;
        this.state.countdownSeconds = 0;
        lobbyRegistry.setCountdown(this.lobbyId, false);
        this.state.tanks.forEach((tank) => this.applyRoleStats(tank));
        this.createLaneTowers();
        const tanks = [...this.state.tanks.values()].sort(byId);
        for (const tank of tanks) tank.state = "dead";
        for (const tank of tanks) this.activateTank(tank);
        this.state.phase = "started";
        return;
      }
      this.state.countdownSeconds = Math.ceil(remaining / 1000);
      countdown.timer = this.clock.setTimeout(tick, Math.min(1000, remaining));
    };
    countdown.timer = this.clock.setTimeout(tick, 1000);
  }

  private cancelCountdown() {
    this.countdown?.timer?.clear();
    this.countdown = undefined;
    if (this.state?.phase !== "countdown") return;
    this.state.phase = "waiting";
    this.state.countdownSeconds = 0;
    this.state.countdownCancelReason = "player_left";
    lobbyRegistry.setCountdown(this.lobbyId, false);
  }

  update(deltaTime: number) {
    const now = Date.now();
    this.expireProtectionDomes(now);
    this.expireBarricades(now);
    if (!canUseGameplayActions(this.state.phase)) {
      this.clearMortarFlights();
      if (this.state.phase === "ended") this.clearMovementState();
      return;
    }
    const elapsedSeconds = deltaTime / 1000;
    this.updateTemporaryAbilityEffects(now);
    this.botDecisionTimer -= deltaTime;
    if (this.botDecisionTimer <= 0) {
      this.updateBots(now);
      this.botDecisionTimer = 500;
    }

    // Resolve targeting/firing before movement so units that are engaged
    // with an enemy this tick hold their ground instead of marching through it.
    this.resolveCombat(deltaTime);
    if (!canUseGameplayActions(this.state.phase)) return;
    this.resolveRespawns(now);
    this.updateTankMovement(elapsedSeconds);
    this.resolvePassiveTankHealing(elapsedSeconds);
    this.resolveHealerAuras(elapsedSeconds, now);

    this.updateMinionMovement(elapsedSeconds);
    this.resolvePendingMinions();

    this.spawnTimer -= deltaTime;
    if (this.spawnTimer <= 0) {
      this.spawnWave();
      this.spawnTimer = 10000;
    }
  }

  private updateBots(now: number) {
    const botTeams = new Set<string>();
    for (const tank of this.state.tanks.values()) {
      if (tank.controllerType !== "bot" || !tank.botDifficulty) continue;
      if (tank.state === "dead") this.botLanes.delete(tank.id);
      else botTeams.add(tank.team);
    }
    for (const team of botTeams) this.rememberVisibleEnemyRuins(team);
    for (const tank of this.state.tanks.values()) {
      if (tank.controllerType !== "bot" || !tank.botDifficulty || tank.state === "dead") continue;
      const laneIndex = this.botLanes.get(tank.id) ?? this.assignBotLane(tank);
      const decision = decideBot(observeBot(this.state, tank), now, laneIndex);
      if (decision.upgrade) purchaseAbilityUpgrade(tank, decision.upgrade);
      if (decision.ability) this.useTankAbility(tank, decision.ability,
        ({ action, reason }) => console.warn(`[Bot] Rejected ${action} for ${tank.id}: ${reason}`));
      this.issueTankCommand(tank, decision.command, () => console.warn(`[Bot] Rejected attack for ${tank.id}`));
    }
  }

  /** Records enemy tower ruins currently visible to a team, so lane choices never use concealed state. */
  private rememberVisibleEnemyRuins(team: string) {
    const vision = new TeamVision(team, getVisionEntities(this.state));
    let known = this.knownEnemyRuins.get(team);
    this.state.towers.forEach((tower) => {
      if (tower.team === team || !hasDied(tower.hp) || !vision.canSee(tower)) return;
      if (!known) this.knownEnemyRuins.set(team, known = new Set());
      known.add(tower.id);
    });
  }

  /** Lane a tank is already fighting on, or undefined while it is still at its base. */
  private occupiedLane(tank: Tank, base: Base | undefined): number | undefined {
    if (base && Math.hypot(tank.x - base.x, tank.y - base.y) <= 200) return undefined;
    return LANE_EDGE_Y.reduce((nearest, row, index) =>
      Math.abs(tank.y - row) < Math.abs(tank.y - LANE_EDGE_Y[nearest]) ? index : nearest, 0);
  }

  private assignBotLane(bot: Tank): number {
    const base = [...this.state.bases.values()].find(candidate => candidate.team === bot.team);
    const current = this.occupiedLane(bot, base);
    if (current !== undefined) {
      this.botLanes.set(bot.id, current);
      return current;
    }
    const lanes: LaneSituation[] = ARENA_LANES.map(() => ({ alliedTanks: 0, ownTowersAlive: 0, knownEnemyRuins: 0 }));
    this.state.tanks.forEach((ally) => {
      if (ally.id === bot.id || ally.team !== bot.team || ally.state === "dead") return;
      const laneIndex = ally.controllerType === "bot" ? this.botLanes.get(ally.id) : this.occupiedLane(ally, base);
      if (laneIndex !== undefined && lanes[laneIndex]) lanes[laneIndex].alliedTanks += 1;
    });
    this.state.towers.forEach((tower) => {
      const laneIndex = towerLaneIndex(tower.id);
      if (laneIndex === undefined || !lanes[laneIndex]) return;
      if (tower.team === bot.team && !hasDied(tower.hp)) lanes[laneIndex].ownTowersAlive += 1;
      if (tower.team !== bot.team && this.knownEnemyRuins.get(bot.team)?.has(tower.id)) lanes[laneIndex].knownEnemyRuins += 1;
    });
    const laneIndex = chooseBotLane(lanes, this.botLaneRandom);
    this.botLanes.set(bot.id, laneIndex);
    return laneIndex;
  }

  private expireProtectionDomes(now: number) {
    this.state.protectionDomes.forEach((dome, id) => {
      if (dome.expiresAt <= now) this.state.protectionDomes.delete(id);
    });
  }

  private expireBarricades(now: number) {
    this.state.barricades.forEach((barricade, id) => {
      if (barricade.expiresAt <= now || barricade.hp <= 0) this.state.barricades.delete(id);
    });
  }

  /**
   * Moves each alive player tank toward its locked attack target (when out of fire
   * range) or its commanded move-to-point destination, and leaves it standing still
   * once it arrives, has no destination, or is in range of its locked target (where
   * `updateLockedShooter` handles firing instead).
   */
  private updateTankMovement(elapsedSeconds: number) {
    [...this.state.tanks.values()].sort(byId).forEach((tank) => {
      if (tank.state === "dead") return;
      const now = Date.now();
      if (this.isTankMovementLocked(tank, now)) return;
      const speedAbility = tank.abilities.get("healer-speed");
      const speedActive = tank.role === "healer" && isAbilityActive(now, speedAbility);
      const speedMultiplier = speedAbility
        ? computeAbilityConfigForLevel("healer-speed", speedAbility.level).magnitude
        : 1;
      const effectiveSpeed = effectiveMoveSpeed(tank.moveSpeed, speedActive, speedMultiplier);
      const offroad = tank.abilities.get("scout-offroad");
      const offroadActive = tank.role === "scout" && isAbilityActive(now, offroad);
      const offroadMultiplier = computeAbilityConfigForLevel("scout-offroad", offroad?.level ?? 0).magnitude;
      const speed = effectiveScoutTerrainMoveSpeed(effectiveSpeed, tank, offroadActive, offroadMultiplier) * elapsedSeconds;
      if (tank.lockedTargetId) {
        const target = this.findLivingEntity(tank.lockedTargetId);
        if (!target || target.team === tank.team || !this.teamVision(tank.team).canSee(target)) {
          tank.lockedTargetId = "";
          tank.targetId = "";
          tank.hasMoveTarget = false;
          return;
        }
        if (isWithinRange(tank, target, tank.fireRange)) return;
        const next = stepToward(tank, target, speed, 0);
        this.moveTank(tank, next);
        return;
      }
      if (!tank.hasMoveTarget) return;
      const next = stepToward(tank, { x: tank.moveTargetX, y: tank.moveTargetY }, speed, 0);
      this.moveTank(tank, next);
      if (Math.hypot(tank.x - tank.moveTargetX, tank.y - tank.moveTargetY) <= COLLISION_TOLERANCE) tank.hasMoveTarget = false;
    });
  }

  private moveTank(tank: Tank, destination: { x: number; y: number }) {
    const position = resolveMovement(tank, { x: destination.x - tank.x, y: destination.y - tank.y },
      tank.radius, movementBlockers(tank, this.state), WORLD_BOUNDS);
    tank.x = position.x;
    tank.y = position.y;
  }

  private updateMinionMovement(elapsedSeconds: number) {
    for (const minion of [...this.state.minions.values()].sort(byId)) {
      if (minion.targetId || minion.hp <= 0 || isMovementDisabled(Date.now(), minion.movementDisabledUntil)) continue;
      const speed = effectiveTerrainMoveSpeed(minion.speed, minion) * elapsedSeconds;
      const position = moveMinion(minion, speed, movementBlockers(minion, this.state), WORLD_BOUNDS, this.minionDetours);
      minion.x = position.x;
      minion.y = position.y;
      if (Math.hypot(minion.waypointX - minion.x, minion.waypointY - minion.y) <= 1) {
        const next = this.minionPaths.get(minion.id)?.shift();
        if (next) {
          minion.waypointX = next.x;
          minion.waypointY = next.y;
          this.minionDetours.delete(minion.id);
        }
      }
    }
  }

  /** Assigns automatic targets, fires cooled-down units, and advances/resolves projectiles. */
  private resolveCombat(deltaTime: number) {
    const aliveTanks = [...this.state.tanks.values()].filter((tank) => tank.state !== "dead");
    const minions = [...this.state.minions.values()];
    const bases = [...this.state.bases.values()].filter((base) => !hasDied(base.hp));
    const towers = getLivingTowers(this.state.towers.values());
    const barricades = [...this.state.barricades.values()]
      .filter((barricade) => barricade.hp > 0 && barricade.expiresAt > Date.now());
    const enemyCandidates: Array<Tank | Minion | Base | Tower | Barricade> =
      [...aliveTanks, ...minions, ...bases, ...towers, ...barricades];
    const visibleCandidates = new Map<string, Array<Tank | Minion | Base | Tower | Barricade>>();
    for (const team of ["blue", "red"]) {
      const vision = this.teamVision(team);
      visibleCandidates.set(team, enemyCandidates.filter((candidate) => candidate.team !== team && vision.canSee(candidate)));
    }
    for (const tank of aliveTanks) this.updateLockedShooter(tank, visibleCandidates.get(tank.team) ?? [], deltaTime);
    for (const minion of minions) this.updateShooter(minion, visibleCandidates.get(minion.team) ?? [], deltaTime);
    for (const tower of towers) this.updateShooter(tower, visibleCandidates.get(tower.team) ?? [], deltaTime);
    for (const base of bases) this.updateShooter(base, visibleCandidates.get(base.team) ?? [], deltaTime);

    this.updateProjectiles(deltaTime);
  }

  private teamVision(team: string): TeamVision {
    return new TeamVision(team, getVisionEntities(this.state));
  }

  /**
   * Fires a player tank at its player-selected locked target when one is set and in
   * range. When the tank has no locked target (or its lock was just cleared because
   * the target became invalid), it falls back to automatically engaging the nearest
   * enemy already within its fire range, the same way minions do -- this does not
   * move the tank into range, it only opportunistically fires at whatever enemy is
   * already nearby.
   */
  private updateLockedShooter(
    tank: Tank, enemyCandidates: Array<Tank | Minion | Base | Tower | Barricade>, deltaTime: number
  ) {
    if (tank.fireCooldown > 0) tank.fireCooldown = Math.max(0, tank.fireCooldown - deltaTime);
    if (tank.lockedTargetId) {
      const target = this.findLivingEntity(tank.lockedTargetId);
      if (!target || !enemyCandidates.includes(target)) {
        tank.lockedTargetId = "";
        tank.targetId = "";
        tank.hasMoveTarget = false;
      } else if (isWithinRange(tank, target, tank.fireRange)) {
        tank.targetId = target.id;
        if (tank.fireCooldown <= 0) {
          this.spawnProjectile(tank, target);
          tank.fireCooldown = this.computeFireCooldown(tank);
        }
        return;
      } else {
        // Still locked but out of range: keep chasing (handled by updateTankMovement)
        // and don't auto-engage a different, merely-nearby enemy in the meantime.
        tank.targetId = "";
        return;
      }
    }

    const target = findNearestEnemyInRange(tank, enemyCandidates, tank.fireRange);
    tank.targetId = target?.id ?? "";
    if (target && tank.fireCooldown <= 0) {
      this.spawnProjectile(tank, target);
      tank.fireCooldown = this.computeFireCooldown(tank);
    }
  }

  /** Computes a tank's next fire cooldown, applying the Damagedealer's rapid-fire multiplier while active. */
  private computeFireCooldown(tank: Tank): number {
    if (tank.role !== "damagedealer") return tank.fireCooldownMax;
    const rapidFire = tank.abilities.get("damagedealer-rapidfire");
    const active = isAbilityActive(Date.now(), rapidFire);
    const abilityConfig = computeAbilityConfigForLevel("damagedealer-rapidfire", rapidFire?.level ?? 0);
    return effectiveFireCooldown(tank.fireCooldownMax, active, abilityConfig.magnitude);
  }

  /** Acquires the nearest enemy target -- including enemy bases -- (ignoring all friendly units) and fires when ready. */
  private updateShooter(
    unit: Tank | Minion | Tower | Base,
    enemyCandidates: Array<Tank | Minion | Base | Tower | Barricade>,
    deltaTime: number
  ) {
    tickShooter(unit, enemyCandidates, deltaTime, (shooter, target) => this.spawnProjectile(shooter, target));
  }

  private spawnProjectile(
    shooter: Tank | Minion | Tower | Base,
    target: { id: string; x: number; y: number; team: string }
  ) {
    const projectile = createShotProjectile(shooter, target, `shot-${Date.now()}-${Math.random()}`);
    this.state.projectiles.set(projectile.id, projectile);
    this.projectileLifetimes.set(projectile.id, 0);
  }

  private spawnHomingRocket(shooter: Tank, target: { id: string }, damage: number, speed: number) {
    const projectile = new Projectile();
    projectile.id = `rocket-${Date.now()}-${Math.random()}`;
    projectile.team = shooter.team;
    projectile.ownerId = shooter.id;
    projectile.targetId = target.id;
    projectile.x = shooter.x;
    projectile.y = shooter.y;
    projectile.damage = damage;
    projectile.speed = speed;
    projectile.isHomingRocket = true;
    this.state.projectiles.set(projectile.id, projectile);
    this.projectileLifetimes.set(projectile.id, 0);
  }

  private activateRescueImpulse(tank: Tank | undefined, targetId: unknown, reject: (reason: RescueImpulseRejectionReason) => void) {
    if (!tank || !canUseGameplayActions(this.state.phase) || tank.state === "dead" || tank.hp <= 0) {
      reject("inactive");
      return;
    }
    if (tank.role !== "healer") {
      reject("unavailable");
      return;
    }
    const ability = tank.abilities.get("healer-rescue-impulse");
    if (!ability || ability.level <= 0) {
      reject("unlearned");
      return;
    }
    const now = Date.now();
    if (now < ability.cooldownEndsAt) {
      reject("cooldown");
      return;
    }
    const config = computeAbilityConfigForLevel("healer-rescue-impulse", ability.level);
    const target = typeof targetId === "string"
      ? this.state.tanks.get(targetId) ?? this.state.minions.get(targetId) : undefined;
    if (!target || target.team !== tank.team || (target instanceof Tank && target.state === "dead") || target.hp <= 0
      || !this.teamVision(tank.team).canSee(target) || !isWithinRange(tank, target, config.range!)) {
      reject("invalid_target");
      return;
    }
    target.hp = Math.min(target.maxHp, target.hp + config.magnitude);
    Object.assign(ability, activateAbility(now, config), { activeUntil: 0 });
  }

  private activateMortar(tank: Tank | undefined, x: unknown, y: unknown, reject: (reason: MortarRejectionReason) => void) {
    if (!tank || !canUseGameplayActions(this.state.phase) || tank.state === "dead" || tank.hp <= 0) {
      reject("inactive");
      return;
    }
    if (tank.role !== "damagedealer") {
      reject("unavailable");
      return;
    }
    const ability = tank.abilities.get("damagedealer-mortar");
    if (!ability || ability.level <= 0) {
      reject("unlearned");
      return;
    }
    const now = Date.now();
    if (now < ability.cooldownEndsAt) {
      reject("cooldown");
      return;
    }
    const config = computeAbilityConfigForLevel("damagedealer-mortar", ability.level);
    const reason = mortarPointRejection(tank, x, y, config.range!);
    if (reason) {
      reject(reason);
      return;
    }
    // The validator above checks unknown transport coordinates before narrowing.
    if (typeof x !== "number" || typeof y !== "number") throw new Error("Validated Mortar point is not numeric");
    const projectile = new Projectile();
    projectile.id = `mortar-${now}-${Math.random()}`;
    projectile.team = tank.team;
    projectile.ownerId = tank.id;
    projectile.x = tank.x;
    projectile.y = tank.y;
    projectile.isMortar = true;
    projectile.landingX = x;
    projectile.landingY = y;
    projectile.blastRadius = config.radius!;
    projectile.damage = mortarDamage(tank.fireDamage, ability.level);
    this.mortarFlights.set(projectile.id, {
      originX: tank.x, originY: tank.y, elapsedMs: 0,
      durationMs: config.flightDurationMs!, buildingMultiplier: config.buildingMultiplier!
    });
    this.state.projectiles.set(projectile.id, projectile);
    Object.assign(ability, activateAbility(now, config));
  }

  private activateBarricade(tank: Tank | undefined, x: unknown, y: unknown, reject: (reason: BarricadePlacementRejectionReason) => void) {
    if (!tank || !canUseGameplayActions(this.state.phase) || tank.state === "dead" || tank.hp <= 0) {
      reject("inactive");
      return;
    }
    if (tank.role !== "tank") {
      reject("unavailable");
      return;
    }
    const ability = tank.abilities.get("tank-barricade");
    if (!ability || ability.level <= 0) {
      reject("unlearned");
      return;
    }
    const now = Date.now();
    if (now < ability.cooldownEndsAt) {
      reject("cooldown");
      return;
    }
    const config = computeAbilityConfigForLevel("tank-barricade", ability.level);
    const reason = barricadePointRejection(tank, x, y, config.placementRange!);
    if (reason) {
      reject(reason);
      return;
    }
    if (typeof x !== "number" || typeof y !== "number") throw new Error("Validated Barricade point is not numeric");
    const placement = barricadePlacementAt({ x, y });
    if (!placement) {
      reject("invalid_point");
      return;
    }
    const overlapsStructure = [...this.state.bases.values(), ...this.state.towers.values()]
      .some((structure) => structure.hp > 0 && barricadeOverlapsCircle(placement, structure));
    const overlapsBarricade = [...this.state.barricades.values()]
      .some((barricade) => barricade.hp > 0 && barricadesOverlap(placement, barricade));
    if (overlapsStructure || overlapsBarricade) {
      reject("overlap");
      return;
    }
    const barricade = new Barricade();
    barricade.id = `barricade-${this.nextBarricadeId++}`;
    barricade.ownerId = tank.id;
    barricade.team = tank.team;
    barricade.x = x;
    barricade.y = y;
    barricade.angle = placement.angle;
    barricade.length = placement.length;
    barricade.hp = barricade.maxHp;
    barricade.expiresAt = now + config.durationMs;
    this.state.barricades.set(barricade.id, barricade);
    Object.assign(ability, activateAbility(now, config));
  }

  private resolveMortarImpact(projectile: Projectile, flight: MortarFlight) {
    const impact: MortarImpactMessage = {
      shotId: projectile.id, team: projectile.team,
      x: projectile.landingX, y: projectile.landingY, radius: projectile.blastRadius
    };
    // Capture authorized recipients before deaths remove their vision observers.
    for (const client of this.clients) {
      const team = this.state.tanks.get(client.sessionId)?.team;
      if (team && (team === projectile.team || this.teamVision(team).canSee(impact))) {
        client.send(MORTAR_IMPACT_MESSAGE, impact);
      }
    }
    const candidates = [
      ...this.state.tanks.values(), ...this.state.minions.values(),
      ...this.state.towers.values(), ...this.state.bases.values()
    ];
    for (const entity of candidates) {
      if (!canUseGameplayActions(this.state.phase)) break;
      if (entity.team === projectile.team || entity.hp <= 0
        || (entity instanceof Tank && entity.state === "dead")
        || !isWithinRange(impact, entity, impact.radius)) continue;
      const multiplier = entity instanceof Tower || entity instanceof Base ? flight.buildingMultiplier : 1;
      this.applyDamage(entity, projectile.damage * multiplier, projectile.ownerId);
    }
  }

  private clearMortarFlights() {
    for (const id of this.mortarFlights.keys()) {
      if (this.state.projectiles.has(id)) this.state.projectiles.delete(id);
    }
    this.mortarFlights.clear();
  }

  /** Moves every in-flight projectile toward its target, applies damage on impact, and cleans up. */
  private updateProjectiles(deltaTime: number) {
    if (!canUseGameplayActions(this.state.phase)) {
      this.clearMortarFlights();
      return;
    }
    const elapsedSeconds = deltaTime / 1000;
    const toRemove: string[] = [];
    for (const id of this.mortarFlights.keys()) {
      if (!this.state.projectiles.has(id)) this.mortarFlights.delete(id);
    }

    for (const projectile of [...this.state.projectiles.values()]) {
      if (!canUseGameplayActions(this.state.phase)) break;
      if (projectile.isMortar) {
        const flight = this.mortarFlights.get(projectile.id);
        if (!flight) throw new Error(`Missing Mortar flight metadata for ${projectile.id}`);
        flight.elapsedMs += deltaTime;
        projectile.flightProgress = Math.min(1, flight.elapsedMs / flight.durationMs);
        projectile.x = flight.originX + (projectile.landingX - flight.originX) * projectile.flightProgress;
        projectile.y = flight.originY + (projectile.landingY - flight.originY) * projectile.flightProgress;
        if (projectile.flightProgress >= 1) {
          this.resolveMortarImpact(projectile, flight);
          toRemove.push(projectile.id);
        }
        continue;
      }
      const target = this.findLivingEntity(projectile.targetId);
      if (projectile.isHomingRocket) {
        if (!target) {
          toRemove.push(projectile.id);
          continue;
        }
        const step = stepHomingProjectile(projectile, target, projectile.speed, elapsedSeconds, PROJECTILE_HIT_RADIUS);
        if (step.status === "target-lost") {
          toRemove.push(projectile.id);
          continue;
        }
        projectile.x = step.position.x;
        projectile.y = step.position.y;
        if (step.status === "impact") {
          this.applyDamage(target, projectile.damage, projectile.ownerId);
          toRemove.push(projectile.id);
        }
        continue;
      }
      if (!target) {
        toRemove.push(projectile.id);
        continue;
      }

      const nextPosition = stepProjectileTowardTarget(projectile, target, projectile.speed, elapsedSeconds);
      projectile.x = nextPosition.x;
      projectile.y = nextPosition.y;

      if (hasProjectileReachedTarget(projectile.x, projectile.y, target.x, target.y, PROJECTILE_HIT_RADIUS)) {
        if (projectile.isShockshot) {
          if (target instanceof Tank || target instanceof Minion) {
            applyMovementDisable(target, Date.now(), projectile.effectDurationMs);
          }
        } else {
          this.applyDamage(target, projectile.damage, projectile.ownerId);
        }
        toRemove.push(projectile.id);
        continue;
      }

      if (!projectile.isHomingRocket) {
        const lifetime = (this.projectileLifetimes.get(projectile.id) ?? 0) + deltaTime;
        this.projectileLifetimes.set(projectile.id, lifetime);
        if (lifetime >= PROJECTILE_MAX_LIFETIME_MS) toRemove.push(projectile.id);
      }
    }

    for (const id of toRemove) {
      if (this.state.projectiles.has(id)) this.state.projectiles.delete(id);
      this.projectileLifetimes.delete(id);
      this.mortarFlights.delete(id);
    }
  }

  /** Looks up a still-alive tank, minion, or not-yet-destroyed base by id. */
  private findLivingEntity(id: string): Tank | Minion | Base | Tower | Barricade | undefined {
    const tank = this.state.tanks.get(id);
    if (tank) return tank.state === "dead" ? undefined : tank;
    const minion = this.state.minions.get(id);
    if (minion) return minion;
    const base = this.state.bases.get(id);
    if (base) return hasDied(base.hp) ? undefined : base;
    const tower = this.state.towers.get(id);
    if (tower) return hasDied(tower.hp) ? undefined : tower;
    const barricade = this.state.barricades.get(id);
    if (barricade) return hasDied(barricade.hp) ? undefined : barricade;
    return undefined;
  }

  private applyDamage(entity: Tank | Minion | Base | Tower | Barricade, damage: number, attackerId = "") {
    if (entity instanceof Tank && entity.state === "dead") return;
    let effectiveDamage = damage;
    let reduction = 0;
    if (entity instanceof Tank && entity.role === "tank") {
      const now = Date.now();
      const shield = entity.abilities.get("tank-shield");
      const shieldReduction = isAbilityActive(now, shield)
        ? computeAbilityConfigForLevel("tank-shield", shield?.level ?? 0).magnitude
        : 0;
      reduction = shieldReduction;
    }
    if ((entity instanceof Tank || entity instanceof Minion) && entity.hp > 0) {
      const now = Date.now();
      this.state.protectionDomes.forEach((dome) => {
        if (dome.team !== entity.team || dome.expiresAt <= now
          || Math.hypot(entity.x - dome.x, entity.y - dome.y) > dome.radius) return;
        reduction = Math.max(reduction, dome.damageReduction);
      });
    }
    if (entity instanceof Base) reduction = this.baseProtection(entity.team);
    effectiveDamage = applyDamageReduction(damage, reduction);
    const hpBefore = entity.hp;
    entity.hp = computeDamagedHp(entity.hp, effectiveDamage);
    const attackerStats = this.state.playerStats.get(attackerId);
    const actualDamage = recordPlayerDamage(attackerStats, entity.team, hpBefore, entity.hp);
    if (!hasDied(entity.hp)) return;
    if (entity instanceof Tank) {
      const victimPos = { x: entity.x, y: entity.y };
      if (actualDamage > 0) recordPlayerKill(attackerStats, entity.team);
      this.killTank(entity);
      distributeKillXp(victimPos, entity.team, "player", this.state.tanks.values());
    } else if (entity instanceof Minion) {
      const victimPos = { x: entity.x, y: entity.y };
      this.state.minions.delete(entity.id);
      this.minionPaths.delete(entity.id);
      this.minionDetours.delete(entity.id);
      this.minionLanes.delete(entity.id);
      distributeKillXp(victimPos, entity.team, "minion", this.state.tanks.values());
    } else if (entity instanceof Tower) {
      distributeKillXp({ x: entity.x, y: entity.y }, entity.team, "tower", this.state.tanks.values());
      entity.targetId = "";
      this.syncBaseProtection();
    } else if (entity instanceof Barricade) {
      this.state.barricades.delete(entity.id);
    } else if (entity instanceof Base) {
      if (endMatchAfterBaseDestroyed(this.state, entity.team)) {
        this.projectileLifetimes.clear();
        this.clearMortarFlights();
        this.clearMovementState();
      }
    }
  }

  private baseProtection(team: string) {
    let living = 0;
    this.state.towers.forEach((tower) => { if (tower.team === team && !hasDied(tower.hp)) living++; });
    return baseProtectionForTowers(living);
  }

  private syncBaseProtection() {
    this.state.bases.forEach((base) => { base.protection = this.baseProtection(base.team); });
  }

  private minionLevel(team: string) {
    let destroyed = 0;
    this.state.towers.forEach((tower) => { if (tower.team !== team && hasDied(tower.hp)) destroyed++; });
    return minionLevelForDestroyedTowers(destroyed);
  }

  private killTank(tank: Tank) {
    const base = this.state.bases.get(`${tank.team}-base`)
      ?? (tank.team === "blue" ? BLUE_BASE_POSITION : RED_BASE_POSITION);
    const position = nearBasePosition(base.x, base.y, WORLD_BOUNDS);
    tank.hp = 0;
    tank.state = "dead";
    tank.x = position.x;
    tank.y = position.y;
    tank.targetId = "";
    tank.lockedTargetId = "";
    tank.hasMoveTarget = false;
    tank.moveTargetX = position.x;
    tank.moveTargetY = position.y;
    tank.abilities.forEach((ability, abilityId) => {
      if (abilityId !== "tank-protection-dome") ability.activeUntil = 0;
    });
    tank.sightRange = resolveRoleStats(tank.role).sightRange;
    tank.movementDisabledUntil = 0;
    tank.respawnAt = Date.now() + respawnDelayMs(tank.level);
  }

  /** Applies the base stats for a tank's currently selected role (spawn/match-start stat setup). */
  private applyRoleStats(tank: Tank) {
    const stats = resolveRoleStats(tank.role);
    tank.maxHp = stats.maxHp;
    tank.hp = stats.maxHp;
    tank.moveSpeed = stats.moveSpeed;
    tank.fireRange = stats.fireRange;
    tank.sightRange = stats.sightRange;
    tank.fireCooldownMax = stats.fireCooldownMax;
    tank.fireDamage = stats.fireDamage;
    applyTankProgressionStats(tank);
    tank.hp = tank.maxHp;
  }

  /** Passively heals living player tanks at one percent of current maximum HP per second. */
  private resolvePassiveTankHealing(elapsedSeconds: number) {
    this.state.tanks.forEach((tank) => {
      if (tank.state === "dead" || tank.hp <= 0 || tank.hp >= tank.maxHp) return;
      tank.hp = passiveHealOverTick(tank.hp, tank.maxHp, elapsedSeconds);
    });
  }

  /** Heals allied tanks and minions within each active Healer aura once per tick. */
  private resolveHealerAuras(elapsedSeconds: number, now: number) {
    this.state.tanks.forEach((healer) => {
      if (healer.role !== "healer" || healer.state === "dead") return;
      const aura = healer.abilities.get("healer-aura");
      if (!isAbilityActive(now, aura)) return;
      const config = computeAbilityConfigForLevel("healer-aura", aura?.level ?? 0);
      this.state.tanks.forEach((ally) => {
        if (ally.state === "dead" || ally.team !== healer.team) return;
        if (!isWithinRange(healer, ally, config.radius ?? 0)) return;
        ally.hp = healOverTick(ally.hp, ally.maxHp, config.magnitude, elapsedSeconds);
      });
      this.state.minions.forEach((ally) => {
        if (ally.hp <= 0 || ally.team !== healer.team) return;
        if (!isWithinRange(healer, ally, config.radius ?? 0)) return;
        ally.hp = healOverTick(ally.hp, ally.maxHp, config.magnitude, elapsedSeconds);
      });
    });
  }

  private isTankMovementLocked(tank: Tank, now: number): boolean {
    return isMovementDisabled(now, tank.movementDisabledUntil);
  }

  private updateTemporaryAbilityEffects(now: number) {
    this.state.tanks.forEach((tank) => {
      if (tank.role !== "scout" || isAbilityActive(now, tank.abilities.get("scout-weitsicht"))) return;
      const baseSightRange = resolveRoleStats(tank.role).sightRange;
      if (tank.sightRange !== baseSightRange) tank.sightRange = baseSightRange;
    });
  }

  /** Restores a dead tank to full HP at its team's base once its respawn delay has elapsed. */
  private resolveRespawns(now: number) {
    [...this.state.tanks.values()].sort(byId).forEach((tank) => {
      if (!isReadyToRespawn(tank, now)) return;
      this.activateTank(tank);
    });
  }

  private activateTank(tank: Tank) {
    const base = this.state.bases.get(`${tank.team}-base`);
    if (!base) throw new Error(`Missing base for tank ${tank.id}`);
    const position = findClearNearBase(base, tank.radius, movementBlockers(tank, this.state), WORLD_BOUNDS, tank);
    if (position) {
      const respawned = respawnTank(tank.maxHp, position.x, position.y);
      Object.assign(tank, respawned);
      this.deferredTanks.delete(tank.id);
    } else {
      tank.state = "dead";
      tank.hp = 0;
      if (!this.deferredTanks.has(tank.id)) console.warn(`Tank activation deferred: ${tank.id}`);
      this.deferredTanks.add(tank.id);
    }
  }

  private createBase(team: string, x: number, y: number) {
    const base = new Base();
    base.id = `${team}-base`;
    base.team = team;
    base.x = x;
    base.y = y;
    this.state.bases.set(base.id, base);
  }

  private createLaneTowers() {
    const blueBase = this.state.bases.get("blue-base");
    const redBase = this.state.bases.get("red-base");
    if (!blueBase || !redBase) return;
    for (const placement of getLaneTowerPlacements(blueBase, redBase)) {
      const tower = new Tower();
      tower.id = `${placement.team}-tower-lane-${placement.laneIndex}-${placement.towerIndex}-${placement.side}`;
      tower.team = placement.team;
      tower.x = placement.x;
      tower.y = placement.y;
      tower.radius = TOWER_COLLISION_RADIUS;
      this.state.towers.set(tower.id, tower);
    }
    this.syncBaseProtection();
  }

  private spawnWave() {
    const blueBase = this.state.bases.get("blue-base");
    const redBase = this.state.bases.get("red-base");
    if (!blueBase || !redBase) return;
    const lanePaths = getLaneWaypoints(blueBase, redBase);
    const { total, pending } = this.countMinionsPerLane();
    for (const base of [blueBase, redBase]) {
      lanePaths.forEach((lanePath, laneIndex) => {
        const laneKey = `${base.team}:${laneIndex}`;
        const count = total.get(laneKey) ?? 0;
        const wavesSinceSpawn = this.laneWavesSinceSpawn.get(laneKey) ?? 0;
        const interval = 1 + Math.floor(count / MINION_SLOWDOWN_STEP);
        if (count >= MAX_MINIONS_PER_TEAM_LANE || (pending.get(laneKey) ?? 0) >= MAX_PENDING_MINIONS_PER_TEAM_LANE
          || wavesSinceSpawn + 1 < interval) {
          this.laneWavesSinceSpawn.set(laneKey, wavesSinceSpawn + 1);
          return;
        }
        this.laneWavesSinceSpawn.set(laneKey, 0);
        const minion = new Minion();
        minion.id = `${base.team}-minion-${this.nextMinionId++}`;
        minion.team = base.team;
        minion.level = this.minionLevel(base.team);
        const multiplier = minionLevelMultiplier(minion.level);
        minion.maxHp = Math.round(minion.maxHp * multiplier);
        minion.hp = minion.maxHp;
        minion.fireDamage *= multiplier;
        const path = base.team === "blue" ? lanePath : [...lanePath].reverse();
        const [start, firstWaypoint, ...restOfPath] = path;
        minion.x = start.x;
        minion.y = start.y;
        minion.waypointX = firstWaypoint.x;
        minion.waypointY = firstWaypoint.y;
        this.minionLanes.set(minion.id, laneKey);
        this.pendingMinions.set(minion.id, { minion, base, path: restOfPath, logged: false });
      });
    }
    this.resolvePendingMinions();
  }

  /** Counts active plus pending minions per team lane, dropping entries for minions that no longer exist. */
  private countMinionsPerLane() {
    const total = new Map<string, number>();
    const pending = new Map<string, number>();
    for (const [id, laneKey] of this.minionLanes) {
      const isPending = this.pendingMinions.has(id);
      if (!isPending && !this.state.minions.has(id)) {
        this.minionLanes.delete(id);
        continue;
      }
      total.set(laneKey, (total.get(laneKey) ?? 0) + 1);
      if (isPending) pending.set(laneKey, (pending.get(laneKey) ?? 0) + 1);
    }
    return { total, pending };
  }

  private resolvePendingMinions() {
    // The queue is bounded per team lane, so every entry is retried each tick; failed
    // entries rotate to the back to keep ordering stable without starving others.
    for (const [id, pending] of [...this.pendingMinions]) {
      const { minion, base, path } = pending;
      const position = findLaneSpawn(base, { x: minion.waypointX, y: minion.waypointY }, minion.radius,
        movementBlockers(minion, this.state), WORLD_BOUNDS);
      if (!position) {
        if (!pending.logged) console.warn(`Minion spawn deferred: ${id}`);
        pending.logged = true;
        this.pendingMinions.delete(id);
        this.pendingMinions.set(id, pending);
        continue;
      }
      minion.x = position.x;
      minion.y = position.y;
      this.minionPaths.set(id, path);
      this.state.minions.set(id, minion);
      this.pendingMinions.delete(id);
    }
  }

  private clearMovementState() {
    this.pendingMinions.clear();
    this.minionLanes.clear();
    this.laneWavesSinceSpawn.clear();
    this.deferredTanks.clear();
    this.minionDetours.clear();
    this.minionPaths.clear();
    this.botLanes.clear();
    this.knownEnemyRuins.clear();
  }

  onJoin (client: Client, options: any) {
    if (!canJoinRoom(this.state.phase)) throw new Error("Game is unavailable: countdown in progress or match ended.");
    console.log(client.sessionId, "joined!");
    lobbyRegistry.join(this.lobbyId);
    this.connectedHumans.add(client.sessionId);
    if (!this.state.hostSessionId) this.state.hostSessionId = client.sessionId;
    const tank = new Tank();
    tank.id = client.sessionId;
    tank.name = normalizePlayerName(options?.playerName);
    const team = this.nextTeam();
    tank.team = team;
    const ownBase = this.state.bases.get(`${tank.team}-base`);
    if (!ownBase) throw new Error(`Missing base for team ${tank.team}`);
    const spawnPoint = nearBasePosition(ownBase.x, ownBase.y, WORLD_BOUNDS);
    tank.x = spawnPoint.x;
    tank.y = spawnPoint.y;
    this.applyRoleStats(tank);
    this.activateTank(tank);
    this.state.tanks.set(client.sessionId, tank);
    const playerStats = new MatchPlayerStats();
    playerStats.name = tank.name;
    playerStats.team = team;
    this.state.playerStats.set(client.sessionId, playerStats);
  }

  async onLeave (client: Client, consented: boolean) {
    this.visibilitySerializer.removeClient(client);
    // A rejected seat reservation never became a participant.
    if (!this.state.tanks.has(client.sessionId) || !this.connectedHumans.delete(client.sessionId)) return;
    this.cancelCountdown();
    console.log(client.sessionId, "left!");
    this.state.hostSessionId = resolveHostAfterLeave(
      client.sessionId,
      this.state.hostSessionId,
      this.connectedHumans
    );
    if (this.state.phase !== "started") {
      removeLeavingPlayerTank(this.state, client.sessionId);
      this.deferredTanks.delete(client.sessionId);
      lobbyRegistry.leave(this.lobbyId);
      return;
    }
    if (!consented) {
      try {
        await this.allowReconnection(client, 30);
        this.connectedHumans.add(client.sessionId);
        if (!this.state.hostSessionId) this.state.hostSessionId = client.sessionId;
        return;
      } catch (error) {
        if (error !== false) console.error(`[GameRoom] Reconnection failed for ${client.sessionId}`, error);
      }
    }
    const tank = this.state.tanks.get(client.sessionId);
    if (!tank || !this.ownsLobby) return;
    tank.controllerType = "bot";
    tank.botDifficulty = "medium";
    lobbyRegistry.transferHumanToBot(this.lobbyId);
  }

  onDispose() {
    this.cancelCountdown();
    if (this.ownsLobby) lobbyRegistry.releaseRoom(this.lobbyId);
    this.ownsLobby = false;
    this.clearMovementState();
    this.clearMortarFlights();
    this.projectileLifetimes.clear();
    this.visibilitySerializer.dispose();
    console.log("room", this.roomId, "disposing...");
  }

  private nextTeam(): "red" | "blue" {
    return selectBalancedTeam(this.state.tanks.values());
  }
}
