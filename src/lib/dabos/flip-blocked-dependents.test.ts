import { describe, expect, it } from 'vitest';

import { blockedByTokens, planDependentFlip } from '@/lib/dabos/flip-blocked-dependents';

describe('blockedByTokens', () => {
  it('reads array and string forms', () => {
    expect(blockedByTokens({ blocked_by: ['a', ' b '] })).toEqual(['a', 'b']);
    expect(blockedByTokens({ blocked_by: 'uuid-here' })).toEqual(['uuid-here']);
    expect(blockedByTokens({})).toEqual([]);
  });
});

describe('planDependentFlip', () => {
  const closer = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

  it('flips to todo when closer was the only blocker', () => {
    const plan = planDependentFlip({
      closerId: closer,
      meta: {
        blocked_by: [closer],
        blocked_reason: 'waiting on proof row',
      },
      remainingOpenIds: new Set(),
    });
    expect(plan.nextStatus).toBe('todo');
    expect(plan.stillBlocking).toEqual([]);
    expect(plan.nextMeta.blocked_reason).toBeUndefined();
    expect(plan.nextMeta.blocked_by).toEqual([]);
  });

  it('stays blocked when another UUID remains open', () => {
    const other = '11111111-2222-3333-4444-555555555555';
    const plan = planDependentFlip({
      closerId: closer,
      meta: {
        blocked_by: [closer, other],
        blocked_reason: 'two blockers',
      },
      remainingOpenIds: new Set([other]),
    });
    expect(plan.nextStatus).toBe('blocked');
    expect(plan.stillBlocking).toEqual([other]);
    expect(plan.nextMeta.blocked_reason).toBe('two blockers');
  });

  it('keeps founder-a5 as a remaining blocker', () => {
    const plan = planDependentFlip({
      closerId: closer,
      meta: { blocked_by: [closer, 'founder-a5'] },
      remainingOpenIds: new Set(),
    });
    expect(plan.nextStatus).toBe('blocked');
    expect(plan.stillBlocking).toEqual(['founder-a5']);
  });
});
