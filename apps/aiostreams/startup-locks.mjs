// Single-instance deployments only. Load with node --import before server.js.
// Do not use with replicas sharing the same data directory.
import { lstat, mkdir, readFile, readdir, realpath, rename } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

const directories = [
  ['anime-database', /^anime-source-[a-z0-9-]+\.lock$/],
  ['seadex', /^trs\.lock$/],
  ['scene-mappings', /^mappings\.lock$/],
  ['id-mappings', /^mappings\.lock$/],
];

export async function quarantinePreviousLocks(root, startedAt, pid, log = console.log) {
  // Docker exec/health checks must never clear locks from the live server.
  if (pid !== 1) return [];
  const moved = [];
  root = resolve(root);
  if (await realpath(root) !== root) throw new Error('Data directory is a symlink');
  for (const [directory, pattern] of directories) {
    const folder = join(root, directory);
    try {
      if (!(await lstat(folder)).isDirectory() || await realpath(folder) !== folder) continue;
      for (const name of await readdir(folder)) {
        if (!pattern.test(name)) continue;
        const file = join(folder, name);
        const before = await lstat(file);
        if (!before.isFile() || before.size > 1024 || before.mtimeMs >= startedAt) continue;
        let lock;
        try { lock = JSON.parse(await readFile(file, 'utf8')); } catch { continue; }
        if (lock?.pid !== 1 || typeof lock.owner !== 'string' || !lock.owner ||
            !Number.isFinite(lock.timestamp) || lock.timestamp <= 0 ||
            lock.timestamp >= startedAt) continue;
        const archive = join(root, '.startup-lock-recovery');
        await mkdir(archive, { mode: 0o700 }).catch(error => {
          if (error.code !== 'EEXIST') throw error;
        });
        const archiveStat = await lstat(archive);
        if (!archiveStat.isDirectory() || (archiveStat.mode & 0o077) !== 0 ||
            await realpath(archive) !== archive) {
          throw new Error('Invalid lock recovery directory');
        }
        const after = await lstat(file);
        if (after.ino !== before.ino || after.mtimeMs !== before.mtimeMs ||
            after.size !== before.size) continue;
        await rename(file, join(archive, `${directory}-${name}-${randomUUID()}.json`));
        moved.push(`${directory}/${name}`);
        log(`[startup-locks] Quarantined previous-process lock: ${directory}/${name}`);
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return moved;
}

if (process.pid === 1 && process.argv[1] === '/app/packages/server/dist/server.js') {
  try {
    await quarantinePreviousLocks('/app/data', Date.now() - process.uptime() * 1000, process.pid);
  } catch {
    // Preserve the upstream recovery path if cleanup cannot safely proceed.
    console.warn('[startup-locks] Preflight incomplete; leaving remaining locks to upstream recovery');
  }
}
