export type UserRole = 'admin' | 'teacher' | 'parent';

export type HomeworkStatus = 'brouillon' | 'publie' | 'archive';
export type SubmissionStatus = 'a_faire' | 'en_cours' | 'remis' | 'corrige';
export type DifficultyLevel = 'facile' | 'moyen' | 'difficile';
export type LessonCategory = 'lecon' | 'revision' | 'activite' | 'preparation';
export type AttendanceStatus = 'present' | 'absent' | 'en_retard';
export type AnnouncementTargetType = 'all_parents' | 'all_teachers' | 'all' | 'class' | 'academic_level';
export type AnnouncementStatus = 'brouillon' | 'publie' | 'archive';
export type EventType = 'vacances' | 'reunion' | 'evenement' | 'examen' | 'autre';
export type TeacherRequestType = 'fournitures' | 'document' | 'reunion' | 'comportement' | 'autre';
export type TeacherRequestStatus = 'en_attente' | 'vu' | 'resolu';
export type NotificationType =
  | 'homework'
  | 'homework_correction'
  | 'lesson'
  | 'grade'
  | 'attendance'
  | 'announcement'
  | 'event'
  | 'message'
  | 'system';

export interface Profile {
  id: string;
  username: string;
  full_name: string;
  full_name_fr?: string | null;
  role: UserRole;
  parent_type?: 'mother' | 'father' | null;
  phone: string | null;
  cin?: string | null;
  address?: string | null;
  occupation?: string | null;
  external_parent_code?: string | null;
  other_parent_info?: string | null;
  needs_review?: boolean;
  review_notes?: string | null;
  must_change_password?: boolean;
  avatar_path: string | null;
  is_active: boolean;
  push_token?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface AcademicLevel {
  id: string;
  name: string;
  level_number: number;
}

export interface SchoolClass {
  id: string;
  name: string;
  academic_level_id: string;
  school_year: string;
  capacity: number;
  created_at: string;
  academic_levels?: AcademicLevel;
}

export interface Student {
  id: string;
  student_number: string;
  massar_code: string | null;
  internal_code?: string | null;
  first_name_ar?: string | null;
  last_name_ar?: string | null;
  full_name: string;
  date_of_birth: string | null;
  gender: 'M' | 'F' | null;
  class_id: string | null;
  academic_level_id: string;
  original_level_name?: string | null;
  original_class_code?: string | null;
  original_class_number?: number | null;
  guardianship_type?: string | null;
  missing_parent_info?: boolean;
  needs_manual_review?: boolean;
  manual_review_notes?: string | null;
  source_file?: string | null;
  is_archived: boolean;
  created_at: string;
  classes?: SchoolClass | null;
  academic_levels?: AcademicLevel;
}

export interface ParentStudentLink {
  id: string;
  parent_id: string;
  student_id: string;
  relationship: 'Père' | 'Mère' | 'Tuteur légal' | 'Parent';
  created_at: string;
  profiles?: Profile;
  students?: Student;
}

export interface Teacher {
  id: string;
  profile_id: string;
  phone: string | null;
  specialty: string | null;
  created_at: string;
  profiles?: Profile;
}

export interface Subject {
  id: string;
  name: string;
  academic_level_id: string;
  code: string | null;
  academic_levels?: AcademicLevel;
}

export interface TeacherAssignment {
  id: string;
  teacher_id: string;
  subject_id: string;
  class_id: string;
  teachers?: Teacher;
  subjects?: Subject;
  classes?: SchoolClass;
}

export interface TimetableEntry {
  id: string;
  class_id: string;
  subject_id: string;
  teacher_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room: string | null;
  created_at: string;
  classes?: SchoolClass;
  subjects?: Subject;
  teachers?: Teacher;
}

export interface TeacherRequest {
  id: string;
  student_id: string;
  class_id: string;
  teacher_id: string;
  title: string;
  description: string;
  request_type: TeacherRequestType;
  status: TeacherRequestStatus;
  parent_response: string | null;
  responded_at: string | null;
  created_at: string;
  students?: Student;
  classes?: SchoolClass;
  teachers?: Teacher;
}

export interface SchoolInfo {
  id: number;
  school_name: string;
  arabic_name: string;
  director_name: string;
  phone: string;
  email: string;
  address: string;
  office_hours: string;
  massar_url: string;
}

export interface Homework {
  id: string;
  title: string;
  description: string;
  instructions: string | null;
  hints: string | null;
  difficulty_level: DifficultyLevel | null;
  attachment_path: string | null;
  attachment_name: string | null;
  submission_enabled: boolean;
  subject_id: string;
  teacher_id: string;
  class_id: string;
  published_at: string | null;
  deadline: string;
  status: HomeworkStatus;
  created_at: string;
  subjects?: Subject;
  classes?: SchoolClass;
  teachers?: Teacher;
  homework_submissions?: HomeworkSubmission[];
}

export interface HomeworkSubmission {
  id: string;
  homework_id: string;
  student_id: string;
  submitted_by_user_id: string | null;
  submission_text: string | null;
  attachment_url: string | null;
  status: SubmissionStatus;
  teacher_feedback: string | null;
  grade: number | null;
  submitted_at: string | null;
  corrected_at: string | null;
  students?: Student;
}

export interface LearningMaterial {
  id: string;
  lesson_id: string;
  file_path: string;
  file_name: string;
  file_type: string;
  created_at: string;
}

export interface Lesson {
  id: string;
  title: string;
  description: string | null;
  content: string | null;
  category: LessonCategory;
  exercises: string | null;
  subject_id: string;
  teacher_id: string;
  class_id: string;
  is_published: boolean;
  created_at: string;
  subjects?: Subject;
  classes?: SchoolClass;
  teachers?: Teacher;
  learning_materials?: LearningMaterial[];
}

export interface AttendanceRecord {
  id: string;
  student_id: string;
  class_id: string;
  teacher_id: string;
  attendance_date: string;
  status: AttendanceStatus;
  comment: string | null;
  created_at: string;
  students?: Student;
}

export interface Evaluation {
  id: string;
  title: string;
  subject_id: string;
  class_id: string;
  teacher_id: string;
  evaluation_date: string;
  max_score: number;
  subjects?: Subject;
  classes?: SchoolClass;
}

export interface GradeRecord {
  id: string;
  student_id: string;
  evaluation_id: string;
  subject_id: string;
  teacher_id: string;
  grade: number;
  comment: string | null;
  created_at: string;
  students?: Student;
  evaluations?: Evaluation;
  subjects?: Subject;
  teachers?: Teacher;
}

export interface Announcement {
  id: string;
  title: string;
  description: string;
  image_path: string | null;
  attachment_path: string | null;
  attachment_name: string | null;
  target_type: AnnouncementTargetType;
  target_class_id: string | null;
  target_level_id: string | null;
  status: AnnouncementStatus;
  published_at: string | null;
  created_by: string;
  created_at: string;
  classes?: SchoolClass | null;
  academic_levels?: AcademicLevel | null;
}

export interface AppNotification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: NotificationType;
  related_id: string | null;
  is_read: boolean;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  sender_id: string;
  receiver_id: string;
  student_id: string | null;
  message: string;
  created_at: string;
  is_read: boolean;
}

export interface ChatContact {
  id: string;
  full_name: string;
  role: UserRole;
  subtitle: string;
  unread_count: number;
}

export interface SchoolEvent {
  id: string;
  title: string;
  description: string | null;
  event_type: EventType;
  event_date: string;
  end_date: string | null;
  target_class_id: string | null;
  created_by: string;
  created_at: string;
  classes?: SchoolClass | null;
}

export interface PasswordResetRequest {
  id: string;
  user_id: string;
  username: string;
  status: 'en_attente' | 'traite';
  created_at: string;
  resolved_at: string | null;
  profiles?: Profile;
}

export interface AdminDashboardStats {
  total_students: number;
  total_parents: number;
  total_teachers: number;
  total_classes: number;
  attendance_today: {
    present: number;
    absent: number;
    en_retard: number;
  };
  pending_reset_requests: number;
}
