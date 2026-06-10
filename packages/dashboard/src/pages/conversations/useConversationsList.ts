/**
 * useConversationsList — selected project + conversations state (Sprint 72 T72-2).
 */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { client, type ConversationSummary } from '../../api/client'
import { qk } from '../../lib/queryClient'
import { encodeProjectPath } from './conversation-format'

export function useConversationsList() {
  const [selectedProject, setSelectedProject] = useState<string | null>(null)
  const [selectedConv, setSelectedConv] = useState<ConversationSummary | null>(null)

  // List of projects
  const { data: cwds } = useQuery({
    queryKey: qk.projects.cwds(),
    queryFn: async () => (await client.projects.cwds()).data.items,
  })

  // Auto-select first project once available
  const activeProject =
    selectedProject ?? (cwds && cwds.length > 0 ? encodeProjectPath(cwds[0]!.cwd) : null)

  // Conversations for selected project
  const { data: convList, isLoading } = useQuery({
    queryKey: ['conversations', 'list', activeProject],
    queryFn: async () => {
      if (!activeProject) return { items: [], total: 0 }
      const env = await client.conversations.list(activeProject, { limit: 50 })
      return env.data
    },
    enabled: activeProject != null,
  })

  return {
    cwds: cwds ?? [],
    activeProject,
    setSelectedProject,
    conversations: convList?.items ?? [],
    total: convList?.total ?? 0,
    isLoading,
    selectedConv,
    setSelectedConv,
  }
}
