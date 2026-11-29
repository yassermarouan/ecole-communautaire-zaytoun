import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import {
  AndroidImportance,
  getExpoPushTokenAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import Constants from 'expo-constants';
import { supabase } from './supabase';
import { useAuth } from './auth';
import { realtimeHub } from './realtime';
import { useAsyncLoad } from './useAsyncLoad';
import { AppNotification } from '../types/database';

setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

const NOTIFICATION_COLUMNS = 'id, user_id, title, message, type, related_id, is_read, created_at';
const NOTIF_PAGE_SIZE = 25;
const MAX_NOTIFICATIONS_IN_MEMORY = 75;

interface NotificationsContextValue {
  notifications: AppNotification[];
  unreadCount: number;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

async function registerPushToken(userId: string) {
  if (Platform.OS === 'web') return;
  try {
    const { status: existingStatus } = await getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') return;

    if (Platform.OS === 'android') {
      await setNotificationChannelAsync('default', {
        name: 'Notifications Zaytoun',
        importance: AndroidImportance.MAX,
      });
    }

    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId) return;

    const tokenRes = await getExpoPushTokenAsync({ projectId });
    if (tokenRes.data) {
      await supabase.from('profiles').update({ push_token: tokenRes.data }).eq('id', userId);
    }
  } catch {
    // Graceful fallback when running in simulator or without EAS projectId
  }
}

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const { profile } = useAuth();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);

  const profileId = profile?.id;

  const refresh = useCallback(async () => {
    if (!profileId) {
      setNotifications([]);
      setHasMore(false);
      return;
    }
    setLoading(true);
    try {
      const { data } = await supabase
        .from('notifications')
        .select(NOTIFICATION_COLUMNS)
        .eq('user_id', profileId)
        .order('created_at', { ascending: false })
        .limit(NOTIF_PAGE_SIZE + 1);

      const rows = (data as AppNotification[]) ?? [];
      setHasMore(rows.length > NOTIF_PAGE_SIZE);
      setNotifications(rows.length > NOTIF_PAGE_SIZE ? rows.slice(0, NOTIF_PAGE_SIZE) : rows);
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  const loadMore = useCallback(async () => {
    if (!profileId || loading || loadingMore || !hasMore || notifications.length === 0) return;
    setLoadingMore(true);
    try {
      const oldest = notifications[notifications.length - 1];
      const { data } = await supabase
        .from('notifications')
        .select(NOTIFICATION_COLUMNS)
        .eq('user_id', profileId)
        .lt('created_at', oldest.created_at)
        .order('created_at', { ascending: false })
        .limit(NOTIF_PAGE_SIZE + 1);

      const rows = (data as AppNotification[]) ?? [];
      const more = rows.length > NOTIF_PAGE_SIZE;
      const sliced = more ? rows.slice(0, NOTIF_PAGE_SIZE) : rows;
      setHasMore(more);
      setNotifications((prev) => {
        const seen = new Set(prev.map((n) => n.id));
        const merged = [...prev, ...sliced.filter((n) => !seen.has(n.id))];
        return merged.slice(0, MAX_NOTIFICATIONS_IN_MEMORY);
      });
    } finally {
      setLoadingMore(false);
    }
  }, [profileId, loading, loadingMore, hasMore, notifications]);

  useAsyncLoad(refresh);

  useEffect(() => {
    if (!profileId) return undefined;

    void registerPushToken(profileId);

    return realtimeHub.onNotification((eventType, item) => {
      if (item.user_id !== profileId) return;
      if (eventType === 'DELETE') {
        setNotifications((prev) => prev.filter((n) => n.id !== item.id));
        return;
      }
      if (eventType === 'UPDATE') {
        setNotifications((prev) => prev.map((n) => (n.id === item.id ? item : n)));
        return;
      }
      setNotifications((prev) => {
        if (prev.some((n) => n.id === item.id)) return prev;
        return [item, ...prev].slice(0, MAX_NOTIFICATIONS_IN_MEMORY);
      });
    });
  }, [profileId]);

  const visibleNotifications = profileId ? notifications : [];

  const markAsRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    await supabase.rpc('mark_notification_read', { p_notification_id: id });
  };

  const markAllAsRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await supabase.rpc('mark_all_notifications_read');
  };

  const unreadCount = visibleNotifications.filter((n) => !n.is_read).length;

  return (
    <NotificationsContext.Provider
      value={{
        notifications: visibleNotifications,
        unreadCount,
        loading,
        loadingMore,
        hasMore,
        refresh,
        loadMore,
        markAsRead,
        markAllAsRead,
      }}
    >
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error('useNotifications doit être utilisé dans NotificationsProvider');
  return ctx;
}
