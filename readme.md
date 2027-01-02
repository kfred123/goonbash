# GoonBash

**GoonBash** is a fast-paced, multiplayer tank-based MOBA (Multiplayer Online Battle Arena) inspired by the classic "Minions" from CasualCollective. Players take control of specialized "Comic-Style" tanks to lead their teams and minions to victory by destroying the enemy base.

## Game Mechanics

### Creating and preparing a match

Choose **Create Game**, enter a name (1-48 characters after trimming), and
confirm. Cancel returns to the browser without creating a lobby. The accepted
name is fixed for the lobby's lifetime; there is no rename action.

The waiting lobby has separate **Team Red** and **Team Blue** panels showing
names, roles, and readiness. Choose your team and role, then select **Bereit**:
a green checkmark and ready label appear beside your name for everyone.
While ready, you cannot change team or role. Select **Nicht bereit** to unlock
them again before the countdown starts. New participants always join not ready.

Only the host can start, and only when **every participant, including the host,
is ready**. Start begins a shared server-controlled **5-second countdown**.
Team, role, readiness, and start controls are locked during it; gameplay begins
only when the server completes the countdown. New joins are rejected and the
lobby is temporarily hidden from the game browser.

Leaving or disconnecting during countdown cancels it for everyone. Remaining
players keep their readiness; if the host leaves, another participant becomes
host. The lobby becomes available again when it has capacity. The host must
explicitly start a new full countdown; cancellation never starts automatically.
Leaving the room remains possible during the countdown, and an empty room is
removed.

Lobby API / protocol:
- `POST /lobbies` requires JSON such as `{"name":"Friday battle"}`; success
  returns HTTP 201 with `{ "lobby": ... }`. Missing, non-string, blank, or
  overlong names return HTTP 400 with `{ "error": ... }` and create nothing.
- `change_team` and `select_role` accept the local player's choice only while
  waiting and not ready. `set_ready` accepts a boolean for the sender only.
- `start_game` is host-only and requires everyone ready; `lobby_action_error`
  reports rejected lobby actions with `{ "message": ... }`. Legacy
  `rename_lobby` requests never change the name.
- Replicated `ready`, `phase`, `countdownSeconds`, and `countdownCancelReason`
  drive the UI. Waiting and countdown expose full roster metadata but no
  canonical spawn coordinates. Match visibility rules resume at `started`.

Deploy shared schemas, backend, and frontend together with fresh rooms.
Rollback all three together; no database migration is required. The lobby
checks use controlled room clocks, schema snapshots/patches, and real
multi-client WebSocket flows. With the frontend running, `/tests/lobby.html`
also checks creation, disabled controls, roster capacity, resize, and cleanup
in the real Phaser renderer.

### 1. Teams & Roles
The game features two teams (Blue vs. Red). Each player chooses a tank with a specific role:
- **The Grunt**: Well-rounded tank with balanced speed, armor, and firepower.
- **The Sniper**: High-damage, long-range tank with low health.
- **The Heavy**: High-health, slow-moving tank capable of soaking up damage.
- **The Support**: Repairs allies and provides buffs, but has limited offensive capabilities.

### 2. Automatic Minions (Mobs)
Strategic depth is added by "Goons" (minions) that spawn automatically from each base:
- The first wave spawns when the match starts; subsequent waves spawn every 10 seconds.
- They move along predefined paths toward the enemy base.
- They automatically target enemy minions, players, and structures.
- Their primary purpose is to soak up turret fire and deal chip damage to the enemy base.

### 3. Objective
The goal is simple: **Destroy the Enemy Command Center**. 
- Bases are protected by automated defensive turrets.
- Players must coordinate their pushes with the spawn waves of minions.

The arena (2400×1200) has two mirrored lanes. Each road is a smooth curve: it leaves
its base in a wide arc, follows the upper or lower edge, bends toward the map center
around the middle (a pinch point where the lanes come closer), and arcs into the enemy
base, so the two roads form one loop through both bases. Both lanes are equally long. Minions only travel on these
roads; the grass between the lanes is free for players at the usual grass speed.

