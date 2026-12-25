import { createHash } from 'node:crypto';
import type { MemberIdentity } from './memberSession.js';

// Non-authorizing, project-local continuity marker for the verified member.
// Never use as a credential, device fingerprint, or cross-product identifier.
export function memberAssistantSubject(member:MemberIdentity):string {
  return createHash('sha256').update('fcr-member-assistant-subject-v1:'+member.userId).digest('hex');
}
