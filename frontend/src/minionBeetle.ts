import type Phaser from 'phaser';
import { WORLD_DIMENSIONS } from 'shared';
import { getVehicleHeading } from './roleTankVisuals.js';
import {
  advanceBeetleMotion, drawBeetleArmor, drawBeetleCannon, drawBeetleHull, drawBeetleLegs,
  drawLevelChevrons, getBeetleLevelScale
} from './minionBeetleVisuals.js';
import type { BeetleMotion } from './minionBeetleVisuals.js';

export function createMinionBeetle(
  scene: Phaser.Scene, x: number, y: number, teamColor: number, heading: number, level = 0
) {
  const size = WORLD_DIMENSIONS.minionSize;
  const root = scene.add.container(x, y).setSize(size, size);
  const levelScale = getBeetleLevelScale(level);
  const scale = size / 82 * levelScale;
  const shadow = scene.add.graphics().setScale(scale);
  shadow.fillStyle(0x000000, 0.25);
  shadow.fillRoundedRect(-34, -25, 76, 64, 18);
  const body = scene.add.container(0, 0).setScale(scale).setRotation(heading);
  const legs = scene.add.graphics();
  const hull = scene.add.graphics();
  const armor = scene.add.graphics();
  const chevrons = scene.add.graphics().setPosition(0, -size * 0.75);
  const cannon = scene.add.graphics().setScale(scale).setRotation(heading);
  drawBeetleLegs(legs, 0, false);
  drawBeetleHull(hull, teamColor);
  drawBeetleCannon(cannon, teamColor);
  drawBeetleArmor(armor, level);
  drawLevelChevrons(chevrons, level);
  body.add([legs, hull, armor]);
  root.add([shadow, body, cannon, chevrons]);
  let destination = { x, y };
  let motion: BeetleMotion = { x, y, heading, phase: 0, moving: false };

  return Object.assign(root, {
    body, legs, hull, cannon,
    setDestination(x: number, y: number) {
      destination = { x, y };
    },
    updateMotion(deltaMs: number) {
      const next = advanceBeetleMotion(motion, destination, deltaMs);
      if (next.moving || motion.moving) drawBeetleLegs(legs, next.phase, next.moving);
      motion = next;
      root.setPosition(motion.x, motion.y);
      body.rotation = motion.heading;
    },
    aimAt(target: { x: number; y: number } | null) {
      cannon.rotation = getVehicleHeading(root, target, cannon.rotation);
    }
  });
}

export type MinionBeetle = ReturnType<typeof createMinionBeetle>;
