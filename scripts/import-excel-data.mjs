#!/usr/bin/env node
/**
 * Validated, idempotent importer for تجميع_بيانات_الأمهات_والآباء_والتلاميذ_2026_2027.xlsx.
 *
 * - Preserves exact original level & class assignments (1APG-1 .. 6APG-2).
 * - Creates 1 unique Supabase Auth + profile account per unique mother/father.
 * - Links every parent to all their enrolled children via parent_students.
 * - Flags students missing both parents without creating fake accounts.
 * - Safe to re-run repeatedly without creating duplicate users, students, or links.
 *
 * Usage:
 *   node scripts/import-excel-data.mjs --dry-run
 *   node scripts/import-excel-data.mjs
 */

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { buildUniqueUsername, parseOriginalClassAssignment } from './lib/username.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function loadEnvServer() {
  const envPath = path.join(repoRoot, '.env.server');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([^#=]+)=(.*)$/);
    if (match && !process.env[match[1].trim()]) {
      process.env[match[1].trim()] = match[2].trim();
    }
  }
}

function parseArgs(argv) {
  const args = {
    dryRun: false,
    file: path.join(repoRoot, 'تجميع_بيانات_الأمهات_والآباء_والتلاميذ_2026_2027.xlsx'),
  };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--dry-run') args.dryRun = true;
    else if (argv[i] === '--file' && argv[i + 1]) {
      args.file = path.resolve(argv[i + 1]);
      i += 1;
    }
  }
  return args;
}

function validateExcelPayload(data) {
  const errors = [];
  const parentMap = new Map();
  const seenCins = new Map();

  for (const p of data.parents) {
    if (parentMap.has(p.externalParentCode)) {
      errors.push(`Duplicate parent code in Excel: ${p.externalParentCode}`);
    }
    parentMap.set(p.externalParentCode, p);
    if (p.cin) {
      if (seenCins.has(p.cin)) {
        errors.push(`Duplicate parent CIN ${p.cin}: ${seenCins.get(p.cin)} & ${p.externalParentCode}`);
      }
      seenCins.set(p.cin, p.externalParentCode);
    }
  }

  const studentNums = new Set();
  const internalCodes = new Set();
  const countByParent = new Map();
  const countByClass = new Map();

  for (const s of data.students) {
    if (studentNums.has(s.studentNumber)) {
      errors.push(`Duplicate student number: ${s.studentNumber}`);
    }
    studentNums.add(s.studentNumber);

    if (s.internalCode) {
      if (internalCodes.has(s.internalCode)) {
        errors.push(`Duplicate internal student code: ${s.internalCode}`);
      }
      internalCodes.add(s.internalCode);
    }

    const parsedClass = parseOriginalClassAssignment(s.classCode, s.classNumber);
    s.parsedClass = parsedClass;
    const classKey = `${parsedClass.originalClassCode} (${s.levelName} - Section ${parsedClass.section})`;
    countByClass.set(classKey, (countByClass.get(classKey) ?? 0) + 1);

    if (!s.missingParentInfo) {
      if (!s.externalParentCode || !parentMap.has(s.externalParentCode)) {
        errors.push(
          `Student ${s.studentNumber} references unknown parent ${s.externalParentCode}`
        );
      } else {
        countByParent.set(
          s.externalParentCode,
          (countByParent.get(s.externalParentCode) ?? 0) + 1
        );
      }
    }
  }

  for (const p of data.parents) {
    const actual = countByParent.get(p.externalParentCode) ?? 0;
    if (actual !== p.expectedChildrenCount) {
      errors.push(
        `Child count mismatch for ${p.externalParentCode}: Excel says ${p.expectedChildrenCount}, students sheet has ${actual}`
      );
    }
  }

  return { errors, countByClass };
}

