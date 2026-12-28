import assert from "node:assert/strict";
import { test } from "node:test";
import { GameState, Tank, type MatchPhase } from "shared";
import { BOT_DIFFICULTIES, canManageBots, clampRosterOffset, getBotAddRequest, getBotDropdownBounds, getBotMoveRequest, getBotRemoveRequest, getBotSettingsRequest, getLobbyControls, getWaitingLobbyLayout } from "./lobbyPresentation.js";

test("the roster stacks when narrow or uses a team tab to reserve space for fixed controls", () => {
  const wide = getWaitingLobbyLayout(1000, 720);
  assert.equal(wide.panels.blue.y, wide.panels.red.y);
  assert.ok(wide.panels.blue.x >= wide.panels.red.x + wide.panelWidth);
  assert.ok(wide.pageSize > 2);

  const narrow = getWaitingLobbyLayout(320, 420);
  assert.equal(narrow.panels.blue.x, narrow.panels.red.x);
  assert.ok(narrow.panels.red.x + narrow.panelWidth <= 320);
  assert.ok(narrow.panels.blue.y >= narrow.panels.red.y + narrow.panelHeight);
  assert.ok(narrow.panels.blue.y + narrow.panelHeight <= narrow.footerTop);
  assert.equal(narrow.tabbed, false);
  const short = getWaitingLobbyLayout(320, 280);
  assert.equal(short.tabbed, true);
  assert.equal(short.pageSize, 1);
  assert.ok(short.panels.red.y + short.panelHeight <= short.footerTop);
  assert.ok(short.footerTop < 280);
  assert.equal(clampRosterOffset(9, 10, wide.pageSize), 10 - wide.pageSize);
  assert.equal(clampRosterOffset(9, 0, narrow.pageSize), 0);
});

test("a lower-right role dropdown opens upward and stays entirely inside a short viewport", () => {
  const viewport = { width: 320, height: 260 };
  const { x, y, menuWidth, optionHeight, step } = getBotDropdownBounds(298, 230, 4, viewport.width, viewport.height);
  assert.ok(x + menuWidth / 2 <= viewport.width);
  assert.ok(y - optionHeight / 2 >= 0);
  assert.ok(y + step * 3 + optionHeight / 2 < 230);
  assert.ok(step >= optionHeight);
});

test("a 150px viewport fits two pages of full-size role options and navigation", () => {
  const { x, y, menuWidth, optionHeight, step, pageSize, pageCount, pagerOffset } =
    getBotDropdownBounds(300, 130, 4, 320, 150);
  assert.equal(pageSize, 2);
  assert.equal(pageCount, 2);
  assert.equal(optionHeight, 48);
  assert.ok(y - optionHeight / 2 >= 0);
  assert.ok(y + (pageSize - 1) * step + optionHeight / 2 <= 150);
  assert.ok(x - pagerOffset - 24 >= 0 && x + pagerOffset + 24 <= 320);
  assert.ok(pagerOffset - 24 > menuWidth / 2);
});

test("bot additions target their roster with default settings and respect live host and capacity", () => {
  const state = new GameState();
  state.hostSessionId = "host";
  const host = new Tank();
  host.ready = true;
  state.tanks.set("host", host);
  assert.deepEqual(BOT_DIFFICULTIES, ["easy", "medium", "hard"]);
  for (const team of ["red", "blue"] as const) {
    assert.deepEqual(getBotAddRequest(state, "host", team), { team, role: "tank", difficulty: "medium" });
    assert.equal(getBotAddRequest(state, "peer", team), null);
    state.phase = "countdown";
    assert.equal(getBotAddRequest(state, "host", team), null);
    state.phase = "waiting";
  }
  for (let i = 0; i < 9; i++) state.tanks.set(`bot-${i}`, new Tank());
  assert.equal(getBotAddRequest(state, "host", "red"), null);
  state.tanks.delete("bot-0");
  assert.ok(getBotAddRequest(state, "host", "red"));
});

