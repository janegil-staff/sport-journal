// apps/api/test/passwords.test.js
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isEasyToGuess } from '../src/lib/passwords.js';

const user = { name: 'Kari Nordmann', email: 'kari.n@test.no' };

test('easy passwords are refused', () => {
  for (const password of [
    'demo1234', 'Passord1', 'P@ssord1', 'Sommer2026!', '12345678', 'aaaaaaaa', '2026-12-30', 'Nordmann7', 'xkari.n9', 'Volleyball1',
  ]) {
    assert.equal(isEasyToGuess(password, user), true, password);
  }
});

test('other passwords from 8 characters are accepted', () => {
  for (const password of ['blåtind7', 'kaffe-og-ski', 'Tg7!mqLs', 'fjelltur4u', 'min katt er tykk']) {
    assert.equal(isEasyToGuess(password, user), false, password);
  }
});
