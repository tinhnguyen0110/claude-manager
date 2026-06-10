// CCM hook entry surgery — Sprint 5 / T28.
//
// `ccm init` writes hook entries shaped like:
//   { Event: [{ matcher: '.*', hooks: [{ type: 'command', command: '...', __ccm: true }] }] }
//
// `ccm uninstall` removes any inner hook with `__ccm === true`. After
// removal:
//   - if the inner `hooks` array becomes empty, drop the outer entry.
//   - if the per-event array becomes empty, drop the event key.
//   - if the top-level `hooks` object becomes empty, drop it entirely.
//
// We reach for the `__ccm` marker rather than the install-state's hook list
// because half-installed CCMs (corrupt install-state, manual edits) MUST
// still be recoverable per the dispatch's defensive cases.

export interface RemovalCounts {
  /** Number of inner hook records (`{type, command, __ccm}`) removed. */
  innerHooks: number
  /** Number of per-event entries fully cleared. */
  events: number
}

interface InnerHook {
  type?: string
  command?: string
  __ccm?: boolean
}

interface OuterEntry {
  matcher?: string
  hooks?: InnerHook[]
}

/**
 * Strip every `__ccm: true` hook from a settings.json `known.hooks` blob.
 * Returns a fresh object — the caller decides whether to delete the field
 * entirely (hooks-empty) or write the trimmed value back.
 */
export function stripCcmHooks(hooksRaw: unknown): {
  hooks: Record<string, OuterEntry[]> | undefined
  counts: RemovalCounts
} {
  const counts: RemovalCounts = { innerHooks: 0, events: 0 }
  if (!isPlainObject(hooksRaw)) {
    return { hooks: undefined, counts }
  }

  const out: Record<string, OuterEntry[]> = {}
  for (const [event, raw] of Object.entries(hooksRaw)) {
    if (!Array.isArray(raw)) {
      // Not in our shape — leave it alone (user's custom hooks).
      out[event] = raw as OuterEntry[]
      continue
    }
    const trimmed: OuterEntry[] = []
    for (const entry of raw) {
      if (!isPlainObject(entry)) {
        trimmed.push(entry as OuterEntry)
        continue
      }
      const e = entry as OuterEntry
      if (!Array.isArray(e.hooks)) {
        trimmed.push(e)
        continue
      }
      const survivors = e.hooks.filter((h) => {
        if (isPlainObject(h) && (h as InnerHook).__ccm === true) {
          counts.innerHooks += 1
          return false
        }
        return true
      })
      if (survivors.length === 0) {
        // Drop the outer entry entirely.
        continue
      }
      trimmed.push({ ...e, hooks: survivors })
    }
    if (trimmed.length === 0) {
      // No surviving entries for this event — drop the event key.
      counts.events += 1
      continue
    }
    out[event] = trimmed
  }

  return {
    hooks: Object.keys(out).length > 0 ? out : undefined,
    counts,
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
