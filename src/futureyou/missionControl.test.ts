import { describe, expect, it } from 'vitest';
import { buildMissionControlBrief } from './missionControl.js';

const NOW = new Date('2026-07-24T20:00:00.000Z');
const project = { slug: 'founder-control-room', name: 'Founder Control Room' };

function mission(overrides: Partial<Parameters<typeof buildMissionControlBrief>[0]['missions'][number]> = {}) {
  return {
    id: 'mission-1',
    project_id: 'project-1',
    title: 'Ship verified Mission Control',
    description: null,
    status: 'proposed',
    risk_level: 'medium',
    updated_at: '2026-07-24T18:00:00.000Z',
    project,
    ...overrides,
  };
}

describe('FutureYou V8 mission control', () => {
  it('ranks rollback and critical evidence above ordinary proposed work', () => {
    const brief = buildMissionControlBrief({
      now: NOW,
      missions: [
        mission(),
        mission({ id: 'rollback', title: 'Recover failed deployment', status: 'rolled_back', risk_level: 'high' }),
      ],
      activity: [
        {
          id: 'critical-event',
          project_id: 'project-1',
          event_type: 'payment_delivery_failed',
          severity: 'critical',
          screen: 'provider-webhook',
          metadata: { provider: 'example' },
          created_at: '2026-07-24T19:00:00.000Z',
          project,
        },
      ],
    });

    expect(brief.priorities[0].source).toBe('mission');
    expect(brief.priorities[0].title).toBe('Recover failed deployment');
    expect(brief.priorities[1].source).toBe('event');
    expect(brief.priorities.at(-1)?.title).toBe('Ship verified Mission Control');
  });

  it('keeps approved execution explicitly gated at L4', () => {
    const brief = buildMissionControlBrief({
      now: NOW,
      missions: [mission({ status: 'approved' })],
      activity: [],
    });

    expect(brief.priorities[0].authority).toMatchObject({
      level: 'L4',
      requiresExplicitApproval: true,
    });
    expect(brief.priorities[0].authority.boundary).toContain('cannot perform');
  });

  it('does not invent financial value or conversion probability', () => {
    const brief = buildMissionControlBrief({ now: NOW, missions: [mission()], activity: [] });
    const serialized = JSON.stringify(brief);

    expect(serialized).not.toContain('expectedValue');
    expect(serialized).not.toContain('conversionProbability');
    expect(brief.blindSpots).toContain(
      'No verified revenue or expected-value feed is connected to this read model; rankings are operational, not financial forecasts.',
    );
  });

  it('keeps structural evidence separate from observation trust', () => {
    const brief = buildMissionControlBrief({
      now: NOW,
      missions: [mission({ project: null })],
      activity: [],
    });

    expect(brief.summary.evidenceCoveragePercent).toBe(100);
    expect(brief.summary.trustedObservationPercent).toBe(100);
    expect(brief.blindSpots).toContain('Some records are missing project labels, lowering prioritization confidence.');
    expect(brief.priorities[0].confidence).toBe('medium');
    expect(brief.priorities[0].observationState).toBe('fresh');
  });

  it('forces malformed observation times to low confidence instead of treating them as fresh', () => {
    const brief = buildMissionControlBrief({
      now: NOW,
      missions: [mission({ updated_at: 'not-a-timestamp' })],
      activity: [],
    });

    expect(brief.summary.evidenceCoveragePercent).toBe(100);
    expect(brief.summary.trustedObservationPercent).toBe(0);
    expect(brief.summary.invalidObservationTimes).toBe(1);
    expect(brief.priorities[0]).toMatchObject({
      observationState: 'invalid',
      confidence: 'low',
    });
    expect(brief.priorities[0].reason).toContain('invalid observation time');
    expect(brief.blindSpots.some((item) => item.includes('invalid observation time'))).toBe(true);
  });

  it('rejects impossible calendar dates and timezone-less evidence, preserving real Supabase formats', () => {
    const now = new Date('2026-03-02T20:00:00.000Z');
    const invalid = ['2026-02-30T19:00:00.000Z', '2026-03-02T19:00:00', '2026-03-02T24:00:00Z', '2026-03-02T19:00:00+99:00'];
    const valid = ['2026-03-02T19:00:00.123456+00:00', '2026-03-02T14:00:00-05:00'];
    const brief = buildMissionControlBrief({ now, missions: [...invalid,...valid].map((updated_at,i)=>mission({id:`time-${i}`,status:'deployed',updated_at})), activity: [] });
    expect(brief.summary.invalidObservationTimes).toBe(4);
    expect(brief.summary.recentCompletions).toBe(2);
    expect(brief.summary.trustedObservationPercent).toBe(33);
    expect(brief.priorities.filter(x=>x.observationState==='invalid').every(x=>x.confidence==='low')).toBe(true);
    const leap = buildMissionControlBrief({ now: new Date('2024-03-01T00:00:00Z'), missions:[mission({updated_at:'2024-02-29T23:59:59.123456Z'})], activity:[] });
    expect(leap.priorities[0].observationState).toBe('fresh');
  });

  it('rejects future-dated observations as trusted evidence beyond bounded clock skew', () => {
    const brief = buildMissionControlBrief({
      now: NOW,
      missions: [mission({ updated_at: '2026-07-25T20:00:00.000Z' })],
      activity: [],
    });

    expect(brief.summary.trustedObservationPercent).toBe(0);
    expect(brief.summary.futureObservationTimes).toBe(1);
    expect(brief.priorities[0]).toMatchObject({
      observationState: 'future',
      confidence: 'low',
    });
    expect(brief.priorities[0].reason).toContain('future-dated observation');
  });

  it('does not count malformed or future timestamps as recent completions', () => {
    const brief = buildMissionControlBrief({
      now: NOW,
      missions: [
        mission({ id: 'invalid-completion', status: 'deployed', updated_at: 'broken' }),
        mission({ id: 'future-completion', status: 'integrated', updated_at: '2026-07-25T20:00:00.000Z' }),
        mission({ id: 'real-completion', status: 'deployed', updated_at: '2026-07-24T19:00:00.000Z' }),
      ],
      activity: [],
    });

    expect(brief.summary.recentCompletions).toBe(1);
    expect(brief.summary.invalidObservationTimes).toBe(1);
    expect(brief.summary.futureObservationTimes).toBe(1);
    expect(brief.summary.trustedObservationPercent).toBe(33);
  });

  it('marks three-day-old observations stale and exposes the analytical gap', () => {
    const brief = buildMissionControlBrief({
      now: NOW,
      missions: [mission({ updated_at: '2026-07-20T20:00:00.000Z' })],
      activity: [],
    });

    expect(brief.summary.staleObservations).toBe(1);
    expect(brief.summary.trustedObservationPercent).toBe(0);
    expect(brief.priorities[0]).toMatchObject({
      observationState: 'stale',
      confidence: 'medium',
    });
    expect(brief.blindSpots.some((item) => item.includes('cannot count as fresh decision evidence'))).toBe(true);
  });

  it('does not let a harmless event become actionable solely because its timestamp is malformed or future-dated', () => {
    const activity = [
      {
        id: 'invalid-info',
        project_id: 'project-1',
        event_type: 'heartbeat_observed',
        severity: 'info',
        created_at: 'not-a-timestamp',
        project,
      },
      {
        id: 'future-info',
        project_id: 'project-1',
        event_type: 'heartbeat_observed',
        severity: 'info',
        created_at: '2026-07-25T20:00:00.000Z',
        project,
      },
    ];

    const brief = buildMissionControlBrief({ now: NOW, missions: [], activity });

    expect(brief.priorities).toHaveLength(0);
    expect(brief.summary.invalidObservationTimes).toBe(1);
    expect(brief.summary.futureObservationTimes).toBe(1);
  });

  it('keeps a truly critical event actionable even when its clock is invalid, but marks trust low', () => {
    const brief = buildMissionControlBrief({
      now: NOW,
      missions: [],
      activity: [{
        id: 'critical-invalid',
        project_id: 'project-1',
        event_type: 'payment_delivery_failed',
        severity: 'critical',
        created_at: 'broken-clock',
        project,
      }],
    });

    expect(brief.priorities).toHaveLength(1);
    expect(brief.priorities[0]).toMatchObject({
      source: 'event',
      observationState: 'invalid',
      confidence: 'low',
    });
    expect(brief.summary.invalidObservationTimes).toBe(1);
  });

  it('flags a blind spot when an unresolved critical event ages out of the activity window instead of silently dropping it', () => {
    const brief = buildMissionControlBrief({
      now: NOW,
      missions: [],
      activity: [{
        id: 'stale-critical',
        project_id: 'project-1',
        event_type: 'payment_delivery_failed',
        severity: 'critical',
        created_at: '2026-07-01T00:00:00.000Z',
        project,
      }],
    });

    expect(brief.priorities).toHaveLength(0);
    expect(brief.blindSpots.some((item) => item.includes('critical or error event') && item.includes('older than 14 days'))).toBe(true);
  });
});