test("bot row requests use current membership, authority and opposite team", () => {
  const state = new GameState();
  state.hostSessionId = "host";
  state.tanks.set("host", new Tank());
  const bot = new Tank();
  bot.controllerType = "bot";
  bot.team = "red";
  state.tanks.set("bot", bot);
  assert.deepEqual(getBotMoveRequest(state, "host", "bot"), { botId: "bot", team: "blue" });
  bot.team = "blue";
  assert.deepEqual(getBotMoveRequest(state, "host", "bot"), { botId: "bot", team: "red" });
  assert.equal(getBotRemoveRequest(state, "host", "bot"), "bot");
  assert.deepEqual(getBotSettingsRequest(state, "host", "bot", { role: "scout" }), { botId: "bot", role: "scout" });
  assert.deepEqual(getBotSettingsRequest(state, "host", "bot", { difficulty: "hard" }), { botId: "bot", difficulty: "hard" });
  assert.equal(bot.role, "tank");
  assert.equal(getBotSettingsRequest(state, "peer", "bot", { role: "scout" }), null);
  assert.equal(getBotSettingsRequest(state, "host", "host", { role: "scout" }), null);
  assert.equal(getBotMoveRequest(state, "host", "host"), null);
  assert.equal(getBotRemoveRequest(state, "host", "host"), null);
  assert.equal(getBotMoveRequest(state, "peer", "bot"), null);
  state.phase = "countdown";
  assert.equal(getBotRemoveRequest(state, "host", "bot"), null);
  assert.equal(getBotSettingsRequest(state, "host", "bot", { role: "scout" }), null);
  state.phase = "waiting";
  state.tanks.delete("bot");
  assert.equal(getBotMoveRequest(state, "host", "bot"), null);
  assert.equal(getBotSettingsRequest(state, "host", "bot", { role: "scout" }), null);
});

test("only a human host can manage bots while waiting", () => {
  const state = new GameState();
  state.hostSessionId = "host";
  state.tanks.set("host", new Tank());
  state.tanks.set("peer", new Tank());
  assert.equal(canManageBots(state, "host"), true);
  assert.equal(canManageBots(state, "peer"), false);
  state.phase = "countdown";
  assert.equal(canManageBots(state, "host"), false);
  state.phase = "waiting";
  state.tanks.get("host")!.controllerType = "bot";
  assert.equal(canManageBots(state, "host"), false);
});

test("lobby controls derive from confirmed membership, readiness and host", () => {
  const state = new GameState();
  state.hostSessionId = "host";
  assert.equal(getLobbyControls(state, "host").canStart, false);
  assert.equal(getLobbyControls(state, "missing").canReady, false);
  const host = Object.assign(new Tank(), { id: "host" });
  const peer = Object.assign(new Tank(), { id: "peer" });
  state.tanks.set(host.id, host);
  state.tanks.set(peer.id, peer);
  assert.deepEqual(getLobbyControls(state, "host"), { isHost: true, canChoose: true, canReady: true, canStart: false });
  peer.ready = true;
  assert.equal(getLobbyControls(state, "host").canStart, false);
  host.ready = true;
  assert.deepEqual(getLobbyControls(state, "host"), { isHost: true, canChoose: false, canReady: true, canStart: true });
  assert.equal(getLobbyControls(state, "peer").canStart, false);
  peer.ready = false;
  assert.equal(getLobbyControls(state, "host").canStart, false);
  assert.equal(getLobbyControls(state, "peer").canChoose, true);
  peer.ready = true;
  state.tanks.set("new", new Tank());
  assert.equal(getLobbyControls(state, "host").canStart, false);
  state.tanks.delete("new");
  state.hostSessionId = peer.id;
  assert.equal(getLobbyControls(state, "host").canStart, false);
  assert.equal(getLobbyControls(state, "peer").canStart, true);
  for (const phase of ["countdown", "started", "ended"] satisfies MatchPhase[]) {
    state.phase = phase;
    assert.deepEqual(getLobbyControls(state, "peer"), { isHost: true, canChoose: false, canReady: false, canStart: false });
  }
  state.phase = "waiting";
  assert.equal(getLobbyControls(state, "peer").canReady, true);
  assert.equal(getLobbyControls(state, "peer").canChoose, false);
});
