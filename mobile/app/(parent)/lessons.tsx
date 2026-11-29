import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useParent } from '../../src/lib/parentContext';
import { usePaginatedList } from '../../src/lib/usePaginatedList';
import { LessonListItem, parentService } from '../../src/services/parentService';
import { openOrDownloadPrivateFile } from '../../src/lib/storage';
import { LESSON_CATEGORY_LABELS, formatDateFr } from '../../src/lib/format';
import { Colors, Radius, Spacing, Typography } from '../../src/lib/theme';
import {
  AppModal,
  Card,
  EmptyState,
  LoadingScreen,
  PaginatedFooter,
  PrimaryButton,
  StatusBadge,
} from '../../src/components/UI';
import { Lesson } from '../../src/types/database';

export default function ParentLessonsScreen() {
  const { selectedChild } = useParent();
  const [selectedSubject, setSelectedSubject] = useState<string>('all');
  const [knownSubjects, setKnownSubjects] = useState<[string, string][]>([]);
  const [selectedLesson, setSelectedLesson] = useState<Lesson | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const classId = selectedChild?.student.class_id;

  const {
    items: lessons,
    loading,
    refreshing,
    loadingMore,
    hasMore,
    refresh,
    loadMore,
  } = usePaginatedList<LessonListItem>({
    pageSize: 15,
    enabled: Boolean(classId),
    deps: [classId, selectedSubject],
    fetcher: useCallback(
      async ({ offset, limit }) => {
        if (!classId) return { items: [], hasMore: false };
        const res = await parentService.getChildLessonsPage(classId, {
          offset,
          limit,
          subjectId: selectedSubject,
        });
        setKnownSubjects((prev) => {
          const map = new Map(prev);
          let changed = false;
          for (const l of res.items) {
            if (l.subjects?.name && !map.has(l.subject_id)) {
              map.set(l.subject_id, l.subjects.name);
              changed = true;
            }
          }
          return changed ? Array.from(map.entries()) : prev;
        });
        return res;
      },
      [classId, selectedSubject]
    ),
  });

  const openLessonDetail = async (lesson: LessonListItem) => {
    setSelectedLesson(lesson);
    setDetailLoading(true);
    try {
      const full = await parentService.getLessonDetail(lesson.id);
      setSelectedLesson(full);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setDetailLoading(false);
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
          <View>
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
              {knownSubjects.map(([id, name]) => (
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
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            icon="book-outline"
            title="Aucune ressource pédagogique"
            description="Les leçons et exercices de révision publiés par les enseignants apparaîtront ici."
          />
        }
        ListFooterComponent={
          <PaginatedFooter loadingMore={loadingMore} hasMore={hasMore} itemCount={lessons.length} />
        }
        renderItem={({ item: l }) => {
          const count = l.materialsCount ?? l.learning_materials?.length ?? 0;
          return (
            <Card onPress={() => void openLessonDetail(l)} style={{ gap: 6 }}>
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
              {count > 0 ? (
                <Text style={{ color: Colors.primary, fontSize: 13, fontWeight: '600' }}>
                  📎 {count} document(s) à télécharger
                </Text>
              ) : null}
            </Card>
          );
        }}
      />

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
            {detailLoading ? (
              <ActivityIndicator size="small" color={Colors.primary} style={{ marginVertical: Spacing.sm }} />
            ) : null}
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
