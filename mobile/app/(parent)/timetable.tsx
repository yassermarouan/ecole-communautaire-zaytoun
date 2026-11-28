import React, { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useParent } from '../../src/lib/parentContext';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { CACHE_KEYS, getCached } from '../../src/lib/cache';
import { parentService } from '../../src/services/parentService';
import { DAY_OF_WEEK_LABELS } from '../../src/lib/format';
import { Colors, Spacing, Typography } from '../../src/lib/theme';
import { Card, EmptyState, SectionHeader, StatusBadge } from '../../src/components/UI';
import { TimetableEntry } from '../../src/types/database';

export default function ParentTimetableScreen() {
  const { selectedChild } = useParent();
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    const classId = selectedChild?.student.class_id;
    if (!classId) {
      setEntries([]);
      return;
    }
    const cached = getCached<TimetableEntry[]>(CACHE_KEYS.childTimetable(classId));
    if (cached) {
      setEntries(cached);
    } else {
      setLoading(true);
    }
    try {
      const list = await parentService.getChildTimetable(classId);
      setEntries(list);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [selectedChild?.student.class_id]);

  useAsyncLoad(loadData);

  const days = [1, 2, 3, 4, 5, 6];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={loadData} colors={[Colors.primary]} />}
    >
      <Text style={Typography.title}>Suivi pédagogique — Emploi du temps</Text>
      <Text style={Typography.caption}>
        {selectedChild?.student.classes?.name
          ? `${selectedChild.student.full_name} • ${selectedChild.student.classes.name}`
          : 'Aucun enfant sélectionné pour le moment'}
      </Text>

      {entries.length === 0 ? (
        <Card style={{ marginTop: Spacing.md }}>
          <EmptyState
            icon="time-outline"
            title="Emploi du temps non encore renseigné"
            description="L'administration publiera bientôt les séances hebdomadaires de cette classe."
          />
        </Card>
      ) : (
        days.map((day) => {
          const daySlots = entries.filter((e) => e.day_of_week === day);
          if (daySlots.length === 0) return null;
          return (
            <View key={day}>
              <SectionHeader title={DAY_OF_WEEK_LABELS[day]} />
              <View style={{ gap: Spacing.sm }}>
                {daySlots.map((slot) => (
                  <Card key={slot.id} style={styles.slotCard}>
                    <View style={styles.rowBetween}>
                      <StatusBadge label={`${slot.start_time} – ${slot.end_time}`} tone="info" />
                      {slot.room ? <Text style={Typography.caption}>Salle : {slot.room}</Text> : null}
                    </View>
                    <Text style={styles.subject}>{slot.subjects?.name ?? 'Matière'}</Text>
                    <Text style={Typography.caption}>
                      Enseignant : {slot.teachers?.profiles?.full_name ?? '—'}
                    </Text>
                  </Card>
                ))}
              </View>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, paddingBottom: Spacing.xxl },
  slotCard: { gap: 4, padding: Spacing.md },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  subject: { fontSize: 16, fontWeight: '700', color: Colors.text, marginTop: 2 },
});
