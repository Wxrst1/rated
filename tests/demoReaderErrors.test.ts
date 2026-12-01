import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canUseAlternateDemoReader } from '../lib/demoReaderErrors';

test('both replay analysis stages can recover known entity decoding errors', () => {
  for (const error of ['EntityNotFound', 'ClassNotFound', 'IllegalPathOp']) {
    assert.equal(canUseAlternateDemoReader(new Error(error)), true);
  }
  for (const error of [new Error('FileNotFound'), new Error('DecompressionFailure'), new Error('NoEvents'), null]) {
    assert.equal(canUseAlternateDemoReader(error), false);
  }
});
