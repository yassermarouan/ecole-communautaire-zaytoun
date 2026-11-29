import React, { useCallback, useEffect, useState } from 'react';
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
import { useAuth } from '../../src/lib/auth';
import { useParent } from '../../src/lib/parentContext';
import { usePaginatedList } from '../../src/lib/usePaginatedList';
import { supabase } from '../../src/lib/supabase';
import { parentService } from '../../src/services/parentService';
import {
  PickedFile,
  openOrDownloadPrivateFile,
  pickDocumentFile,
  uploadPrivateFile,
} from '../../src/lib/storage';
import {
  DIFFICULTY_LABELS,
  SUBMISSION_STATUS_LABELS,
  formatDateFr,
} from '../../src/lib/format';
import { Colors, Radius, Spacing, Typography } from '../../src/lib/theme';
import {
  AppModal,
  Card,
  EmptyState,
  FormField,
  LoadingScreen,
  PaginatedFooter,
  PrimaryButton,
  StatusBadge,
} from '../../src/components/UI';
import { Homework, HomeworkSubmission, SubmissionStatus } from '../../src/types/database';

export default function ParentHomeworkScreen() {
  const { profile } = useAuth();
  const { selectedChild } = useParent();
  const [submissions, setSubmissions] = useState<Record<string, HomeworkSubmission>>({});
  const [filter, setFilter] = useState<'all' | SubmissionStatus>('all');

  const [selectedHw, setSelectedHw] = useState<Homework | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [subText, setSubText] = useState('');
  const [subFile, setSubFile] = useState<PickedFile | null>(null);
  const [saving, setSaving] = useState(false);

  const studentId = selectedChild?.student.id;
  const classId = selectedChild?.student.class_id;

  const {
    items: homework,
    loading,
    refreshing,
    loadingMore,
    hasMore,
    refresh,
    loadMore,
  } = usePaginatedList<Homework>({
    pageSize: 15,
    enabled: Boolean(studentId && classId),
    deps: [studentId, classId],
    fetcher: useCallback(
      async ({ offset, limit }) => {
        if (!classId || !studentId) return { items: [], hasMore: false };
        const res = await parentService.getChildHomeworkPage(classId, studentId, { offset, limit });
        setSubmissions((prev) =>
          offset === 0 ? res.submissionsByHomework : { ...prev, ...res.submissionsByHomework }
        );
        return { items: res.items, hasMore: res.hasMore };
      },
      [classId, studentId]
    ),
  });

  useEffect(() => {
    if (!studentId) return;
    const channel = supabase
      .channel(`hw-sub:${studentId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'homework_submissions',
          filter: `student_id=eq.${studentId}`,
        },
        () => {
          void refresh();
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [studentId, refresh]);

  const openDetail = async (hw: Homework) => {
    const existing = submissions[hw.id];
    setSelectedHw(hw);
    setSubText(existing?.submission_text ?? '');
    setSubFile(null);
    if (!studentId) return;
    setDetailLoading(true);
    try {
      const detail = await parentService.getHomeworkDetailForParent(hw.id, studentId);
      setSelectedHw(detail.homework);
      if (detail.submission) {
        const sub = detail.submission;
        setSubmissions((prev) => ({ ...prev, [hw.id]: sub }));
        setSubText(sub.submission_text ?? '');
      }
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleUpdateProgress = async (status: 'a_faire' | 'en_cours' | 'remis') => {
    if (!profile || !selectedChild || !selectedHw) return;
    try {
      setSaving(true);
      let attachmentUrl = submissions[selectedHw.id]?.attachment_url ?? null;
      if (subFile) {
        const up = await uploadPrivateFile(
          'homework-submissions',
          `${selectedChild.student.id}/${selectedHw.id}`,
          subFile
        );
        attachmentUrl = up.path;
      }

      await parentService.updateHomeworkProgress({
        homework_id: selectedHw.id,
        student_id: selectedChild.student.id,
        parent_id: profile.id,
        status,
        submission_text: subText.trim(),
        attachment_url: attachmentUrl,
      });

      setSelectedHw(null);
      await refresh();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Mise à jour impossible.');
    } finally {
      setSaving(false);
    }
  };

  const filtered = homework.filter((hw) => {
    if (filter === 'all') return true;
    const st = submissions[hw.id]?.status ?? 'a_faire';
    return st === filter;
  });

  const currentSub = selectedHw ? submissions[selectedHw.id] : undefined;

  if (loading && homework.length === 0) {
    return <LoadingScreen message="Chargement des devoirs..." />;
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={filtered}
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
                Devoirs de {selectedChild.student.full_name}
                {selectedChild.student.classes?.name ? ` • ${selectedChild.student.classes.name}` : ''}
              </Text>
            ) : null}

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
              {(
                [
                  ['all', 'Tous'],
                  ['a_faire', 'À faire'],
                  ['en_cours', 'En cours'],
                  ['remis', 'Remis'],
                  ['corrige', 'Corrigé'],
                ] as ['all' | SubmissionStatus, string][]
              ).map(([key, label]) => (
                <TouchableOpacity
                  key={key}
                  style={[styles.filterPill, filter === key && styles.filterPillActive]}
                  onPress={() => setFilter(key)}
                >
                  <Text style={[styles.filterText, filter === key && styles.filterTextActive]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            icon="checkmark-done-outline"
            title="Aucun devoir dans cette catégorie"
            description="Les devoirs publiés par les enseignants apparaîtront ici."
          />
        }
        ListFooterComponent={
          <PaginatedFooter loadingMore={loadingMore} hasMore={hasMore} itemCount={filtered.length} />
        }
        renderItem={({ item: hw }) => {
          const sub = submissions[hw.id];
          const st = sub?.status ?? 'a_faire';
          return (
            <Card onPress={() => void openDetail(hw)} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={[styles.title, { flex: 1 }]}>{hw.title}</Text>
                <StatusBadge
                  label={SUBMISSION_STATUS_LABELS[st]}
                  tone={
                    st === 'corrige'
                      ? 'success'
                      : st === 'remis'
                        ? 'info'
                        : st === 'en_cours'
                          ? 'warning'
                          : 'neutral'
                  }
                />
              </View>
              <Text style={Typography.caption}>
                {hw.subjects?.name} • Pour le {formatDateFr(hw.deadline)}
                {hw.difficulty_level ? ` • ${DIFFICULTY_LABELS[hw.difficulty_level]}` : ''}
              </Text>
              <Text style={Typography.body} numberOfLines={2}>
                {hw.description}
              </Text>
            </Card>
          );
        }}
      />

      <AppModal
        visible={Boolean(selectedHw)}
        onClose={() => setSelectedHw(null)}
        title={selectedHw?.title ?? 'Détails du devoir'}
      >
        {selectedHw ? (
          <>
            <Text style={Typography.caption}>
              {selectedHw.subjects?.name} • Par {selectedHw.teachers?.profiles?.full_name ?? 'Enseignant'} •
              Échéance {formatDateFr(selectedHw.deadline)}
            </Text>

            <Text style={Typography.subtitle}>Description</Text>
            <Text style={Typography.body}>{selectedHw.description}</Text>

            {detailLoading ? (
              <ActivityIndicator size="small" color={Colors.primary} style={{ marginVertical: Spacing.sm }} />
            ) : null}

            {selectedHw.instructions ? (
              <>
                <Text style={Typography.subtitle}>Consignes</Text>
                <Text style={Typography.body}>{selectedHw.instructions}</Text>
              </>
            ) : null}

            {selectedHw.hints ? (
              <View style={styles.hintBox}>
                <Text style={[Typography.label, { color: Colors.primaryDark }]}>Conseil / Indice</Text>
                <Text style={Typography.body}>{selectedHw.hints}</Text>
              </View>
            ) : null}

            {selectedHw.attachment_path ? (
              <PrimaryButton
                title={`Ouvrir : ${selectedHw.attachment_name ?? 'Document joint'}`}
                variant="secondary"
                icon="document-attach-outline"
                onPress={() =>
                  openOrDownloadPrivateFile(
                    'homework-files',
                    selectedHw.attachment_path!,
                    selectedHw.attachment_name ?? undefined
                  )
                }
              />
            ) : null}

            {currentSub?.status === 'corrige' ? (
              <View style={styles.correctionBox}>
                <Text style={[Typography.subtitle, { color: Colors.success }]}>Devoir corrigé</Text>
                {currentSub.grade !== null ? (
                  <Text style={Typography.body}>Note : {currentSub.grade}/20</Text>
                ) : null}
                {currentSub.teacher_feedback ? (
                  <Text style={Typography.body}>Commentaire : {currentSub.teacher_feedback}</Text>
                ) : null}
              </View>
            ) : (
              <>
                <Text style={Typography.subtitle}>Suivi & Remise</Text>
                {selectedHw.submission_enabled ? (
                  <>
                    <FormField
                      label="Réponse ou remarque (optionnel)"
                      value={subText}
                      onChangeText={setSubText}
                      multiline
                    />
                    <TouchableOpacity
                      style={[styles.chip, { alignSelf: 'flex-start' }]}
                      onPress={async () => {
                        try {
                          const f = await pickDocumentFile();
                          if (f) setSubFile(f);
                        } catch (err) {
                          Alert.alert('Erreur', err instanceof Error ? err.message : 'Sélection de fichier impossible.');
                        }
                      }}
                    >
                      <Text style={styles.chipText}>
                        {subFile ? `Fichier prêt : ${subFile.name}` : '+ Joindre une photo / PDF'}
                      </Text>
                    </TouchableOpacity>
                  </>
                ) : null}

                <View style={styles.statusActions}>
                  <PrimaryButton
                    title="En cours"
                    variant="outline"
                    onPress={() => handleUpdateProgress('en_cours')}
                    loading={saving}
                  />
                  <PrimaryButton
                    title="Marquer remis"
                    onPress={() => handleUpdateProgress('remis')}
                    loading={saving}
                    icon="checkmark-outline"
                  />
                </View>
              </>
            )}

            <PrimaryButton title="Fermer" variant="secondary" onPress={() => setSelectedHw(null)} />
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
  card: { gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  title: { fontSize: 16, fontWeight: '700', color: Colors.text },
  hintBox: { backgroundColor: Colors.primaryLight, padding: Spacing.md, borderRadius: Radius.sm, gap: 4 },
  correctionBox: { backgroundColor: Colors.successBg, padding: Spacing.md, borderRadius: Radius.sm, gap: 4 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.sm, backgroundColor: Colors.primaryLight },
  chipText: { fontSize: 13, fontWeight: '700', color: Colors.primary },
  statusActions: { flexDirection: 'row', gap: Spacing.sm, justifyContent: 'flex-end' },
});
