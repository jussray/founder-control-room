import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { agentOperatorPolicy } from '../agentRegistry.js';
import { OPERATOR_RELAY_INSTRUCTOR, OPERATOR_RELAY_PEERS } from '../operatorRelayConstants.js';

describe('operator relay lanes', () => {
  it('keeps the six governed peer operators in one canonical lane', () => {
    expect(OPERATOR_RELAY_PEERS).toEqual(['gemini', 'codex', 'claude-code', 'perplexity', 'deepseek', 'muse']);
  });

  it('keeps every canonical peer enabled for bounded relay work', () => {
    for (const peer of OPERATOR_RELAY_PEERS) {
      const policy = agentOperatorPolicy(peer);
      expect(policy?.enabled).toBe(true);
      expect(policy?.capabilities).toEqual(expect.arrayContaining([
        'research',
        'propose',
        'review',
        'implement',
      ]));
    }
  });

  it('documents all canonical peers without claiming live provider proof', () => {
    const read = (path: string) => readFileSync(new URL('../../../' + path, import.meta.url), 'utf8');
    const contract = read('docs/OPERATOR_RELAY_CONTRACT.md');
    const status = read('docs/OPERATOR_RELAY_STATUS.md');
    const instructions = read('.ai-skills/claude-project-instructions.md');
    const lane = contract.split('Peer relay operators:')[1]?.split('Allowed relay capabilities:')[0] ?? '';
    const listed = [...lane.matchAll(/^- `([^`]+)`$/gm)].map(match => match[1]);
    expect(listed).toEqual([...OPERATOR_RELAY_PEERS]);
    for (const peer of OPERATOR_RELAY_PEERS) {
      expect(status).toContain('`' + peer + '`');
      expect(instructions).toContain('`' + peer + '`');
    }
    expect(status).not.toMatch(/all four (?:configured peer adapters|peer operators)/);
    expect(status).toContain('SOURCE_WIRED_LIVE_UNPROVEN');
    expect(status).toContain('provider:meta:');
    expect(instructions).toContain('`deepseek-instructor`');
    expect(instructions).not.toContain('DeepSeek is an Instructor/adversary lane');
  });

  it('keeps the DeepSeek instructor identity outside the peer operator lane', () => {
    expect(OPERATOR_RELAY_PEERS).not.toContain(OPERATOR_RELAY_INSTRUCTOR as never);
    expect(OPERATOR_RELAY_PEERS).toContain('deepseek');
  });
});
