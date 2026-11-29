import { useEffect } from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';
import { RealtimeChannel } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from './supabase';
import {
  CACHE_KEYS,
  invalidateCachePrefix,
  patchCached,
  pruneExpiredCache,
} from './cache';
import { pruneDownloadedFilesCache } from './storage';
import {
  Announcement,
  AppNotification,
  ChatContact,
  ChatMessage,
  HomeworkSubmission,
} from '../types/database';

type ChangeEventType = 'INSERT' | 'UPDATE' | 'DELETE';

type NotificationListener = (eventType: ChangeEventType, row: AppNotification) => void;
type MessageListener = (eventType: ChangeEventType, row: ChatMessage) => void;
type ContactsListener = (contacts: ChatContact[]) => void;
type SubmissionListener = (eventType: ChangeEventType, row: HomeworkSubmission) => void;
type AnnouncementListener = (eventType: ChangeEventType, row: Announcement) => void;

const notificationListeners = new Set<NotificationListener>();
const messageListeners = new Set<MessageListener>();
const contactsListeners = new Set<ContactsListener>();
const submissionListeners = new Set<SubmissionListener>();
const announcementListeners = new Set<AnnouncementListener>();

let activeChannel: RealtimeChannel | null = null;
let activeProfileId: string | null = null;

function patchUnreadContactCount(senderId: string, delta: number, resetToZero = false) {
  const updated = patchCached<ChatContact[]>(CACHE_KEYS.chatContacts, (contacts) =>
    contacts.map((c) => {
      if (c.id !== senderId) return c;
      const nextCount = resetToZero ? 0 : Math.max(0, (c.unread_count ?? 0) + delta);
      return nextCount === c.unread_count ? c : { ...c, unread_count: nextCount };
    })
  );
  if (updated) {
    for (const cb of contactsListeners) cb(updated);
  }
}

/** Updates cached unread badge locally when marking a conversation read (no extra RPC needed). */
export function notifyConversationReadLocal(otherUserId: string): void {
  patchUnreadContactCount(otherUserId, 0, true);
}

function subscribeUserChannel(profileId: string): void {
  if (!isSupabaseConfigured) return;

  if (activeChannel) {
    supabase.removeChannel(activeChannel);
    activeChannel = null;
  }

  activeProfileId = profileId;
  activeChannel = supabase
    .channel(`live-sync:${profileId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${profileId}`,
      },
      (payload) => {
        const ev = payload.eventType as ChangeEventType;
        const row = (ev === 'DELETE' ? payload.old : payload.new) as AppNotification | undefined;
        if (!row?.id) return;
        for (const cb of notificationListeners) cb(ev, row);
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'messages',
        filter: `receiver_id=eq.${profileId}`,
      },
      (payload) => {
        const ev = payload.eventType as ChangeEventType;
        const row = (ev === 'DELETE' ? payload.old : payload.new) as ChatMessage | undefined;
        if (!row?.id) return;
        if (ev === 'INSERT' && !row.is_read) {
          patchUnreadContactCount(row.sender_id, 1);
        }
        for (const cb of messageListeners) cb(ev, row);
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'homework_submissions',
      },
      (payload) => {
        const ev = payload.eventType as ChangeEventType;
        const row = (ev === 'DELETE' ? payload.old : payload.new) as HomeworkSubmission | undefined;
        if (!row?.homework_id) return;
        invalidateCachePrefix('parent:dashboard:');
        invalidateCachePrefix('parent:hw:');
        for (const cb of submissionListeners) cb(ev, row);
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'announcements',
      },
      (payload) => {
        const ev = payload.eventType as ChangeEventType;
        const row = (ev === 'DELETE' ? payload.old : payload.new) as Announcement | undefined;
        if (!row?.id) return;
        invalidateCachePrefix('shared:published_news');
        invalidateCachePrefix('shared:announcements');
        for (const cb of announcementListeners) cb(ev, row);
      }
    )
    .subscribe();
}

export function stopRealtimeHub(): void {
  activeProfileId = null;
  if (activeChannel) {
    supabase.removeChannel(activeChannel);
    activeChannel = null;
  }
}

/**
 * Maintains ONE shared WebSocket connection per signed-in user and pauses/resumes
 * socket + auth auto-refresh cleanly on AppState foreground/background transitions.
 */
export function useRealtimeHub(profileId?: string | null): void {
  useEffect(() => {
    if (Platform.OS !== 'web') {
      pruneDownloadedFilesCache();
    }
  }, []);

  useEffect(() => {
    if (!profileId || !isSupabaseConfigured) {
      stopRealtimeHub();
      return undefined;
    }

    supabase.realtime.connect();
    subscribeUserChannel(profileId);

    const handleAppState = (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        supabase.auth.startAutoRefresh();
        supabase.realtime.connect();
        if (activeProfileId && !activeChannel) {
          subscribeUserChannel(activeProfileId);
        }
      } else if (nextState === 'background') {
        supabase.auth.stopAutoRefresh();
        if (activeChannel) {
          supabase.removeChannel(activeChannel);
          activeChannel = null;
        }
        supabase.realtime.disconnect();
        pruneExpiredCache();
        pruneDownloadedFilesCache();
      }
    };

    const sub = AppState.addEventListener('change', handleAppState);
    return () => {
      sub.remove();
      stopRealtimeHub();
    };
  }, [profileId]);
}

export const realtimeHub = {
  onNotification(cb: NotificationListener): () => void {
    notificationListeners.add(cb);
    return () => notificationListeners.delete(cb);
  },
  onMessage(cb: MessageListener): () => void {
    messageListeners.add(cb);
    return () => messageListeners.delete(cb);
  },
  onContactsUpdated(cb: ContactsListener): () => void {
    contactsListeners.add(cb);
    return () => contactsListeners.delete(cb);
  },
  onHomeworkSubmission(cb: SubmissionListener): () => void {
    submissionListeners.add(cb);
    return () => submissionListeners.delete(cb);
  },
  onAnnouncement(cb: AnnouncementListener): () => void {
    announcementListeners.add(cb);
    return () => announcementListeners.delete(cb);
  },
};
