import type {SupabaseClient} from '@supabase/supabase-js'
import {metaSettings} from './settings'

export type WhatsAppProviderMode = 'mock' | 'meta' | 'disabled'
export type DeliveryStatus = 'queued' | 'sent' | 'delivered' | 'read' | 'failed'

export interface SimMessageInput {
  gym_id: string
  member_id: string
  direction: 'inbound' | 'outbound' | 'system'
  sender_label: string
  body: string
  message_type?: 'text' | 'interactive' | 'receipt' | 'reminder' | 'payment_request' | 'system'
  metadata?: Record<string, unknown>
  delivery_status?: DeliveryStatus
  error_message?: string | null
}

export interface WhatsAppProvider {
  readonly name: 'mock' | 'meta'
  sendMessage(input: {to: string; payload: Record<string, unknown>}): Promise<{ok: boolean; status: DeliveryStatus; error?: string}>
}

/**
 * Resolves the active WhatsApp provider strictly from server-side env vars.
 * Browser inputs or client headers can NEVER activate Meta.
 */
export function resolveWhatsAppProviderMode(): WhatsAppProviderMode {
  const raw = (process.env.WHATSAPP_PROVIDER || '').toLowerCase().trim()
  if (raw === 'mock') return 'mock'
  if (raw === 'meta') {
    if (process.env.WHATSAPP_ENABLED === 'true' && metaSettings().success) return 'meta'
    return 'disabled'
  }
  if (process.env.WHATSAPP_ENABLED === 'true' && metaSettings().success) return 'meta'
  return 'disabled'
}

export function isSimulatorAllowed(): boolean {
  const raw = (process.env.WHATSAPP_PROVIDER || '').toLowerCase().trim()
  return raw === 'mock' || process.env.WHATSAPP_SIMULATOR_ENABLED === 'true'
}

export class MockWhatsAppProvider implements WhatsAppProvider {
  readonly name = 'mock' as const
  constructor(private readonly db: SupabaseClient) {}

  async sendMessage(): Promise<{ok: boolean; status: DeliveryStatus}> {
    // Strictly simulated — never makes outbound requests to Meta Graph API.
    return {ok: true, status: 'delivered'}
  }

  async persist(input: SimMessageInput) {
    const status: DeliveryStatus = input.delivery_status || 'delivered'
    const {data, error} = await this.db
      .from('whatsapp_sim_messages')
      .insert({
        gym_id: input.gym_id,
        member_id: input.member_id,
        direction: input.direction,
        sender_label: input.sender_label,
        body: input.body.slice(0, 4000),
        message_type: input.message_type || 'text',
        metadata: input.metadata || {},
        delivery_status: status,
        attempts: 1,
        error_message: input.error_message || null,
        provider: 'mock'
      })
      .select('*')
      .single()
    if (error) throw error
    return data
  }

  async retry(gymId: string, messageId: string, forceFail = false) {
    const {data: current, error: readErr} = await this.db
      .from('whatsapp_sim_messages')
      .select('id,attempts')
      .eq('gym_id', gymId)
      .eq('id', messageId)
      .single()
    if (readErr || !current) throw readErr || Error('Message unavailable')
    const {data, error} = await this.db
      .from('whatsapp_sim_messages')
      .update({
        attempts: current.attempts + 1,
        delivery_status: forceFail ? 'failed' : 'delivered',
        error_message: forceFail ? 'Simulated temporary delivery failure. Retry again.' : null
      })
      .eq('gym_id', gymId)
      .eq('id', messageId)
      .select('*')
      .single()
    if (error) throw error
    return data
  }
}

export class MetaWhatsAppProvider implements WhatsAppProvider {
  readonly name = 'meta' as const

  async sendMessage(input: {to: string; payload: Record<string, unknown>}): Promise<{ok: boolean; status: DeliveryStatus; error?: string}> {
    if (resolveWhatsAppProviderMode() !== 'meta') {
      return {ok: false, status: 'failed', error: 'Meta WhatsApp provider is not enabled.'}
    }
    const response = await fetch(
      'https://graph.facebook.com/' + process.env.META_GRAPH_VERSION + '/' + process.env.META_PHONE_NUMBER_ID + '/messages',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + process.env.META_ACCESS_TOKEN,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({messaging_product: 'whatsapp', to: input.to, ...input.payload})
      }
    )
    if (!response.ok) return {ok: false, status: 'failed', error: 'Provider unavailable'}
    return {ok: true, status: 'sent'}
  }
}
