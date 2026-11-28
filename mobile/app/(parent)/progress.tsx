import React, { useCallback, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useParent } from '../../src/lib/parentContext';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { CACHE_KEYS, getCached } from '../../src/lib/cache';
import { parentService } from '../../src/services/parentService';
import { ATTENDANCE_STATUS_LABELS, formatDateFr } from '../../src/lib/format';
import { Colors, Radius, Spacing, Typography } from '../../src/lib/theme';
import { Card, EmptyState, SectionHeader, StatusBadge } from '../../src/components/UI';
import { AttendanceRecord, GradeRecord } from '../../src/types/database';

export default function ParentProgressScreen() {
  const { selectedChild } = useParent();
  const [tab, setTab] = useState<'grades' | 'attendance'>('grades');
  const [grades, setGrades] = useState<GradeRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    const stId = selectedChild?.student.id;
    if (!stId) return;
    const cachedG = getCached<GradeRecord[]>(CACHE_KEYS.childGrades(stId));
    const cachedA = getCached<AttendanceRecord[]>(CACHE_KEYS.childAttendance(stId));
    if (cachedG) setGrades(cachedG);
    if (cachedA) setAttendance(cachedA);
    if (!cachedG || !cachedA) setLoading(true);
    try {
      const [g, a] = await Promise.all([
        parentService.getChildGrades(stId),
        parentService.getChildAttendance(stId),
      ]);
      setGrades(g);
      setAttendance(a);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [selectedChild?.student.id]);

  useAsyncLoad(loadData);

  const avg20 =
    grades.length > 0
      ? (
          grades.reduce((acc, g) => acc + (g.grade / (g.evaluations?.max_score || 20)) * 20, 0) /
          grades.length
        ).toFixed(2)
      : null;

  const subjectAverages = Object.entries(
    grades.reduce<Record<string, { total: number; count: number }>>((acc, g) => {
      const name = g.subjects?.name ?? 'Matière';
      const normalized = (g.grade / (g.evaluations?.max_score || 20)) * 20;
      if (!acc[name]) acc[name] = { total: 0, count: 0 };
      acc[name].total += normalized;
      acc[name].count += 1;
      return acc;
    }, {})
  ).map(([name, stat]) => ({ name, avg: (stat.total / stat.count).toFixed(2), count: stat.count }));

  return (
    <View style={styles.container}>
      <View style={styles.tabsBar}>
        <TouchableOpacity
          style={[styles.tabPill, tab === 'grades' && styles.tabPillActive]}
          onPress={() => setTab('grades')}
        >
          <Text style={[styles.tabText, tab === 'grades' && styles.tabTextActive]}>Notes & Progrès</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabPill, tab === 'attendance' && styles.tabPillActive]}
          onPress={() => setTab('attendance')}
        >
          <Text style={[styles.tabText, tab === 'attendance' && styles.tabTextActive]}>Assiduité</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadData} colors={[Colors.primary]} />}
      >
        {selectedChild ? (
          <Text style={[Typography.caption, { marginBottom: Spacing.sm }]}>
            Suivi de {selectedChild.student.full_name}
            {selectedChild.student.classes?.name ? ` • ${selectedChild.student.classes.name}` : ''}
          </Text>
        ) : null}

        {tab === 'grades' ? (
          <>
            {avg20 ? (
              <Card style={styles.summaryCard}>
                <Text style={Typography.caption}>Moyenne générale indicative</Text>
                <Text style={styles.avgValue}>{avg20} / 20</Text>
              </Card>
            ) : null}

            {subjectAverages.length > 0 ? (
              <>
                <SectionHeader title="Moyenne par matière" />
                <Card style={{ gap: Spacing.sm }}>
                  {subjectAverages.map((sa) => (
                    <View key={sa.name} style={styles.rowBetween}>
                      <View>
                        <Text style={styles.title}>{sa.name}</Text>
                        <Text style={Typography.caption}>{sa.count} évaluation(s)</Text>
                      </View>
                      <StatusBadge label={`${sa.avg} / 20`} tone="info" />
                    </View>
                  ))}
                </Card>
              </>
            ) : null}

            <SectionHeader title="Détail des évaluations" />
            {grades.length === 0 ? (
              <EmptyState title="Aucune note disponible" />
            ) : (
              grades.map((g) => (
                <Card key={g.id} style={{ gap: 6 }}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.title}>{g.subjects?.name}</Text>
                      <Text style={Typography.caption}>
                        {g.evaluations?.title} • {formatDateFr(g.evaluations?.evaluation_date)}
                        {g.teachers?.profiles?.full_name ? ` • Prof. ${g.teachers.profiles.full_name}` : ''}
                      </Text>
                    </View>
                    <StatusBadge
                      label={`${g.grade} / ${g.evaluations?.max_score ?? 20}`}
                      tone="success"
                    />
                  </View>
                  {g.comment ? <Text style={Typography.body}>Remarque : {g.comment}</Text> : null}
                </Card>
              ))
            )}
          </>
        ) : (
          <>
            <Card>
              <View style={styles.attSummary}>
                <View style={styles.attCell}>
                  <Text style={[styles.attNum, { color: Colors.success }]}>
                    {attendance.filter((a) => a.status === 'present').length}
                  </Text>
                  <Text style={Typography.caption}>Présents</Text>
                </View>
                <View style={styles.attCell}>
                  <Text style={[styles.attNum, { color: Colors.danger }]}>
                    {attendance.filter((a) => a.status === 'absent').length}
                  </Text>
                  <Text style={Typography.caption}>Absents</Text>
                </View>
                <View style={styles.attCell}>
                  <Text style={[styles.attNum, { color: Colors.warning }]}>
                    {attendance.filter((a) => a.status === 'en_retard').length}
                  </Text>
                  <Text style={Typography.caption}>Retards</Text>
                </View>
              </View>
            </Card>

            {attendance.length === 0 ? (
              <EmptyState title="Aucun relevé de présence" />
            ) : (
              attendance.map((a) => (
                <Card key={a.id} style={{ gap: 4 }}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.title}>{formatDateFr(a.attendance_date)}</Text>
                    <StatusBadge
                      label={ATTENDANCE_STATUS_LABELS[a.status]}
                      tone={
                        a.status === 'present'
                          ? 'success'
                          : a.status === 'absent'
                            ? 'danger'
                            : 'warning'
                      }
                    />
                  </View>
                  {a.comment ? <Text style={Typography.caption}>{a.comment}</Text> : null}
                </Card>
              ))
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  tabsBar: {
    flexDirection: 'row',
    gap: Spacing.sm,
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  tabPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: Radius.full, backgroundColor: Colors.surfaceWarm },
  tabPillActive: { backgroundColor: Colors.primary },
  tabText: { fontSize: 13, fontWeight: '600', color: Colors.textSecondary },
  tabTextActive: { color: '#FFFFFF' },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  summaryCard: { alignItems: 'center', backgroundColor: Colors.primaryLight, borderColor: Colors.primary },
  avgValue: { fontSize: 26, fontWeight: '800', color: Colors.primaryDark },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  title: { fontSize: 15, fontWeight: '700', color: Colors.text },
  attSummary: { flexDirection: 'row', justifyContent: 'space-around' },
  attCell: { alignItems: 'center', gap: 2 },
  attNum: { fontSize: 22, fontWeight: '700' },
});
