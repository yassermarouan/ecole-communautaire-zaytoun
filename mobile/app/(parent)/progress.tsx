import React, { useCallback, useState } from 'react';
import {
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useParent } from '../../src/lib/parentContext';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { usePaginatedList } from '../../src/lib/usePaginatedList';
import { CACHE_KEYS, getCached, invalidateCacheKey } from '../../src/lib/cache';
import { ChildProgressSummary, parentService } from '../../src/services/parentService';
import { ATTENDANCE_STATUS_LABELS, formatDateFr } from '../../src/lib/format';
import { Colors, Radius, Spacing, Typography } from '../../src/lib/theme';
import {
  Card,
  EmptyState,
  LoadingScreen,
  PaginatedFooter,
  SectionHeader,
  StatusBadge,
} from '../../src/components/UI';
import { AttendanceRecord, GradeRecord } from '../../src/types/database';

export default function ParentProgressScreen() {
  const { selectedChild } = useParent();
  const [tab, setTab] = useState<'grades' | 'attendance'>('grades');
  const [summary, setSummary] = useState<ChildProgressSummary>({
    avg20: null,
    subjectAverages: [],
    attendanceCounts: { present: 0, absent: 0, en_retard: 0 },
  });

  const studentId = selectedChild?.student.id;

  const loadSummary = useCallback(async () => {
    if (!studentId) return;
    const cached = getCached<ChildProgressSummary>(CACHE_KEYS.parentProgressSummary(studentId));
    if (cached) setSummary(cached);
    try {
      const data = await parentService.getChildProgressSummary(studentId);
      setSummary(data);
    } catch {
      // Handled gracefully alongside list loading
    }
  }, [studentId]);

  useAsyncLoad(loadSummary);

  const gradesPager = usePaginatedList<GradeRecord>({
    pageSize: 20,
    enabled: Boolean(studentId) && tab === 'grades',
    deps: [studentId],
    fetcher: useCallback(
      ({ offset, limit }) =>
        studentId ? parentService.getChildGradesPage(studentId, { offset, limit }) : Promise.resolve({ items: [], hasMore: false }),
      [studentId]
    ),
  });

  const attendancePager = usePaginatedList<AttendanceRecord>({
    pageSize: 30,
    enabled: Boolean(studentId) && tab === 'attendance',
    deps: [studentId],
    fetcher: useCallback(
      ({ offset, limit }) =>
        studentId ? parentService.getChildAttendancePage(studentId, { offset, limit }) : Promise.resolve({ items: [], hasMore: false }),
      [studentId]
    ),
  });

  const handleRefreshGrades = async () => {
    if (studentId) invalidateCacheKey(CACHE_KEYS.parentProgressSummary(studentId));
    await Promise.all([loadSummary(), gradesPager.refresh()]);
  };

  const handleRefreshAttendance = async () => {
    if (studentId) invalidateCacheKey(CACHE_KEYS.parentProgressSummary(studentId));
    await Promise.all([loadSummary(), attendancePager.refresh()]);
  };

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

      {tab === 'grades' ? (
        gradesPager.loading && gradesPager.items.length === 0 ? (
          <LoadingScreen message="Chargement des notes..." />
        ) : (
          <FlatList
            data={gradesPager.items}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.content}
            refreshing={gradesPager.refreshing}
            onRefresh={() => void handleRefreshGrades()}
            onEndReached={gradesPager.loadMore}
            onEndReachedThreshold={0.4}
            ListHeaderComponent={
              <View style={{ gap: Spacing.md }}>
                {selectedChild ? (
                  <Text style={Typography.caption}>
                    Suivi de {selectedChild.student.full_name}
                    {selectedChild.student.classes?.name ? ` • ${selectedChild.student.classes.name}` : ''}
                  </Text>
                ) : null}

                {summary.avg20 ? (
                  <Card style={styles.summaryCard}>
                    <Text style={Typography.caption}>Moyenne générale indicative</Text>
                    <Text style={styles.avgValue}>{summary.avg20} / 20</Text>
                  </Card>
                ) : null}

                {summary.subjectAverages.length > 0 ? (
                  <>
                    <SectionHeader title="Moyenne par matière" />
                    <Card style={{ gap: Spacing.sm }}>
                      {summary.subjectAverages.map((sa) => (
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
              </View>
            }
            ListEmptyComponent={<EmptyState title="Aucune note disponible" />}
            ListFooterComponent={
              <PaginatedFooter
                loadingMore={gradesPager.loadingMore}
                hasMore={gradesPager.hasMore}
                itemCount={gradesPager.items.length}
              />
            }
            renderItem={({ item: g }) => (
              <Card style={{ gap: 6 }}>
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
            )}
          />
        )
      ) : attendancePager.loading && attendancePager.items.length === 0 ? (
        <LoadingScreen message="Chargement de l'assiduité..." />
      ) : (
        <FlatList
          data={attendancePager.items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.content}
          refreshing={attendancePager.refreshing}
          onRefresh={() => void handleRefreshAttendance()}
          onEndReached={attendancePager.loadMore}
          onEndReachedThreshold={0.4}
          ListHeaderComponent={
            <View style={{ gap: Spacing.md }}>
              {selectedChild ? (
                <Text style={Typography.caption}>
                  Suivi de {selectedChild.student.full_name}
                  {selectedChild.student.classes?.name ? ` • ${selectedChild.student.classes.name}` : ''}
                </Text>
              ) : null}
              <Card>
                <View style={styles.attSummary}>
                  <View style={styles.attCell}>
                    <Text style={[styles.attNum, { color: Colors.success }]}>
                      {summary.attendanceCounts.present}
                    </Text>
                    <Text style={Typography.caption}>Présents</Text>
                  </View>
                  <View style={styles.attCell}>
                    <Text style={[styles.attNum, { color: Colors.danger }]}>
                      {summary.attendanceCounts.absent}
                    </Text>
                    <Text style={Typography.caption}>Absents</Text>
                  </View>
                  <View style={styles.attCell}>
                    <Text style={[styles.attNum, { color: Colors.warning }]}>
                      {summary.attendanceCounts.en_retard}
                    </Text>
                    <Text style={Typography.caption}>Retards</Text>
                  </View>
                </View>
              </Card>
            </View>
          }
          ListEmptyComponent={<EmptyState title="Aucun relevé de présence" />}
          ListFooterComponent={
            <PaginatedFooter
              loadingMore={attendancePager.loadingMore}
              hasMore={attendancePager.hasMore}
              itemCount={attendancePager.items.length}
            />
          }
          renderItem={({ item: a }) => (
            <Card style={{ gap: 4 }}>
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
          )}
        />
      )}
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
