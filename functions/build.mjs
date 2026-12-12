/**
 * Bundles shared frontend modules from `src/utils/` into `functions/vendor/`.
 *
 * ## Why this exists
 *
 * Cloud Functions deploys only the `functions/` directory. A deployed function
 * cannot resolve `../../src/utils/memberProjection.js`, and copying that logic
 * into `functions/` by hand would create a second algorithm that could disagree
 * with the one the app's tests cover. So the frontend modules stay canonical and
 * are BUNDLED here.
 *
 * Two bundles are produced:
 *
 *   projection.mjs  the membership projection engine
 *   memberLink.mjs  the member self check-in token format
 *
 * The token format is bundled for the same reason: the browser creates and
 * displays the link, the function verifies it, and a second hand-written parser
 * would drift until links made by the app stopped opening.
 *
 * `vendor/*` is generated output. It is committed so a deploy does not depend on
 * a build step, and the freshness checks fail the test gate if it has drifted
 * from `src/utils/` — the failure mode being designed against is a deployed
 * function quietly running last month's calculation.
 *
 * ## Determinism
 *
 * The output is byte-stable for a given input and esbuild version, which is
 * what makes the staleness comparison meaningful. Nothing timestamped, no
 * absolute paths, no build metadata.
 *
 * Usage:  node build.mjs           rebuild the bundles
 *         checkFreshness()         compare the projection bundle only
 *         checkMemberLinkFreshness() compare the member-link bundle only
 */
import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))

const PROJECTION = {
  entry: join(HERE, 'projection', 'engine.entry.js'),
  out: join(HERE, 'vendor', 'projection.mjs'),
}

const MEMBER_LINK = {
  entry: join(HERE, 'projection', 'memberLink.entry.js'),
  out: join(HERE, 'vendor', 'memberLink.mjs'),
}

/** Build one bundle in memory so callers can compare without touching disk. */
async function buildFrom(entry) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    write: false,
    legalComments: 'none',
    logLevel: 'silent',
    // Pinned, or esbuild writes each module's `// <path>` comment relative to the
    // caller's cwd and the same source produces two different bundles depending
    // on where the build was invoked — which would make the staleness check
    // below fail for reasons that have nothing to do with drift.
    absWorkingDir: HERE,
  })
  return result.outputFiles[0].text
}

/** Build the projection bundle in memory (used by tests). */
export async function buildBundle() {
  return buildFrom(PROJECTION.entry)
}

/** Build the member-link bundle in memory (used by tests). */
export async function buildMemberLinkBundle() {
  return buildFrom(MEMBER_LINK.entry)
}

async function freshnessFor(bundle, builder) {
  const expected = await builder()
  let actual = null
  try {
    actual = await readFile(bundle.out, 'utf8')
  } catch {
    return {
      fresh: false,
      reason: `${bundle.out.slice(HERE.length + 1)} is missing — run \`npm run build\` in functions/`,
    }
  }
  if (actual === expected) return { fresh: true }
  return {
    fresh: false,
    reason: `${bundle.out.slice(HERE.length + 1)} is STALE — the canonical module in src/utils/ has changed since the bundle was built. Run \`npm run build\` in functions/ and commit the result.`,
  }
}

/**
 * True when the committed projection bundle matches what `src/utils/` produces
 * right now. Exported so the test gate can fail on drift rather than on a stale
 * deploy.
 */
export async function checkFreshness() {
  return freshnessFor(PROJECTION, buildBundle)
}

/** True when the committed member-link bundle matches `src/utils/memberLink.js`. */
export async function checkMemberLinkFreshness() {
  return freshnessFor(MEMBER_LINK, buildMemberLinkBundle)
}

async function main() {
  for (const bundle of [PROJECTION, MEMBER_LINK]) {
    const text = await buildFrom(bundle.entry)
    await mkdir(dirname(bundle.out), { recursive: true })
    await writeFile(bundle.out, text, 'utf8')
    const kb = (Buffer.byteLength(text, 'utf8') / 1024).toFixed(1)
    console.log(`built ${bundle.out.slice(HERE.length + 1)} (${kb} kB) from src/utils/`)
  }
}

// `pathToFileURL` rather than string surgery: on Windows `process.argv[1]` is a
// backslash path, and `file://` + that path is not the same string
// `import.meta.url` produces (`file:///`).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
