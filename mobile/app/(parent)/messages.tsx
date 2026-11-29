import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { sharedService } from '../../src/services/sharedService';
import { realtimeHub } from '../../src/lib/realtime';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { CACHE_KEYS, getCached } from '../../src/lib/cache';
import { ROLE_LABELS } from '../../src/lib/format';
import { Colors, Spacing, Typography } from '../../src/lib/theme';
import { Card, EmptyState, StatusBadge } from '../../src/components/UI';
import { ChatContact } from '../../src/types/database';

export default function ParentMessagesScreen() {
  const router = useRouter();
  const cached = getCached<ChatContact[]>(CACHE_KEYS.chatContacts);
  const [contacts, setContacts] = useState<ChatContact[]>(
    cached ? cached.filter((c) => c.role === 'teacher') : []
  );
  const [loading, setLoading] = useState(!cached);

  const loadData = useCallback(async (force = false) => {
    if (force || !getCached(CACHE_KEYS.chatContacts)) setLoading(true);
    try {
      const list = await sharedService.getChatContacts(force);
      setContacts(list.filter((c) => c.role === 'teacher'));
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useAsyncLoad(loadData);

  useEffect(() => {
    return realtimeHub.onContactsUpdated((list) => {
      setContacts(list.filter((c) => c.role === 'teacher'));
    });
  }, []);

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      data={contacts}
      keyExtractor={(item) => item.id}
      refreshing={loading}
      onRefresh={() => void loadData(true)}
      ListHeaderComponent={
        <View style={{ gap: 4 }}>
          <Text style={Typography.title}>Messagerie — Enseignants</Text>
          <Text style={Typography.caption}>
            Contactez directement les enseignants des classes de vos enfants
          </Text>
        </View>
      }
      ListEmptyComponent={
        <Card>
          <EmptyState
            icon="chatbubbles-outline"
            title="Aucun enseignant disponible"
            description="Les enseignants affectés aux classes de vos enfants apparaîtront ici."
          />
        </Card>
      }
      renderItem={({ item: c }) => (
        <Card
          onPress={() => router.push({ pathname: '/chat/[userId]', params: { userId: c.id, name: c.full_name } })}
        >
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{c.full_name}</Text>
              <Text style={Typography.caption}>
                {ROLE_LABELS[c.role]} • {c.subtitle}
              </Text>
            </View>
            {c.unread_count > 0 ? (
              <StatusBadge label={`${c.unread_count} nouveau(x)`} tone="warning" />
            ) : (
              <Ionicons name="chatbubble-outline" size={20} color={Colors.primary} />
            )}
          </View>
        </Card>
      )}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  title: { fontSize: 16, fontWeight: '700', color: Colors.text },
});
