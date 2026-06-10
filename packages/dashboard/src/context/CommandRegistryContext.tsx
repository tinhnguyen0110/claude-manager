/**
 * CommandRegistryContext — shared command store for the ⌘K palette.
 *
 * Each screen (or Shell) can register/unregister commands.
 * Use `useCommandRegistration()` for automatic cleanup at unmount.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useReducer,
  type Dispatch,
  type ReactNode,
} from 'react'

// ─── Types ───────────────────────────────────────────────────────────────────

export interface Command {
  /** Stable unique ID — used to de-duplicate / unregister. */
  id: string
  /** Display label shown in palette. */
  label: string
  /** Palette section header. Defaults to 'navigation'. */
  group?: string
  /** Name of an Icon component icon (optional). */
  icon?: string
  /** Keywords searched in addition to label. */
  keywords?: string[]
  /** Called when user selects this command. */
  run: () => void
}

type RegistryAction = { type: 'register'; command: Command } | { type: 'unregister'; id: string }

interface RegistryState {
  commands: Command[]
}

// ─── Reducer ─────────────────────────────────────────────────────────────────

function registryReducer(state: RegistryState, action: RegistryAction): RegistryState {
  switch (action.type) {
    case 'register': {
      const exists = state.commands.some((c) => c.id === action.command.id)
      return {
        commands: exists
          ? state.commands.map((c) => (c.id === action.command.id ? action.command : c))
          : [...state.commands, action.command],
      }
    }
    case 'unregister':
      return { commands: state.commands.filter((c) => c.id !== action.id) }
    default:
      return state
  }
}

// ─── Context ─────────────────────────────────────────────────────────────────

interface ContextValue {
  commands: Command[]
  dispatch: Dispatch<RegistryAction>
}

const CommandRegistryContext = createContext<ContextValue | null>(null)
CommandRegistryContext.displayName = 'CommandRegistry'

export { CommandRegistryContext }

// ─── Provider ────────────────────────────────────────────────────────────────

export function CommandRegistryProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(registryReducer, { commands: [] })

  return (
    <CommandRegistryContext.Provider value={{ commands: state.commands, dispatch }}>
      {children}
    </CommandRegistryContext.Provider>
  )
}

// ─── Hooks ───────────────────────────────────────────────────────────────────

function useRegistryContext(): ContextValue {
  const ctx = useContext(CommandRegistryContext)
  if (ctx === null)
    throw new Error('useCommandRegistry hooks must be used inside CommandRegistryProvider')
  return ctx
}

/** Read the full command list. */
export function useCommands(): Command[] {
  return useRegistryContext().commands
}

/** Imperatively register / unregister commands. */
export function useCommandRegistry() {
  const { dispatch } = useRegistryContext()

  const register = useCallback(
    (command: Command) => dispatch({ type: 'register', command }),
    [dispatch],
  )

  const unregister = useCallback((id: string) => dispatch({ type: 'unregister', id }), [dispatch])

  return { register, unregister }
}

/**
 * Register a single command at mount; unregister at unmount.
 *
 * @example
 * useCommandRegistration({
 *   id: 'sessions:export',
 *   label: 'Export session log',
 *   group: 'session',
 *   run: () => doExport(),
 * })
 */
export function useCommandRegistration(command: Command): void {
  const { register, unregister } = useCommandRegistry()

  useEffect(() => {
    register(command)
    return () => unregister(command.id)
    // run is intentionally excluded to avoid re-registering on every render;
    // stable command IDs are the caller's responsibility.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command.id, command.label, command.group, command.icon])
}
