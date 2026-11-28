import React, { useCallback, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAuth } from '../../src/lib/auth';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { teacherService } from '../../src/services/teacherService';
import {
  PickedFile,
  openOrDownloadPrivateFile,
  pickDocumentFile,
  uploadPrivateFile,
} from '../../src/lib/storage';
import {
  DIFFICULTY_LABELS,
  HOMEWORK_STATUS_LABELS,
  SUBMISSION_STATUS_LABELS,
  formatDateFr,
} from '../../src/lib/format';
import { Colors, Radius, Spacing, Typography } from '../../src/lib/theme';
import {
  AppModal,
  Card,
  EmptyState,
  FormField,
  PrimaryButton,
  SelectField,
  StatusBadge,
} from '../../src/components/UI';
import {
  DifficultyLevel,
  Homework,
  HomeworkStatus,
  HomeworkSubmission,
  Student,
  Teacher,
  TeacherAssignment,
} from '../../src/types/database';

export default function TeacherHomeworkScreen() {
  const { profile } = useAuth();
  const [teacher, setTeacher] = useState<Teacher | null>(null);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [homeworkList, setHomeworkList] = useState<Homework[]>([]);
  const [loading, setLoading] = useState(false);

  // Form Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Homework | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [hints, setHints] = useState('');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('moyen');
  const [deadline, setDeadline] = useState(() =>
    new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [status, setStatus] = useState<HomeworkStatus>('publie');
  const [submissionEnabled, setSubmissionEnabled] = useState(true);
  const [selectedAssignmentIds, setSelectedAssignmentIds] = useState<string[]>([]);
  const [pickedFile, setPickedFile] = useState<PickedFile | null>(null);
  const [saving, setSaving] = useState(false);

  // Submissions & Correction Modal
  const [reviewHw, setReviewHw] = useState<Homework | null>(null);
  const [submissions, setSubmissions] = useState<HomeworkSubmission[]>([]);
  const [classStudents, setClassStudents] = useState<Student[]>([]);
  const [gradingStudent, setGradingStudent] = useState<Student | null>(null);
  const [gradeValue, setGradeValue] = useState('');
  const [feedbackValue, setFeedbackValue] = useState('');

  const profileId = profile?.id;

  const loadData = useCallback(async () => {
    if (!profileId) return;
    setLoading(true);
    try {
      const t = await teacherService.getMyTeacherRecord(profileId);
      setTeacher(t);
      const [ass, hw] = await Promise.all([
        teacherService.getMyAssignments(t.id),
        teacherService.getMyHomework(t.id),
      ]);
      setAssignments(ass);
      setHomeworkList(hw);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useAsyncLoad(loadData);

  const openForm = (hw?: Homework) => {
    if (hw) {
      setEditing(hw);
      setTitle(hw.title);
      setDescription(hw.description);
      setInstructions(hw.instructions ?? '');
      setHints(hw.hints ?? '');
      setDifficulty(hw.difficulty_level ?? 'moyen');
      setDeadline(hw.deadline.slice(0, 10));
      setStatus(hw.status);
      setSubmissionEnabled(hw.submission_enabled);
      const matching = assignments.find(
        (a) => a.class_id === hw.class_id && a.subject_id === hw.subject_id
      );
      setSelectedAssignmentIds(matching ? [matching.id] : []);
    } else {
      setEditing(null);
      setTitle('');
      setDescription('');
      setInstructions('');
      setHints('');
      setDifficulty('moyen');
      setDeadline(new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
      setStatus('publie');
      setSubmissionEnabled(true);
      setSelectedAssignmentIds(assignments[0] ? [assignments[0].id] : []);
    }
    setPickedFile(null);
    setFormOpen(true);
  };

  const toggleAssignmentSelection = (id: string) => {
    if (editing) {
      setSelectedAssignmentIds([id]);
      return;
    }
    setSelectedAssignmentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSave = async () => {
    if (!teacher || !title.trim() || !description.trim() || selectedAssignmentIds.length === 0) {
      Alert.alert('Champs requis', 'Titre, description et au moins une classe/matière sont requis.');
      return;
    }

    try {
      setSaving(true);
      const targets = assignments.filter((a) => selectedAssignmentIds.includes(a.id));
      for (const target of targets) {
        let attachmentPath = editing?.attachment_path ?? null;
        let attachmentName = editing?.attachment_name ?? null;
        if (pickedFile) {
          const up = await uploadPrivateFile(
            'homework-files',
            `${target.class_id}/${editing?.id ?? Date.now()}`,
            pickedFile
          );
          attachmentPath = up.path;
          attachmentName = up.name;
        }

        await teacherService.saveHomework({
          id: editing?.id,
          title: title.trim(),
          description: description.trim(),
          instructions: instructions.trim() || undefined,
          hints: hints.trim() || undefined,
          difficulty_level: difficulty,
          attachment_path: attachmentPath,
          attachment_name: attachmentName,
          submission_enabled: submissionEnabled,
          subject_id: target.subject_id,
          teacher_id: teacher.id,
          class_id: target.class_id,
          deadline: `${deadline.trim()}T18:00:00Z`,
          status,
        });
      }

      setFormOpen(false);
      await loadData();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const openSubmissions = async (hw: Homework) => {
    setReviewHw(hw);
    setGradingStudent(null);
    try {
      const [subs, students] = await Promise.all([
        teacherService.getHomeworkSubmissions(hw.id),
        teacherService.getStudentsInClass(hw.class_id),
      ]);
      setSubmissions(subs);
      setClassStudents(students);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Impossible de charger les remises.');
    }
  };

  const handleSaveCorrection = async () => {
    if (!reviewHw || !gradingStudent) return;
    const numericGrade = gradeValue.trim() ? Number(gradeValue.replace(',', '.')) : null;
    if (numericGrade !== null && (Number.isNaN(numericGrade) || numericGrade < 0 || numericGrade > 20)) {
      Alert.alert('Note invalide', 'La note doit être comprise entre 0 et 20.');
      return;
    }

    try {
      setSaving(true);
      await teacherService.gradeSubmission({
        homework_id: reviewHw.id,
        student_id: gradingStudent.id,
        teacher_feedback: feedbackValue.trim(),
        grade: numericGrade,
      });
      setGradingStudent(null);
      await openSubmissions(reviewHw);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Correction impossible.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadData} colors={[Colors.primary]} />}
      >
        <PrimaryButton
          title="Publier un devoir"
          icon="add-circle-outline"
          onPress={() => openForm()}
          disabled={assignments.length === 0}
        />

        {homeworkList.length === 0 ? (
          <EmptyState
            icon="document-text-outline"
            title="Aucun devoir"
            description="Créez un devoir pour une ou plusieurs classes qui vous sont assignées."
          />
        ) : (
          homeworkList.map((hw) => (
            <Card key={hw.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={[styles.title, { flex: 1 }]}>{hw.title}</Text>
                <StatusBadge
                  label={HOMEWORK_STATUS_LABELS[hw.status]}
                  tone={hw.status === 'publie' ? 'success' : hw.status === 'archive' ? 'neutral' : 'warning'}
                />
              </View>
              <Text style={Typography.caption}>
                {hw.subjects?.name} • {hw.classes?.name} • Échéance : {formatDateFr(hw.deadline)}
              </Text>
              <Text style={Typography.body} numberOfLines={3}>
                {hw.description}
              </Text>

              {hw.attachment_path ? (
                <TouchableOpacity
                  onPress={() =>
                    openOrDownloadPrivateFile('homework-files', hw.attachment_path!, hw.attachment_name ?? undefined)
                  }
                >
                  <Text style={styles.attachLink}>📎 {hw.attachment_name ?? 'Document joint'}</Text>
                </TouchableOpacity>
              ) : null}

              <View style={styles.actionsRow}>
                <TouchableOpacity style={styles.chip} onPress={() => openSubmissions(hw)}>
                  <Text style={styles.chipText}>Corrections & Remises</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.chip} onPress={() => openForm(hw)}>
                  <Text style={styles.chipText}>Modifier</Text>
                </TouchableOpacity>
                {hw.status !== 'archive' ? (
                  <TouchableOpacity
                    style={styles.chip}
                    onPress={async () => {
                      try {
                        await teacherService.archiveHomework(hw.id);
                        await loadData();
                      } catch (err) {
                        Alert.alert('Erreur', err instanceof Error ? err.message : 'Archivage impossible.');
                      }
                    }}
                  >
                    <Text style={styles.chipText}>Archiver</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  style={[styles.chip, { backgroundColor: Colors.dangerBg }]}
                  onPress={() =>
                    Alert.alert('Supprimer le devoir', `Supprimer définitivement « ${hw.title} » ?`, [
                      { text: 'Annuler', style: 'cancel' },
                      {
                        text: 'Supprimer',
                        style: 'destructive',
                        onPress: async () => {
                          try {
                            await teacherService.deleteHomework(hw.id);
                            await loadData();
                          } catch (err) {
                            Alert.alert(
                              'Erreur',
                              err instanceof Error ? err.message : 'Suppression impossible.'
                            );
                          }
                        },
                      },
                    ])
                  }
                >
                  <Text style={[styles.chipText, { color: Colors.danger }]}>Supprimer</Text>
                </TouchableOpacity>
              </View>
            </Card>
          ))
        )}
      </ScrollView>

      {/* Modal Création / Édition Devoir */}
      <AppModal
        visible={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Modifier le devoir' : 'Nouveau devoir'}
      >
        <Text style={Typography.label}>Classe(s) et matière(s) cible(s) *</Text>
        <View style={styles.chipsWrap}>
          {assignments.map((a) => {
            const active = selectedAssignmentIds.includes(a.id);
            return (
              <TouchableOpacity
                key={a.id}
                style={[styles.selectChip, active && styles.selectChipActive]}
                onPress={() => toggleAssignmentSelection(a.id)}
              >
                <Text style={[styles.selectChipText, active && { color: '#FFFFFF' }]}>
                  {a.classes?.name} — {a.subjects?.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <FormField label="Titre du devoir" required value={title} onChangeText={setTitle} />
        <FormField label="Description" required value={description} onChangeText={setDescription} multiline />
        <FormField label="Consignes" value={instructions} onChangeText={setInstructions} multiline />
        <FormField label="Indices / Conseils" value={hints} onChangeText={setHints} multiline />
        <FormField label="Date limite (AAAA-MM-JJ)" required value={deadline} onChangeText={setDeadline} />

        <SelectField
          label="Niveau de difficulté"
          value={difficulty}
          options={[
            { value: 'facile', label: DIFFICULTY_LABELS.facile },
            { value: 'moyen', label: DIFFICULTY_LABELS.moyen },
            { value: 'difficile', label: DIFFICULTY_LABELS.difficile },
          ]}
          onChange={(v) => setDifficulty(v as DifficultyLevel)}
        />

        <SelectField
          label="Statut"
          value={status}
          options={[
            { value: 'publie', label: 'Publié' },
            { value: 'brouillon', label: 'Brouillon' },
            { value: 'archive', label: 'Archivé' },
          ]}
          onChange={(v) => setStatus(v as HomeworkStatus)}
        />

        <View style={[styles.rowBetween, { marginBottom: Spacing.md }]}>
          <Text style={Typography.label}>Autoriser la remise en ligne</Text>
          <Switch value={submissionEnabled} onValueChange={setSubmissionEnabled} />
        </View>

        <TouchableOpacity
          style={[styles.chip, { alignSelf: 'flex-start', marginBottom: Spacing.md }]}
          onPress={async () => {
            try {
              const doc = await pickDocumentFile();
              if (doc) setPickedFile(doc);
            } catch (err) {
              Alert.alert('Erreur', err instanceof Error ? err.message : 'Sélection de fichier impossible.');
            }
          }}
        >
          <Text style={styles.chipText}>
            {pickedFile ? `Fichier : ${pickedFile.name}` : '+ Joindre un document (PDF/Image)'}
          </Text>
        </TouchableOpacity>

        <View style={styles.modalFooter}>
          <PrimaryButton title="Annuler" variant="outline" onPress={() => setFormOpen(false)} />
          <PrimaryButton title="Enregistrer" onPress={handleSave} loading={saving} />
        </View>
      </AppModal>

      {/* Modal Corrections & Remises */}
      <AppModal
        visible={Boolean(reviewHw)}
        onClose={() => setReviewHw(null)}
        title={`Remises — ${reviewHw?.title ?? ''}`}
      >
        {classStudents.map((st) => {
          const sub = submissions.find((s) => s.student_id === st.id);
          const subStatus = sub?.status ?? 'a_faire';
          return (
            <Card key={st.id} style={{ padding: Spacing.md, gap: 6, backgroundColor: Colors.background }}>
              <View style={styles.rowBetween}>
                <Text style={styles.title}>{st.full_name}</Text>
                <StatusBadge
                  label={SUBMISSION_STATUS_LABELS[subStatus]}
                  tone={subStatus === 'corrige' ? 'success' : subStatus === 'remis' ? 'info' : 'neutral'}
                />
              </View>
              {sub?.submission_text ? <Text style={Typography.body}>{sub.submission_text}</Text> : null}
              {sub?.attachment_url ? (
                <TouchableOpacity
                  onPress={() => openOrDownloadPrivateFile('homework-submissions', sub.attachment_url!)}
                >
                  <Text style={styles.attachLink}>📎 Ouvrir le travail remis</Text>
                </TouchableOpacity>
              ) : null}
              {sub?.teacher_feedback ? (
                <Text style={Typography.caption}>
                  Commentaire : {sub.teacher_feedback} {sub.grade !== null ? `(${sub.grade}/20)` : ''}
                </Text>
              ) : null}
              <TouchableOpacity
                style={[styles.chip, { alignSelf: 'flex-start' }]}
                onPress={() => {
                  setGradingStudent(st);
                  setGradeValue(sub?.grade !== null && sub?.grade !== undefined ? String(sub.grade) : '');
                  setFeedbackValue(sub?.teacher_feedback ?? '');
                }}
              >
                <Text style={styles.chipText}>Corriger / Noter</Text>
              </TouchableOpacity>
            </Card>
          );
        })}

        {gradingStudent ? (
          <Card style={{ padding: Spacing.md, borderColor: Colors.primary }}>
            <Text style={Typography.subtitle}>Corriger : {gradingStudent.full_name}</Text>
            <FormField
              label="Note sur 20 (optionnel)"
              value={gradeValue}
              onChangeText={setGradeValue}
              keyboardType="decimal-pad"
            />
            <FormField
              label="Commentaire de correction"
              value={feedbackValue}
              onChangeText={setFeedbackValue}
              multiline
            />
            <View style={styles.modalFooter}>
              <PrimaryButton title="Annuler" variant="outline" onPress={() => setGradingStudent(null)} />
              <PrimaryButton title="Marquer corrigé" onPress={handleSaveCorrection} loading={saving} />
            </View>
          </Card>
        ) : null}

        <PrimaryButton title="Fermer" onPress={() => setReviewHw(null)} />
      </AppModal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  card: { gap: Spacing.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  title: { fontSize: 16, fontWeight: '700', color: Colors.text },
  attachLink: { fontSize: 13, fontWeight: '600', color: Colors.primary },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.sm, backgroundColor: Colors.primaryLight },
  chipText: { fontSize: 12, fontWeight: '700', color: Colors.primary },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginVertical: Spacing.sm },
  selectChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Colors.surfaceWarm,
  },
  selectChipActive: { backgroundColor: Colors.primary },
  selectChipText: { fontSize: 12, fontWeight: '600', color: Colors.text },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center' },
  modalScroll: { padding: Spacing.lg },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, marginTop: Spacing.md },
});
