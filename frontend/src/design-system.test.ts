/**
 * How the app is wired to `@launchkit/design-system`: the dependency, the
 * lockfile and the installed copy. These are the parts a
 * component test cannot see, and a break in any of them shows up later as an
 * unrelated-looking build error or a blank screen (two Reacts).
 */
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = import.meta.dirname
const APP_ROOT = path.resolve(SRC, '..')
const INSTALLED_PACKAGE = path.join(APP_ROOT, 'node_modules/@launchkit/design-system')

// The peer dependencies of the package: each must resolve to the app's copy.
const SINGLE_COPY = ['react', 'react-dom', 'i18next', 'react-i18next', 'react-hook-form', 'next-themes']

function readJson(file: string) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

describe('the design system dependency', () => {
  it('resolves to a tag of the repository of the package, locked to one commit', () => {
    const manifest = readJson(path.join(APP_ROOT, 'package.json'))
    const lockfile = readJson(path.join(APP_ROOT, 'package-lock.json'))

    expect(manifest.dependencies['@launchkit/design-system']).toMatch(
      /^github:gabrielauzier\/launchkit-design-system#v\d+\.\d+\.\d+$/,
    )
    expect(lockfile.packages['node_modules/@launchkit/design-system'].resolved).toMatch(
      /github\.com\/gabrielauzier\/launchkit-design-system\.git#[0-9a-f]{40}$/,
    )
  })

  it('is installed as a copy, not a link', () => {
    expect(lstatSync(INSTALLED_PACKAGE).isSymbolicLink()).toBe(false)
    expect(lstatSync(INSTALLED_PACKAGE).isDirectory()).toBe(true)
  })

  it('has a lockfile entry listing the dependencies the package declares', () => {
    const lockfile = readJson(path.join(APP_ROOT, 'package-lock.json'))
    const packageManifest = readJson(path.join(INSTALLED_PACKAGE, 'package.json'))

    const entry = lockfile.packages['node_modules/@launchkit/design-system']

    expect(entry).toBeDefined()
    expect(entry.dependencies).toEqual(packageManifest.dependencies)
  })

  it.each(SINGLE_COPY)('resolves a single copy of %s', (name) => {
    const lockfile = readJson(path.join(APP_ROOT, 'package-lock.json'))

    // One copy in the whole tree, not only outside the package's folder.
    const copies = Object.keys(lockfile.packages).filter((key) => key === `node_modules/${name}` || key.endsWith(`/node_modules/${name}`))
    expect(copies).toEqual([`node_modules/${name}`])
    expect(existsSync(path.join(INSTALLED_PACKAGE, 'node_modules', name))).toBe(false)
    expect(existsSync(path.join(APP_ROOT, 'node_modules', name, 'package.json'))).toBe(true)
  })
})

