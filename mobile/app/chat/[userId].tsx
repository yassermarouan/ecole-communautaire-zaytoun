import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../src/lib/auth';
import { usePaginatedList } from '../../src/lib/usePaginatedList';
import { supabase } from '../../src/lib/supabase';
import { sharedService } from '../../src/services/sharedService';
import { formatDateTimeFr } from '../../src/lib/format';
import { Colors, Radius, Spacing } from '../../src/lib/theme';
import { ChatMessage } from '../../src/types/database';

export default function ChatScreen() {
  const { userId, name } = useLocalSearchParams<{ userId: string; name?: string }>();
  const router = useRouter();
  const { profile } = useAuth();
  const [contactName, setContactName] = useState(name ?? 'Conversation');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  const profileId = profile?.id;

  const {
    items: messages,
    setItems: setMessages,
    loadingMore,
    hasMore,
    loadMore,
  } = usePaginatedList<ChatMessage>({
    pageSize: 30,
    enabled: Boolean(profileId && userId),
    deps: [profileId, userId],
    fetcher: useCallback(
      async ({ limit, lastItem }) => {
        if (!profileId || !userId) return { items: [], hasMore: false };
        const result = await sharedService.getConversationMessagesPage(profileId, userId, {
          limit,
          beforeCreatedAt: lastItem?.created_at,
        });
        if (!lastItem) {
          await sharedService.markConversationRead(userId);
          if (!name) {
            const { data } = await supabase
              .from('profiles')
              .select('full_name')
              .eq('id', userId)
              .maybeSingle();
            if (data?.full_name) setContactName(data.full_name);
          }
        }
        return result;
      },
      [profileId, userId, name]
    ),
  });

  useEffect(() => {
    if (!profileId || !userId) return;
    const channel = supabase
      .channel(`chat:${profileId}:${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          const msg = payload.new as ChatMessage;
          const isRelevant =
            (msg.sender_id === profileId && msg.receiver_id === userId) ||
            (msg.sender_id === userId && msg.receiver_id === profileId);
          if (isRelevant) {
            // Newest-first order for inverted FlatList
            setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [msg, ...prev]));
            if (msg.sender_id === userId) {
              sharedService.markConversationRead(userId);
            }
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [profileId, userId, setMessages]);

  const handleSend = async () => {
    if (!profile || !userId || !text.trim()) return;
    try {
      setSending(true);
      const sent = await sharedService.sendMessage(profile.id, userId, text);
      setText('');
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [sent, ...prev]));
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : "Impossible d'envoyer le message.");
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.title} numberOfLines={1}>
          {contactName}
        </Text>
        <View style={{ width: 22 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
      >
        <FlatList
          data={messages}
          keyExtractor={(item) => item.id}
          inverted
          contentContainerStyle={styles.list}
          onEndReached={loadMore}
          onEndReachedThreshold={0.3}
          ListFooterComponent={
            loadingMore && hasMore ? (
              <View style={{ paddingVertical: Spacing.sm, alignItems: 'center' }}>
                <ActivityIndicator size="small" color={Colors.primary} />
              </View>
            ) : undefined
          }
          renderItem={({ item }) => {
            const isMine = item.sender_id === profile?.id;
            return (
              <View style={[styles.bubble, isMine ? styles.myBubble : styles.theirBubble]}>
                <Text style={[styles.msgText, isMine && { color: '#FFFFFF' }]}>{item.message}</Text>
                <Text style={[styles.timeText, isMine && { color: Colors.primaryLight }]}>
                  {formatDateTimeFr(item.created_at)}
                </Text>
              </View>
            );
          }}
        />

        <View style={styles.composer}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Écrire un message..."
            placeholderTextColor={Colors.textMuted}
            style={styles.input}
            multiline
          />
          <TouchableOpacity
            style={[styles.sendBtn, (!text.trim() || sending) && { opacity: 0.5 }]}
            disabled={!text.trim() || sending}
            onPress={handleSend}
          >
            <Ionicons name="send" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  title: { fontSize: 17, fontWeight: '700', color: Colors.text, flex: 1, textAlign: 'center' },
  list: { padding: Spacing.lg, gap: Spacing.sm },
  bubble: {
    maxWidth: '82%',
    padding: Spacing.md,
    borderRadius: Radius.md,
    gap: 4,
  },
  myBubble: {
    alignSelf: 'flex-end',
    backgroundColor: Colors.primary,
  },
  theirBubble: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
  msgText: { fontSize: 15, color: Colors.text },
  timeText: { fontSize: 11, color: Colors.textMuted, alignSelf: 'flex-end' },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.sm,
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
  },
  input: {
    flex: 1,
    maxHeight: 100,
    backgroundColor: Colors.background,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    fontSize: 15,
    color: Colors.text,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
