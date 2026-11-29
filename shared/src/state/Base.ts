import { type } from "@colyseus/schema";
import { Entity } from "./Entity";
import { BASE_COLLISION_RADIUS } from "../collision";
import { PLAYER_TOWER_FIRE_RANGE, STANDARD_SIGHT_RANGE } from "../roles";

export class Base extends Entity {
  @type("number") hp: number = 1000;
  @type("number") maxHp: number = 1000;
  @type("number") fireRange: number = PLAYER_TOWER_FIRE_RANGE;
  @type("number") sightRange: number = STANDARD_SIGHT_RANGE;
  @type("number") fireCooldown: number = 0;
  @type("number") fireCooldownMax: number = 1200;
  @type("number") fireDamage: number = 24;
  @type("string") targetId: string = "";
  @type("number") shotCount: number = 0;
  @type("number") shotAngle: number = 0;
  @type("number") protection: number = 0;

  constructor() {
    super();
    this.radius = BASE_COLLISION_RADIUS;
  }
}
