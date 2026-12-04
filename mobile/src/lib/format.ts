import {
  AnnouncementTargetType,
  AttendanceStatus,
  DifficultyLevel,
  EventType,
  HomeworkStatus,
  LessonCategory,
  SubmissionStatus,
  TeacherRequestStatus,
  TeacherRequestType,
  UserRole,
} from '../types/database';

export function formatDateFr(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatDateTimeFr(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export const DAY_OF_WEEK_LABELS: Record<number, string> = {
  1: 'Lundi',
  2: 'Mardi',
  3: 'Mercredi',
  4: 'Jeudi',
  5: 'Vendredi',
  6: 'Samedi',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrateur',
  teacher: 'Enseignant',
  parent: 'Parent',
};

export const SUBMISSION_STATUS_LABELS: Record<SubmissionStatus, string> = {
  a_faire: 'À faire',
  en_cours: 'En cours',
  remis: 'Remis',
  corrige: 'Corrigé',
};

export const HOMEWORK_STATUS_LABELS: Record<HomeworkStatus, string> = {
  brouillon: 'Brouillon',
  publie: 'Publié',
  archive: 'Archivé',
};

export const DIFFICULTY_LABELS: Record<DifficultyLevel, string> = {
  facile: 'Facile',
  moyen: 'Moyen',
  difficile: 'Difficile',
};

export const LESSON_CATEGORY_LABELS: Record<LessonCategory, string> = {
  lecon: 'Leçon',
  revision: 'Exercice de révision',
  activite: 'Activité complémentaire',
  preparation: 'Préparation évaluation',
};

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  present: 'Présent',
  absent: 'Absent',
  en_retard: 'En retard',
};

export const TARGET_TYPE_LABELS: Record<AnnouncementTargetType, string> = {
  all: 'Toute l’école',
  all_parents: 'Tous les parents',
  all_teachers: 'Tous les enseignants',
  class: 'Classe spécifique',
  academic_level: 'Niveau scolaire',
};

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  vacances: 'Vacances scolaires',
  reunion: 'Réunion parents',
  evenement: 'Événement scolaire',
  examen: 'Évaluation / Examen',
  autre: 'Date importante',
};

export const REQUEST_TYPE_LABELS: Record<TeacherRequestType, string> = {
  fournitures: 'Fournitures scolaires',
  document: 'Document à fournir / signer',
  reunion: 'Demande de rencontre',
  comportement: 'Suivi comportement',
  autre: 'Autre demande',
};

export const REQUEST_STATUS_LABELS: Record<TeacherRequestStatus, string> = {
  en_attente: 'En attente',
  vu: 'Vu',
  resolu: 'Résolu',
};

/**
 * Formats a student's class label cleanly without duplicating identical APG codes.
 */
export function formatStudentClassName(
  className?: string | null,
  originalClassCode?: string | null
): string {
  const cleanClass = className?.trim();
  const cleanCode = originalClassCode?.trim();
  if (cleanClass) {
    if (cleanCode && cleanCode !== cleanClass) {
      return `${cleanClass} (${cleanCode})`;
    }
    return cleanClass;
  }
  return cleanCode || 'Sans classe';
}
