import React, { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { sharedService } from '../../src/services/sharedService';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { CACHE_KEYS, getCached } from '../../src/lib/cache';
import { Colors, Spacing, Typography } from '../../src/lib/theme';
import { Card, EmptyState, PrimaryButton, StatusBadge } from '../../src/components/UI';
import { ChatContact } from '../../src/types/database';

export default function ParentAdminMessagesScreen() {
  const router = useRouter();
  const cached = getCached<ChatContact[]>(CACHE_KEYS.chatContacts);
  const [adminContacts, setAdminContacts] = useState<ChatContact[]>(
    cached ? cached.filter((c) => c.role === 'admin') : []
  );
  const [loading, setLoading] = useState(!cached);

  const loadData = useCallback(async () => {
    if (!getCached(CACHE_KEYS.chatContacts)) setLoading(true);
    try {
      const contacts = await sharedService.getChatContacts();
      setAdminContacts(contacts.filter((c) => c.role === 'admin'));
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useAsyncLoad(loadData);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={loadData} colors={[Colors.primary]} />}
    >
      <Text style={Typography.title}>Boîte de messagerie — Administration</Text>
      <Text style={Typography.caption}>
        Échangez directement avec la direction et le secrétariat de l’École Communautaire Zaytoun
      </Text>

      {adminContacts.length === 0 ? (
        <Card>
          <EmptyState
            icon="mail-outline"
            title="Aucun contact administration actif"
            description="Les messages avec la direction apparaîtront ici."
          />
        </Card>
      ) : (
        adminContacts.map((c) => (
          <Card
            key={c.id}
            style={{ gap: Spacing.sm }}
            onPress={() => router.push({ pathname: '/chat/[userId]', params: { userId: c.id, name: c.full_name } })}
          >
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{c.full_name}</Text>
                <Text style={Typography.caption}>{c.subtitle}</Text>
              </View>
              {c.unread_count > 0 ? (
                <StatusBadge label={`${c.unread_count} non lu(s)`} tone="warning" />
              ) : (
                <Ionicons name="mail-open-outline" size={20} color={Colors.primary} />
              )}
            </View>
            <PrimaryButton
              title="Ouvrir la boîte de discussion"
              variant="secondary"
              icon="chatbubble-ellipses-outline"
              onPress={() => router.push({ pathname: '/chat/[userId]', params: { userId: c.id, name: c.full_name } })}
            />
          </Card>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  title: { fontSize: 16, fontWeight: '700', color: Colors.text },
});
