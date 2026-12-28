import { allPlayersReady } from "shared";
import type { BotDifficulty, GameState, LobbyTeam, Role } from "shared";

export const LOBBY_CAPACITY = 10;
export const BOT_DIFFICULTIES: readonly BotDifficulty[] = ["easy", "medium", "hard"];

export const LOBBY_ROW_HEIGHT = 52;
const LOBBY_PANEL_HEADER = 50;
const LOBBY_PANEL_TOP = 68;
const LOBBY_FOOTER_HEIGHT = 104;

export function getWaitingLobbyLayout(width: number, height: number) {
  const gap = 8;
  const scale = Math.min(1, height / (LOBBY_PANEL_TOP + LOBBY_PANEL_HEADER + LOBBY_ROW_HEIGHT + LOBBY_FOOTER_HEIGHT));
  width /= scale;
  height /= scale;
  const sideBySide = width >= 724;
  const footerTop = height - LOBBY_FOOTER_HEIGHT;
  const rosterHeight = footerTop - LOBBY_PANEL_TOP;
  const stacked = !sideBySide && rosterHeight >= 2 * (LOBBY_PANEL_HEADER + LOBBY_ROW_HEIGHT) + gap;
  const panelWidth = Math.min(500, sideBySide ? (width - 3 * gap) / 2 : width - 2 * gap);
  const panelHeight = stacked ? (rosterHeight - gap) / 2 : rosterHeight;
  const pageSize = Math.max(1, Math.min(LOBBY_CAPACITY, Math.floor((panelHeight - LOBBY_PANEL_HEADER + 0.001) / LOBBY_ROW_HEIGHT)));
  const red = { x: (width - (sideBySide ? 2 * panelWidth + gap : panelWidth)) / 2, y: LOBBY_PANEL_TOP };
  const blue = {
    x: sideBySide ? red.x + panelWidth + gap : red.x,
    y: stacked ? red.y + panelHeight + gap : red.y
  };
  return { panels: { red, blue }, panelWidth, panelHeight, pageSize, footerTop, scale, width, tabbed: !sideBySide && !stacked, headerHeight: LOBBY_PANEL_HEADER };
}

export function clampRosterOffset(offset: number, count: number, pageSize: number) {
  return Math.max(0, Math.min(offset, count - pageSize));
}

export function getBotDropdownBounds(x: number, y: number, count: number, width: number, height: number) {
  const optionHeight = 48;
  const step = 50;
  const menuWidth = 130;
  const pageSize = Math.max(1, Math.min(count, Math.floor((height - 8 + step - optionHeight) / step)));
  const pageCount = Math.ceil(count / pageSize);
  const pagerOffset = 92;
  const halfWidth = pageCount > 1 ? pagerOffset + optionHeight / 2 : menuWidth / 2;
  const menuHeight = (pageSize - 1) * step + optionHeight;
  const padding = Math.max(0, Math.min(4, (height - menuHeight) / 2));
  const below = y + LOBBY_ROW_HEIGHT / 2;
  const above = y - LOBBY_ROW_HEIGHT / 2 - menuHeight;
  const top = below + menuHeight <= height - padding ? below : Math.max(padding, Math.min(above, height - menuHeight - padding));
  return { x: Math.max(halfWidth, Math.min(x, width - halfWidth)), y: top + optionHeight / 2, step, menuWidth, optionHeight, pageSize, pageCount, pagerOffset };
}

export function getBotAddRequest(state: GameState, sessionId: string, team: LobbyTeam) {
  return canManageBots(state, sessionId) && state.tanks.size < LOBBY_CAPACITY
    ? { team, role: "tank" as const, difficulty: "medium" as const } : null;
}

export type BotSetting = { role: Role } | { difficulty: BotDifficulty };

export function getBotSettingsRequest(state: GameState, sessionId: string, botId: string, setting: BotSetting) {
  const bot = state.tanks.get(botId);
  return canManageBots(state, sessionId) && bot?.controllerType === "bot" ? { botId, ...setting } : null;
}

export function getBotMoveRequest(state: GameState, sessionId: string, botId: string) {
  const bot = state.tanks.get(botId);
  if (!canManageBots(state, sessionId) || !bot || bot.controllerType !== "bot") return null;
  return { botId, team: bot.team === "red" ? "blue" as const : "red" as const };
}

export function getBotRemoveRequest(state: GameState, sessionId: string, botId: string) {
  const bot = state.tanks.get(botId);
  return canManageBots(state, sessionId) && bot?.controllerType === "bot" ? botId : null;
}

export function getLobbyControls(state: GameState, sessionId: string) {
  const player = state.tanks.get(sessionId);
  const waiting = state.phase === "waiting";
  const isHost = state.hostSessionId === sessionId;
  return {
    isHost,
    canChoose: waiting && !!player && !player.ready,
    canReady: waiting && !!player,
    canStart: waiting && !!player && isHost && allPlayersReady(state.tanks.values())
  };
}

export function canManageBots(state: GameState, sessionId: string): boolean {
  const player = state.tanks.get(sessionId);
  return state.phase === "waiting" && state.hostSessionId === sessionId && player?.controllerType === "human";
}
