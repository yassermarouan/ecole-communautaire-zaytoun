interface CacheEntry<T> {
  data: T;
  updatedAt: number;
}

const MAX_CACHE_ENTRIES = 60;
const store = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

export const CACHE_KEYS = {
  publishedNews: 'shared:published_news',
  announcements: 'shared:announcements',
  schoolEvents: 'shared:school_events',
  schoolInfo: 'shared:school_info',
  chatContacts: 'shared:chat_contacts',
  adminLevels: 'admin:levels',
  adminClasses: 'admin:classes',
  adminSubjects: 'admin:subjects',
  adminTeachers: 'admin:teachers',
  adminClassCounts: 'admin:class_counts',
  adminDashboardStats: 'admin:dashboard_stats',
  teacherRecord: (profileId: string) => `teacher:record:${profileId}`,
  teacherAssignments: (teacherId: string) => `teacher:assignments:${teacherId}`,
  teacherDashboardSummary: (teacherId: string) => `teacher:dashboard:${teacherId}`,
  parentChildren: (parentId: string) => `parent:children:${parentId}`,
  parentDashboardSummary: (classId: string, studentId: string) => `parent:dashboard:${classId}:${studentId}`,
  parentProgressSummary: (studentId: string) => `parent:progress_summary:${studentId}`,
  childHomework: (classId: string, studentId: string) => `parent:hw:${classId}:${studentId}`,
  childLessons: (classId: string) => `parent:lessons:${classId}`,
  childGrades: (studentId: string) => `parent:grades:${studentId}`,
  childAttendance: (studentId: string) => `parent:attendance:${studentId}`,
  childTimetable: (classId: string) => `parent:timetable:${classId}`,
  childRequests: (studentId: string) => `parent:requests:${studentId}`,
};

export function pruneExpiredCache(maxAgeMs = 10 * 60 * 1000): void {
  const now = Date.now();
  for (const [key, entry] of store.entries()) {
    if (now - entry.updatedAt > maxAgeMs) {
      store.delete(key);
    }
  }
}

export function getCached<T>(key: string, maxAgeMs = 10 * 60 * 1000): T | undefined {
  const entry = store.get(key) as CacheEntry<T> | undefined;
  if (!entry) return undefined;
  if (Date.now() - entry.updatedAt > maxAgeMs) {
    store.delete(key);
    return undefined;
  }
  // Refresh LRU insertion order
  store.delete(key);
  store.set(key, entry);
  return entry.data;
}

export function setCached<T>(key: string, data: T): T {
  if (store.has(key)) {
    store.delete(key);
  } else if (store.size >= MAX_CACHE_ENTRIES) {
    pruneExpiredCache();
    while (store.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = store.keys().next().value;
      if (oldestKey === undefined) break;
      store.delete(oldestKey);
    }
  }
  store.set(key, { data, updatedAt: Date.now() });
  return data;
}

/**
 * Updates an existing cached value in-place (e.g. from a live WebSocket delta)
 * without triggering an HTTP refetch.
 */
export function patchCached<T>(key: string, updater: (current: T) => T): T | undefined {
  const existing = getCached<T>(key);
  if (existing === undefined) return undefined;
  return setCached(key, updater(existing));
}

export function getCacheSize(): number {
  return store.size;
}

/**
 * Deduplicates concurrent in-flight calls sharing the same key.
 */
export function dedupFetch<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = fetcher().finally(() => {
    if (inflight.get(key) === promise) {
      inflight.delete(key);
    }
  });
  inflight.set(key, promise);
  return promise;
}

export function invalidateCacheKey(key: string): void {
  store.delete(key);
}

export function invalidateCachePrefix(prefix: string): void {
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
}

export function clearAppCache(): void {
  store.clear();
  inflight.clear();
}
