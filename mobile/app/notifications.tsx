import React from 'react';
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useNotifications } from '../src/lib/notifications';
import { useAuth } from '../src/lib/auth';
import { formatDateTimeFr } from '../src/lib/format';
import { Colors, Radius, Spacing, Typography } from '../src/lib/theme';
import { Card, EmptyState, PaginatedFooter } from '../src/components/UI';
import { AppNotification } from '../src/types/database';

export default function NotificationsScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const {
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    refresh,
    loadMore,
    loading,
    loadingMore,
    hasMore,
  } = useNotifications();

  const handleOpenNotification = async (item: AppNotification) => {
    if (!item.is_read) {
      await markAsRead(item.id);
    }

    if (item.type === 'message' && item.related_id) {
      router.push(`/chat/${item.related_id}`);
      return;
    }

    if (profile?.role === 'parent') {
      if (item.type === 'homework' || item.type === 'homework_correction') {
        router.push('/(parent)/homework');
      } else if (item.type === 'lesson') {
        router.push('/(parent)/lessons');
      } else if (item.type === 'grade' || item.type === 'attendance') {
        router.push('/(parent)/progress');
      } else if (item.type === 'announcement') {
        router.push('/(parent)/nouveautes');
      } else if (item.type === 'event') {
        router.push('/(parent)/calendar');
      } else {
        router.push('/(parent)/requests');
      }
    } else if (profile?.role === 'teacher') {
      router.push('/(teacher)');
    } else if (profile?.role === 'admin') {
      router.push('/(admin)');
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>Notifications ({unreadCount})</Text>
        <TouchableOpacity onPress={markAllAsRead}>
          <Text style={styles.markAll}>Tout lire</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={notifications}
        keyExtractor={(item) => item.id}
        refreshing={loading}
        onRefresh={refresh}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        contentContainerStyle={styles.list}
        ListFooterComponent={
          <PaginatedFooter loadingMore={loadingMore} hasMore={hasMore} itemCount={notifications.length} />
        }
        ListEmptyComponent={
          <EmptyState
            icon="notifications-off-outline"
            title="Aucune notification"
            description="Vous serez averti ici des nouveaux devoirs, leçons, notes, absences et annonces."
          />
        }
        renderItem={({ item }) => (
          <Card
            onPress={() => handleOpenNotification(item)}
            style={[styles.itemCard, !item.is_read && styles.unreadCard]}
          >
            <View style={styles.row}>
              <View style={[styles.dot, { backgroundColor: item.is_read ? Colors.border : Colors.primary }]} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.itemTitle}>{item.title}</Text>
                <Text style={Typography.body}>{item.message}</Text>
                <Text style={Typography.caption}>{formatDateTimeFr(item.created_at)}</Text>
              </View>
            </View>
          </Card>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  iconBtn: { padding: 4 },
  title: { fontSize: 18, fontWeight: '700', color: Colors.text },
  markAll: { fontSize: 14, fontWeight: '600', color: Colors.primary },
  list: { padding: Spacing.lg, gap: Spacing.md },
  itemCard: { padding: Spacing.md },
  unreadCard: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryLight,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  dot: { width: 10, height: 10, borderRadius: Radius.full, marginTop: 6 },
  itemTitle: { fontSize: 15, fontWeight: '700', color: Colors.text },
});