Each lane has two defensive checkpoints per team, at 20% and 40% of the lane's
length from that team's base. Each checkpoint has two same-team towers opposite
each other on the grass verges: four towers per team per lane, 16 total. The
entire tower footprint stays clear of the road and its border. Towers have
independent health, targeting, cooldowns, and ruins, and the existing grass
vision penalty applies at their positions.

### 4. Progression
- Gain experience and scrap metal (currency) by destroying enemy minions and tanks.
- Upgrade tank abilities or buy temporary power-ups during the match.

### Movement collisions

The server resolves body collisions independently of team, fog visibility,
sprite scale, click-selection bounds, and projectile impact rules:

| Moving unit | Living players | Living minions | Living lane towers / main bases |
|---|---|---|---|
| Player | Block | Pass through | Block |
| Minion | Pass through | Avoid / block | Avoid / block |

Fixed body radii are 24 world units for players, 11 for minions, 24 for lane
towers, and 48 for main bases. Dead players (including respawn previews) and
destroyed structures/ruins never block. Collision does not block projectiles.

Player movement and attack pursuit stop or slide at contact without pushing
other players. Blocked destinations and valid target locks remain pending and
resume when space clears; players do not automatically plan routes around
obstacles. Minions take local detours around other minions and structures,
then return to their original lane objective. They hold position while fighting
and wait/retry if crowded; lane geometry, tower positions, and target priorities
are unchanged.

If repeated detours stop making progress, minions try a bounded local escape
route around the nearby cluster, including backing out of pockets before
continuing. Every escape segment uses the same collision and speed constraints.

Players spawn at clear positions 80-140 units from their own base; minion waves
start outside the base in distinct, lane-associated positions. If local space is
full, activation waits and retries instead of creating overlapping units. A
respawn preview keeps its position when clear, but an occupied preview position
is replaced by another clear position near the same base at activation. Preview
visibility, countdowns, and the level-based respawn deadline remain unchanged.

### 5. Team vision and fog of war

Living allied tanks, minions, lane towers and the main base share current vision.
Unrevealed ground stays recognizable but dark; enemies, their names, health bars
and effects disappear outside team vision. Previously revealed ground becomes dark
again when the last observer leaves or dies. Ruins and dead tanks provide no sight.

| Observer | Absolute sight range (world units) |
|---|---:|
| Healer | 390 |
| Tank | 390 |
| Damagedealer | 390 |
| Minion | 156 |
| Lane tower / main base | 390 |

All observer sight ranges are increased by 20%; player roles and structures remain
equal, and minions retain their lower sight range. Sight ranges are independent
absolute values: firing-range changes and progression do not multiply sight.
The direct sightline costs one budget unit per road unit and two per grass unit.
The rendered road border counts as road for sight (movement still uses the existing
stone width). Standing in grass additionally halves the observer's budget:
a 200-unit observer sees 200 units along road, but only 50 units entirely through
grass. An 80-unit road segment leaves enough budget for 60 more grass units.

Only team-visible enemies can be selected, pursued, automatically attacked, or
chosen for a Homing Rocket. Losing team sight clears attack locks and pursuit.
Already-fired shots and rockets still track and hit their living target; fog
does not grant invulnerability. Movement commands into dark ground remain valid.

The upper-right, read-only minimap shows the full arena and current fog. Blue/red
dots identify living units and intact structures; a white outline identifies
your tank. Allies remain on the map; enemies appear only while revealed, with no
last-known-position dots. Minimap clicks never move the tank or camera or fire
abilities. The map scales with the viewport and is removed on leaving the arena.

