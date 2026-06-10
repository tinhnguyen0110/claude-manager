// CCM server config schemas — mirror openapi.yaml `ServerConfig`,
// `ServerConfigUpdate` (Screen 13).
import { z } from 'zod'
import { LogLevel } from './_enums.js'

export const ServerConfig = z.object({
  port: z.number().int().min(1).max(65535),
  host: z.string().min(1).max(256),
  logLevel: LogLevel,
  dataRetentionDays: z.number().int().min(0).max(3650),
  dbPath: z.string().min(1).max(1024),
  version: z.string().min(1).max(64),
  uptimeMs: z.number().int().nonnegative().optional(),
  eventsPerSec: z.number().nonnegative().optional(),
  memoryRssBytes: z.number().int().nonnegative().optional(),
})
export type ServerConfig = z.infer<typeof ServerConfig>

export const ServerConfigUpdate = z.object({
  port: z.number().int().min(1).max(65535).optional(),
  host: z.string().min(1).max(256).optional(),
  logLevel: LogLevel.optional(),
  dataRetentionDays: z.number().int().min(0).max(3650).optional(),
  dbPath: z.string().min(1).max(1024).optional(),
})
export type ServerConfigUpdate = z.infer<typeof ServerConfigUpdate>
