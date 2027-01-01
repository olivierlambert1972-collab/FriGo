import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
test('la fonction de rappel utilise les mêmes règles que l’application', () =>
  assert.equal(readFileSync('supabase/functions/rappels/regles.js', 'utf8'), readFileSync('regles.js', 'utf8')));
