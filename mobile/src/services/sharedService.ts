import { supabase } from '../lib/supabase';
import { CACHE_KEYS, dedupFetch, getCached, setCached } from '../lib/cache';
import { notifyConversationReadLocal } from '../lib/realtime';
import { PaginatedResult } from '../lib/usePaginatedList';
import {
  Announcement,
  AnnouncementStatus,
  ChatContact,
  ChatMessage,
  SchoolEvent,
  SchoolInfo,
} from '../types/database';

const ANNOUNCEMENT_COLUMNS =
  'id, title, description, image_path, attachment_path, attachment_name, target_type, target_class_id, target_level_id, status, published_at, created_by, created_at, classes(name), academic_levels(name)';

const EVENT_COLUMNS =
  'id, title, description, event_type, event_date, end_date, target_class_id, created_by, created_at, classes(name)';

const MESSAGE_COLUMNS = 'id, sender_id, receiver_id, student_id, message, created_at, is_read';

export const sharedService = {
  async getAnnouncements(limit?: number): Promise<Announcement[]> {
    const key = limit ? `${CACHE_KEYS.announcements}:${limit}` : CACHE_KEYS.announcements;
    return dedupFetch(key, async () => {
      let query = supabase
        .from('announcements')
        .select(ANNOUNCEMENT_COLUMNS)
        .order('created_at', { ascending: false });
      if (limit) query = query.limit(limit);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      const result = (data as unknown as Announcement[]) ?? [];
      return limit ? result : setCached(CACHE_KEYS.announcements, result);
    });
  },

  async getAnnouncementsPage({
    offset = 0,
    limit = 15,
    status,
  }: {
    offset?: number;
    limit?: number;
    status?: AnnouncementStatus;
  }): Promise<PaginatedResult<Announcement>> {
    let query = supabase
      .from('announcements')
      .select(ANNOUNCEMENT_COLUMNS)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit);
    if (status) {
      query = query.eq('status', status);
    }
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const rows = (data as unknown as Announcement[]) ?? [];
    const hasMore = rows.length > limit;
    return { items: hasMore ? rows.slice(0, limit) : rows, hasMore };
  },

  async getPublishedNews(limit?: number): Promise<Announcement[]> {
    const key = limit ? `${CACHE_KEYS.publishedNews}:${limit}` : CACHE_KEYS.publishedNews;
    return dedupFetch(key, async () => {
      let query = supabase
        .from('announcements')
        .select(ANNOUNCEMENT_COLUMNS)
        .eq('status', 'publie')
        .order('published_at', { ascending: false })
        .order('created_at', { ascending: false });
      if (limit) query = query.limit(limit);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      const result = (data as unknown as Announcement[]) ?? [];
      return limit ? result : setCached(CACHE_KEYS.publishedNews, result);
    });
  },

  async getPublishedNewsPage({
    offset = 0,
    limit = 10,
  }: {
    offset?: number;
    limit?: number;
  }): Promise<PaginatedResult<Announcement>> {
    const { data, error } = await supabase
      .from('announcements')
      .select(ANNOUNCEMENT_COLUMNS)
      .eq('status', 'publie')
      .order('published_at', { ascending: false })
      .order('created_at', { ascending: false })
      .range(offset, offset + limit);
    if (error) throw new Error(error.message);
    const rows = (data as unknown as Announcement[]) ?? [];
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    if (offset === 0) {
      setCached(CACHE_KEYS.publishedNews, items);
    }
    return { items, hasMore };
  },

  async getSchoolEvents(options?: { limit?: number; fromDate?: string }): Promise<SchoolEvent[]> {
    const key = `${CACHE_KEYS.schoolEvents}:${options?.limit ?? 'all'}:${options?.fromDate ?? 'all'}`;
    return dedupFetch(key, async () => {
      let query = supabase
        .from('school_events')
        .select(EVENT_COLUMNS)
        .order('event_date', { ascending: true });
      if (options?.fromDate) query = query.gte('event_date', options.fromDate);
      if (options?.limit) query = query.limit(options.limit);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      const result = (data as unknown as SchoolEvent[]) ?? [];
      return !options?.limit && !options?.fromDate ? setCached(CACHE_KEYS.schoolEvents, result) : result;
    });
  },

  async getSchoolEventsPage({
    offset = 0,
    limit = 20,
    fromDate,
  }: {
    offset?: number;
    limit?: number;
    fromDate?: string;
  }): Promise<PaginatedResult<SchoolEvent>> {
    let query = supabase
      .from('school_events')
      .select(EVENT_COLUMNS)
      .order('event_date', { ascending: true })
      .range(offset, offset + limit);
    if (fromDate) query = query.gte('event_date', fromDate);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const rows = (data as unknown as SchoolEvent[]) ?? [];
    const hasMore = rows.length > limit;
    return { items: hasMore ? rows.slice(0, limit) : rows, hasMore };
  },

  async getSchoolInfo(): Promise<SchoolInfo | null> {
    return dedupFetch(CACHE_KEYS.schoolInfo, async () => {
      const { data, error } = await supabase
        .from('school_info')
        .select('id, school_name, arabic_name, director_name, phone, email, address, office_hours, massar_url')
        .eq('id', 1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return setCached(CACHE_KEYS.schoolInfo, (data as SchoolInfo) ?? null);
    });
  },

  async updateMyProfileContact(phone: string | null, avatarPath?: string | null) {
    const { error } = await supabase.rpc('update_my_profile_contact', {
      p_phone: phone,
      p_avatar_path: avatarPath ?? null,
    });
    if (error) throw new Error(error.message);
  },

  async getChatContacts(force = false): Promise<ChatContact[]> {
    if (!force) {
      const cached = getCached<ChatContact[]>(CACHE_KEYS.chatContacts);
      if (cached) return cached;
    }
    return dedupFetch(CACHE_KEYS.chatContacts, async () => {
      const { data, error } = await supabase.rpc('get_chat_contacts');
      if (error) throw new Error(error.message);
      return setCached(CACHE_KEYS.chatContacts, (data as ChatContact[]) ?? []);
    });
  },

  async getConversationMessagesPage(
    myId: string,
    otherId: string,
    { limit = 30, beforeCreatedAt }: { limit?: number; beforeCreatedAt?: string } = {}
  ): Promise<PaginatedResult<ChatMessage>> {
    let query = supabase
      .from('messages')
      .select(MESSAGE_COLUMNS)
      .or(
        `and(sender_id.eq.${myId},receiver_id.eq.${otherId}),and(sender_id.eq.${otherId},receiver_id.eq.${myId})`
      )
      .order('created_at', { ascending: false })
      .limit(limit + 1);

    if (beforeCreatedAt) {
      query = query.lt('created_at', beforeCreatedAt);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const rows = (data as ChatMessage[]) ?? [];
    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    // Returned newest-first for inverted chat FlatList
    return { items: sliced, hasMore };
  },

  async getConversationMessages(myId: string, otherId: string): Promise<ChatMessage[]> {
    const { items } = await this.getConversationMessagesPage(myId, otherId, { limit: 30 });
    return [...items].reverse();
  },

  async sendMessage(senderId: string, receiverId: string, message: string, studentId?: string | null) {
    const trimmed = message.trim();
    if (!trimmed) throw new Error('Le message ne peut pas être vide.');
    const { data, error } = await supabase
      .from('messages')
      .insert({
        sender_id: senderId,
        receiver_id: receiverId,
        student_id: studentId ?? null,
        message: trimmed,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as ChatMessage;
  },

  async markConversationRead(otherUserId: string) {
    notifyConversationReadLocal(otherUserId);
    await supabase.rpc('mark_conversation_read', { p_other_user_id: otherUserId });
  },
};
