import { getSupabaseConfig, supabase } from '../lib/supabase';
import { CACHE_KEYS, invalidateCacheKey } from '../lib/cache';
import {
  AcademicLevel,
  AdminDashboardStats,
  Announcement,
  AnnouncementStatus,
  AnnouncementTargetType,
  EventType,
  ParentStudentLink,
  PasswordResetRequest,
  Profile,
  SchoolClass,
  SchoolEvent,
  SchoolInfo,
  Student,
  Subject,
  Teacher,
  TeacherAssignment,
  TimetableEntry,
  UserRole,
} from '../types/database';

async function callAdminUsersFunction(body: Record<string, unknown>) {
  const { url, anonKey } = getSupabaseConfig();
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) throw new Error('Session expirée. Veuillez vous reconnecter.');

  const res = await fetch(`${url}/functions/v1/admin-users`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  const payload = await res.json();
  if (!res.ok) {
    throw new Error(payload.error ?? "Erreur lors de l'opération.");
  }
  return payload;
}

export const adminService = {
  async getDashboardStats(): Promise<AdminDashboardStats> {
    const { data, error } = await supabase.rpc('get_admin_dashboard_stats');
    if (error) throw new Error(error.message);
    return data as AdminDashboardStats;
  },

  async getRecentHomework(limit = 5) {
    const { data, error } = await supabase
      .from('homework')
      .select('id, title, deadline, status, classes(name), subjects(name)')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw new Error(error.message);
    return data ?? [];
  },

  async getAcademicLevels(): Promise<AcademicLevel[]> {
    const { data, error } = await supabase
      .from('academic_levels')
      .select('*')
      .order('level_number');
    if (error) throw new Error(error.message);
    return (data as AcademicLevel[]) ?? [];
  },

  // --- Users (Parents, Teachers, Admins) ---
  async getProfiles(role?: UserRole): Promise<Profile[]> {
    let query = supabase.from('profiles').select('*').order('created_at', { ascending: false });
    if (role) query = query.eq('role', role);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data as Profile[]) ?? [];
  },

  async createUser(input: {
    username: string;
    full_name: string;
    role: UserRole;
    password: string;
    phone?: string;
    specialty?: string;
    recovery_email?: string;
  }) {
    return callAdminUsersFunction({ action: 'create_user', ...input });
  },

  async updateUser(input: {
    user_id: string;
    full_name: string;
    username?: string;
    phone?: string;
    specialty?: string;
  }) {
    return callAdminUsersFunction({ action: 'update_user', ...input });
  },

  async resetUserPassword(userId: string, newPassword: string) {
    return callAdminUsersFunction({
      action: 'reset_password',
      user_id: userId,
      new_password: newPassword,
    });
  },

  async toggleUserActive(userId: string, isActive: boolean) {
    return callAdminUsersFunction({
      action: 'toggle_active',
      user_id: userId,
      is_active: isActive,
    });
  },

  async getPasswordResetRequests(): Promise<PasswordResetRequest[]> {
    const { data, error } = await supabase
      .from('password_reset_requests')
      .select('*, profiles:user_id(full_name, role, username)')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as PasswordResetRequest[]) ?? [];
  },

  // --- Students & Parent-Student links (students do not require login accounts) ---
  async getStudents(includeArchived = false): Promise<Student[]> {
    let query = supabase
      .from('students')
      .select('*, classes(id, name, school_year), academic_levels(id, name, level_number)')
      .order('full_name');
    if (!includeArchived) query = query.eq('is_archived', false);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data as Student[]) ?? [];
  },

  async saveStudent(input: {
    id?: string;
    student_number: string;
    massar_code?: string | null;
    full_name: string;
    date_of_birth: string;
    gender: 'M' | 'F';
    academic_level_id: string;
    class_id: string | null;
    is_archived?: boolean;
  }): Promise<Student> {
    if (input.id) {
      const { id, ...rest } = input;
      const { data, error } = await supabase
        .from('students')
        .update(rest)
        .eq('id', id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as Student;
    }
    const { data, error } = await supabase.from('students').insert(input).select().single();
    if (error) throw new Error(error.message);
    return data as Student;
  },

  async archiveStudent(studentId: string, archived: boolean) {
    const { error } = await supabase
      .from('students')
      .update({ is_archived: archived })
      .eq('id', studentId);
    if (error) throw new Error(error.message);
  },

  async getParentStudentLinks(studentId?: string): Promise<ParentStudentLink[]> {
    let query = supabase
      .from('parent_students')
      .select('*, profiles:parent_id(id, username, full_name, phone, is_active), students(id, full_name, student_number, class_id)')
      .order('created_at', { ascending: false });
    if (studentId) query = query.eq('student_id', studentId);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data as ParentStudentLink[]) ?? [];
  },

  async linkParentStudent(
    parentId: string,
    studentId: string,
    relationship: 'Père' | 'Mère' | 'Tuteur légal' | 'Parent'
  ) {
    const { error } = await supabase
      .from('parent_students')
      .upsert({ parent_id: parentId, student_id: studentId, relationship }, { onConflict: 'parent_id,student_id' });
    if (error) throw new Error(error.message);
  },

  async unlinkParentStudent(linkId: string) {
    const { error } = await supabase.from('parent_students').delete().eq('id', linkId);
    if (error) throw new Error(error.message);
  },

  async getStudentGradesAndAttendance(studentId: string) {
    const [gradesRes, attendanceRes] = await Promise.all([
      supabase
        .from('grades')
        .select('*, evaluations(title, evaluation_date, max_score), subjects(name)')
        .eq('student_id', studentId)
        .order('created_at', { ascending: false }),
      supabase
        .from('attendance')
        .select('*')
        .eq('student_id', studentId)
        .order('attendance_date', { ascending: false })
        .limit(30),
    ]);
    if (gradesRes.error) throw new Error(gradesRes.error.message);
    if (attendanceRes.error) throw new Error(attendanceRes.error.message);
    return {
      grades: gradesRes.data ?? [],
      attendance: attendanceRes.data ?? [],
    };
  },

  // --- Classes, Subjects, Teachers, Assignments & Timetable ---
  async getClasses(): Promise<SchoolClass[]> {
    const { data, error } = await supabase
      .from('classes')
      .select('*, academic_levels(id, name, level_number)')
      .order('name');
    if (error) throw new Error(error.message);
    return (data as SchoolClass[]) ?? [];
  },

  async saveClass(input: {
    id?: string;
    name: string;
    academic_level_id: string;
    school_year: string;
    capacity: number;
  }) {
    if (input.id) {
      const { id, ...rest } = input;
      const { error } = await supabase.from('classes').update(rest).eq('id', id);
      if (error) throw new Error(error.message);
      return;
    }
    const { error } = await supabase.from('classes').insert(input);
    if (error) throw new Error(error.message);
  },

  async deleteClass(id: string) {
    const { error } = await supabase.from('classes').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  async getSubjects(): Promise<Subject[]> {
    const { data, error } = await supabase
      .from('subjects')
      .select('*, academic_levels(id, name, level_number)')
      .order('name');
    if (error) throw new Error(error.message);
    return (data as Subject[]) ?? [];
  },

  async createSubject(input: { name: string; academic_level_id: string; code?: string }) {
    const { error } = await supabase.from('subjects').insert(input);
    if (error) throw new Error(error.message);
  },

  async updateSubject(input: { id: string; name: string; academic_level_id: string; code?: string }) {
    const { id, ...rest } = input;
    const { error } = await supabase.from('subjects').update(rest).eq('id', id);
    if (error) throw new Error(error.message);
  },

  async deleteSubject(id: string) {
    const { error } = await supabase.from('subjects').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  async getTeachers(): Promise<Teacher[]> {
    const { data, error } = await supabase
      .from('teachers')
      .select('*, profiles(id, username, full_name, phone, is_active)')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as Teacher[]) ?? [];
  },

  async getTeacherAssignments(): Promise<TeacherAssignment[]> {
    const { data, error } = await supabase
      .from('teacher_assignments')
      .select('*, teachers(id, profiles(full_name)), subjects(id, name), classes(id, name, academic_level_id)');
    if (error) throw new Error(error.message);
    return (data as TeacherAssignment[]) ?? [];
  },

  async createTeacherAssignment(teacherId: string, subjectId: string, classId: string) {
    const { error } = await supabase
      .from('teacher_assignments')
      .insert({ teacher_id: teacherId, subject_id: subjectId, class_id: classId });
    if (error) throw new Error(error.message);
  },

  async deleteTeacherAssignment(id: string) {
    const { error } = await supabase.from('teacher_assignments').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  async getTimetableEntries(): Promise<TimetableEntry[]> {
    const { data, error } = await supabase
      .from('timetable_entries')
      .select('*, classes(id, name), subjects(id, name), teachers(id, profiles(full_name))')
      .order('day_of_week', { ascending: true })
      .order('start_time', { ascending: true });
    if (error) throw new Error(error.message);
    return (data as TimetableEntry[]) ?? [];
  },

  async createTimetableEntry(input: {
    class_id: string;
    subject_id: string;
    teacher_id: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
    room?: string;
  }) {
    const { error } = await supabase.from('timetable_entries').insert(input);
    if (error) throw new Error(error.message);
    invalidateCacheKey(CACHE_KEYS.childTimetable(input.class_id));
  },

  async deleteTimetableEntry(id: string) {
    const { error } = await supabase.from('timetable_entries').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  // --- Announcements, School Events & School Info ---
  async saveAnnouncement(input: {
    id?: string;
    title: string;
    description: string;
    target_type: AnnouncementTargetType;
    target_class_id?: string | null;
    target_level_id?: string | null;
    status: AnnouncementStatus;
    image_path?: string | null;
    attachment_path?: string | null;
    attachment_name?: string | null;
    created_by: string;
  }): Promise<Announcement> {
    const payload = {
      title: input.title,
      description: input.description,
      target_type: input.target_type,
      target_class_id: input.target_type === 'class' ? input.target_class_id ?? null : null,
      target_level_id: input.target_type === 'academic_level' ? input.target_level_id ?? null : null,
      status: input.status,
      published_at: input.status === 'publie' ? new Date().toISOString() : null,
      image_path: input.image_path ?? null,
      attachment_path: input.attachment_path ?? null,
      attachment_name: input.attachment_name ?? null,
    };

    if (input.id) {
      const { data, error } = await supabase
        .from('announcements')
        .update(payload)
        .eq('id', input.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      invalidateCacheKey(CACHE_KEYS.announcements);
      invalidateCacheKey(CACHE_KEYS.publishedNews);
      return data as Announcement;
    }

    const { data, error } = await supabase
      .from('announcements')
      .insert({ ...payload, created_by: input.created_by })
      .select()
      .single();
    if (error) throw new Error(error.message);
    invalidateCacheKey(CACHE_KEYS.announcements);
    invalidateCacheKey(CACHE_KEYS.publishedNews);
    return data as Announcement;
  },

  async updateAnnouncementStatus(id: string, status: AnnouncementStatus) {
    const { error } = await supabase
      .from('announcements')
      .update({
        status,
        published_at: status === 'publie' ? new Date().toISOString() : null,
      })
      .eq('id', id);
    if (error) throw new Error(error.message);
    invalidateCacheKey(CACHE_KEYS.announcements);
    invalidateCacheKey(CACHE_KEYS.publishedNews);
  },

  async createSchoolEvent(input: {
    title: string;
    description?: string;
    event_type: EventType;
    event_date: string;
    end_date?: string | null;
    target_class_id?: string | null;
    created_by: string;
  }): Promise<SchoolEvent> {
    const { data, error } = await supabase.from('school_events').insert(input).select().single();
    if (error) throw new Error(error.message);
    invalidateCacheKey(CACHE_KEYS.schoolEvents);
    return data as SchoolEvent;
  },

  async deleteSchoolEvent(id: string) {
    const { error } = await supabase.from('school_events').delete().eq('id', id);
    if (error) throw new Error(error.message);
    invalidateCacheKey(CACHE_KEYS.schoolEvents);
  },

  async updateSchoolInfo(input: Partial<SchoolInfo>) {
    const { error } = await supabase.from('school_info').update(input).eq('id', 1);
    if (error) throw new Error(error.message);
    invalidateCacheKey(CACHE_KEYS.schoolInfo);
  },
};
