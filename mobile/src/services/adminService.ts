import { getSupabaseConfig, supabase } from '../lib/supabase';
import {
  CACHE_KEYS,
  dedupFetch,
  getCached,
  invalidateCacheKey,
  invalidateCachePrefix,
  setCached,
} from '../lib/cache';
import { PaginatedResult } from '../lib/usePaginatedList';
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

const PROFILE_COLUMNS =
  'id, username, full_name, full_name_fr, role, parent_type, phone, cin, address, occupation, external_parent_code, other_parent_info, needs_review, review_notes, must_change_password, avatar_path, is_active, created_at';
const STUDENT_COLUMNS =
  'id, student_number, massar_code, internal_code, first_name_ar, last_name_ar, full_name, date_of_birth, gender, class_id, academic_level_id, original_level_name, original_class_code, original_class_number, guardianship_type, missing_parent_info, needs_manual_review, manual_review_notes, source_file, is_archived, created_at, classes(id, name, school_year), academic_levels(id, name, level_number)';
const LINK_COLUMNS =
  'id, parent_id, student_id, relationship, created_at, profiles:parent_id(id, username, full_name, full_name_fr, parent_type, phone, cin, is_active), students(id, full_name, student_number, class_id, original_class_code, classes(id, name), academic_levels(id, name))';
const ASSIGNMENT_COLUMNS =
  'id, teacher_id, subject_id, class_id, teachers(id, profiles(full_name)), subjects(id, name), classes(id, name, academic_level_id)';
const TIMETABLE_COLUMNS =
  'id, class_id, subject_id, teacher_id, day_of_week, start_time, end_time, room, created_at, classes(id, name), subjects(id, name), teachers(id, profiles(full_name))';

