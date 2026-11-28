import React, { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { sharedService } from '../../src/services/sharedService';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { ROLE_LABELS } from '../../src/lib/format';
import { Colors, Spacing, Typography } from '../../src/lib/theme';
import { Card, EmptyState, StatusBadge } from '../../src/components/UI';
import { ChatContact } from '../../src/types/database';

export default function TeacherMessagesScreen() {
  const router = useRouter();
  const [contacts, setContacts] = useState<ChatContact[]>([]);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      setContacts(await sharedService.getChatContacts());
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
      <Text style={Typography.title}>Messagerie — Parents & Administration</Text>
      <Text style={Typography.caption}>
        Échangez uniquement avec les parents des élèves de vos classes et l’administration
      </Text>

      {contacts.length === 0 ? (
        <Card>
          <EmptyState icon="chatbubbles-outline" title="Aucun contact disponible" />
        </Card>
      ) : (
        contacts.map((c) => (
          <Card
            key={c.id}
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
