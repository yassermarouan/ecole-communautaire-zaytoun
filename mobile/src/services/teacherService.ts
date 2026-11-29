import { supabase } from '../lib/supabase';
import {
  CACHE_KEYS,
  dedupFetch,
  getCached,
  invalidateCachePrefix,
  setCached,
} from '../lib/cache';
import { PaginatedResult } from '../lib/usePaginatedList';
import { sharedService } from './sharedService';
import {
  Announcement,
  AttendanceRecord,
  AttendanceStatus,
  DifficultyLevel,
  Evaluation,
  GradeRecord,
  Homework,
  HomeworkStatus,
  HomeworkSubmission,
  Lesson,
  LessonCategory,
  Student,
  Teacher,
  TeacherAssignment,
  TeacherRequest,
  TeacherRequestType,
  TimetableEntry,
} from '../types/database';

export type TeacherLessonListItem = Lesson & {
  materialsCount?: number;
};

export interface TeacherDashboardSummary {
  publishedHomeworkCount: number;
  recentHomework: Homework[];
  announcements: Announcement[];
}

const TEACHER_HOMEWORK_LIST_COLUMNS =
  'id, title, description, attachment_path, attachment_name, subject_id, teacher_id, class_id, deadline, status, created_at, classes(id, name), subjects(id, name)';
const TEACHER_HOMEWORK_DETAIL_COLUMNS =
  'id, title, description, instructions, hints, difficulty_level, attachment_path, attachment_name, submission_enabled, subject_id, teacher_id, class_id, published_at, deadline, status, created_at, classes(id, name), subjects(id, name)';
const TEACHER_LESSON_LIST_COLUMNS =
  'id, title, description, category, subject_id, teacher_id, class_id, is_published, created_at, classes(id, name), subjects(id, name), learning_materials(count)';
const TEACHER_LESSON_DETAIL_COLUMNS =
  'id, title, description, content, category, exercises, subject_id, teacher_id, class_id, is_published, created_at, classes(id, name), subjects(id, name), learning_materials(id, lesson_id, file_path, file_name, file_type, created_at)';

