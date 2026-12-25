import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeScriptCadence,
  buildStyleDirective,
  estimateDurationAtWpm,
  parseScriptSegments,
  stripPauseTokens,
} from './scriptCadence';

test('parseScriptSegments splits text and explicit pause cues', () => {
  const segs = parseScriptSegments('First beat. [pause 0.4s] Second beat. [pause 1.2s] End.');
  assert.equal(segs.length, 5);
  assert.deepEqual(segs[1], { type: 'pause', seconds: 0.4 });
  assert.deepEqual(segs[3], { type: 'pause', seconds: 1.2 });
});

test('stripPauseTokens removes cues and collapses whitespace', () => {
  assert.equal(stripPauseTokens('One [pause 0.5s] two three.'), 'One two three.');
});

test('analyzeScriptCadence computes word count, long sentence warning, and duration', () => {
  const script =
    'Imagine you want to cross a deep valley. [pause 0.4s] You could build a very long flat concrete road right across the open air without any supporting structures in the middle whatsoever but gravity would make it sag and snap.';
  const report = analyzeScriptCadence(script, 200);
  assert.equal(report.sentenceCount, 2);
  assert.equal(report.pauseCueCount, 1);
  assert.equal(report.explicitPauseSec, 0.4);
  assert.equal(report.sentences[1].status, 'long');
  assert.ok(report.estimatedDurationSec > 10);
});

test('buildStyleDirective reflects updated target WPM and pause settings', () => {
  const directive = buildStyleDirective({
    targetWpm: 208,
    energy: 52,
    pauseScale: 0.39,
    pitchExpressiveness: 52,
    warmth: 55,
  });
  assert.ok(directive.includes('208 words per minute'));
  assert.ok(directive.includes('0.39s'));
});

test('estimateDurationAtWpm adds explicit pauses on top of speech time', () => {
  const tenWords = 'one two three four five six seven eight nine ten [pause 0.5s]';
  const dur = estimateDurationAtWpm(tenWords, 120); // 10w @ 120wpm = 5.0s + 0.5s = 5.5s
  assert.equal(dur, 5.5);
});
