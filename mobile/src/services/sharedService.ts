import { supabase } from '../lib/supabase';
import { CACHE_KEYS, setCached } from '../lib/cache';
import {
  Announcement,
  ChatContact,
  ChatMessage,
  SchoolEvent,
  SchoolInfo,
} from '../types/database';

export const sharedService = {
  async getAnnouncements(): Promise<Announcement[]> {
    const { data, error } = await supabase
      .from('announcements')
      .select('*, classes(name), academic_levels(name)')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return setCached(CACHE_KEYS.announcements, (data as Announcement[]) ?? []);
  },

  async getPublishedNews(): Promise<Announcement[]> {
    const { data, error } = await supabase
      .from('announcements')
      .select('*, classes(name), academic_levels(name)')
      .eq('status', 'publie')
      .order('published_at', { ascending: false });
    if (error) throw new Error(error.message);
    return setCached(CACHE_KEYS.publishedNews, (data as Announcement[]) ?? []);
  },

  async getSchoolEvents(): Promise<SchoolEvent[]> {
    const { data, error } = await supabase
      .from('school_events')
      .select('*, classes(name)')
      .order('event_date', { ascending: true });
    if (error) throw new Error(error.message);
    return setCached(CACHE_KEYS.schoolEvents, (data as SchoolEvent[]) ?? []);
  },

  async getSchoolInfo(): Promise<SchoolInfo | null> {
    const { data, error } = await supabase.from('school_info').select('*').eq('id', 1).maybeSingle();
    if (error) throw new Error(error.message);
    return setCached(CACHE_KEYS.schoolInfo, (data as SchoolInfo) ?? null);
  },

  async updateMyProfileContact(phone: string | null, avatarPath?: string | null) {
    const { error } = await supabase.rpc('update_my_profile_contact', {
      p_phone: phone,
      p_avatar_path: avatarPath ?? null,
    });
    if (error) throw new Error(error.message);
  },

  async getChatContacts(): Promise<ChatContact[]> {
    const { data, error } = await supabase.rpc('get_chat_contacts');
    if (error) throw new Error(error.message);
    return setCached(CACHE_KEYS.chatContacts, (data as ChatContact[]) ?? []);
  },

  async getConversationMessages(myId: string, otherId: string): Promise<ChatMessage[]> {
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .or(
        `and(sender_id.eq.${myId},receiver_id.eq.${otherId}),and(sender_id.eq.${otherId},receiver_id.eq.${myId})`
      )
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return (data as ChatMessage[]) ?? [];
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
    await supabase.rpc('mark_conversation_read', { p_other_user_id: otherUserId });
  },
};
