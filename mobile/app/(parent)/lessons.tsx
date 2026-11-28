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
import { openOrDownloadPrivateFile } from '../../src/lib/storage';
import { LESSON_CATEGORY_LABELS, formatDateFr } from '../../src/lib/format';
import { Colors, Radius, Spacing, Typography } from '../../src/lib/theme';
import { AppModal, Card, EmptyState, PrimaryButton, StatusBadge } from '../../src/components/UI';
import { Lesson } from '../../src/types/database';

export default function ParentLessonsScreen() {
  const { selectedChild } = useParent();
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [selectedSubject, setSelectedSubject] = useState<string>('all');
  const [selectedLesson, setSelectedLesson] = useState<Lesson | null>(null);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    const classId = selectedChild?.student.class_id;
    if (!classId) {
      setLessons([]);
      return;
    }
    const cached = getCached<Lesson[]>(CACHE_KEYS.childLessons(classId));
    if (cached) {
      setLessons(cached);
    } else {
      setLoading(true);
    }
    try {
      const list = await parentService.getChildLessons(classId);
      setLessons(list);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [selectedChild?.student.class_id]);

  useAsyncLoad(loadData);

  const subjects = Array.from(
    new Map(lessons.filter((l) => l.subjects).map((l) => [l.subject_id, l.subjects!.name])).entries()
  );

  const filtered =
    selectedSubject === 'all' ? lessons : lessons.filter((l) => l.subject_id === selectedSubject);

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadData} colors={[Colors.primary]} />}
      >
        {selectedChild ? (
          <Text style={[Typography.caption, { marginBottom: Spacing.sm }]}>
            Leçons de {selectedChild.student.full_name}
            {selectedChild.student.classes?.name ? ` • ${selectedChild.student.classes.name}` : ''}
          </Text>
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          <TouchableOpacity
            style={[styles.filterPill, selectedSubject === 'all' && styles.filterPillActive]}
            onPress={() => setSelectedSubject('all')}
          >
            <Text style={[styles.filterText, selectedSubject === 'all' && styles.filterTextActive]}>
              Toutes les matières
            </Text>
          </TouchableOpacity>
          {subjects.map(([id, name]) => (
            <TouchableOpacity
              key={id}
              style={[styles.filterPill, selectedSubject === id && styles.filterPillActive]}
              onPress={() => setSelectedSubject(id)}
            >
              <Text style={[styles.filterText, selectedSubject === id && styles.filterTextActive]}>
                {name}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {filtered.length === 0 ? (
          <EmptyState
            icon="book-outline"
            title="Aucune ressource pédagogique"
            description="Les leçons et exercices de révision publiés par les enseignants apparaîtront ici."
          />
        ) : (
          filtered.map((l) => (
            <Card key={l.id} onPress={() => setSelectedLesson(l)} style={{ gap: 6 }}>
              <View style={styles.rowBetween}>
                <Text style={[styles.title, { flex: 1 }]}>{l.title}</Text>
                <StatusBadge label={LESSON_CATEGORY_LABELS[l.category]} tone="info" />
              </View>
              <Text style={Typography.caption}>
                {l.subjects?.name} • {formatDateFr(l.created_at)}
              </Text>
              {l.description ? (
                <Text style={Typography.body} numberOfLines={2}>
                  {l.description}
                </Text>
              ) : null}
              {l.learning_materials && l.learning_materials.length > 0 ? (
                <Text style={{ color: Colors.primary, fontSize: 13, fontWeight: '600' }}>
                  📎 {l.learning_materials.length} document(s) à télécharger
                </Text>
              ) : null}
            </Card>
          ))
        )}
      </ScrollView>

      <AppModal
        visible={Boolean(selectedLesson)}
        onClose={() => setSelectedLesson(null)}
        title={selectedLesson?.title ?? 'Leçon'}
      >
        {selectedLesson ? (
          <>
            <Text style={Typography.caption}>
              {selectedLesson.subjects?.name} • {LESSON_CATEGORY_LABELS[selectedLesson.category]}
            </Text>
            {selectedLesson.description ? <Text style={Typography.body}>{selectedLesson.description}</Text> : null}
            {selectedLesson.content ? (
              <>
                <Text style={Typography.subtitle}>Contenu de la leçon</Text>
                <Text style={Typography.body}>{selectedLesson.content}</Text>
              </>
            ) : null}
            {selectedLesson.exercises ? (
              <>
                <Text style={Typography.subtitle}>Exercices de révision</Text>
                <Text style={Typography.body}>{selectedLesson.exercises}</Text>
              </>
            ) : null}
            {selectedLesson.learning_materials?.map((m) => (
              <PrimaryButton
                key={m.id}
                title={`Télécharger : ${m.file_name}`}
                variant="secondary"
                icon="download-outline"
                onPress={() => openOrDownloadPrivateFile('lesson-materials', m.file_path, m.file_name)}
              />
            ))}
            <PrimaryButton title="Fermer" onPress={() => setSelectedLesson(null)} />
          </>
        ) : null}
      </AppModal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  filterRow: { gap: Spacing.xs, paddingBottom: 4 },
  filterPill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.full, backgroundColor: Colors.surfaceWarm },
  filterPillActive: { backgroundColor: Colors.primary },
  filterText: { fontSize: 13, fontWeight: '600', color: Colors.textSecondary },
  filterTextActive: { color: '#FFFFFF' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  title: { fontSize: 16, fontWeight: '700', color: Colors.text },
});
