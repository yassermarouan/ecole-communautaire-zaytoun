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
import { useAuth } from '../../src/lib/auth';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { teacherService } from '../../src/services/teacherService';
import {
  PickedFile,
  openOrDownloadPrivateFile,
  pickDocumentFile,
  uploadPrivateFile,
} from '../../src/lib/storage';
import { LESSON_CATEGORY_LABELS, formatDateFr } from '../../src/lib/format';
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
import { Lesson, LessonCategory, Teacher, TeacherAssignment } from '../../src/types/database';

export default function TeacherLessonsScreen() {
  const { profile } = useAuth();
  const [teacher, setTeacher] = useState<Teacher | null>(null);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [loading, setLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Lesson | null>(null);
  const [assignmentId, setAssignmentId] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<LessonCategory>('lecon');
  const [description, setDescription] = useState('');
  const [content, setContent] = useState('');
  const [exercises, setExercises] = useState('');
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [saving, setSaving] = useState(false);

  const profileId = profile?.id;

  const loadData = useCallback(async () => {
    if (!profileId) return;
    setLoading(true);
    try {
      const t = await teacherService.getMyTeacherRecord(profileId);
      setTeacher(t);
      const [ass, les] = await Promise.all([
        teacherService.getMyAssignments(t.id),
        teacherService.getMyLessons(t.id),
      ]);
      setAssignments(ass);
      setLessons(les);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useAsyncLoad(loadData);

  const openForm = (lesson?: Lesson) => {
    if (lesson) {
      setEditing(lesson);
      setTitle(lesson.title);
      setCategory(lesson.category);
      setDescription(lesson.description ?? '');
      setContent(lesson.content ?? '');
      setExercises(lesson.exercises ?? '');
      const match = assignments.find(
        (a) => a.class_id === lesson.class_id && a.subject_id === lesson.subject_id
      );
      setAssignmentId(match?.id ?? '');
    } else {
      setEditing(null);
      setTitle('');
      setCategory('lecon');
      setDescription('');
      setContent('');
      setExercises('');
      setAssignmentId(assignments[0]?.id ?? '');
    }
    setFiles([]);
    setModalOpen(true);
  };

  const handleSave = async () => {
    const target = assignments.find((a) => a.id === assignmentId);
    if (!teacher || !target || !title.trim()) {
      Alert.alert('Champs requis', 'Titre, classe et matière sont obligatoires.');
      return;
    }

    try {
      setSaving(true);
      const saved = await teacherService.saveLesson({
        id: editing?.id,
        title: title.trim(),
        description: description.trim() || undefined,
        content: content.trim() || undefined,
        category,
        exercises: exercises.trim() || undefined,
        subject_id: target.subject_id,
        teacher_id: teacher.id,
        class_id: target.class_id,
        is_published: true,
      });

      for (const f of files) {
        const up = await uploadPrivateFile('lesson-materials', `${target.class_id}/${saved.id}`, f);
        await teacherService.addLearningMaterial({
          lesson_id: saved.id,
          file_path: up.path,
          file_name: up.name,
          file_type: up.mimeType,
        });
      }

      setModalOpen(false);
      await loadData();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Sauvegarde impossible.');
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
          title="Publier une leçon ou ressource"
          icon="book-outline"
          onPress={() => openForm()}
          disabled={assignments.length === 0}
        />

        {lessons.length === 0 ? (
          <EmptyState
            icon="book-outline"
            title="Aucune leçon publiée"
            description="Partagez des leçons, fiches PDF, exercices de révision et préparations d'évaluations."
          />
        ) : (
          lessons.map((l) => (
            <Card key={l.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={[styles.title, { flex: 1 }]}>{l.title}</Text>
                <StatusBadge label={LESSON_CATEGORY_LABELS[l.category]} tone="info" />
              </View>
              <Text style={Typography.caption}>
                {l.subjects?.name} • {l.classes?.name} • {formatDateFr(l.created_at)}
              </Text>
              {l.description ? <Text style={Typography.body}>{l.description}</Text> : null}
              {l.learning_materials && l.learning_materials.length > 0 ? (
                <View style={{ gap: 4 }}>
                  {l.learning_materials.map((m) => (
                    <TouchableOpacity
                      key={m.id}
                      onPress={() => openOrDownloadPrivateFile('lesson-materials', m.file_path, m.file_name)}
                    >
                      <Text style={styles.attachLink}>📎 {m.file_name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
              <TouchableOpacity style={[styles.chip, { alignSelf: 'flex-start' }]} onPress={() => openForm(l)}>
                <Text style={styles.chipText}>Modifier</Text>
              </TouchableOpacity>
            </Card>
          ))
        )}
      </ScrollView>

      <AppModal
        visible={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Modifier la ressource' : 'Nouvelle leçon / ressource'}
      >
        <SelectField
          label="Classe & Matière"
          required
          value={assignmentId}
          options={assignments.map((a) => ({
            value: a.id,
            label: `${a.classes?.name} — ${a.subjects?.name}`,
          }))}
          onChange={setAssignmentId}
        />
        <SelectField
          label="Catégorie"
          required
          value={category}
          options={[
            { value: 'lecon', label: LESSON_CATEGORY_LABELS.lecon },
            { value: 'revision', label: LESSON_CATEGORY_LABELS.revision },
            { value: 'activite', label: LESSON_CATEGORY_LABELS.activite },
            { value: 'preparation', label: LESSON_CATEGORY_LABELS.preparation },
          ]}
          onChange={(v) => setCategory(v as LessonCategory)}
        />
        <FormField label="Titre" required value={title} onChangeText={setTitle} />
        <FormField label="Description" value={description} onChangeText={setDescription} multiline />
        <FormField label="Contenu de la leçon" value={content} onChangeText={setContent} multiline />
        <FormField label="Exercices à la maison" value={exercises} onChangeText={setExercises} multiline />

        <TouchableOpacity
          style={[styles.chip, { alignSelf: 'flex-start', marginBottom: Spacing.md }]}
          onPress={async () => {
            try {
              const doc = await pickDocumentFile();
              if (doc) setFiles((prev) => [...prev, doc]);
            } catch (err) {
              Alert.alert('Erreur', err instanceof Error ? err.message : 'Sélection de fichier impossible.');
            }
          }}
        >
          <Text style={styles.chipText}>+ Ajouter un fichier PDF / Image ({files.length})</Text>
        </TouchableOpacity>

        <View style={styles.modalFooter}>
          <PrimaryButton title="Annuler" variant="outline" onPress={() => setModalOpen(false)} />
          <PrimaryButton title="Publier" onPress={handleSave} loading={saving} />
        </View>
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
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.sm, backgroundColor: Colors.primaryLight },
  chipText: { fontSize: 12, fontWeight: '700', color: Colors.primary },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center' },
  modalScroll: { padding: Spacing.lg },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, marginTop: Spacing.md },
});
