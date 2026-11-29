import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAuth } from '../../src/lib/auth';
import { usePaginatedList } from '../../src/lib/usePaginatedList';
import { TeacherLessonListItem, teacherService } from '../../src/services/teacherService';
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
  LoadingScreen,
  PaginatedFooter,
  PrimaryButton,
  SelectField,
  StatusBadge,
} from '../../src/components/UI';
import { Lesson, LessonCategory, Teacher, TeacherAssignment } from '../../src/types/database';

export default function TeacherLessonsScreen() {
  const { profile } = useAuth();
  const [teacher, setTeacher] = useState<Teacher | null>(null);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Lesson | null>(null);
  const [previewLesson, setPreviewLesson] = useState<Lesson | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [assignmentId, setAssignmentId] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<LessonCategory>('lecon');
  const [description, setDescription] = useState('');
  const [content, setContent] = useState('');
  const [exercises, setExercises] = useState('');
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [saving, setSaving] = useState(false);

  const profileId = profile?.id;

  useEffect(() => {
    if (!profileId) return;
    let active = true;
    teacherService
      .getMyTeacherRecord(profileId)
      .then(async (t) => {
        if (!active) return;
        setTeacher(t);
        const ass = await teacherService.getMyAssignments(t.id);
        if (active) setAssignments(ass);
      })
      .catch((err) => {
        if (active) Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
      });
    return () => {
      active = false;
    };
  }, [profileId]);

  const teacherId = teacher?.id;

  const {
    items: lessons,
    loading,
    refreshing,
    loadingMore,
    hasMore,
    refresh,
    loadMore,
  } = usePaginatedList<TeacherLessonListItem>({
    pageSize: 15,
    enabled: Boolean(teacherId),
    deps: [teacherId],
    fetcher: useCallback(
      ({ offset, limit }) =>
        teacherId ? teacherService.getMyLessonsPage(teacherId, { offset, limit }) : Promise.resolve({ items: [], hasMore: false }),
      [teacherId]
    ),
  });

  const openLessonPreview = async (lesson: TeacherLessonListItem) => {
    setPreviewLesson(lesson);
    setDetailLoading(true);
    try {
      const full = await teacherService.getLessonDetail(lesson.id);
      setPreviewLesson(full);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setDetailLoading(false);
    }
  };

  const openForm = async (lesson?: TeacherLessonListItem) => {
    if (lesson) {
      try {
        const full = await teacherService.getLessonDetail(lesson.id);
        setEditing(full);
        setTitle(full.title);
        setCategory(full.category);
        setDescription(full.description ?? '');
        setContent(full.content ?? '');
        setExercises(full.exercises ?? '');
        const match = assignments.find(
          (a) => a.class_id === full.class_id && a.subject_id === full.subject_id
        );
        setAssignmentId(match?.id ?? '');
      } catch (err) {
        Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
        return;
      }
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
      await refresh();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Sauvegarde impossible.');
    } finally {
      setSaving(false);
    }
  };

  if (loading && lessons.length === 0) {
    return <LoadingScreen message="Chargement des leçons..." />;
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={lessons}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        refreshing={refreshing}
        onRefresh={refresh}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={
          <PrimaryButton
            title="Publier une leçon ou ressource"
            icon="book-outline"
            onPress={() => void openForm()}
            disabled={assignments.length === 0}
          />
        }
        ListEmptyComponent={
          <EmptyState
            icon="book-outline"
            title="Aucune leçon publiée"
            description="Partagez des leçons, fiches PDF, exercices de révision et préparations d'évaluations."
          />
        }
        ListFooterComponent={
          <PaginatedFooter loadingMore={loadingMore} hasMore={hasMore} itemCount={lessons.length} />
        }
        renderItem={({ item: l }) => {
          const count = l.materialsCount ?? l.learning_materials?.length ?? 0;
          return (
            <Card style={styles.card} onPress={() => void openLessonPreview(l)}>
              <View style={styles.rowBetween}>
                <Text style={[styles.title, { flex: 1 }]}>{l.title}</Text>
                <StatusBadge label={LESSON_CATEGORY_LABELS[l.category]} tone="info" />
              </View>
              <Text style={Typography.caption}>
                {l.subjects?.name} • {l.classes?.name} • {formatDateFr(l.created_at)}
              </Text>
              {l.description ? (
                <Text style={Typography.body} numberOfLines={2}>
                  {l.description}
                </Text>
              ) : null}
              {count > 0 ? (
                <Text style={styles.attachLink}>📎 {count} fichier(s) joint(s)</Text>
              ) : null}
              <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
                <TouchableOpacity style={styles.chip} onPress={() => void openLessonPreview(l)}>
                  <Text style={styles.chipText}>Voir / Fichiers</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.chip} onPress={() => void openForm(l)}>
                  <Text style={styles.chipText}>Modifier</Text>
                </TouchableOpacity>
              </View>
            </Card>
          );
        }}
      />

      <AppModal
        visible={Boolean(previewLesson)}
        onClose={() => setPreviewLesson(null)}
        title={previewLesson?.title ?? 'Leçon'}
      >
        {previewLesson ? (
          <>
            <Text style={Typography.caption}>
              {previewLesson.subjects?.name} • {previewLesson.classes?.name} • {LESSON_CATEGORY_LABELS[previewLesson.category]}
            </Text>
            {previewLesson.description ? <Text style={Typography.body}>{previewLesson.description}</Text> : null}
            {detailLoading ? (
              <ActivityIndicator size="small" color={Colors.primary} style={{ marginVertical: Spacing.sm }} />
            ) : null}
            {previewLesson.content ? (
              <>
                <Text style={Typography.subtitle}>Contenu de la leçon</Text>
                <Text style={Typography.body}>{previewLesson.content}</Text>
              </>
            ) : null}
            {previewLesson.exercises ? (
              <>
                <Text style={Typography.subtitle}>Exercices à la maison</Text>
                <Text style={Typography.body}>{previewLesson.exercises}</Text>
              </>
            ) : null}
            {previewLesson.learning_materials?.map((m) => (
              <PrimaryButton
                key={m.id}
                title={`Ouvrir : ${m.file_name}`}
                variant="secondary"
                icon="download-outline"
                onPress={() => openOrDownloadPrivateFile('lesson-materials', m.file_path, m.file_name)}
              />
            ))}
            <PrimaryButton title="Fermer" onPress={() => setPreviewLesson(null)} />
          </>
        ) : null}
      </AppModal>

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
