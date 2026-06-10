/**
 * ServerStatusBar — top-of-page server connectivity indicator.
 * Polls /health every 30s; goes offline on CcmOfflineError.
 */
import { useQuery } from '@tanstack/react-query'
import { client, CcmOfflineError } from '../../api/client'
import { qk } from '../../lib/queryClient'
import { StatusIndicator } from '../../components/StatusIndicator'

export interface ServerStatusBarProps {
  'data-testid'?: string
}

export function ServerStatusBar({ 'data-testid': testId }: ServerStatusBarProps) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: qk.health(),
    queryFn: () => client.health(),
    refetchInterval: 30_000,
    retry: 1,
  })

  const isOffline = error instanceof CcmOfflineError
  const status = isLoading ? 'unknown' : isOffline || error != null ? 'offline' : 'online'

  const tooltip = (() => {
    if (isOffline) return 'Server unreachable — CCM is offline'
    if (error != null) return `Error: ${error instanceof Error ? error.message : 'unknown'}`
    if (data?.data?.version) return `CCM v${data.data.version} — connected`
    return 'Checking…'
  })()

  if (status === 'online' && !isLoading) return null // don't clutter UI when healthy

  return (
    <div
      data-testid={testId}
      role="status"
      aria-live="polite"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        padding: '8px 14px',
        background: isOffline ? 'var(--err-soft)' : 'var(--warn-soft)',
        border: `1px solid ${isOffline ? 'var(--err)' : 'var(--warn)'}`,
        borderRadius: 'var(--r-2)',
        marginBottom: '12px',
        fontSize: '12px',
      }}
    >
      <StatusIndicator status={status} label="CCM Server" tooltip={tooltip} compact />
      <span style={{ color: isOffline ? 'var(--err)' : 'var(--warn)', flex: 1 }}>
        {isOffline
          ? 'CCM server is offline. Make sure the server is running.'
          : isLoading
            ? 'Connecting to CCM server…'
            : 'Server status degraded.'}
      </span>
      <button
        onClick={() => void refetch()}
        style={{
          padding: '3px 8px',
          fontSize: '11px',
          background: 'transparent',
          color: isOffline ? 'var(--err)' : 'var(--warn)',
          border: `1px solid ${isOffline ? 'var(--err)' : 'var(--warn)'}`,
          borderRadius: 'var(--r-1)',
          cursor: 'pointer',
        }}
      >
        Retry
      </button>
    </div>
  )
}
