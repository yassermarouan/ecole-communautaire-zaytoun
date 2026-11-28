import React, { createContext, useCallback, useContext, useState } from 'react';
import { useAuth } from './auth';
import { CACHE_KEYS, getCached } from './cache';
import { useAsyncLoad } from './useAsyncLoad';
import { ChildProfileBundle, parentService } from '../services/parentService';

interface ParentContextValue {
  childrenList: ChildProfileBundle[];
  selectedChild: ChildProfileBundle | null;
  selectChild: (studentId: string) => void;
  loading: boolean;
  refreshChildren: () => Promise<void>;
}

const ParentContext = createContext<ParentContextValue | null>(null);

export function ParentProvider({ children }: { children: React.ReactNode }) {
  const { profile } = useAuth();
  const parentId = profile?.role === 'parent' ? profile.id : null;
  const cachedInitial = parentId ? getCached<ChildProfileBundle[]>(CACHE_KEYS.parentChildren(parentId)) : undefined;
  const [childrenList, setChildrenList] = useState<ChildProfileBundle[]>(cachedInitial ?? []);
  const [selectedId, setSelectedId] = useState<string | null>(cachedInitial?.[0]?.student.id ?? null);
  const [loading, setLoading] = useState(!cachedInitial);

  const refreshChildren = useCallback(async () => {
    if (!parentId) {
      setChildrenList([]);
      setLoading(false);
      return;
    }
    const hasExisting = Boolean(getCached<ChildProfileBundle[]>(CACHE_KEYS.parentChildren(parentId)));
    if (!hasExisting) setLoading(true);
    try {
      const list = await parentService.getMyChildren(parentId);
      setChildrenList(list);
      setSelectedId((prev) =>
        prev && list.some((c) => c.student.id === prev) ? prev : list[0]?.student.id ?? null
      );
    } finally {
      setLoading(false);
    }
  }, [parentId]);

  useAsyncLoad(refreshChildren);

  const selectedChild =
    childrenList.find((c) => c.student.id === selectedId) ?? childrenList[0] ?? null;

  return (
    <ParentContext.Provider
      value={{
        childrenList,
        selectedChild,
        selectChild: setSelectedId,
        loading,
        refreshChildren,
      }}
    >
      {children}
    </ParentContext.Provider>
  );
}

export function useOptionalParent(): ParentContextValue | null {
  return useContext(ParentContext);
}

export function useParent() {
  const ctx = useContext(ParentContext);
  if (!ctx) throw new Error('useParent doit être utilisé dans ParentProvider');
  return ctx;
}

