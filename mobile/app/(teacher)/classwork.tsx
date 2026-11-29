import React, { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAuth } from '../../src/lib/auth';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { usePaginatedList } from '../../src/lib/usePaginatedList';
import { teacherService } from '../../src/services/teacherService';
import { ATTENDANCE_STATUS_LABELS, formatDateFr, getTodayIsoDate } from '../../src/lib/format';
import { Colors, Radius, Spacing, Typography } from '../../src/lib/theme';
import {
  AppModal,
  Card,
  EmptyState,
  FormField,
  LoadingScreen,
  PaginatedFooter,
  PrimaryButton,
  SelectField,
} from '../../src/components/UI';
import {
  AttendanceStatus,
  Evaluation,
  Student,
  Teacher,
  TeacherAssignment,
} from '../../src/types/database';

type TabKey = 'attendance' | 'grades';

export default function TeacherClassworkScreen() {
  const { profile } = useAuth();
  const [tab, setTab] = useState<TabKey>('attendance');
  const [teacher, setTeacher] = useState<Teacher | null>(null);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Attendance state
  const [attClassId, setAttClassId] = useState('');
  const [attDate, setAttDate] = useState(getTodayIsoDate());
  const [attStudents, setAttStudents] = useState<Student[]>([]);
  const [attMap, setAttMap] = useState<Record<string, { status: AttendanceStatus; comment: string }>>({});

  // Evaluations & Grades state
  const [evalModal, setEvalModal] = useState(false);
  const [evAssignmentId, setEvAssignmentId] = useState('');
  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState(getTodayIsoDate());
  const [evMaxScore, setEvMaxScore] = useState('20');

  const [gradingEval, setGradingEval] = useState<Evaluation | null>(null);
  const [evalStudents, setEvalStudents] = useState<Student[]>([]);
  const [gradeInputs, setGradeInputs] = useState<Record<string, { grade: string; comment: string }>>({});

  const profileId = profile?.id;

  const loadBase = useCallback(async () => {
    if (!profileId) return;
    setLoading(true);
    try {
      const t = await teacherService.getMyTeacherRecord(profileId);
      setTeacher(t);
      const ass = await teacherService.getMyAssignments(t.id);
      setAssignments(ass);
      if (ass[0]) {
        setAttClassId((prev) => prev || ass[0].class_id);
        setEvAssignmentId((prev) => prev || ass[0].id);
      }
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useAsyncLoad(loadBase);

  const teacherId = teacher?.id;

  const evaluationsPager = usePaginatedList<Evaluation>({
    pageSize: 20,
    enabled: Boolean(teacherId) && tab === 'grades',
    deps: [teacherId],
    fetcher: useCallback(
      ({ offset, limit }) =>
        teacherId ? teacherService.getMyEvaluationsPage(teacherId, { offset, limit }) : Promise.resolve({ items: [], hasMore: false }),
      [teacherId]
    ),
  });

  const loadAttendanceSheet = useCallback(async () => {
    if (!attClassId || !attDate || tab !== 'attendance') return;
    setLoading(true);
    try {
      const [students, existing] = await Promise.all([
        teacherService.getStudentsInClass(attClassId),
        teacherService.getClassAttendanceByDate(attClassId, attDate),
      ]);
      setAttStudents(students);
      const nextMap: Record<string, { status: AttendanceStatus; comment: string }> = {};
      for (const st of students) {
        const found = existing.find((e) => e.student_id === st.id);
        nextMap[st.id] = {
          status: found?.status ?? 'present',
          comment: found?.comment ?? '',
        };
      }
      setAttMap(nextMap);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement appel impossible.');
    } finally {
      setLoading(false);
    }
  }, [attClassId, attDate, tab]);

  useAsyncLoad(loadAttendanceSheet);

  const handleSaveAttendance = async () => {
    if (!teacher || !attClassId || attStudents.length === 0) return;
    try {
      setSaving(true);
      await teacherService.saveAttendanceBatch(
        attStudents.map((st) => ({
          student_id: st.id,
          class_id: attClassId,
          teacher_id: teacher.id,
          attendance_date: attDate.trim(),
          status: attMap[st.id]?.status ?? 'present',
          comment: attMap[st.id]?.comment.trim() || null,
        }))
      );
      Alert.alert('Enregistré', `Feuille d'appel du ${formatDateFr(attDate)} enregistrée.`);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateEvaluation = async () => {
    const target = assignments.find((a) => a.id === evAssignmentId);
    if (!teacher || !target || !evTitle.trim()) {
      Alert.alert('Champs requis', 'Titre, classe et matière obligatoires.');
      return;
    }
    try {
      setSaving(true);
      await teacherService.createEvaluation({
        title: evTitle.trim(),
        subject_id: target.subject_id,
        class_id: target.class_id,
        teacher_id: teacher.id,
        evaluation_date: evDate.trim(),
        max_score: Number(evMaxScore) || 20,
      });
      setEvalModal(false);
      setEvTitle('');
      await evaluationsPager.refresh();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Création impossible.');
    } finally {
      setSaving(false);
    }
  };

  const openGrading = async (ev: Evaluation) => {
    setGradingEval(ev);
    try {
      const [students, existing] = await Promise.all([
        teacherService.getStudentsInClass(ev.class_id),
        teacherService.getEvaluationGrades(ev.id),
      ]);
      setEvalStudents(students);
      const map: Record<string, { grade: string; comment: string }> = {};
      for (const st of students) {
        const g = existing.find((item) => item.student_id === st.id);
        map[st.id] = {
          grade: g ? String(g.grade) : '',
          comment: g?.comment ?? '',
        };
      }
      setGradeInputs(map);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement des notes impossible.');
    }
  };

  const handleSaveGrades = async () => {
    if (!teacher || !gradingEval) return;
    const rows: {
      student_id: string;
      evaluation_id: string;
      subject_id: string;
      teacher_id: string;
      grade: number;
      comment?: string | null;
    }[] = [];

    for (const st of evalStudents) {
      const raw = gradeInputs[st.id]?.grade.trim();
      if (!raw) continue;
      const num = Number(raw.replace(',', '.'));
      if (Number.isNaN(num) || num < 0 || num > gradingEval.max_score) {
        Alert.alert(
          'Note invalide',
          `La note de ${st.full_name} doit être comprise entre 0 et ${gradingEval.max_score}.`
        );
        return;
      }
      rows.push({
        student_id: st.id,
        evaluation_id: gradingEval.id,
        subject_id: gradingEval.subject_id,
        teacher_id: teacher.id,
        grade: num,
        comment: gradeInputs[st.id]?.comment.trim() || null,
      });
    }

    if (rows.length === 0) {
      Alert.alert('Aucune note', 'Saisissez au moins une note.');
      return;
    }

    try {
      setSaving(true);
      await teacherService.saveGradesBatch(rows);
      Alert.alert('Succès', 'Notes enregistrées et parents notifiés.');
      setGradingEval(null);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Sauvegarde impossible.');
    } finally {
      setSaving(false);
    }
  };

  const uniqueClasses = Array.from(
    new Map(assignments.filter((a) => a.classes).map((a) => [a.class_id, a.classes!])).values()
  );

  return (
    <View style={styles.container}>
      <View style={styles.tabsBar}>
        <TouchableOpacity
          style={[styles.tabPill, tab === 'attendance' && styles.tabPillActive]}
          onPress={() => setTab('attendance')}
        >
          <Text style={[styles.tabText, tab === 'attendance' && styles.tabTextActive]}>Présences</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabPill, tab === 'grades' && styles.tabPillActive]}
          onPress={() => setTab('grades')}
        >
          <Text style={[styles.tabText, tab === 'grades' && styles.tabTextActive]}>Évaluations & Notes</Text>
        </TouchableOpacity>
      </View>

      {tab === 'attendance' ? (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={() => void Promise.all([loadBase(), loadAttendanceSheet()])}
              colors={[Colors.primary]}
            />
          }
        >
          <Card>
            <SelectField
              label="Classe"
              value={attClassId}
              options={uniqueClasses.map((c) => ({ value: c.id, label: c.name }))}
              onChange={setAttClassId}
            />
            <FormField
              label="Date de l'appel (AAAA-MM-JJ)"
              value={attDate}
              onChangeText={setAttDate}
            />
          </Card>

          {attStudents.length === 0 ? (
            <EmptyState title="Aucun élève dans cette classe" />
          ) : (
            <>
              {attStudents.map((st) => {
                const current = attMap[st.id]?.status ?? 'present';
                return (
                  <Card key={st.id} style={{ gap: Spacing.sm }}>
                    <Text style={styles.title}>{st.full_name}</Text>
                    <View style={styles.statusRow}>
                      {(['present', 'absent', 'en_retard'] as AttendanceStatus[]).map((s) => {
                        const active = current === s;
                        return (
                          <TouchableOpacity
                            key={s}
                            style={[
                              styles.attBtn,
                              active && {
                                backgroundColor:
                                  s === 'present'
                                    ? Colors.success
                                    : s === 'absent'
                                      ? Colors.danger
                                      : Colors.warning,
                              },
                            ]}
                            onPress={() =>
                              setAttMap((prev) => ({
                                ...prev,
                                [st.id]: { ...prev[st.id], status: s },
                              }))
                            }
                          >
                            <Text style={[styles.attBtnText, active && { color: '#FFFFFF' }]}>
                              {ATTENDANCE_STATUS_LABELS[s]}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    <TextInput
                      value={attMap[st.id]?.comment ?? ''}
                      onChangeText={(txt) =>
                        setAttMap((prev) => ({
                          ...prev,
                          [st.id]: { ...prev[st.id], comment: txt },
                        }))
                      }
                      placeholder="Observation (optionnel)"
                      placeholderTextColor={Colors.textMuted}
                      style={styles.commentInput}
                    />
                  </Card>
                );
              })}
              <PrimaryButton
                title="Enregistrer les présences"
                onPress={handleSaveAttendance}
                loading={saving}
                icon="checkmark-circle-outline"
              />
            </>
          )}
        </ScrollView>
      ) : evaluationsPager.loading && evaluationsPager.items.length === 0 ? (
        <LoadingScreen message="Chargement des évaluations..." />
      ) : (
        <FlatList
          data={evaluationsPager.items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.content}
          refreshing={evaluationsPager.refreshing}
          onRefresh={evaluationsPager.refresh}
          onEndReached={evaluationsPager.loadMore}
          onEndReachedThreshold={0.4}
          ListHeaderComponent={
            <PrimaryButton
              title="Créer une évaluation"
              icon="add-circle-outline"
              onPress={() => setEvalModal(true)}
              disabled={assignments.length === 0}
            />
          }
          ListEmptyComponent={<EmptyState title="Aucune évaluation créée" />}
          ListFooterComponent={
            <PaginatedFooter
              loadingMore={evaluationsPager.loadingMore}
              hasMore={evaluationsPager.hasMore}
              itemCount={evaluationsPager.items.length}
            />
          }
          renderItem={({ item: ev }) => (
            <Card style={{ gap: 6 }} onPress={() => void openGrading(ev)}>
              <Text style={styles.title}>{ev.title}</Text>
              <Text style={Typography.caption}>
                {ev.subjects?.name} • {ev.classes?.name} • {formatDateFr(ev.evaluation_date)} • Sur {ev.max_score}
              </Text>
              <Text style={{ color: Colors.primary, fontWeight: '700', fontSize: 13 }}>
                Saisir ou modifier les notes →
              </Text>
            </Card>
          )}
        />
      )}

      {/* Modal Nouvelle Évaluation */}
      <AppModal
        visible={evalModal}
        onClose={() => setEvalModal(false)}
        title="Nouvelle évaluation"
      >
        <SelectField
          label="Classe & Matière"
          required
          value={evAssignmentId}
          options={assignments.map((a) => ({
            value: a.id,
            label: `${a.classes?.name} — ${a.subjects?.name}`,
          }))}
          onChange={setEvAssignmentId}
        />
        <FormField label="Titre de l'évaluation" required value={evTitle} onChangeText={setEvTitle} />
        <FormField label="Date (AAAA-MM-JJ)" required value={evDate} onChangeText={setEvDate} />
        <FormField label="Note maximale" value={evMaxScore} onChangeText={setEvMaxScore} keyboardType="numeric" />
        <View style={styles.modalFooter}>
          <PrimaryButton title="Annuler" variant="outline" onPress={() => setEvalModal(false)} />
          <PrimaryButton title="Créer" onPress={handleCreateEvaluation} loading={saving} />
        </View>
      </AppModal>

      {/* Modal Saisie des Notes */}
      <AppModal
        visible={Boolean(gradingEval)}
        onClose={() => setGradingEval(null)}
        title={gradingEval?.title ?? 'Saisie des notes'}
      >
        <Text style={Typography.caption}>Barème : /{gradingEval?.max_score}</Text>
        {evalStudents.map((st) => (
          <View key={st.id} style={styles.gradeRow}>
            <Text style={[styles.title, { flex: 1 }]}>{st.full_name}</Text>
            <TextInput
              value={gradeInputs[st.id]?.grade ?? ''}
              onChangeText={(val) =>
                setGradeInputs((prev) => ({
                  ...prev,
                  [st.id]: { ...prev[st.id], grade: val },
                }))
              }
              placeholder="Note"
              keyboardType="decimal-pad"
              style={styles.gradeBox}
            />
          </View>
        ))}
        {evalStudents.map((st) => (
          <FormField
            key={`c-${st.id}`}
            label={`Commentaire — ${st.full_name}`}
            value={gradeInputs[st.id]?.comment ?? ''}
            onChangeText={(val) =>
              setGradeInputs((prev) => ({
                ...prev,
                [st.id]: { ...prev[st.id], comment: val },
              }))
            }
            placeholder="Appréciation optionnelle"
          />
        ))}
        <View style={styles.modalFooter}>
          <PrimaryButton title="Fermer" variant="outline" onPress={() => setGradingEval(null)} />
          <PrimaryButton title="Enregistrer les notes" onPress={handleSaveGrades} loading={saving} />
        </View>
      </AppModal>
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
  title: { fontSize: 15, fontWeight: '700', color: Colors.text },
  statusRow: { flexDirection: 'row', gap: Spacing.sm },
  attBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surfaceWarm,
    alignItems: 'center',
  },
  attBtnText: { fontSize: 12, fontWeight: '700', color: Colors.text },
  commentInput: {
    borderWidth: 1,
    borderColor: Colors.borderLight,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    fontSize: 13,
    color: Colors.text,
  },
  gradeRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  gradeBox: {
    width: 80,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    textAlign: 'center',
    fontWeight: '700',
    color: Colors.text,
  },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center' },
  modalScroll: { padding: Spacing.lg },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, marginTop: Spacing.md },
});
