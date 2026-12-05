const test = require('node:test');
const assert = require('node:assert/strict');

const {
  chooseFallbackAnswer,
  detectProblemProfile,
  normalizeAnswer,
} = require('../openai-helper');

test('detects different problem focuses', () => {
  assert.equal(detectProblemProfile({ report: 'Someone keeps sending threats in a group chat.' }).key, 'urgent');
  assert.equal(detectProblemProfile({ report: 'They shoved me near the gym.' }).key, 'physical');
  assert.equal(detectProblemProfile({ report: 'They make comments about my religion.' }).key, 'identity');
  assert.equal(detectProblemProfile({ report: 'People keep posting mean comments online.' }).key, 'online');
  assert.equal(detectProblemProfile({ report: 'This happens every day at lunch.' }).key, 'repeated');
});

test('fallback answers do not repeat an earlier answer', () => {
  const profile = detectProblemProfile({ report: 'Someone pushed me.' });
  const first = chooseFallbackAnswer({ previousAnswers: [] }, profile);
  const second = chooseFallbackAnswer({ previousAnswers: [first] }, profile);

  assert.notEqual(normalizeAnswer(first), normalizeAnswer(second));
  assert.match(second, /Real fact:/);
});
