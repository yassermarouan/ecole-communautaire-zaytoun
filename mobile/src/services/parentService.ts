import { supabase } from '../lib/supabase';
import { CACHE_KEYS, invalidateCacheKey, setCached } from '../lib/cache';
import {
  AttendanceRecord,
  GradeRecord,
  Homework,
  HomeworkSubmission,
  Lesson,
  Student,
  SubmissionStatus,
  TeacherRequest,
  TimetableEntry,
} from '../types/database';

export interface ChildProfileBundle {
  student: Student;
  relationship: string;
  teachers: { id: string; full_name: string; subject_name: string }[];
}

export const parentService = {
  async getMyChildren(parentId: string): Promise<ChildProfileBundle[]> {
    const { data: links, error } = await supabase
      .from('parent_students')
      .select(
        'relationship, students!inner(*, classes(id, name, school_year), academic_levels(id, name, level_number))'
      )
      .eq('parent_id', parentId)
      .eq('students.is_archived', false);

    if (error) throw new Error(error.message);
    const rows = (links ?? []) as unknown as { relationship: string; students: Student }[];

    const classIds = Array.from(
      new Set(rows.map((r) => r.students.class_id).filter((id): id is string => Boolean(id)))
    );

    const assignmentsByClass: Record<string, { id: string; full_name: string; subject_name: string }[]> = {};
    if (classIds.length > 0) {
      const { data: ta } = await supabase
        .from('teacher_assignments')
        .select('class_id, subjects(name), teachers(id, profiles(id, full_name))')
        .in('class_id', classIds);

      for (const item of (ta ?? []) as unknown as {
        class_id: string;
        subjects: { name: string } | null;
        teachers: { id: string; profiles: { id: string; full_name: string } | null } | null;
      }[]) {
        if (!assignmentsByClass[item.class_id]) assignmentsByClass[item.class_id] = [];
        assignmentsByClass[item.class_id].push({
          id: item.teachers?.profiles?.id ?? item.teachers?.id ?? '',
          full_name: item.teachers?.profiles?.full_name ?? 'Enseignant',
          subject_name: item.subjects?.name ?? 'Matière',
        });
      }
    }

    const bundle = rows.map((r) => ({
      student: r.students,
      relationship: r.relationship,
      teachers: r.students.class_id ? assignmentsByClass[r.students.class_id] ?? [] : [],
    }));
    return setCached(CACHE_KEYS.parentChildren(parentId), bundle);
  },

  async getChildTimetable(classId: string): Promise<TimetableEntry[]> {
    const { data, error } = await supabase
      .from('timetable_entries')
      .select('*, subjects(id, name), teachers(id, profiles(id, full_name)), classes(id, name)')
      .eq('class_id', classId)
      .order('day_of_week', { ascending: true })
      .order('start_time', { ascending: true });
    if (error) throw new Error(error.message);
    return setCached(CACHE_KEYS.childTimetable(classId), (data as TimetableEntry[]) ?? []);
  },

  async getChildTeacherRequests(studentId: string): Promise<TeacherRequest[]> {
    const { data, error } = await supabase
      .from('teacher_requests')
      .select('*, teachers(id, profiles(id, full_name)), classes(id, name)')
      .eq('student_id', studentId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return setCached(CACHE_KEYS.childRequests(studentId), (data as TeacherRequest[]) ?? []);
  },

  async respondToTeacherRequest(
    requestId: string,
    status: 'vu' | 'resolu',
    parentResponse?: string
  ) {
    const { error } = await supabase
      .from('teacher_requests')
      .update({
        status,
        parent_response: parentResponse?.trim() || null,
        responded_at: new Date().toISOString(),
      })
      .eq('id', requestId);
    if (error) throw new Error(error.message);
  },

  async updateChildMassarCode(studentId: string, massarCode: string) {
    const { error } = await supabase.rpc('update_child_massar_code', {
      p_student_id: studentId,
      p_massar_code: massarCode,
    });
    if (error) throw new Error(error.message);
  },

  async getChildHomework(classId: string, studentId: string): Promise<{
    homework: Homework[];
    submissionsByHomework: Record<string, HomeworkSubmission>;
  }> {
    const [hwRes, subRes] = await Promise.all([
      supabase
        .from('homework')
        .select('*, subjects(id, name), teachers(id, profiles(full_name)), classes(id, name)')
        .eq('class_id', classId)
        .eq('status', 'publie')
        .order('deadline', { ascending: true }),
      supabase.from('homework_submissions').select('*').eq('student_id', studentId),
    ]);

    if (hwRes.error) throw new Error(hwRes.error.message);
    if (subRes.error) throw new Error(subRes.error.message);

    const map: Record<string, HomeworkSubmission> = {};
    for (const sub of (subRes.data as HomeworkSubmission[]) ?? []) {
      map[sub.homework_id] = sub;
    }

    return setCached(CACHE_KEYS.childHomework(classId, studentId), {
      homework: (hwRes.data as Homework[]) ?? [],
      submissionsByHomework: map,
    });
  },

  async updateHomeworkProgress(input: {
    homework_id: string;
    student_id: string;
    parent_id: string;
    status: Extract<SubmissionStatus, 'a_faire' | 'en_cours' | 'remis'>;
    submission_text?: string;
    attachment_url?: string | null;
  }) {
    const { error } = await supabase.from('homework_submissions').upsert(
      {
        homework_id: input.homework_id,
        student_id: input.student_id,
        submitted_by_user_id: input.parent_id,
        status: input.status,
        submission_text: input.submission_text ?? null,
        attachment_url: input.attachment_url ?? null,
        submitted_at: input.status === 'remis' ? new Date().toISOString() : null,
      },
      { onConflict: 'homework_id,student_id' }
    );
    if (error) throw new Error(error.message);
    invalidateCacheKey(CACHE_KEYS.parentChildren(input.parent_id));
  },

  async getChildLessons(classId: string): Promise<Lesson[]> {
    const { data, error } = await supabase
      .from('lessons')
      .select('*, subjects(id, name), teachers(id, profiles(full_name)), learning_materials(*)')
      .eq('class_id', classId)
      .eq('is_published', true)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return setCached(CACHE_KEYS.childLessons(classId), (data as Lesson[]) ?? []);
  },

  async getChildGrades(studentId: string): Promise<GradeRecord[]> {
    const { data, error } = await supabase
      .from('grades')
      .select('*, evaluations(id, title, evaluation_date, max_score), subjects(id, name), teachers(id, profiles(full_name))')
      .eq('student_id', studentId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return setCached(CACHE_KEYS.childGrades(studentId), (data as GradeRecord[]) ?? []);
  },

  async getChildAttendance(studentId: string): Promise<AttendanceRecord[]> {
    const { data, error } = await supabase
      .from('attendance')
      .select('*')
      .eq('student_id', studentId)
      .order('attendance_date', { ascending: false });
    if (error) throw new Error(error.message);
    return setCached(CACHE_KEYS.childAttendance(studentId), (data as AttendanceRecord[]) ?? []);
  },
};
