import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.document = { dispatchEvent() {} };
const { ambiancePour: a, AMBIANCES } = await import('../docs/js/musique.js');

test('la musique monte en intensité jusqu\'à la fin de la partie', () => {
  const suite = [a('manche', 1, 0), a('manche', 1, 0.8), a('manche', 3, 0), a('manche', 3, 0.7)];
  assert.deepEqual(suite, ['discret', 'presse', 'tension', 'final']);
  const force = suite.map((n) => Object.values(AMBIANCES[n]).reduce((x, y) => x + y, 0));
  assert.deepEqual(force, [...force].sort((x, y) => x - y));
  assert.equal(a('manche', 2, 0), 'mefiance'); assert.equal(a('verdict', 3, 0), 'silence');
  assert.equal(a('inscription', 0, 0), 'repos'); assert.equal(a('designation', 3, 0), 'paranoia');
});