**Network visibility:** the server keeps full canonical state private and sends
each connection a separate visibility-filtered Colyseus schema view. Concealed
enemies and hostile projectiles are absent from initial snapshots and removed by
patches on vision loss; stationary structures reappear when a scout reveals them.
Hidden target/owner references are cleared. Move destinations, attack-lock intent,
XP and ability cooldown details are private to the controlling player. Other
players receive effect timestamps only while the effect is still active, not
expired cast timestamps from periods of concealment. Public
lobby identity/team/role and scoreboards remain available; the waiting lobby does
not expose canonical spawn positions. Unknown memberships receive no spatial
entities, and match results do not lift visibility restrictions.
Clients can retain information they previously observed: this prevents new hidden
state from being transmitted, not historical knowledge or deductions from visible
projectile trajectories. In-flight tracking and damage still use canonical state.

### Tank skills

Learn and upgrade each ability separately with skill points (ranks 1-10).
SPACE activates Shield, E activates Entrench, and **R** places Protection Dome
at the Tank's current position. The dome stays at that fixed location for **5
seconds** in a **180-world-unit radius** and reduces incoming damage to allied
player tanks and minions inside it by **35%** at rank 1, increasing to **44%**
at rank 10. Enemies and structures are not protected. If multiple domes or Tank
defensive abilities protect the same Tank, only the strongest reduction applies.
The **30-second** base cooldown decreases by 3 percent per rank above 1, reaching
**21.9 seconds** at rank 10. The HUD control provides the same activation and
independently displays its learned, active, and cooldown states.

### Healer skills

Learn and upgrade each ability separately with skill points (ranks 1-10).
SPACE activates Heal Aura, E activates Speed, and **R** selects **Rettungsimpuls
(Rescue Impulse)**. The HUD controls provide the same actions.

While active, Heal Aura also heals living allied minions within its 120-unit
radius at the same rank-based rate as allied player tanks, up to their maximum HP.

Rettungsimpuls replaces the pointer with a green medical cross. Click a living,
visible allied player tank or minion within **250 world units**, including your own Healer,
to heal it immediately. Rank 1 restores **18 HP**, and each additional rank adds
**3 HP**, reaching **45 HP** at rank 10. Healing is capped at the target's current
maximum HP, including level bonuses. Towers, bases, enemies and dead units are
not eligible.

The **20-second** base cooldown decreases by 3 percent per rank above 1, reaching
**14.6 seconds** at rank 10. Selecting a target at full HP still activates the
ability and starts its cooldown. Activation does not spend skill points or
change Heal Aura or Speed.

Escape, right-click or selecting Rettungsimpuls again cancels without healing or
starting cooldown. Invalid clicks retain selection and never issue movement or
ordinary attack commands; HUD and minimap clicks never confirm healing. Using
another ability, dying or leaving the match clears selection. HP and cooldown
changes are confirmed by the server, with explicit feedback for rejected uses.

After starting the frontend, `/tests/rescueImpulse.html` checks the third Healer
HUD slot, ally/self targeting, cancellation, invalid inputs, camera zoom, resize
and teardown in Phaser. Backend acceptance tests use two real Colyseus clients
to verify learning, upgrades, allied HP replication, self-healing and full-HP
activation.

### Damagedealer weapon skills

Learn and upgrade each skill separately with skill points (ranks 1-10). Activation
does not spend skill points, and each skill has its own cooldown.

| Shortcut | Ability | Targeting |
|---|---|---|
| SPACE | Rapid Fire | Activate immediately |
| E | Homing Rocket | Red crosshair replaces the mouse pointer; click a living, team-visible enemy within 900 world units |
| R | Mortar | Bomb cursor replaces the mouse pointer; click any arena ground point within 900 world units, including fog |

The HUD activation icons provide the same controls. Escape, right-click, or
selecting the same weapon again cancels targeting without firing. Switching
weapons changes the cursor immediately. The ordinary pointer returns after
confirmation, cancellation, death, or leaving the match. Invalid clicks keep the
selected weapon active; HUD and minimap clicks never confirm a ground shot.

Mortar shows a range ring and a 120-world-unit blast preview. Its oversized shell
flies for 1.5 seconds and explodes at the fixed chosen point, so enemies can move
out of the area. It hits enemies only, including hidden enemies, but grants no
vision or victim-specific hit confirmation. Towers and main bases take triple
damage. Rank-1 damage is twice the shooter's launch fire damage (six times against
buildings); each additional rank adds 0.2 to that base multiplier. The 24-second
base cooldown decreases by 3 percent per rank above 1, reaching 17.52 seconds at
rank 10. Other abilities and their cooldowns remain independent.

