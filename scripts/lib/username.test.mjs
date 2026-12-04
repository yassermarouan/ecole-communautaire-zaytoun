import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildUniqueUsername,
  parseOriginalClassAssignment,
  transliterateToUsernameBase,
} from './username.mjs';

test('transliterateToUsernameBase converts Arabic and French names accurately', () => {
  assert.equal(transliterateToUsernameBase('محمد العلوي'), 'mohammed_alaoui');
  assert.equal(transliterateToUsernameBase('فاطمة الزهراء'), 'fatima_zahra');
  assert.equal(transliterateToUsernameBase('يوسف الإدريسي'), 'youssef_idrissi');
  assert.equal(transliterateToUsernameBase('RAHMA EL FTOUH'), 'rahma_el_ftouh');
});

test('buildUniqueUsername avoids duplicates using numeric suffixes', () => {
  const existing = new Set(['mohammed_alaoui']);
  const first = buildUniqueUsername({
    fullNameFr: 'LAYLA BOUCHMAL',
    fullNameAr: 'ليلى بوشمال',
    fallbackCode: 'M-054',
    existingUsernames: existing,
  });
  const second = buildUniqueUsername({
    fullNameFr: 'LAYLA BOUCHMAL',
    fullNameAr: 'ليلى بوشمال',
    fallbackCode: 'M-209',
    existingUsernames: existing,
  });

  assert.equal(first, 'layla_bouchmal');
  assert.equal(second, 'layla_bouchmal_2');
});

test('parseOriginalClassAssignment preserves exact level and section mapping', () => {
  assert.deepEqual(parseOriginalClassAssignment('1APG-1', 1), {
    levelNumber: 1,
    classNumber: 1,
    section: 'A',
    originalClassCode: '1APG-1',
  });
  assert.deepEqual(parseOriginalClassAssignment('3APG-2', 2), {
    levelNumber: 3,
    classNumber: 2,
    section: 'B',
    originalClassCode: '3APG-2',
  });
  assert.throws(() => parseOriginalClassAssignment('3APG-2', 1));
});
