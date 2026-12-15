import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const task = process.argv[2];
if (!['assembleDebug', 'assembleRelease', 'bundleRelease'].includes(task)) {
  throw new Error('Expected assembleDebug, assembleRelease or bundleRelease');
}
const cwd = fileURLToPath(new URL('../android/', import.meta.url));
const result = process.platform === 'win32'
  ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `gradlew.bat --no-daemon ${task}`], { cwd, stdio: 'inherit' })
  : spawnSync('sh', ['./gradlew', '--no-daemon', task], { cwd, stdio: 'inherit' });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
