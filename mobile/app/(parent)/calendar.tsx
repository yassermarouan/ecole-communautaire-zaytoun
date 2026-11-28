import React, { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { sharedService } from '../../src/services/sharedService';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { CACHE_KEYS, getCached } from '../../src/lib/cache';
import { EVENT_TYPE_LABELS, formatDateFr } from '../../src/lib/format';
import { Colors, Spacing, Typography } from '../../src/lib/theme';
import { Card, EmptyState, StatusBadge } from '../../src/components/UI';
import { SchoolEvent } from '../../src/types/database';

export default function ParentCalendarScreen() {
  const cached = getCached<SchoolEvent[]>(CACHE_KEYS.schoolEvents);
  const [events, setEvents] = useState<SchoolEvent[]>(cached ?? []);
  const [loading, setLoading] = useState(!cached);

  const loadData = useCallback(async () => {
    if (!getCached(CACHE_KEYS.schoolEvents)) setLoading(true);
    try {
      setEvents(await sharedService.getSchoolEvents());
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
      <Text style={Typography.title}>Calendrier scolaire</Text>
      <Text style={Typography.caption}>
        Vacances, réunions parents-enseignants, examens et événements de l’école
      </Text>

      {events.length === 0 ? (
        <Card>
          <EmptyState icon="calendar-outline" title="Aucun événement planifié" />
        </Card>
      ) : (
        events.map((ev) => (
          <Card key={ev.id} style={{ gap: 4 }}>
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
