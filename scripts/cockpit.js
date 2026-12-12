/**
 * Cockpit's own code at the commit this site is built against: `cockpit.ref` names it, and
 * this fetches it once into `.cache/cockpit` with the packages its page loads. The build
 * copies Cockpit's UI from there, the recorder's daemon runs from there, and the type check
 * reads the modules of it the demo imports. Run by itself, it only fetches.
 */
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { $ } from 'bun';

export const ROOT = join(import.meta.dir, '..');
const CHECKOUT = join(ROOT, '.cache', 'cockpit');
/** Says which commit the checkout holds, written once it is whole. */
const FETCHED = join(CHECKOUT, '.fetched');

/** The pinned commit. @returns {Promise<string>} */
export const cockpitRef = async () => (await Bun.file(join(ROOT, 'cockpit.ref')).text()).trim();

/** Cockpit at the pinned commit, with its packages installed. @returns {Promise<string>} its directory */
export async function cockpit() {
  const ref = await cockpitRef();
  if (!/^[0-9a-f]{40}$/.test(ref)) throw new Error(`cockpit.ref must hold a full commit id, not "${ref}"`);
  const fetched = Bun.file(FETCHED);
  if ((await fetched.exists()) && (await fetched.text()) === ref) return CHECKOUT;

  await rm(CHECKOUT, { recursive: true, force: true });
  await mkdir(CHECKOUT, { recursive: true });
  // A tarball rather than a clone: it needs no git, and so none of a machine's git settings.
  await $`curl -fsSL https://codeload.github.com/CaronSch/cockpit/tar.gz/${ref} | tar -xz --strip-components 1 -C ${CHECKOUT}`;
  // Its page loads a few packages' own builds (daemon/ui-files.js `VENDOR_FILES`).
  await $`bun install --frozen-lockfile --production --ignore-scripts`.cwd(CHECKOUT).quiet();
  await Bun.write(FETCHED, ref);
  return CHECKOUT;
}

if (import.meta.main) console.log(await cockpit());