After starting the frontend, `/tests/mortar.html` exercises the three-slot HUD,
weapon cursors and cancellation, camera-correct ground targeting, shell/impact
presentation, resize, and teardown in Phaser. Backend acceptance tests also use
two real Colyseus clients to verify learning, delayed blind damage, the building
bonus, independent cooldowns, dodging, visibility-safe effects, and match cleanup.

Deploy shared schemas, backend and frontend together, using fresh rooms. Roll
back all three together rather than mixing versions; no database migration is needed.

After starting the frontend, `/tests/fogOfWar.html` runs deterministic Phaser
checks for concealment, effects, minimap input, resize, teardown and fog sampling
performance (10 and 200 observers). With a local backend on port 2578, append
`?live` to also check two real Colyseus clients, replicated sight values, absent
concealed entities, hidden target rejection and movement into fog. Backend schema
roundtrip tests decode actual snapshots and patches for reveal/conceal transitions,
private metadata, team changes, late joins and rejoin. A loopback WebSocket test
uses two real SDK clients against a stopped `GameRoom` fixture to check repeated
stationary tower/base revelation and removal callbacks. It reuses the existing
client SDK as a backend test-only dependency. For the live check, start the backend with
`$env:PORT='2578'; npm run dev --workspace=backend` in PowerShell.

### Kamerazoom und Touch-Steuerung

Im laufenden Spiel zoomt das Mausrad die Arena: nach oben hinein, nach unten
heraus. Strg+Mausrad bleibt dem Browser vorbehalten. Auf Touchgeraeten zoomen
zwei Finger durch Auseinander- oder Zusammenziehen; der Zoom bleibt auf den
eigenen Panzer zentriert. HUD und Minimap bleiben unveraendert. Die Ansicht
stoppt an den Zoom- und Arenagrenzen und wird beim Verlassen zurueckgesetzt.

Ein einzelnes Tippen bewegt den Panzer, greift ein Ziel an oder bestaetigt ein
ausgewaehltes Ziel erst beim Loslassen. Beginnt vorher eine Beruehrung mit einem
zweiten Finger, wird kein Befehl ausgefuehrt. Faehigkeiten und Upgrades werden
auf Touchgeraeten ebenfalls erst beim Loslassen auf derselben Schaltflaeche
ausgeloest; Mausklicks bleiben unmittelbar.

Nach dem Start des Frontends prueft `/tests/cameraZoom.html` Zoom, HUD und
Eingaben im Phaser-Renderer. Mit einem lokalen Backend auf Port 2578 startet
`/tests/cameraZoom.html?live` zusaetzlich eine Partie mit zwei lokalen Clients.

### Respawn

On death, your tank immediately appears near your own main tower as a stationary
50%-opaque preview, visible only to you and your teammates. Only you see the
countdown above it; the exact deadline is not sent to other players. The wait is
your level at death multiplied by 2 seconds (level 1: 2s, level 5: 10s).
The preview cannot move, attack, activate abilities, be targeted, take damage,
receive healing, or grant vision. It has no health bar or minimap dot.
The camera continues following your relocated figure.

When the server confirms the respawn, the figure becomes fully opaque and
controllable at that same position with full current maximum HP; role, level,
experience and learned abilities are retained. The countdown rounds remaining
seconds up and never goes below zero; displaying `0s` does not enable control
before server confirmation. Countdown labels are removed on respawn, leaving
the room, and match results. An ended match never respawns waiting players.

With the frontend running, `/tests/respawn.html` checks all three role renderers
for both teams, camera follow, immediate relocation, combat exclusion, countdown
rounding and cleanup, including preview/name/countdown layering above the real
fog overlay without revealing terrain. Append `?webgl` to exercise the WebGL
renderer instead of Canvas. Backend tests exercise level 1/5/10 timing and three real
WebSocket clients for both teams at levels 1 and 5.

