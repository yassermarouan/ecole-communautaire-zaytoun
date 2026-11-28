import React, { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../../src/lib/auth';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { teacherService } from '../../src/services/teacherService';
import { sharedService } from '../../src/services/sharedService';
import { DAY_OF_WEEK_LABELS, EVENT_TYPE_LABELS, formatDateFr } from '../../src/lib/format';
import { Colors, Spacing, Typography } from '../../src/lib/theme';
import { Card, EmptyState, SectionHeader, StatusBadge } from '../../src/components/UI';
import { SchoolEvent, TimetableEntry } from '../../src/types/database';

export default function TeacherTimetableScreen() {
  const { profile } = useAuth();
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [events, setEvents] = useState<SchoolEvent[]>([]);
  const [loading, setLoading] = useState(false);

  const profileId = profile?.id;

  const loadData = useCallback(async () => {
    if (!profileId) return;
    setLoading(true);
    try {
      const t = await teacherService.getMyTeacherRecord(profileId);
      const [tt, ev] = await Promise.all([
        teacherService.getMyTimetable(t.id),
        sharedService.getSchoolEvents(),
      ]);
      setEntries(tt);
      setEvents(ev);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useAsyncLoad(loadData);

  const days = [1, 2, 3, 4, 5, 6];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={loadData} colors={[Colors.primary]} />}
    >
      <Text style={Typography.title}>Mon emploi du temps</Text>
      {entries.length === 0 ? (
        <Card style={{ marginTop: Spacing.sm }}>
          <EmptyState icon="time-outline" title="Aucune séance planifiée pour le moment" />
        </Card>
      ) : (
        days.map((day) => {
          const slots = entries.filter((e) => e.day_of_week === day);
          if (slots.length === 0) return null;
          return (
            <View key={day}>
              <SectionHeader title={DAY_OF_WEEK_LABELS[day]} />
              <View style={{ gap: Spacing.sm }}>
                {slots.map((s) => (
                  <Card key={s.id} style={{ gap: 4, padding: Spacing.md }}>
                    <View style={styles.rowBetween}>
                      <StatusBadge label={`${s.start_time} – ${s.end_time}`} tone="info" />
                      {s.room ? <Text style={Typography.caption}>Salle : {s.room}</Text> : null}
                    </View>
                    <Text style={styles.title}>
                      {s.subjects?.name} — {s.classes?.name}
                    </Text>
                  </Card>
                ))}
              </View>
            </View>
          );
        })
      )}

      <SectionHeader title="Calendrier scolaire" />
      {events.length === 0 ? (
        <Card>
          <EmptyState title="Aucun événement planifié" />
        </Card>
      ) : (
        <View style={{ gap: Spacing.sm }}>
          {events.map((ev) => (
            <Card key={ev.id} style={{ gap: 4 }}>
              <View style={styles.rowBetween}>
                <Text style={styles.title}>{ev.title}</Text>
                <StatusBadge label={EVENT_TYPE_LABELS[ev.event_type]} tone="info" />
              </View>
              <Text style={Typography.caption}>Date : {formatDateFr(ev.event_date)}</Text>
              {ev.description ? <Text style={Typography.body}>{ev.description}</Text> : null}
            </Card>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, paddingBottom: Spacing.xxl },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 15, fontWeight: '700', color: Colors.text },
});
