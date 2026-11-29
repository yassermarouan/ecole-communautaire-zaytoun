import React, { useCallback } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { sharedService } from '../../src/services/sharedService';
import { usePaginatedList } from '../../src/lib/usePaginatedList';
import { EVENT_TYPE_LABELS, formatDateFr } from '../../src/lib/format';
import { Colors, Spacing, Typography } from '../../src/lib/theme';
import {
  Card,
  EmptyState,
  LoadingScreen,
  PaginatedFooter,
  StatusBadge,
} from '../../src/components/UI';
import { SchoolEvent } from '../../src/types/database';

export default function ParentCalendarScreen() {
  const {
    items: events,
    loading,
    refreshing,
    loadingMore,
    hasMore,
    refresh,
    loadMore,
  } = usePaginatedList<SchoolEvent>({
    pageSize: 20,
    fetcher: useCallback(
      ({ offset, limit }) => sharedService.getSchoolEventsPage({ offset, limit }),
      []
    ),
  });

  if (loading && events.length === 0) {
    return <LoadingScreen message="Chargement du calendrier..." />;
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      data={events}
      keyExtractor={(item) => item.id}
      refreshing={refreshing}
      onRefresh={refresh}
      onEndReached={loadMore}
      onEndReachedThreshold={0.4}
      ListHeaderComponent={
        <View style={{ gap: 4 }}>
          <Text style={Typography.title}>Calendrier scolaire</Text>
          <Text style={Typography.caption}>
            Vacances, réunions parents-enseignants, examens et événements de l’école
          </Text>
        </View>
      }
      ListEmptyComponent={
        <Card>
          <EmptyState icon="calendar-outline" title="Aucun événement planifié" />
        </Card>
      }
      ListFooterComponent={
        <PaginatedFooter loadingMore={loadingMore} hasMore={hasMore} itemCount={events.length} />
      }
      renderItem={({ item: ev }) => (
        <Card style={{ gap: 4 }}>
          <View style={styles.rowBetween}>
            <Text style={[styles.title, { flex: 1 }]}>{ev.title}</Text>
            <StatusBadge label={EVENT_TYPE_LABELS[ev.event_type]} tone="info" />
          </View>
          <Text style={Typography.caption}>
            Date : {formatDateFr(ev.event_date)}
            {ev.classes?.name ? ` • ${ev.classes.name}` : ''}
          </Text>
          {ev.description ? <Text style={Typography.body}>{ev.description}</Text> : null}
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