### Rollen-Grafik: Sanitaetspanzer, Bastion und Jaeger

Alle drei Rollen erscheinen als Comic-Kettenpanzer in ihrer Teamfarbe. Der **Healer (H1 Sanitaetspanzer)** besitzt einen hellen Werkzeugturm und Heckboxen, der **Tank (T2 Bastion)** breite Ketten und schwere Keilpanzerung, der **Damagedealer (D1 Jaeger)** eine schmale Wanne und lange Kanone. Die Lobby zeigt dieselben Fahrzeuge mit 32 statt bisher 20 Einheiten nominaler Breite (60 % groesser) in hoeheren Rollenkarten. Im Spiel dreht sich die Wanne in Fahrtrichtung, der Turm unabhaengig davon zum aktuellen Kampfziel; ohne Ziel behaelt er seine letzte Ausrichtung.

Ein einheitlicher metallischer Schraubenschluessel mit offenem Maul, massivem Schaft und offenem Ringende kennzeichnet den Healer-Turm, das Heal-Aura-Symbol und geheilte Verbuendete. Bei aktiver Heal Aura erscheinen kleine Servicemarkierungen am Fahrzeug; bei aktivem Speed helle Auspuffstreifen. Alle umlaufenden Auswahl-, Team-, Heilungs- und Schutzkreise entfallen. Teamfarbe und der Namenszusatz `(You)` bleiben zur Zuordnung erhalten, Faehigkeitszustaende stehen weiterhin im HUD. Spielwerte, Trefferbereich und Faehigkeitsregeln bleiben unveraendert.

Eine lokale Phaser-Pruefseite laesst sich nach `npm run dev --workspace=frontend` unter `/tests/workshopHealer.html` oeffnen. Sie zeigt alle ausgewaehlten Rollen und den neuen Schraubenschluessel und prueft Spiel- und Lobbygroessen, Teamfarben, Turmausrichtung, Faehigkeitsanzeigen, Respawn und Aufraeumen ohne Backendverbindung.

### Mob-Grafik: Nietenkaefer

Die automatisch spawnenden Mobs erscheinen als kleine mechanische Nietenkaefer mit sechseckiger teamfarbener Panzerung, hellem Sichtschlitz, Nieten, kurzer Kanone und vier beweglichen Beinen. Diagonal gegenueberliegende Beinpaare laufen im Wechsel; die Schrittfolge folgt der tatsaechlich dargestellten Wegstrecke und wird bei langsamer Bewegung entsprechend langsamer. Im Stand ruhen die Beine. Der Koerper folgt der Fahrtrichtung, die Kanone zielt unabhaengig auf das aktuelle Kampfziel.

Die nominale Mob-Groesse ist standardmaessig 21.6 statt 18 Einheiten; Trefferflaechen, Spielwerte und Lebensbalkenbreiten bleiben unveraendert. Blau und Rot entsprechen den Spieler-Teamfarben, umlaufende Kreise gibt es nicht. Nach `npm run dev --workspace=frontend` zeigt `/tests/minionBeetle.html` beide Teams vergroessert und in Spielgroesse beim Laufen, Anhalten und Umkehren, einschliesslich Renderer-Pruefungen ohne Backend.

### Weltgroessen anpassen

Die drei Faktoren in `shared/src/worldScale.ts` unter `WORLD_SCALE` sind die
zentralen Stellschrauben. Sie beziehen sich immer auf die unveraenderten
Originalmasse in `WORLD_BASELINE`, nicht auf das Ergebnis der letzten Anpassung.

| Faktor | Standard | Wirkung |
|---|---:|---|
| `entity` | `1.20` | Spieler 40 -> 48, Mobs 18 -> 21.6; Lane-Tuerme, Ruinen und Hauptbasen proportional 20 % groesser |
| `roadWidth` | `1.38` | Weitere 15 % gegenueber 1.20: Pflasterbreite 134.4 -> 154.56, Gesamtbreite inklusive Rand 148.8 -> 171.12 |
| `grassGap` | `0.90` | Freier Rasen zwischen parallelen Lane-Abschnitten 626 -> 563.4 |