function sanitizeSearchTerm(search?: string): string {
  return (search ?? '').replace(/[,()%_\\]/g, ' ').trim();
}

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
    return dedupFetch(CACHE_KEYS.adminDashboardStats, async () => {
      const { data, error } = await supabase.rpc('get_admin_dashboard_stats');
      if (error) throw new Error(error.message);
      return setCached(CACHE_KEYS.adminDashboardStats, data as AdminDashboardStats);
    });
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
    const cached = getCached<AcademicLevel[]>(CACHE_KEYS.adminLevels);
    if (cached) return cached;
    return dedupFetch(CACHE_KEYS.adminLevels, async () => {
      const { data, error } = await supabase
        .from('academic_levels')
        .select('id, name, level_number')
        .order('level_number');
      if (error) throw new Error(error.message);
      return setCached(CACHE_KEYS.adminLevels, (data as AcademicLevel[]) ?? []);
    });
  },

  // --- Users (Parents, Teachers, Admins) ---
  async getProfiles(role?: UserRole): Promise<Profile[]> {
    let query = supabase.from('profiles').select(PROFILE_COLUMNS).order('created_at', { ascending: false });
    if (role) query = query.eq('role', role);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data as Profile[]) ?? [];
  },

  async getProfilesPage(
    role: UserRole,
    {
      offset = 0,
      limit = 25,
      search,
      needsReviewOnly = false,
    }: { offset?: number; limit?: number; search?: string; needsReviewOnly?: boolean } = {}
  ): Promise<PaginatedResult<Profile>> {
    const q = sanitizeSearchTerm(search);
    let query = supabase
      .from('profiles')
      .select(PROFILE_COLUMNS)
      .eq('role', role)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit);
    if (needsReviewOnly) {
      query = query.eq('needs_review', true);
    }
    if (q) {
      query = query.or(
        `full_name.ilike.%${q}%,username.ilike.%${q}%,full_name_fr.ilike.%${q}%,cin.ilike.%${q}%`
      );
    }
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const rows = (data as Profile[]) ?? [];
    const hasMore = rows.length > limit;
    return { items: hasMore ? rows.slice(0, limit) : rows, hasMore };
  },

  async createUser(input: {
    username: string;
    full_name: string;
    full_name_fr?: string;
    role: UserRole;
    parent_type?: 'mother' | 'father' | null;
    password: string;
    phone?: string;
    cin?: string;
    address?: string;
    occupation?: string;
    specialty?: string;
    recovery_email?: string;
  }) {
    const res = await callAdminUsersFunction({ action: 'create_user', ...input });
    invalidateCachePrefix('admin:');
    return res;
  },

  async updateUser(input: {
    user_id: string;
    full_name: string;
    full_name_fr?: string;
    username?: string;
    parent_type?: 'mother' | 'father' | null;
    phone?: string;
    cin?: string;
    address?: string;
    occupation?: string;
    specialty?: string;
  }) {
    const res = await callAdminUsersFunction({ action: 'update_user', ...input });
    invalidateCachePrefix('admin:');
    return res;
  },

  async resetUserPassword(userId: string, newPassword: string) {
    const res = await callAdminUsersFunction({
      action: 'reset_password',
      user_id: userId,
      new_password: newPassword,
    });
    invalidateCacheKey(CACHE_KEYS.adminDashboardStats);
    return res;
  },

  async toggleUserActive(userId: string, isActive: boolean) {
    const res = await callAdminUsersFunction({
      action: 'toggle_active',
      user_id: userId,
      is_active: isActive,
    });
    invalidateCachePrefix('admin:');
    return res;
  },

  async deleteUser(userId: string) {
    const res = await callAdminUsersFunction({
      action: 'delete_user',
      user_id: userId,
    });
    invalidateCachePrefix('admin:');
    return res;
  },

  async getPasswordResetRequests(): Promise<PasswordResetRequest[]> {
    const { data, error } = await supabase
      .from('password_reset_requests')
      .select('id, user_id, username, status, created_at, resolved_at, profiles:user_id(full_name, role, username)')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as unknown as PasswordResetRequest[]) ?? [];
  },

  async getPasswordResetRequestsPage({
    offset = 0,
    limit = 20,
    search,
  }: { offset?: number; limit?: number; search?: string } = {}): Promise<
    PaginatedResult<PasswordResetRequest>
  > {
    const q = sanitizeSearchTerm(search);
    let query = supabase
      .from('password_reset_requests')
      .select('id, user_id, username, status, created_at, resolved_at, profiles:user_id(full_name, role, username)')
      .order('created_at', { ascending: false })
      .range(offset, offset + limit);
    if (q) {
      query = query.ilike('username', `%${q}%`);
    }
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const rows = (data as unknown as PasswordResetRequest[]) ?? [];
    const hasMore = rows.length > limit;
    return { items: hasMore ? rows.slice(0, limit) : rows, hasMore };
  },

  async getPendingResetCount(): Promise<number> {
    const { count, error } = await supabase
      .from('password_reset_requests')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'en_attente');
    if (error) throw new Error(error.message);
    return count ?? 0;
  },

  // --- Students & Parent-Student links (students do not require login accounts) ---
  async getStudents(includeArchived = false): Promise<Student[]> {
    let query = supabase.from('students').select(STUDENT_COLUMNS).order('full_name');
    if (!includeArchived) query = query.eq('is_archived', false);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data as unknown as Student[]) ?? [];
  },

  async getStudentsPage({
    offset = 0,
    limit = 25,
    includeArchived = true,
    classId,
    search,
    needsReviewOnly = false,
  }: {
    offset?: number;
    limit?: number;
    includeArchived?: boolean;
    classId?: string;
    search?: string;
    needsReviewOnly?: boolean;
  } = {}): Promise<PaginatedResult<Student>> {
    const q = sanitizeSearchTerm(search);
    let query = supabase
      .from('students')
      .select(STUDENT_COLUMNS)
      .order('full_name')
      .range(offset, offset + limit);
    if (!includeArchived) query = query.eq('is_archived', false);
    if (classId && classId !== 'all') query = query.eq('class_id', classId);
    if (needsReviewOnly) query = query.or('missing_parent_info.eq.true,needs_manual_review.eq.true');
    if (q) {
      query = query.or(
        `full_name.ilike.%${q}%,student_number.ilike.%${q}%,massar_code.ilike.%${q}%,internal_code.ilike.%${q}%`
      );
    }
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const rows = (data as unknown as Student[]) ?? [];
    const hasMore = rows.length > limit;
    return { items: hasMore ? rows.slice(0, limit) : rows, hasMore };
  },

  async getClassStudentCounts(): Promise<Record<string, number>> {
    const cached = getCached<Record<string, number>>(CACHE_KEYS.adminClassCounts);
    if (cached) return cached;
    return dedupFetch(CACHE_KEYS.adminClassCounts, async () => {
      const { data, error } = await supabase
        .from('students')
        .select('class_id')
        .eq('is_archived', false);
      if (error) throw new Error(error.message);
      const counts: Record<string, number> = {};
      for (const row of (data as { class_id: string | null }[]) ?? []) {
        if (row.class_id) counts[row.class_id] = (counts[row.class_id] ?? 0) + 1;
      }
      return setCached(CACHE_KEYS.adminClassCounts, counts);
    });
  },

  async getClassRoster(classId: string): Promise<Student[]> {
    const { data, error } = await supabase
      .from('students')
      .select('id, full_name, student_number, massar_code, date_of_birth, gender, class_id, academic_level_id, is_archived, created_at')
      .eq('class_id', classId)
      .eq('is_archived', false)
      .order('full_name');
    if (error) throw new Error(error.message);
    return (data as Student[]) ?? [];
  },

  async saveStudent(input: {
    id?: string;
    student_number: string;
    massar_code?: string | null;
    full_name: string;
    date_of_birth?: string | null;
    gender?: 'M' | 'F' | null;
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
      invalidateCacheKey(CACHE_KEYS.adminClassCounts);
      invalidateCacheKey(CACHE_KEYS.adminDashboardStats);
      return data as Student;
    }
    const { data, error } = await supabase.from('students').insert(input).select().single();
    if (error) throw new Error(error.message);
    invalidateCacheKey(CACHE_KEYS.adminClassCounts);
    invalidateCacheKey(CACHE_KEYS.adminDashboardStats);
    return data as Student;
  },

  async archiveStudent(studentId: string, archived: boolean) {
    const { error } = await supabase
      .from('students')
      .update({ is_archived: archived })
      .eq('id', studentId);
    if (error) throw new Error(error.message);
    invalidateCacheKey(CACHE_KEYS.adminClassCounts);
    invalidateCacheKey(CACHE_KEYS.adminDashboardStats);
  },

  async deleteStudent(studentId: string) {
    const { error } = await supabase.from('students').delete().eq('id', studentId);
    if (error) throw new Error(error.message);
    invalidateCacheKey(CACHE_KEYS.adminClassCounts);
    invalidateCacheKey(CACHE_KEYS.adminDashboardStats);
  },

  async getParentStudentLinks(studentId?: string): Promise<ParentStudentLink[]> {
    let query = supabase
      .from('parent_students')
      .select(LINK_COLUMNS)
      .order('created_at', { ascending: false });
    if (studentId) query = query.eq('student_id', studentId);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data as unknown as ParentStudentLink[]) ?? [];
  },

  async getLinksForStudentIds(studentIds: string[]): Promise<ParentStudentLink[]> {
    if (studentIds.length === 0) return [];
    const { data, error } = await supabase
      .from('parent_students')
      .select(LINK_COLUMNS)
      .in('student_id', studentIds)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as unknown as ParentStudentLink[]) ?? [];
  },

  async getLinksForParentIds(parentIds: string[]): Promise<ParentStudentLink[]> {
    if (parentIds.length === 0) return [];
    const { data, error } = await supabase
      .from('parent_students')
      .select(LINK_COLUMNS)
      .in('parent_id', parentIds)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as unknown as ParentStudentLink[]) ?? [];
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
        .select('id, grade, comment, created_at, evaluations(title, evaluation_date, max_score), subjects(name)')
        .eq('student_id', studentId)
        .order('created_at', { ascending: false })
        .limit(25),
      supabase
        .from('attendance')
        .select('id, attendance_date, status, comment')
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
    const cached = getCached<SchoolClass[]>(CACHE_KEYS.adminClasses);
    if (cached) return cached;
    return dedupFetch(CACHE_KEYS.adminClasses, async () => {
      const { data, error } = await supabase
        .from('classes')
        .select('id, name, academic_level_id, school_year, capacity, created_at, academic_levels(id, name, level_number)')
        .order('name');
      if (error) throw new Error(error.message);
      return setCached(CACHE_KEYS.adminClasses, (data as unknown as SchoolClass[]) ?? []);
    });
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
      invalidateCacheKey(CACHE_KEYS.adminClasses);
      invalidateCacheKey(CACHE_KEYS.adminDashboardStats);
      return;
    }
    const { error } = await supabase.from('classes').insert(input);
    if (error) throw new Error(error.message);
    invalidateCacheKey(CACHE_KEYS.adminClasses);
    invalidateCacheKey(CACHE_KEYS.adminDashboardStats);
  },

  async deleteClass(id: string) {
    const { error } = await supabase.from('classes').delete().eq('id', id);
    if (error) throw new Error(error.message);
    invalidateCacheKey(CACHE_KEYS.adminClasses);
    invalidateCacheKey(CACHE_KEYS.adminDashboardStats);
  },

  async getSubjects(): Promise<Subject[]> {
    const cached = getCached<Subject[]>(CACHE_KEYS.adminSubjects);
    if (cached) return cached;
    return dedupFetch(CACHE_KEYS.adminSubjects, async () => {
      const { data, error } = await supabase
        .from('subjects')
        .select('id, name, academic_level_id, code, academic_levels(id, name, level_number)')
        .order('name');
      if (error) throw new Error(error.message);
      return setCached(CACHE_KEYS.adminSubjects, (data as unknown as Subject[]) ?? []);
    });
  },

  async createSubject(input: { name: string; academic_level_id: string; code?: string }) {
    const { error } = await supabase.from('subjects').insert(input);
    if (error) throw new Error(error.message);
    invalidateCacheKey(CACHE_KEYS.adminSubjects);
  },

  async updateSubject(input: { id: string; name: string; academic_level_id: string; code?: string }) {
    const { id, ...rest } = input;
    const { error } = await supabase.from('subjects').update(rest).eq('id', id);
    if (error) throw new Error(error.message);
    invalidateCacheKey(CACHE_KEYS.adminSubjects);
  },

  async deleteSubject(id: string) {
    const { error } = await supabase.from('subjects').delete().eq('id', id);
    if (error) throw new Error(error.message);
    invalidateCacheKey(CACHE_KEYS.adminSubjects);
  },

  async getTeachers(): Promise<Teacher[]> {
    const cached = getCached<Teacher[]>(CACHE_KEYS.adminTeachers);
    if (cached) return cached;
    return dedupFetch(CACHE_KEYS.adminTeachers, async () => {
      const { data, error } = await supabase
        .from('teachers')
        .select('id, profile_id, phone, specialty, created_at, profiles(id, username, full_name, phone, is_active)')
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return setCached(CACHE_KEYS.adminTeachers, (data as unknown as Teacher[]) ?? []);
    });
  },

  async getTeachersPage({
    offset = 0,
    limit = 25,
    search,
  }: { offset?: number; limit?: number; search?: string } = {}): Promise<PaginatedResult<Teacher>> {
    const q = sanitizeSearchTerm(search);
    const selectStr = q
      ? 'id, profile_id, phone, specialty, created_at, profiles!inner(id, username, full_name, phone, is_active)'
      : 'id, profile_id, phone, specialty, created_at, profiles(id, username, full_name, phone, is_active)';
    let query = supabase
      .from('teachers')
      .select(selectStr)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit);
    if (q) {
      query = query.or(`full_name.ilike.%${q}%,username.ilike.%${q}%`, { referencedTable: 'profiles' });
    }
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const rows = (data as unknown as Teacher[]) ?? [];
    const hasMore = rows.length > limit;
    return { items: hasMore ? rows.slice(0, limit) : rows, hasMore };
  },

  async getTeacherAssignments(classId?: string): Promise<TeacherAssignment[]> {
    let query = supabase.from('teacher_assignments').select(ASSIGNMENT_COLUMNS);
    if (classId && classId !== 'all') query = query.eq('class_id', classId);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data as unknown as TeacherAssignment[]) ?? [];
  },

  async getAssignmentsForTeacherIds(teacherIds: string[]): Promise<TeacherAssignment[]> {
    if (teacherIds.length === 0) return [];
    const { data, error } = await supabase
      .from('teacher_assignments')
      .select(ASSIGNMENT_COLUMNS)
      .in('teacher_id', teacherIds);
    if (error) throw new Error(error.message);
    return (data as unknown as TeacherAssignment[]) ?? [];
  },

  async getTeacherAssignmentsPage({
    offset = 0,
    limit = 25,
    classId,
  }: { offset?: number; limit?: number; classId?: string } = {}): Promise<PaginatedResult<TeacherAssignment>> {
    let query = supabase
      .from('teacher_assignments')
      .select(ASSIGNMENT_COLUMNS)
      .range(offset, offset + limit);
    if (classId && classId !== 'all') query = query.eq('class_id', classId);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const rows = (data as unknown as TeacherAssignment[]) ?? [];
    const hasMore = rows.length > limit;
    return { items: hasMore ? rows.slice(0, limit) : rows, hasMore };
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
      .select(TIMETABLE_COLUMNS)
      .order('day_of_week', { ascending: true })
      .order('start_time', { ascending: true });
    if (error) throw new Error(error.message);
    return (data as unknown as TimetableEntry[]) ?? [];
  },

  async getTimetableEntriesPage({
    offset = 0,
    limit = 25,
    classId,
  }: { offset?: number; limit?: number; classId?: string } = {}): Promise<PaginatedResult<TimetableEntry>> {
    let query = supabase
      .from('timetable_entries')
      .select(TIMETABLE_COLUMNS)
      .order('day_of_week', { ascending: true })
      .order('start_time', { ascending: true })
      .range(offset, offset + limit);
    if (classId && classId !== 'all') query = query.eq('class_id', classId);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const rows = (data as unknown as TimetableEntry[]) ?? [];
    const hasMore = rows.length > limit;
    return { items: hasMore ? rows.slice(0, limit) : rows, hasMore };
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
