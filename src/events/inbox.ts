/**
 * Durable provider event inbox.
 *
 * Persists every incoming provider event before any processing.
 * Deduplication key: provider + provider_event_id.
 * Returns the persisted row id for outbox linkage.
 */

import { isDeepStrictEqual } from 'node:util';
import { supabase } from '../lib/supabaseClient.js';
import type { ProviderKind } from '../reconciliation/types.js';

export type InboxHandler = (payload: unknown) => void | Promise<void>;

export interface Inbox {
  publish(topic: string, payload: unknown): Promise<void>;
  subscribe(topic: string, handler: InboxHandler): void;
}

class InMemoryInbox implements Inbox {
  private readonly handlers = new Map<string, Set<InboxHandler>>();

  subscribe(topic: string, handler: InboxHandler): void {
    const topicHandlers = this.handlers.get(topic) ?? new Set<InboxHandler>();
    topicHandlers.add(handler);
    this.handlers.set(topic, topicHandlers);
  }

  async publish(topic: string, payload: unknown): Promise<void> {
    const topicHandlers = this.handlers.get(topic);
    if (!topicHandlers?.size) return;

    await Promise.all([...topicHandlers].map((handler) => handler(payload)));
  }
}

let singletonInbox: Inbox | null = null;

export function getInbox(): Inbox {
  singletonInbox ??= new InMemoryInbox();
  return singletonInbox;
}

export interface RawProviderEvent {
  provider: ProviderKind;
  projectId: string;
  providerEventId: string; // e.g. GitHub delivery GUID
  eventType: string; // e.g. "check_run", "pull_request"
  resourceType: string; // e.g. "check_run", "pull_request", "push"
  resourceId: string; // e.g. check run id, PR number
  payload: Record<string, unknown>;
}

export interface InboxResult {
  id: string;
  isDuplicate: boolean;
}

function requiredRowId(
  row: { id?: unknown } | null | undefined,
  context: string,
): string {
  if (typeof row?.id !== 'string' || row.id.length === 0) {
    throw new Error(`${context}: database returned no row id`);
  }
  return row.id;
}

function operationalError(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 1_000);
}

/**
 * Persist a provider event.
 * If a duplicate arrives (same provider + providerEventId), returns the
 * existing row id with isDuplicate: true so the caller can skip processing.
 */
export async function persistProviderEvent(
  event: RawProviderEvent,
): Promise<InboxResult> {
  // Compare retries against the exact persisted JSON envelope, not just the
  // provider delivery identifier. Snapshot before the first asynchronous read.
  const envelope = {
    provider: event.provider,
    project_id: event.projectId,
    provider_event_id: event.providerEventId,
    event_type: event.eventType,
    resource_type: event.resourceType,
    resource_id: event.resourceId,
    payload: JSON.parse(JSON.stringify(event.payload)) as Record<string, unknown>,
  };
  const { data, error } = await supabase
    .from('provider_events')
    .upsert(
      {
        ...envelope,
        received_at: new Date().toISOString(),
        processing_status: 'pending',
        attempt_count: 0,
      },
      {
        onConflict: 'provider,provider_event_id',
        ignoreDuplicates: true,
      },
    )
    .select('id, processing_status')
    .maybeSingle();

  if (error && error.code !== 'PGRST116') {
    throw new Error(`Failed to persist provider event: ${error.message}`);
  }

  if (error?.code === 'PGRST116' || !data) {
    // With maybeSingle(), an ignored duplicate normally returns null without
    // an HTTP 406. Keep the legacy PGRST116 branch for client compatibility.
    // Resolve the existing row, but never treat a failed or empty lookup as a
    // successful duplicate receipt.
    const { data: existing, error: existingError } = await supabase
      .from('provider_events')
      .select('id,provider,project_id,provider_event_id,event_type,resource_type,resource_id,payload')
      .eq('provider', envelope.provider)
      .eq('provider_event_id', envelope.provider_event_id)
      .maybeSingle();

    if (existingError) {
      throw new Error(
        `Failed to resolve duplicate provider event: ${existingError.message}`,
      );
    }

    const id = requiredRowId(existing, 'Failed to resolve duplicate provider event');
    const stored = existing as Record<string, unknown>;
    if (Object.entries(envelope).some(([key, value]) => !isDeepStrictEqual(stored[key], value))) {
      throw new Error('conflicting provider delivery identity');
    }
    return { id, isDuplicate: true };
  }

  return {
    id: requiredRowId(data, 'Failed to persist provider event'),
    isDuplicate: false,
  };
}

export async function markEventProcessed(eventId: string): Promise<void> {
  const { data, error } = await supabase
    .from('provider_events')
    .update({
      processing_status: 'processed',
      processed_at: new Date().toISOString(),
      last_error: null,
    })
    .eq('id', eventId)
    .select('id')
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to mark provider event processed: ${error.message}`);
  }

  requiredRowId(data, 'Failed to mark provider event processed');
}

export async function markEventFailed(
  eventId: string,
  error: string,
): Promise<void> {
  const { data, error: updateError } = await supabase
    .from('provider_events')
    .update({
      processing_status: 'failed',
      last_error: operationalError(error),
    })
    .eq('id', eventId)
    .select('id')
    .maybeSingle();

  if (updateError) {
    throw new Error(`Failed to mark provider event failed: ${updateError.message}`);
  }

  requiredRowId(data, 'Failed to mark provider event failed');

  const { error: incrementError } = await supabase.rpc('increment_attempt_count', {
    row_id: eventId,
  });

  if (incrementError) {
    throw new Error(`Failed to increment provider event attempts: ${incrementError.message}`);
  }
}
