import type { KeyObject } from 'node:crypto';
export type WindowRequest = Readonly<{ since: string; through: string; limit: number }>;
export type AwarenessScope = Readonly<{project: string; repository: string; environment: string}>;
export type AwarenessReadResult = Readonly<{
  contract: 'fcr/awareness-read@1'; since: string; through: string; limit: number;
  count: number; windowBase64: string; windowSha256: string;
  end: { sequence: string; hash: string }; authorizesExecution: false;
}>;
export type AwarenessReadRpc = (name: 'fcr_awareness_delta_v1', args: Record<string,string>) => Promise<{data: unknown; error: unknown}>;
export function validateWindowRequest(value: unknown): WindowRequest;
export function createWindowReader(input: {scope: AwarenessScope; rpc: AwarenessReadRpc; ledgerKeyId: string; ledgerPublicKey: KeyObject}): (request: WindowRequest) => Promise<AwarenessReadResult>;