async function run() {
  loadEnvServer();
  const args = parseArgs(process.argv.slice(2));

  if (!fs.existsSync(args.file)) {
    throw new Error(`Workbook not found: ${args.file}`);
  }

  const rawJson = execFileSync('python', [path.join(__dirname, 'parse_excel.py'), args.file], {
    encoding: 'utf8',
    maxBuffer: 25 * 1024 * 1024,
  });
  const parsed = JSON.parse(rawJson);

  const { errors, countByClass } = validateExcelPayload(parsed);
  if (errors.length > 0) {
    console.error('Validation errors detected:');
    for (const err of errors) console.error(' -', err);
    process.exit(1);
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const initialPassword = process.env.PARENT_DEFAULT_PASSWORD || 'zaytoun1234';

  let admin = null;
  const existingUsernames = new Set();
  const existingByExternalCode = new Map();
  const existingStudentsByNumber = new Map();
  const classIdByLevelAndSection = new Map();
  const levelIdByNumber = new Map();

  if (supabaseUrl && serviceRoleKey) {
    admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    let profQuery = await admin.from('profiles').select('id, username, external_parent_code');
    if (args.dryRun && profQuery.error && profQuery.error.message.includes('external_parent_code')) {
      profQuery = await admin.from('profiles').select('id, username');
    }
    const stSelect = args.dryRun ? 'id, student_number' : 'id, student_number, internal_code';

    const [profRes, { data: existingStudents, error: stErr }, { data: levels, error: lvlErr }, { data: classes, error: clsErr }] =
      await Promise.all([
        Promise.resolve(profQuery),
        admin.from('students').select(stSelect),
        admin.from('academic_levels').select('id, level_number'),
        admin.from('classes').select('id, name, academic_level_id, school_year'),
      ]);
    const existingProfiles = profRes.data;
    const profErr = profRes.error;

    if (profErr) {
      if (profErr.message.includes('external_parent_code')) {
        throw new Error(
          'Database schema is missing migration 20260101000008_excel_parent_student_import.sql. Apply it in Supabase SQL Editor or via `supabase db push` first.'
        );
      }
      throw profErr;
    }
    if (stErr) throw stErr;
    if (lvlErr) throw lvlErr;
    if (clsErr) throw clsErr;

    for (const p of existingProfiles ?? []) {
      existingUsernames.add(String(p.username).trim().toLowerCase());
      if (p.external_parent_code) existingByExternalCode.set(p.external_parent_code, p);
    }

    for (const s of existingStudents ?? []) {
      existingStudentsByNumber.set(s.student_number, s.id);
    }

    const levelNumberById = new Map();
    for (const lvl of levels ?? []) {
      levelIdByNumber.set(lvl.level_number, lvl.id);
      levelNumberById.set(lvl.id, lvl.level_number);
    }

    for (const cls of classes ?? []) {
      if (cls.school_year !== '2026-2027') continue;
      const lvlNum = levelNumberById.get(cls.academic_level_id);
      const apgMatch = cls.name.trim().match(/^[1-6]APG-([12])$/i);
      const legacyMatch = cls.name.trim().match(/\s([AB])$/);
      const section = apgMatch ? (apgMatch[1] === '1' ? 'A' : 'B') : legacyMatch?.[1];
      if (lvlNum && section) {
        classIdByLevelAndSection.set(`${lvlNum}-${section}`, cls.id);
      }
    }

    for (let lvl = 1; lvl <= 6; lvl += 1) {
      for (const sec of ['A', 'B']) {
        if (!classIdByLevelAndSection.has(`${lvl}-${sec}`)) {
          throw new Error(`Missing 2026-2027 class in DB for level ${lvl} section ${sec}`);
        }
      }
    }
  } else if (!args.dryRun) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for live import.');
  }

  // Pre-assign deterministic unique usernames to all parents
  const parentRecords = parsed.parents.map((p) => {
    const existing = existingByExternalCode.get(p.externalParentCode);
    const username = existing
      ? existing.username
      : buildUniqueUsername({
          fullNameFr: p.fullNameFr,
          fullNameAr: p.fullNameAr,
          fallbackCode: p.parentType === 'mother' ? `mere_${p.cin || p.externalParentCode}` : `pere_${p.cin || p.externalParentCode}`,
          existingUsernames,
        });
    return { ...p, username, existingId: existing?.id ?? null };
  });

  let createdParents = 0;
  let updatedParents = 0;
  let createdStudents = 0;
  let updatedStudents = 0;
  let linkedCount = 0;
  const parentIdByExternalCode = new Map();

  if (!args.dryRun && admin) {
    // 1. Upsert Parent Auth + Profiles
    for (const p of parentRecords) {
      let userId = p.existingId;
      if (!userId) {
        const internalEmail = `${p.username}.${crypto.randomUUID().slice(0, 6)}@internal.ecolezaytoun.ma`;
        const { data: authData, error: authErr } = await admin.auth.admin.createUser({
          email: internalEmail,
          password: initialPassword,
          email_confirm: true,
          user_metadata: {
            username: p.username,
            full_name: p.fullNameAr,
            role: 'parent',
            parent_type: p.parentType,
          },
        });
        if (authErr || !authData?.user) {
          throw new Error(`Auth create failed for ${p.externalParentCode} (${p.username}): ${authErr?.message}`);
        }
        userId = authData.user.id;

        const { error: insErr } = await admin.from('profiles').insert({
          id: userId,
          username: p.username,
          full_name: p.fullNameAr,
          full_name_fr: p.fullNameFr,
          role: 'parent',
          parent_type: p.parentType,
          phone: p.phone,
          cin: p.cin,
          address: p.address,
          occupation: p.occupation,
          external_parent_code: p.externalParentCode,
          other_parent_info: p.otherParentInfo,
          needs_review: p.needsReview,
          review_notes: p.reviewNotes,
          must_change_password: true,
          is_active: true,
        });
        if (insErr) {
          await admin.auth.admin.deleteUser(userId);
          throw new Error(`Profile insert failed for ${p.externalParentCode}: ${insErr.message}`);
        }
        createdParents += 1;
      } else {
        const { error: updErr } = await admin
          .from('profiles')
          .update({
            full_name: p.fullNameAr,
            full_name_fr: p.fullNameFr,
            parent_type: p.parentType,
            phone: p.phone,
            cin: p.cin,
            address: p.address,
            occupation: p.occupation,
            other_parent_info: p.otherParentInfo,
            needs_review: p.needsReview,
            review_notes: p.reviewNotes,
          })
          .eq('id', userId);
        if (updErr) {
          throw new Error(`Profile update failed for ${p.externalParentCode}: ${updErr.message}`);
        }
        updatedParents += 1;
      }
      parentIdByExternalCode.set(p.externalParentCode, userId);
    }

    // 2. Upsert Students & Preserve Exact Class Assignments + Link Parents
    const linkBatch = [];
    for (const s of parsed.students) {
      const levelId = levelIdByNumber.get(s.parsedClass.levelNumber);
      const classId = classIdByLevelAndSection.get(`${s.parsedClass.levelNumber}-${s.parsedClass.section}`);

      const row = {
        student_number: s.studentNumber,
        massar_code: s.studentNumber,
        internal_code: s.internalCode,
        first_name_ar: s.firstNameAr,
        last_name_ar: s.lastNameAr,
        full_name: s.fullName,
        academic_level_id: levelId,
        class_id: classId,
        original_level_name: s.levelName,
        original_class_code: s.parsedClass.originalClassCode,
        original_class_number: s.parsedClass.classNumber,
        guardianship_type: s.guardianshipType,
        missing_parent_info: s.missingParentInfo,
        needs_manual_review: s.needsManualReview,
        manual_review_notes: s.manualReviewNotes,
        source_file: s.sourceFile,
        is_archived: false,
      };

      const existed = existingStudentsByNumber.has(s.studentNumber);
      const { data: savedStudent, error: stSaveErr } = await admin
        .from('students')
        .upsert(row, { onConflict: 'student_number' })
        .select('id')
        .single();

      if (stSaveErr || !savedStudent) {
        throw new Error(`Student upsert failed for ${s.studentNumber}: ${stSaveErr?.message}`);
      }
      if (existed) updatedStudents += 1;
      else createdStudents += 1;

      if (!s.missingParentInfo && s.externalParentCode) {
        const parentId = parentIdByExternalCode.get(s.externalParentCode);
        if (!parentId) {
          throw new Error(`Missing resolved parentId for ${s.externalParentCode}`);
        }
        linkBatch.push({
          parent_id: parentId,
          student_id: savedStudent.id,
          relationship: s.parentType === 'mother' ? 'Mère' : 'Père',
        });
      }
    }

    for (let i = 0; i < linkBatch.length; i += 100) {
      const slice = linkBatch.slice(i, i + 100);
      const { error: lnkErr } = await admin
        .from('parent_students')
        .upsert(slice, { onConflict: 'parent_id,student_id' });
      if (lnkErr) throw new Error(`Parent-student link upsert failed: ${lnkErr.message}`);
      linkedCount += slice.length;
    }
  }

  const motherAccounts = parentRecords.filter((p) => p.parentType === 'mother').length;
  const fatherAccounts = parentRecords.filter((p) => p.parentType === 'father').length;
  const missingParentStudents = parsed.students.filter((s) => s.missingParentInfo);
  const parentsFlaggedForReview = parentRecords.filter((p) => p.needsReview).length;
  const studentsFlaggedForReview = parsed.students.filter((s) => s.needsManualReview).length;

  console.log('\n============================================================');
  console.log(args.dryRun ? 'IMPORT VALIDATION DRY-RUN SUMMARY (NO DB WRITES)' : 'LIVE IMPORT SUMMARY');
  console.log('============================================================');
  console.log(`Total imported / validated students     : ${parsed.students.length}`);
  console.log(`Total unique parents                    : ${parentRecords.length}`);
  console.log(`Total mother accounts                   : ${motherAccounts}`);
  console.log(`Total father accounts                   : ${fatherAccounts}`);
  console.log(`Total students missing parent info      : ${missingParentStudents.length}`);
  console.log(`Excel manual review items               : ${parsed.manualReviewsCount}`);
  console.log(`Parents / students flagged for review   : ${parentsFlaggedForReview} parents / ${studentsFlaggedForReview} students`);
  if (!args.dryRun) {
    console.log(`DB parents created / updated            : ${createdParents} / ${updatedParents}`);
    console.log(`DB students created / updated           : ${createdStudents} / ${updatedStudents}`);
    console.log(`Parent-student links upserted           : ${linkedCount}`);
  }
  console.log('\nStudents per original grade & class:');
  for (const [k, count] of [...countByClass.entries()].sort()) {
    console.log(`  - ${k}: ${count}`);
  }
  if (missingParentStudents.length > 0) {
    console.log('\nStudents flagged with missing parent information (no fake account created):');
    for (const ms of missingParentStudents) {
      console.log(`  - ${ms.studentNumber} | ${ms.fullName} | ${ms.parsedClass.originalClassCode}`);
    }
  }
  console.log('\nSample generated usernames:');
  for (const sample of parentRecords.slice(0, 6)) {
    console.log(`  - ${sample.externalParentCode} (${sample.parentType}) => ${sample.username}`);
  }
  console.log('Duplicates check sample:');
  for (const dup of parentRecords.filter((p) => /_[2-9]$/.test(p.username))) {
    console.log(`  - ${dup.externalParentCode} (${dup.cin ?? 'no CIN'}) => ${dup.username}`);
  }
  console.log('============================================================\n');
}

run().catch((err) => {
  console.error('IMPORT ERROR:', err.message);
  process.exit(1);
});
