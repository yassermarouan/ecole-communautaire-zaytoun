import { supabase } from '../lib/supabase';
import {
  CACHE_KEYS,
  dedupFetch,
  getCached,
  invalidateCacheKey,
  invalidateCachePrefix,
  setCached,
} from '../lib/cache';
import { PaginatedResult } from '../lib/usePaginatedList';
import { sharedService } from './sharedService';
import {
  Announcement,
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

export interface ParentDashboardSummary {
  homework: Homework[];
  submissionsByHomework: Record<string, HomeworkSubmission>;
  grades: GradeRecord[];
  attendanceCounts: { present: number; absent: number; en_retard: number };
  pendingRequestsCount: number;
  news: Announcement[];
}

export interface ChildProgressSummary {
  avg20: string | null;
  subjectAverages: { name: string; avg: string; count: number }[];
  attendanceCounts: { present: number; absent: number; en_retard: number };
}

export type LessonListItem = Lesson & {
  materialsCount?: number;
};

const HOMEWORK_LIST_COLUMNS =
  'id, title, description, difficulty_level, subject_id, teacher_id, class_id, deadline, status, created_at, subjects(id, name), teachers(id, profiles(full_name)), classes(id, name)';
const HOMEWORK_DETAIL_COLUMNS =
  'id, title, description, instructions, hints, difficulty_level, attachment_path, attachment_name, submission_enabled, subject_id, teacher_id, class_id, published_at, deadline, status, created_at, subjects(id, name), teachers(id, profiles(full_name)), classes(id, name)';
const LESSON_LIST_COLUMNS =
  'id, title, description, category, subject_id, teacher_id, class_id, is_published, created_at, subjects(id, name), learning_materials(count)';
const LESSON_DETAIL_COLUMNS =
  'id, title, description, content, category, exercises, subject_id, teacher_id, class_id, is_published, created_at, subjects(id, name), teachers(id, profiles(full_name)), learning_materials(id, lesson_id, file_path, file_name, file_type, created_at)';

export const parentService = {
  async getMyChildren(parentId: string): Promise<ChildProfileBundle[]> {
    return dedupFetch(CACHE_KEYS.parentChildren(parentId), async () => {
      const { data: links, error } = await supabase
        .from('parent_students')
        .select(
          'relationship, students!inner(id, student_number, massar_code, internal_code, full_name, date_of_birth, gender, class_id, academic_level_id, original_level_name, original_class_code, original_class_number, is_archived, created_at, classes(id, name, school_year), academic_levels(id, name, level_number))'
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
    });
  },

  async getDashboardSummary(
    studentId: string,
    classId?: string | null
  ): Promise<ParentDashboardSummary> {
    const key = CACHE_KEYS.parentDashboardSummary(classId ?? 'none', studentId);
    return dedupFetch(key, async () => {
      const [hwRes, grRes, attRes, reqCountRes, news] = await Promise.all([
        classId
          ? supabase
              .from('homework')
              .select('id, title, deadline, status, subject_id, subjects(id, name)')
              .eq('class_id', classId)
              .eq('status', 'publie')
              .order('deadline', { ascending: true })
              .limit(3)
          : Promise.resolve({ data: [], error: null }),
        supabase
          .from('grades')
          .select('id, grade, created_at, evaluations(id, title, evaluation_date, max_score), subjects(id, name)')
          .eq('student_id', studentId)
          .order('created_at', { ascending: false })
          .limit(3),
        supabase.from('attendance').select('status').eq('student_id', studentId),
        supabase
          .from('teacher_requests')
          .select('id', { count: 'exact', head: true })
          .eq('student_id', studentId)
          .eq('status', 'en_attente'),
        sharedService.getPublishedNews(3),
      ]);

      if (hwRes.error) throw new Error(hwRes.error.message);
      if (grRes.error) throw new Error(grRes.error.message);
      if (attRes.error) throw new Error(attRes.error.message);
      if (reqCountRes.error) throw new Error(reqCountRes.error.message);

      const hwList = (hwRes.data as unknown as Homework[]) ?? [];
      const hwIds = hwList.map((h) => h.id);
      const submissionsByHomework: Record<string, HomeworkSubmission> = {};
      if (hwIds.length > 0) {
        const { data: subData, error: subErr } = await supabase
          .from('homework_submissions')
          .select('id, homework_id, student_id, status')
          .eq('student_id', studentId)
          .in('homework_id', hwIds);
        if (subErr) throw new Error(subErr.message);
        for (const sub of (subData as HomeworkSubmission[]) ?? []) {
          submissionsByHomework[sub.homework_id] = sub;
        }
      }

      const attendanceCounts = { present: 0, absent: 0, en_retard: 0 };
      for (const a of (attRes.data as { status: AttendanceRecord['status'] }[]) ?? []) {
        attendanceCounts[a.status] = (attendanceCounts[a.status] ?? 0) + 1;
      }

      return setCached(key, {
        homework: hwList,
        submissionsByHomework,
        grades: (grRes.data as unknown as GradeRecord[]) ?? [],
        attendanceCounts,
        pendingRequestsCount: reqCountRes.count ?? 0,
        news,
      });
    });
  },

  async getChildTimetable(classId: string): Promise<TimetableEntry[]> {
    const cached = getCached<TimetableEntry[]>(CACHE_KEYS.childTimetable(classId));
    if (cached) return cached;
    return dedupFetch(CACHE_KEYS.childTimetable(classId), async () => {
      const { data, error } = await supabase
        .from('timetable_entries')
        .select('id, class_id, subject_id, teacher_id, day_of_week, start_time, end_time, room, created_at, subjects(id, name), teachers(id, profiles(id, full_name)), classes(id, name)')
        .eq('class_id', classId)
        .order('day_of_week', { ascending: true })
        .order('start_time', { ascending: true });
      if (error) throw new Error(error.message);
      return setCached(CACHE_KEYS.childTimetable(classId), (data as unknown as TimetableEntry[]) ?? []);
    });
  },

  async getChildTeacherRequests(studentId: string): Promise<TeacherRequest[]> {
    const { data, error } = await supabase
      .from('teacher_requests')
      .select('id, student_id, class_id, teacher_id, title, description, request_type, status, parent_response, responded_at, created_at, teachers(id, profiles(id, full_name)), classes(id, name)')
      .eq('student_id', studentId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return setCached(CACHE_KEYS.childRequests(studentId), (data as unknown as TeacherRequest[]) ?? []);
  },

  async getChildTeacherRequestsPage(
    studentId: string,
    { offset = 0, limit = 20 }: { offset?: number; limit?: number } = {}
  ): Promise<PaginatedResult<TeacherRequest>> {
    const { data, error } = await supabase
      .from('teacher_requests')
      .select('id, student_id, class_id, teacher_id, title, description, request_type, status, parent_response, responded_at, created_at, teachers(id, profiles(id, full_name)), classes(id, name)')
      .eq('student_id', studentId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit);
    if (error) throw new Error(error.message);
    const rows = (data as unknown as TeacherRequest[]) ?? [];
    const hasMore = rows.length > limit;
    return { items: hasMore ? rows.slice(0, limit) : rows, hasMore };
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
    invalidateCachePrefix('parent:dashboard:');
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
        .select(HOMEWORK_DETAIL_COLUMNS)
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
      homework: (hwRes.data as unknown as Homework[]) ?? [],
      submissionsByHomework: map,
    });
  },

  async getChildHomeworkPage(
    classId: string,
    studentId: string,
    { offset = 0, limit = 15 }: { offset?: number; limit?: number } = {}
  ): Promise<{
    items: Homework[];
    hasMore: boolean;
    submissionsByHomework: Record<string, HomeworkSubmission>;
  }> {
    const { data, error } = await supabase
      .from('homework')
      .select(HOMEWORK_LIST_COLUMNS)
      .eq('class_id', classId)
      .eq('status', 'publie')
      .order('deadline', { ascending: true })
      .range(offset, offset + limit);

    if (error) throw new Error(error.message);
    const rows = (data as unknown as Homework[]) ?? [];
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const hwIds = items.map((h) => h.id);

    const submissionsByHomework: Record<string, HomeworkSubmission> = {};
    if (hwIds.length > 0) {
      const { data: subData, error: subErr } = await supabase
        .from('homework_submissions')
        .select('id, homework_id, student_id, submitted_by_user_id, submission_text, attachment_url, status, teacher_feedback, grade, submitted_at, corrected_at')
        .eq('student_id', studentId)
        .in('homework_id', hwIds);
      if (subErr) throw new Error(subErr.message);
      for (const sub of (subData as HomeworkSubmission[]) ?? []) {
        submissionsByHomework[sub.homework_id] = sub;
      }
    }

    return { items, hasMore, submissionsByHomework };
  },

  async getHomeworkDetailForParent(homeworkId: string, studentId: string): Promise<{
    homework: Homework;
    submission: HomeworkSubmission | null;
  }> {
    const [hwRes, subRes] = await Promise.all([
      supabase.from('homework').select(HOMEWORK_DETAIL_COLUMNS).eq('id', homeworkId).single(),
      supabase
        .from('homework_submissions')
        .select('id, homework_id, student_id, submitted_by_user_id, submission_text, attachment_url, status, teacher_feedback, grade, submitted_at, corrected_at')
        .eq('homework_id', homeworkId)
        .eq('student_id', studentId)
        .maybeSingle(),
    ]);
    if (hwRes.error) throw new Error(hwRes.error.message);
    if (subRes.error) throw new Error(subRes.error.message);
    return {
      homework: hwRes.data as unknown as Homework,
      submission: (subRes.data as HomeworkSubmission | null) ?? null,
    };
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
    invalidateCachePrefix('parent:dashboard:');
  },

  async getChildLessons(classId: string): Promise<Lesson[]> {
    const { data, error } = await supabase
      .from('lessons')
      .select(LESSON_DETAIL_COLUMNS)
      .eq('class_id', classId)
      .eq('is_published', true)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return setCached(CACHE_KEYS.childLessons(classId), (data as unknown as Lesson[]) ?? []);
  },

  async getChildLessonsPage(
    classId: string,
    { offset = 0, limit = 15, subjectId }: { offset?: number; limit?: number; subjectId?: string } = {}
  ): Promise<PaginatedResult<LessonListItem>> {
    let query = supabase
      .from('lessons')
      .select(LESSON_LIST_COLUMNS)
      .eq('class_id', classId)
      .eq('is_published', true)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit);
    if (subjectId && subjectId !== 'all') {
      query = query.eq('subject_id', subjectId);
    }
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as unknown as (Lesson & { learning_materials?: { count: number }[] })[];
    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: sliced.map((l) => ({
        ...l,
        learning_materials: undefined,
        materialsCount: l.learning_materials?.[0]?.count ?? 0,
      })),
      hasMore,
    };
  },

  async getLessonDetail(lessonId: string): Promise<Lesson> {
    const { data, error } = await supabase
      .from('lessons')
      .select(LESSON_DETAIL_COLUMNS)
      .eq('id', lessonId)
      .single();
    if (error) throw new Error(error.message);
    return data as unknown as Lesson;
  },

  async getChildProgressSummary(studentId: string): Promise<ChildProgressSummary> {
    const cached = getCached<ChildProgressSummary>(CACHE_KEYS.parentProgressSummary(studentId));
    if (cached) return cached;
    return dedupFetch(CACHE_KEYS.parentProgressSummary(studentId), async () => {
      const [grRes, attRes] = await Promise.all([
        supabase.from('grades').select('grade, evaluations(max_score), subjects(name)').eq('student_id', studentId),
        supabase.from('attendance').select('status').eq('student_id', studentId),
      ]);
      if (grRes.error) throw new Error(grRes.error.message);
      if (attRes.error) throw new Error(attRes.error.message);

      const grRows = (grRes.data ?? []) as unknown as {
        grade: number;
        evaluations: { max_score: number } | null;
        subjects: { name: string } | null;
      }[];

      const avg20 =
        grRows.length > 0
          ? (
              grRows.reduce((acc, g) => acc + (g.grade / (g.evaluations?.max_score || 20)) * 20, 0) /
              grRows.length
            ).toFixed(2)
          : null;

      const bySubject = grRows.reduce<Record<string, { total: number; count: number }>>((acc, g) => {
        const name = g.subjects?.name ?? 'Matière';
        const normalized = (g.grade / (g.evaluations?.max_score || 20)) * 20;
        if (!acc[name]) acc[name] = { total: 0, count: 0 };
        acc[name].total += normalized;
        acc[name].count += 1;
        return acc;
      }, {});

      const attendanceCounts = { present: 0, absent: 0, en_retard: 0 };
      for (const a of (attRes.data as { status: AttendanceRecord['status'] }[]) ?? []) {
        attendanceCounts[a.status] = (attendanceCounts[a.status] ?? 0) + 1;
      }

      return setCached(CACHE_KEYS.parentProgressSummary(studentId), {
        avg20,
        subjectAverages: Object.entries(bySubject).map(([name, stat]) => ({
          name,
          avg: (stat.total / stat.count).toFixed(2),
          count: stat.count,
        })),
        attendanceCounts,
      });
    });
  },

  async getChildGradesPage(
    studentId: string,
    { offset = 0, limit = 20 }: { offset?: number; limit?: number } = {}
  ): Promise<PaginatedResult<GradeRecord>> {
    const { data, error } = await supabase
      .from('grades')
      .select('id, student_id, evaluation_id, subject_id, teacher_id, grade, comment, created_at, evaluations(id, title, evaluation_date, max_score), subjects(id, name), teachers(id, profiles(full_name))')
      .eq('student_id', studentId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit);
    if (error) throw new Error(error.message);
    const rows = (data as unknown as GradeRecord[]) ?? [];
    const hasMore = rows.length > limit;
    return { items: hasMore ? rows.slice(0, limit) : rows, hasMore };
  },

  async getChildAttendancePage(
    studentId: string,
    { offset = 0, limit = 30 }: { offset?: number; limit?: number } = {}
  ): Promise<PaginatedResult<AttendanceRecord>> {
    const { data, error } = await supabase
      .from('attendance')
      .select('id, student_id, class_id, teacher_id, attendance_date, status, comment, created_at')
      .eq('student_id', studentId)
      .order('attendance_date', { ascending: false })
      .range(offset, offset + limit);
    if (error) throw new Error(error.message);
    const rows = (data as unknown as AttendanceRecord[]) ?? [];
    const hasMore = rows.length > limit;
    return { items: hasMore ? rows.slice(0, limit) : rows, hasMore };
  },

  async getChildGrades(studentId: string): Promise<GradeRecord[]> {
    const { items } = await this.getChildGradesPage(studentId, { offset: 0, limit: 20 });
    return setCached(CACHE_KEYS.childGrades(studentId), items);
  },

  async getChildAttendance(studentId: string): Promise<AttendanceRecord[]> {
    const { items } = await this.getChildAttendancePage(studentId, { offset: 0, limit: 30 });
    return setCached(CACHE_KEYS.childAttendance(studentId), items);
  },
};
