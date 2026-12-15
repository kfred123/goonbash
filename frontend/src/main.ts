import Phaser from 'phaser';
import { GameScene } from './GameScene';
import { initDeploymentBadge } from './deploymentBadge';
import { isAndroid } from './backendConfig';
import { initAndroidViewport } from './androidPresentation';

if (isAndroid) initAndroidViewport();

const config: Phaser.Types.Core.GameConfig = {
  type: isAndroid ? Phaser.CANVAS : Phaser.AUTO,
  width: 800,
  height: 600,
  parent: 'game-container',
  backgroundColor: '#2d2d2d',
  input: {
    mouse: { preventDefaultWheel: false }
  },
  scale: {
    mode: Phaser.Scale.RESIZE
  },
  scene: [GameScene]
};

new Phaser.Game(config);
initDeploymentBadge();