export const teacherService = {
  async getMyTeacherRecord(profileId: string): Promise<Teacher> {
    const cached = getCached<Teacher>(CACHE_KEYS.teacherRecord(profileId));
    if (cached) return cached;
    return dedupFetch(CACHE_KEYS.teacherRecord(profileId), async () => {
      const { data, error } = await supabase
        .from('teachers')
        .select('id, profile_id, phone, specialty, created_at, profiles(id, username, full_name, phone)')
        .eq('profile_id', profileId)
        .single();
      if (error || !data) throw new Error('Fiche enseignant introuvable.');
      return setCached(CACHE_KEYS.teacherRecord(profileId), data as unknown as Teacher);
    });
  },

  async getMyAssignments(teacherId: string): Promise<TeacherAssignment[]> {
    const cached = getCached<TeacherAssignment[]>(CACHE_KEYS.teacherAssignments(teacherId));
    if (cached) return cached;
    return dedupFetch(CACHE_KEYS.teacherAssignments(teacherId), async () => {
      const { data, error } = await supabase
        .from('teacher_assignments')
        .select('id, teacher_id, subject_id, class_id, classes(id, name, school_year, academic_level_id, academic_levels(name)), subjects(id, name, code)')
        .eq('teacher_id', teacherId);
      if (error) throw new Error(error.message);
      return setCached(
        CACHE_KEYS.teacherAssignments(teacherId),
        (data as unknown as TeacherAssignment[]) ?? []
      );
    });
  },

  async getDashboardSummary(teacherId: string): Promise<TeacherDashboardSummary> {
    const key = CACHE_KEYS.teacherDashboardSummary(teacherId);
    return dedupFetch(key, async () => {
      const [countRes, recentRes, announcements] = await Promise.all([
        supabase
          .from('homework')
          .select('id', { count: 'exact', head: true })
          .eq('teacher_id', teacherId)
          .eq('status', 'publie'),
        supabase
          .from('homework')
          .select('id, title, deadline, status, classes(id, name), subjects(id, name)')
          .eq('teacher_id', teacherId)
          .order('created_at', { ascending: false })
          .limit(3),
        sharedService.getAnnouncements(3),
      ]);
      if (countRes.error) throw new Error(countRes.error.message);
      if (recentRes.error) throw new Error(recentRes.error.message);
      return setCached(key, {
        publishedHomeworkCount: countRes.count ?? 0,
        recentHomework: (recentRes.data as unknown as Homework[]) ?? [],
        announcements,
      });
    });
  },

  async getStudentsInClass(classId: string): Promise<Student[]> {
    const { data, error } = await supabase
      .from('students')
      .select('id, student_number, massar_code, full_name, date_of_birth, gender, class_id, academic_level_id, is_archived, created_at, classes(name), academic_levels(name)')
      .eq('class_id', classId)
      .eq('is_archived', false)
      .order('full_name');
    if (error) throw new Error(error.message);
    return (data as unknown as Student[]) ?? [];
  },

  // --- Homework ---
  async getMyHomework(teacherId: string): Promise<Homework[]> {
    const { data, error } = await supabase
      .from('homework')
      .select(TEACHER_HOMEWORK_LIST_COLUMNS)
      .eq('teacher_id', teacherId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as unknown as Homework[]) ?? [];
  },

  async getMyHomeworkPage(
    teacherId: string,
    { offset = 0, limit = 15 }: { offset?: number; limit?: number } = {}
  ): Promise<PaginatedResult<Homework>> {
    const { data, error } = await supabase
      .from('homework')
      .select(TEACHER_HOMEWORK_LIST_COLUMNS)
      .eq('teacher_id', teacherId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit);
    if (error) throw new Error(error.message);
    const rows = (data as unknown as Homework[]) ?? [];
    const hasMore = rows.length > limit;
    return { items: hasMore ? rows.slice(0, limit) : rows, hasMore };
  },

  async getHomeworkDetail(homeworkId: string): Promise<Homework> {
    const { data, error } = await supabase
      .from('homework')
      .select(TEACHER_HOMEWORK_DETAIL_COLUMNS)
      .eq('id', homeworkId)
      .single();
    if (error) throw new Error(error.message);
    return data as unknown as Homework;
  },

  async saveHomework(input: {
    id?: string;
    title: string;
    description: string;
    instructions?: string;
    hints?: string;
    difficulty_level?: DifficultyLevel | null;
    attachment_path?: string | null;
    attachment_name?: string | null;
    submission_enabled?: boolean;
    subject_id: string;
    teacher_id: string;
    class_id: string;
    deadline: string;
    status: HomeworkStatus;
  }): Promise<Homework> {
    const payload = {
      title: input.title,
      description: input.description,
      instructions: input.instructions ?? null,
      hints: input.hints ?? null,
      difficulty_level: input.difficulty_level ?? null,
      attachment_path: input.attachment_path ?? null,
      attachment_name: input.attachment_name ?? null,
      submission_enabled: input.submission_enabled ?? true,
      subject_id: input.subject_id,
      teacher_id: input.teacher_id,
      class_id: input.class_id,
      deadline: input.deadline,
      status: input.status,
      published_at: input.status === 'publie' ? new Date().toISOString() : null,
    };

    if (input.id) {
      const { data, error } = await supabase
        .from('homework')
        .update(payload)
        .eq('id', input.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      invalidateCachePrefix('teacher:dashboard:');
      return data as Homework;
    }

    const { data, error } = await supabase.from('homework').insert(payload).select().single();
    if (error) throw new Error(error.message);
    invalidateCachePrefix('teacher:dashboard:');
    return data as Homework;
  },

  async archiveHomework(homeworkId: string) {
    const { error } = await supabase
      .from('homework')
      .update({ status: 'archive' })
      .eq('id', homeworkId);
    if (error) throw new Error(error.message);
    invalidateCachePrefix('teacher:dashboard:');
  },

  async deleteHomework(homeworkId: string) {
    const { error } = await supabase.from('homework').delete().eq('id', homeworkId);
    if (error) throw new Error(error.message);
    invalidateCachePrefix('teacher:dashboard:');
  },

  async getHomeworkSubmissions(homeworkId: string): Promise<HomeworkSubmission[]> {
    const { data, error } = await supabase
      .from('homework_submissions')
      .select('*, students(id, full_name, student_number)')
      .eq('homework_id', homeworkId)
      .order('submitted_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as HomeworkSubmission[]) ?? [];
  },

  async gradeSubmission(input: {
    homework_id: string;
    student_id: string;
    teacher_feedback: string;
    grade: number | null;
  }) {
    const { error } = await supabase.from('homework_submissions').upsert(
      {
        homework_id: input.homework_id,
        student_id: input.student_id,
        teacher_feedback: input.teacher_feedback,
        grade: input.grade,
        status: 'corrige',
        corrected_at: new Date().toISOString(),
      },
      { onConflict: 'homework_id,student_id' }
    );
    if (error) throw new Error(error.message);
  },

  // --- Lessons & Learning Materials ---
  async getMyLessons(teacherId: string): Promise<Lesson[]> {
    const { data, error } = await supabase
      .from('lessons')
      .select(TEACHER_LESSON_DETAIL_COLUMNS)
      .eq('teacher_id', teacherId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as unknown as Lesson[]) ?? [];
  },

  async getMyLessonsPage(
    teacherId: string,
    { offset = 0, limit = 15 }: { offset?: number; limit?: number } = {}
  ): Promise<PaginatedResult<TeacherLessonListItem>> {
    const { data, error } = await supabase
      .from('lessons')
      .select(TEACHER_LESSON_LIST_COLUMNS)
      .eq('teacher_id', teacherId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit);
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
      .select(TEACHER_LESSON_DETAIL_COLUMNS)
      .eq('id', lessonId)
      .single();
    if (error) throw new Error(error.message);
    return data as unknown as Lesson;
  },

  async saveLesson(input: {
    id?: string;
    title: string;
    description?: string;
    content?: string;
    category: LessonCategory;
    exercises?: string;
    subject_id: string;
    teacher_id: string;
    class_id: string;
    is_published: boolean;
  }): Promise<Lesson> {
    if (input.id) {
      const { id, ...rest } = input;
      const { data, error } = await supabase.from('lessons').update(rest).eq('id', id).select().single();
      if (error) throw new Error(error.message);
      return data as Lesson;
    }
    const { data, error } = await supabase.from('lessons').insert(input).select().single();
    if (error) throw new Error(error.message);
    return data as Lesson;
  },

  async addLearningMaterial(input: {
    lesson_id: string;
    file_path: string;
    file_name: string;
    file_type: string;
  }) {
    const { error } = await supabase.from('learning_materials').insert(input);
    if (error) throw new Error(error.message);
  },

  // --- Attendance ---
  async getClassAttendanceByDate(classId: string, date: string): Promise<AttendanceRecord[]> {
    const { data, error } = await supabase
      .from('attendance')
      .select('*, students(id, full_name, student_number)')
      .eq('class_id', classId)
      .eq('attendance_date', date);
    if (error) throw new Error(error.message);
    return (data as AttendanceRecord[]) ?? [];
  },

  async getClassAttendanceHistory(classId: string): Promise<AttendanceRecord[]> {
    const { data, error } = await supabase
      .from('attendance')
      .select('*, students(id, full_name)')
      .eq('class_id', classId)
      .order('attendance_date', { ascending: false })
      .limit(90);
    if (error) throw new Error(error.message);
    return (data as AttendanceRecord[]) ?? [];
  },

  async saveAttendanceBatch(
    records: {
      student_id: string;
      class_id: string;
      teacher_id: string;
      attendance_date: string;
      status: AttendanceStatus;
      comment?: string | null;
    }[]
  ) {
    const { error } = await supabase
      .from('attendance')
      .upsert(records, { onConflict: 'student_id,attendance_date' });
    if (error) throw new Error(error.message);
  },

  // --- Evaluations & Grades ---
  async getMyEvaluations(teacherId: string): Promise<Evaluation[]> {
    const { data, error } = await supabase
      .from('evaluations')
      .select('id, title, subject_id, class_id, teacher_id, evaluation_date, max_score, classes(id, name), subjects(id, name)')
      .eq('teacher_id', teacherId)
      .order('evaluation_date', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as unknown as Evaluation[]) ?? [];
  },

  async getMyEvaluationsPage(
    teacherId: string,
    { offset = 0, limit = 20 }: { offset?: number; limit?: number } = {}
  ): Promise<PaginatedResult<Evaluation>> {
    const { data, error } = await supabase
      .from('evaluations')
      .select('id, title, subject_id, class_id, teacher_id, evaluation_date, max_score, classes(id, name), subjects(id, name)')
      .eq('teacher_id', teacherId)
      .order('evaluation_date', { ascending: false })
      .range(offset, offset + limit);
    if (error) throw new Error(error.message);
    const rows = (data as unknown as Evaluation[]) ?? [];
    const hasMore = rows.length > limit;
    return { items: hasMore ? rows.slice(0, limit) : rows, hasMore };
  },

  async createEvaluation(input: {
    title: string;
    subject_id: string;
    class_id: string;
    teacher_id: string;
    evaluation_date: string;
    max_score: number;
  }): Promise<Evaluation> {
    const { data, error } = await supabase.from('evaluations').insert(input).select().single();
    if (error) throw new Error(error.message);
    return data as Evaluation;
  },

  async getEvaluationGrades(evaluationId: string): Promise<GradeRecord[]> {
    const { data, error } = await supabase
      .from('grades')
      .select('*, students(id, full_name, student_number)')
      .eq('evaluation_id', evaluationId);
    if (error) throw new Error(error.message);
    return (data as GradeRecord[]) ?? [];
  },

  async saveGradesBatch(
    grades: {
      student_id: string;
      evaluation_id: string;
      subject_id: string;
      teacher_id: string;
      grade: number;
      comment?: string | null;
    }[]
  ) {
    const { error } = await supabase
      .from('grades')
      .upsert(grades, { onConflict: 'student_id,evaluation_id' });
    if (error) throw new Error(error.message);
  },

  // --- Timetable & Teacher Requests to Parents ---
  async getMyTimetable(teacherId: string): Promise<TimetableEntry[]> {
    const { data, error } = await supabase
      .from('timetable_entries')
      .select('*, classes(id, name), subjects(id, name)')
      .eq('teacher_id', teacherId)
      .order('day_of_week', { ascending: true })
      .order('start_time', { ascending: true });
    if (error) throw new Error(error.message);
    return (data as TimetableEntry[]) ?? [];
  },

  async getMyRequests(teacherId: string): Promise<TeacherRequest[]> {
    const { data, error } = await supabase
      .from('teacher_requests')
      .select('id, student_id, class_id, teacher_id, title, description, request_type, status, parent_response, responded_at, created_at, students(id, full_name, student_number), classes(id, name)')
      .eq('teacher_id', teacherId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as unknown as TeacherRequest[]) ?? [];
  },

  async getMyRequestsPage(
    teacherId: string,
    { offset = 0, limit = 20 }: { offset?: number; limit?: number } = {}
  ): Promise<PaginatedResult<TeacherRequest>> {
    const { data, error } = await supabase
      .from('teacher_requests')
      .select('id, student_id, class_id, teacher_id, title, description, request_type, status, parent_response, responded_at, created_at, students(id, full_name, student_number), classes(id, name)')
      .eq('teacher_id', teacherId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit);
    if (error) throw new Error(error.message);
    const rows = (data as unknown as TeacherRequest[]) ?? [];
    const hasMore = rows.length > limit;
    return { items: hasMore ? rows.slice(0, limit) : rows, hasMore };
  },

  async createTeacherRequest(input: {
    student_id: string;
    class_id: string;
    teacher_id: string;
    title: string;
    description: string;
    request_type: TeacherRequestType;
  }) {
    const { error } = await supabase.from('teacher_requests').insert(input);
    if (error) throw new Error(error.message);
  },
};