/** The custom properties declared in the top-level block of `selector`, by name. */
function readTokenBlock(css: string, selector: string): Record<string, string> {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const escaped = selector.replace(/[.:]/g, '\\$&')
  // A top-level block starts the file or follows a block or an `@import ...;`.
  const block = new RegExp(`(?:^|[};])\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(withoutComments)
  if (!block) throw new Error(`no ${selector} block`)
  return Object.fromEntries(
    [...block[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]),
  )
}

/** Every custom property the stylesheet declares, in any block. */
function declaredProperties(css: string): string[] {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...withoutComments.matchAll(/(--[\w-]+)\s*:/g)].map(([, name]) => name)
}

describe('the base styles', () => {
  const appCss = readFileSync(path.join(SRC, 'index.css'), 'utf8')
  const packageTokens = readFileSync(path.join(INSTALLED_PACKAGE, 'src/styles/tokens.css'), 'utf8')

  it('imports the package stylesheet once in the entry, before the app stylesheet', () => {
    const entry = readFileSync(path.join(SRC, 'main.tsx'), 'utf8')
    const imports = [...entry.matchAll(/^import\s+['"]([^'"]+\.css)['"]/gm)].map(([, source]) => source)

    expect(imports.filter((source) => source === '@launchkit/design-system/styles.css')).toHaveLength(1)
    expect(imports.indexOf('@launchkit/design-system/styles.css')).toBeLessThan(imports.indexOf('./index.css'))
    expect(imports).toContain('./index.css')
  })

  // The package ships another brand colour; the app sets again the tokens
  // that carry it, and no other token of the package.
  const BRAND_TOKENS = [
    '--primary',
    '--accent',
    '--accent-foreground',
    '--ring',
    '--sidebar-primary',
    '--sidebar-accent-foreground',
    '--sidebar-ring',
  ]

  it.each([':root', '.dark'])('sets again only the brand tokens of the %s block of the package', (selector) => {
    const packageNames = Object.keys(readTokenBlock(packageTokens, selector))
    const appNames = Object.keys(readTokenBlock(appCss, selector))

    expect(packageNames).toEqual(expect.arrayContaining(BRAND_TOKENS))
    expect(appNames.sort()).toEqual([...BRAND_TOKENS].sort())
  })

  it('declares no token outside those two blocks', () => {
    expect(declaredProperties(appCss)).toHaveLength(2 * BRAND_TOKENS.length)
  })
})

/** Every file under `dir`, recursively, as a path. */
function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesUnder(path.join(dir, entry.name)) : [path.join(dir, entry.name)],
  )
}

/** The npm package a module specifier names, or nothing for a path of the app. */
function packageOf(specifier: string): string | undefined {
  if (specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('@/')) return undefined
  if (/^[a-z]+:/.test(specifier)) return undefined // node:fs, https://...
  const parts = specifier.split('/')
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
}

/** The packages a source or stylesheet imports: static, side-effect, dynamic and CSS imports. */
function importedPackages(source: string): string[] {
  const specifiers = [
    ...source.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g),
    ...source.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm),
    ...source.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g),
    ...source.matchAll(/@(?:import|plugin)\s+['"]([^'"]+)['"]/g),
  ].map(([, specifier]) => specifier)
  return specifiers.map(packageOf).filter((name): name is string => name !== undefined)
}

describe('the local copy of the base components', () => {
  it.each(['src/components/ui', 'components.json'])('is gone: %s does not exist', (entry) => {
    expect(existsSync(path.join(APP_ROOT, entry))).toBe(false)
  })

  it('leaves no runtime dependency that nothing under src imports', () => {
    const manifest = readJson(path.join(APP_ROOT, 'package.json'))
    const dependencies = Object.keys(manifest.dependencies)
    const sources = filesUnder(SRC).filter((file) => /\.(tsx?|css)$/.test(file))
    const imported = new Set(sources.flatMap((file) => importedPackages(readFileSync(file, 'utf8'))))
    // A peer dependency of an imported package (`react-is` of `recharts`) is
    // never imported by name, yet the app must
    // declare it for that package to work.
    const peers = new Set(
      [...imported]
        .filter((name) => dependencies.includes(name))
        .flatMap((name) => Object.keys(readJson(path.join(APP_ROOT, 'node_modules', name, 'package.json')).peerDependencies ?? {})),
    )

    expect(sources.length).toBeGreaterThan(100)
    expect(dependencies.filter((name) => !imported.has(name) && !peers.has(name))).toEqual([])
  })
})

describe('the providers of the app', () => {
  const app = readFileSync(path.join(SRC, 'App.tsx'), 'utf8')
  const count = (pattern: RegExp) => app.match(pattern)?.length ?? 0

  it('imports the Toaster and the TooltipProvider from the package', () => {
    const fromPackage = /^import\s+\{([^}]*)\}\s+from\s+'@launchkit\/design-system'/m.exec(app)?.[1] ?? ''

    expect(fromPackage.split(',').map((name) => name.trim())).toEqual(
      expect.arrayContaining(['Toaster', 'TooltipProvider']),
    )
    expect(app).not.toMatch(/from\s+'@\/components\/ui\/(sonner|tooltip)'/)
  })

  it('mounts one Toaster and one TooltipProvider', () => {
    expect(count(/<Toaster\b/g)).toBe(1)
    expect(count(/<TooltipProvider\b/g)).toBe(1)
  })

  // The bridge reads the admin formats, which need a session, so it sits in the guard of the signed-in routes, not above the sign-in pages.
  it('mounts no design system bridge above the sign-in pages', () => {
    expect(count(/<DesignSystemBridge\b/g)).toBe(0)
  })

  it('wraps every signed-in route in the bridge, after the session check', () => {
    const guard = readFileSync(path.join(SRC, 'components/protected-route.tsx'), 'utf8')

    expect(guard.match(/<DesignSystemBridge>\{children\}<\/DesignSystemBridge>/g)?.length ?? 0).toBe(1)
    expect(guard.indexOf('if (!token)')).toBeLessThan(guard.indexOf('<DesignSystemBridge>'))
    // The signed-in routes all go through the guard.
    expect(count(/<ProtectedRoute>/g)).toBe(1)
  })
})
