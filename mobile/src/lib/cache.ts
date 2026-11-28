interface CacheEntry<T> {
  data: T;
  updatedAt: number;
}

const store = new Map<string, CacheEntry<unknown>>();

export const CACHE_KEYS = {
  publishedNews: 'shared:published_news',
  announcements: 'shared:announcements',
  schoolEvents: 'shared:school_events',
  schoolInfo: 'shared:school_info',
  chatContacts: 'shared:chat_contacts',
  parentChildren: (parentId: string) => `parent:children:${parentId}`,
  childHomework: (classId: string, studentId: string) => `parent:hw:${classId}:${studentId}`,
  childLessons: (classId: string) => `parent:lessons:${classId}`,
  childGrades: (studentId: string) => `parent:grades:${studentId}`,
  childAttendance: (studentId: string) => `parent:attendance:${studentId}`,
  childTimetable: (classId: string) => `parent:timetable:${classId}`,
  childRequests: (studentId: string) => `parent:requests:${studentId}`,
};

export function getCached<T>(key: string, maxAgeMs = 10 * 60 * 1000): T | undefined {
  const entry = store.get(key) as CacheEntry<T> | undefined;
  if (!entry) return undefined;
  if (Date.now() - entry.updatedAt > maxAgeMs) {
    store.delete(key);
    return undefined;
  }
  return entry.data;
}

export function setCached<T>(key: string, data: T): T {
  store.set(key, { data, updatedAt: Date.now() });
  return data;
}

export function invalidateCacheKey(key: string): void {
  store.delete(key);
}

export function clearAppCache(): void {
  store.clear();
}
