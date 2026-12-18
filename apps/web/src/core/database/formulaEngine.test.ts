import { describe, expect, it } from 'vitest';
import { evaluateNotionFormula } from './formulaEngine';

describe('formulaEngine', () => {
  it('evaluates arithmetic, conditionals, and property lookups', () => {
    const res = evaluateNotionFormula(
      'if(prop("Score") >= 80, round(prop("Score") * 1.1), 0)',
      {
        getProperty: (name) => (name === 'Score' ? 85 : null),
      },
    );
    expect(res.error).toBeNull();
    expect(res.value).toBe(94);
  });

  it('evaluates string helpers safely', () => {
    const res = evaluateNotionFormula(
      'concat(prop("First"), " ", prop("Last"))',
      {
        getProperty: (name) =>
          name === 'First' ? 'Anurag' : name === 'Last' ? 'Verma' : null,
      },
    );
    expect(res.error).toBeNull();
    expect(res.value).toBe('Anurag Verma');
  });

  it('returns an error message for malformed syntax without throwing', () => {
    const res = evaluateNotionFormula('if(prop("Score") >', {
      getProperty: () => 10,
    });
    expect(res.error).not.toBeNull();
  });
});
