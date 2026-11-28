import { supabase } from '../lib/supabase';
import {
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

export const teacherService = {
  async getMyTeacherRecord(profileId: string): Promise<Teacher> {
    const { data, error } = await supabase
      .from('teachers')
      .select('*, profiles(id, username, full_name, phone)')
      .eq('profile_id', profileId)
      .single();
    if (error || !data) throw new Error('Fiche enseignant introuvable.');
    return data as Teacher;
  },

  async getMyAssignments(teacherId: string): Promise<TeacherAssignment[]> {
    const { data, error } = await supabase
      .from('teacher_assignments')
      .select('*, classes(id, name, school_year, academic_level_id, academic_levels(name)), subjects(id, name, code)')
      .eq('teacher_id', teacherId);
    if (error) throw new Error(error.message);
    return (data as TeacherAssignment[]) ?? [];
  },

  async getStudentsInClass(classId: string): Promise<Student[]> {
    const { data, error } = await supabase
      .from('students')
      .select('*, classes(name), academic_levels(name)')
      .eq('class_id', classId)
      .eq('is_archived', false)
      .order('full_name');
    if (error) throw new Error(error.message);
    return (data as Student[]) ?? [];
  },

  // --- Homework ---
  async getMyHomework(teacherId: string): Promise<Homework[]> {
    const { data, error } = await supabase
      .from('homework')
      .select('*, classes(id, name), subjects(id, name)')
      .eq('teacher_id', teacherId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as Homework[]) ?? [];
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
      return data as Homework;
    }

    const { data, error } = await supabase.from('homework').insert(payload).select().single();
    if (error) throw new Error(error.message);
    return data as Homework;
  },

  async archiveHomework(homeworkId: string) {
    const { error } = await supabase
      .from('homework')
      .update({ status: 'archive' })
      .eq('id', homeworkId);
    if (error) throw new Error(error.message);
  },

  async deleteHomework(homeworkId: string) {
    const { error } = await supabase.from('homework').delete().eq('id', homeworkId);
    if (error) throw new Error(error.message);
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
      .select('*, classes(id, name), subjects(id, name), learning_materials(*)')
      .eq('teacher_id', teacherId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as Lesson[]) ?? [];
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
      .select('*, classes(id, name), subjects(id, name)')
      .eq('teacher_id', teacherId)
      .order('evaluation_date', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as Evaluation[]) ?? [];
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
      .select('*, students(id, full_name, student_number), classes(id, name)')
      .eq('teacher_id', teacherId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as TeacherRequest[]) ?? [];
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
