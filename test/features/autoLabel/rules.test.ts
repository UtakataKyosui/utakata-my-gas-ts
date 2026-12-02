import { describe, expect, it } from 'vitest';
import { AUTO_LABEL_CONFIG } from '../../../src/features/autoLabel/config';
import {
  buildOperatorClause,
  buildRuleQuery,
  chunk,
  hasCriteria,
  isValidLookback,
  labelAncestry,
  labelsToCreate,
  labelToSearchToken,
  normalizeLabelName,
  planRules,
  quoteValue,
  searchLimit,
} from '../../../src/features/autoLabel/rules';

describe('quoteValue', () => {
  it('leaves simple values as is', () => {
    expect(quoteValue('foo@example.com')).toBe('foo@example.com');
  });
  it('quotes values containing whitespace or parentheses', () => {
    expect(quoteValue('weekly report')).toBe('"weekly report"');
    expect(quoteValue('a(b)')).toBe('"a(b)"');
  });
  it('strips embedded double quotes', () => {
    expect(quoteValue('say "hi" now')).toBe('"say hi now"');
    expect(quoteValue('"x"')).toBe('x');
  });
});

describe('buildOperatorClause', () => {
  it('returns empty string for no values', () => {
    expect(buildOperatorClause('from', [])).toBe('');
    expect(buildOperatorClause('from', ['""'])).toBe('');
  });
  it('builds a single clause', () => {
    expect(buildOperatorClause('from', ['a@x.com'])).toBe('from:a@x.com');
  });
  it('ORs multiple values in parentheses', () => {
    expect(buildOperatorClause('subject', ['請求書', 'monthly invoice'])).toBe(
      '(subject:請求書 OR subject:"monthly invoice")',
    );
  });
});

describe('label names', () => {
  it('normalizes nested label names', () => {
    expect(normalizeLabelName(' 親 / 子 /')).toBe('親/子');
  });
  it('converts to search token', () => {
    expect(labelToSearchToken('Work/My Project')).toBe('Work-My-Project');
  });
  it('expands ancestry', () => {
    expect(labelAncestry('a/b/c')).toEqual(['a', 'a/b', 'a/b/c']);
    expect(labelAncestry('a')).toEqual(['a']);
  });
});

describe('hasCriteria', () => {
  it('is false when no condition or only blank conditions', () => {
    expect(hasCriteria({ label: 'x' })).toBe(false);
    expect(hasCriteria({ label: 'x', from: [], to: '  ', subject: [' '], query: ' ' })).toBe(false);
  });
  it('is true with any condition', () => {
    expect(hasCriteria({ label: 'x', to: 'me@x.com' })).toBe(true);
    expect(hasCriteria({ label: 'x', query: 'is:starred' })).toBe(true);
  });
});

describe('buildRuleQuery', () => {
  it('combines conditions with AND, excludes the target label and limits by lookback', () => {
    expect(
      buildRuleQuery(
        { label: '通知/GitHub', from: 'notifications@github.com', subject: ['PR', 'Issue'], query: 'a OR b' },
        '1d',
      ),
    ).toBe('from:notifications@github.com (subject:PR OR subject:Issue) (a OR b) -label:通知-GitHub newer_than:1d');
  });
  it('omits newer_than when lookback is null', () => {
    expect(buildRuleQuery({ label: 'x', to: 'me@x.com' }, null)).toBe('to:me@x.com -label:x');
  });
  it('returns null for rules without criteria or label', () => {
    expect(buildRuleQuery({ label: 'x' }, '1d')).toBeNull();
    expect(buildRuleQuery({ label: ' / ', from: 'a' }, '1d')).toBeNull();
  });
});

describe('isValidLookback', () => {
  it.each(['1d', '30d', '2m', '1y'])('accepts %s', (v) => expect(isValidLookback(v)).toBe(true));
  it.each(['', '0d', '1h', 'd', '1 d', '-1d'])('rejects %j', (v) => expect(isValidLookback(v)).toBe(false));
});

describe('planRules', () => {
  it('skips invalid rules and keeps the rest', () => {
    const result = planRules({
      lookback: '1d',
      rules: [{ label: 'ok', from: 'a@x.com' }, { label: 'none' }, { label: '', from: 'b' }],
    });
    expect(result.plans).toEqual([{ label: 'ok', query: 'from:a@x.com -label:ok newer_than:1d' }]);
    expect(result.skipped.map((s) => s.index)).toEqual([1, 2]);
  });
  it('throws on invalid lookback', () => {
    expect(() => planRules({ lookback: '1h', rules: [] })).toThrow(/lookback/);
  });
  it('accepts the shipped sample config', () => {
    const result = planRules(AUTO_LABEL_CONFIG);
    expect(result.skipped).toEqual([]);
    expect(result.plans).toHaveLength(AUTO_LABEL_CONFIG.rules.length);
  });
});

describe('labelsToCreate', () => {
  it('returns missing labels with parents first', () => {
    expect(labelsToCreate(['a/b/c', 'x'], ['a'])).toEqual(['a/b', 'a/b/c', 'x']);
  });
  it('compares case-insensitively and deduplicates', () => {
    expect(labelsToCreate(['Work/Proj', 'work/proj', 'WORK/Other'], ['work'])).toEqual(['Work/Proj', 'WORK/Other']);
  });
  it('returns empty when everything exists', () => {
    expect(labelsToCreate(['a/b'], ['a', 'a/b'])).toEqual([]);
  });
});

describe('chunk / searchLimit', () => {
  it('splits arrays', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 100)).toEqual([]);
    expect(() => chunk([1], 0)).toThrow();
  });
  it('limits search size to rule cap, remaining run budget and API max', () => {
    expect(searchLimit(100, 300)).toBe(100);
    expect(searchLimit(100, 40)).toBe(40);
    expect(searchLimit(1000, 1000)).toBe(500);
    expect(searchLimit(100, -5)).toBe(0);
  });
});