Der Rasenabstand wird zwischen den aeusseren Strassenraendern gemessen, nicht
zwischen den Mittellinien. Die neue Mittelliniendistanz ist Rasenabstand plus
Gesamtstrassenbreite, standardmaessig 734.52. Die zwei Lane-Zeilen liegen damit
symmetrisch um die Kartenmitte bei y = 232.74 / 967.26; Weltgrenzen (2400 x 1200)
und Basen (y = 600) bleiben gleich. Die Lane-Zeilen sind die aeussersten
Mittellinien-Positionen: Die Lanes verlassen die Basis in weiten Boegen, folgen ihrer
Zeile und knicken zur Kartenmitte hin um bis zu 110 Einheiten ein (mindestens 300
Einheiten freier Rasen an der Engstelle), bevor sie gespiegelt in die Gegnerbasis fuehren.
Strassen, Mob-Pfade, Turmpositionen, Minimap und terrainabhaengige Sicht verwenden
dieselbe Geometrie. Wird nur die Strassenbreite geaendert, bleibt der konfigurierte
freie Rasenabstand durch Neuberechnung der Lane-Zeilen erhalten.

Alle Faktoren muessen endlich und positiv sein; die abgeleiteten Strassen
einschliesslich Rand muessen innerhalb der Arena liegen. Unzulaessige Werte
brechen mit einem expliziten Konfigurationsfehler ab, statt still geklemmt zu
werden. Fuer Originalgroessen alle drei Faktoren auf `1.00` setzen.

Die Objekt-Skalierung passt auch Auswahlradien, Abstaende der Namen/Lebensbalken,
Zielmarkierungen und Kanonenmuendungen an. Schadenswerte, HP, Reichweiten,
Bewegungstempo, Cooldowns und serverseitige Treffer-/Kollisionsradien bleiben
unveraendert. Nur die Projektil-Startpunkte der Strukturkanonen folgen den
groesseren Muendungen. Lobbyvorschauen (32 Einheiten), HUD, Schriftgroessen,
Lebensbalkenbreiten, Minimap-Punkte und Kamera-Zoom werden nicht vergroessert.

Nach einer Aenderung `npm run build --workspace=shared` ausfuehren und Backend
und Frontend gemeinsam neu starten bzw. aus derselben Revision neu bauen und
deployen; frische Spielraeume verwenden. Es gibt keinen Laufzeitregler und keine
Datenmigration. `/tests/worldScale.html` prueft die Skalierung in einem echten
Phaser-Arenarenderer nach `npm run dev --workspace=frontend`.

## Technical Goals

Android shell build and installation instructions are in [ANDROID.md](ANDROID.md).
The touch-first Android release is tracked in `openspec/changes/add-android-version`.

- **Multiplayer**: Real-time synchronization for competitive play.
- **Cross-Platform**: Seamless play on both **Web Browsers** and **Mobile Devices**.
- **Aesthetic**: Vibrant, "Comic-style" 2D or stylized 3D graphics with high-impact visual effects.

## Server und Client starten

Voraussetzungen: [Node.js](https://nodejs.org/) und npm.

1. Abhängigkeiten im Projektverzeichnis installieren:

	```bash
	npm install
	```

2. Den Server in einem Terminal starten:

	```bash
	npm run dev --workspace=backend
	```

	Der Server ist anschließend standardmäßig unter Port `2567` erreichbar.

3. Den Client in einem zweiten Terminal starten:

	```bash
	npm run dev --workspace=frontend
	```

4. Die im Terminal angezeigte Vite-Adresse im Browser öffnen (standardmäßig `http://localhost:5173`). Der Client verbindet sich automatisch mit dem Server unter `ws://localhost:2567`.

Der Server kann über die Umgebungsvariable `PORT` auf einen anderen Port gelegt werden. In diesem Fall muss die Serveradresse im Client entsprechend angepasst werden.

---
*Created by Antigravity*
