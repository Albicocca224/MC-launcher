/**
 * Turns a CurseForge instance folder into our modpack:
 *
 *   node scripts/prepare-modpack.mjs "C:\...\Instances\Silvermons (Cobblemon)"
 *
 * It only reads the instance. It writes build/modpack/client (what players download, upload it in
 * the admin panel) and build/modpack/server (mods and config for the Minecraft server). What goes
 * where is decided by modpack/silvermons.json. The build folder is git-ignored: never commit other
 * people's mods.
 */
import { cp, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { dirname, join, matchesGlob, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const buildDir = join(root, 'build', 'modpack');
const clientDir = join(buildDir, 'client');
const serverDir = join(buildDir, 'server');
const recipe = JSON.parse(await readFile(join(root, 'modpack', 'silvermons.json'), 'utf8'));

/** Every file under `dir`, relative to it, with forward slashes. */
async function listFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((e) => e.isFile())
    .map((e) => relative(dir, join(e.parentPath, e.name)).split(sep).join('/'))
    .sort();
}

const matchesAny = (name, patterns) => patterns.some((p) => matchesGlob(name, p));

async function copy(from, to) {
  await mkdir(dirname(to), { recursive: true });
  await cp(from, to);
}

async function build(instance) {
  const mods = (await readdir(join(instance, 'mods'))).filter(
    (f) => f.endsWith('.jar') && !matchesAny(f, recipe.excludeMods),
  );
  // Catch typos and renamed mods now, not when players fail to join.
  for (const pattern of recipe.serverMods) {
    const found = mods.filter((f) => matchesGlob(f, pattern));
    if (found.length !== 1) {
      throw new Error(`serverMods "${pattern}" matches ${found.length} mods, expected exactly 1.`);
    }
  }

  await rm(buildDir, { recursive: true, force: true });
  for (const jar of mods) {
    await copy(join(instance, 'mods', jar), join(clientDir, 'mods', jar));
    if (matchesAny(jar, recipe.serverMods)) {
      await copy(join(instance, 'mods', jar), join(serverDir, 'mods', jar));
    }
  }
  for (const folder of ['resourcepacks', 'shaderpacks']) {
    for (const file of await readdir(join(instance, folder)).catch(() => [])) {
      const path = `${folder}/${file}`;
      if (matchesAny(path, recipe.strictFiles)) {
        await copy(join(instance, path), join(clientDir, path));
      }
    }
  }
  for (const path of recipe.defaultFiles) {
    await copy(join(instance, path), join(clientDir, 'defaults', path));
  }
  await copy(join(root, 'modpack', 'options.txt'), join(clientDir, 'defaults', 'options.txt'));
  for (const path of recipe.serverFiles) {
    await copy(join(instance, path), join(serverDir, path));
  }

  console.log(`Players: ${(await listFiles(clientDir)).length} files in ${clientDir}`);
  console.log(`Server:  ${(await listFiles(serverDir)).length} files in ${serverDir}`);
}

const args = process.argv.slice(2);
if (args.length !== 1) {
  console.error('Usage: node scripts/prepare-modpack.mjs <CurseForge instance folder>');
  process.exit(1);
}
try {
  await build(args[0]);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
