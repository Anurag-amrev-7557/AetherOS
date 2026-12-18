import { describe, expect, it } from 'vitest';
import {
  classifyQuickCapture,
  computeAutoSchedulePlan,
} from './pipelineEngine';

describe('pipelineEngine', () => {
  it('classifies URLs into Vault bookmarks with supertags', () => {
    const res = classifyQuickCapture('https://example.com/post Deep dive #reading');
    expect(res.kind).toBe('bookmark');
    expect(res.url).toBe('https://example.com/post');
    expect(res.cleanTitle).toBe('Deep dive #reading');
    expect(res.supertags).toEqual(['reading']);
  });

  it('classifies @person notes into People CRM logs', () => {
    const res = classifyQuickCapture('@Amiya Reviewed Q4 roadmap #meeting');
    expect(res.kind).toBe('person_log');
    expect(res.personName).toBe('Amiya');
    expect(res.supertags).toEqual(['meeting']);
  });

  it('classifies task tokens (!high, ~1h, tomorrow)', () => {
    const now = new Date('2026-12-17T09:00:00.000Z');
    const res = classifyQuickCapture('todo: Ship v2 release !high ~1h tomorrow', now);
    expect(res.kind).toBe('task');
    expect(res.priority).toBe('high');
    expect(res.estimatedMinutes).toBe(60);
    expect(res.cleanTitle).toBe('Ship v2 release');
    expect(res.dueDate).toBeDefined();
  });

  it('schedules tasks around existing blocks without conflicts', () => {
    const day = new Date(2026, 11, 17, 0, 0, 0);
    const now = new Date(2026, 11, 17, 8, 30, 0);
    const plan = computeAutoSchedulePlan({
      dayDate: day,
      now,
      workStartHour: 9,
      workEndHour: 12,
      bufferMinutes: 0,
      existingBlocks: [
        {
          startMs: new Date(2026, 11, 17, 9, 0, 0).getTime(),
          endMs: new Date(2026, 11, 17, 10, 0, 0).getTime(),
        },
      ],
      tasks: [
        {
          id: 't1',
          title: 'High priority task',
          priority: 'high',
          estimatedMinutes: 45,
        },
      ],
    });

    expect(plan).toHaveLength(1);
    expect(new Date(plan[0]?.startIso ?? '').getHours()).toBe(10);
  });
});
