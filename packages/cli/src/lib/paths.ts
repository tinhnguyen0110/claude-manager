// Centralised path resolution for the CLI — Sprint 5 / T26.
//
// Every command takes optional `home`, `dataDir`, `claudeDir` overrides so
// tests can isolate FS state in a temp dir. Defaults: `~/.ccm/data` and
// `~/.claude`.

import { homedir } from 'node:os'
import { join } from 'node:path'

export interface CcmPaths {
  home: string
  /** `~/.ccm` */
  ccmRoot: string
  /** `~/.ccm/data` */
  dataDir: string
  /** `~/.ccm/data/auth-token` */
  authTokenPath: string
  /** `~/.ccm/data/install-state.json` */
  installStatePath: string
  /** `~/.ccm/data/server.pid` */
  pidPath: string
  /** `~/.ccm/plugin` */
  pluginDir: string
  /** `~/.ccm/hooks` */
  hooksDir: string
  /** `~/.claude` */
  claudeDir: string
  /** `~/.claude/settings.json` */
  claudeSettingsPath: string
}

export interface PathOverrides {
  home?: string
  dataDir?: string
  claudeDir?: string
}

export function resolvePaths(opts: PathOverrides = {}): CcmPaths {
  const home = opts.home ?? homedir()
  const ccmRoot = join(home, '.ccm')
  const dataDir = opts.dataDir ?? join(ccmRoot, 'data')
  const claudeDir = opts.claudeDir ?? join(home, '.claude')
  return {
    home,
    ccmRoot,
    dataDir,
    authTokenPath: join(dataDir, 'auth-token'),
    installStatePath: join(dataDir, 'install-state.json'),
    pidPath: join(dataDir, 'server.pid'),
    pluginDir: join(ccmRoot, 'plugin'),
    hooksDir: join(ccmRoot, 'hooks'),
    claudeDir,
    claudeSettingsPath: join(claudeDir, 'settings.json'),
  }
}
