import React, { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../../src/lib/auth';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { teacherService } from '../../src/services/teacherService';
import {
  REQUEST_STATUS_LABELS,
  REQUEST_TYPE_LABELS,
  formatDateFr,
} from '../../src/lib/format';
import { Colors, Spacing, Typography } from '../../src/lib/theme';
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
  Student,
  Teacher,
  TeacherAssignment,
  TeacherRequest,
  TeacherRequestType,
} from '../../src/types/database';

export default function TeacherRequestsScreen() {
  const { profile } = useAuth();
  const [teacher, setTeacher] = useState<Teacher | null>(null);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [requests, setRequests] = useState<TeacherRequest[]>([]);
  const [loading, setLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [classId, setClassId] = useState('');
  const [students, setStudents] = useState<Student[]>([]);
  const [studentId, setStudentId] = useState('');
  const [reqType, setReqType] = useState<TeacherRequestType>('fournitures');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const profileId = profile?.id;

  const loadData = useCallback(async () => {
    if (!profileId) return;
    setLoading(true);
    try {
      const t = await teacherService.getMyTeacherRecord(profileId);
      setTeacher(t);
      const [ass, reqs] = await Promise.all([
        teacherService.getMyAssignments(t.id),
        teacherService.getMyRequests(t.id),
      ]);
      setAssignments(ass);
      setRequests(reqs);
      if (ass[0]) setClassId((prev) => prev || ass[0].class_id);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useAsyncLoad(loadData);

  useEffect(() => {
    if (!classId) return;
    teacherService
      .getStudentsInClass(classId)
      .then((list) => {
        setStudents(list);
        setStudentId(list[0]?.id ?? '');
      })
      .catch(() => {});
  }, [classId]);

  const handleCreate = async () => {
    if (!teacher || !classId || !studentId || !title.trim() || !description.trim()) {
      Alert.alert('Champs requis', 'Veuillez sélectionner un élève et saisir le motif.');
      return;
    }
    try {
      setSaving(true);
      await teacherService.createTeacherRequest({
        student_id: studentId,
        class_id: classId,
        teacher_id: teacher.id,
        title: title.trim(),
        description: description.trim(),
        request_type: reqType,
      });
      setModalOpen(false);
      setTitle('');
      setDescription('');
      await loadData();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Envoi impossible.');
    } finally {
      setSaving(false);
    }
  };

  const uniqueClasses = Array.from(
    new Map(assignments.filter((a) => a.classes).map((a) => [a.class_id, a.classes!])).values()
  );

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadData} colors={[Colors.primary]} />}
      >
        <PrimaryButton
          title="Envoyer une demande à un parent"
          icon="hand-left-outline"
          onPress={() => setModalOpen(true)}
          disabled={uniqueClasses.length === 0}
        />

        {requests.length === 0 ? (
          <EmptyState
            icon="hand-left-outline"
            title="Aucune demande envoyée"
            description="Informez un parent d’un besoin scolaire, d’un document à signer ou d’un rendez-vous."
          />
        ) : (
          requests.map((r) => (
            <Card key={r.id} style={{ gap: 6 }}>
              <View style={styles.rowBetween}>
                <StatusBadge label={REQUEST_TYPE_LABELS[r.request_type]} tone="info" />
                <StatusBadge
                  label={REQUEST_STATUS_LABELS[r.status]}
                  tone={r.status === 'resolu' ? 'success' : r.status === 'vu' ? 'info' : 'warning'}
                />
              </View>
              <Text style={styles.title}>{r.title}</Text>
              <Text style={Typography.caption}>
                Élève : {r.students?.full_name} • {r.classes?.name} • {formatDateFr(r.created_at)}
              </Text>
              <Text style={Typography.body}>{r.description}</Text>
              {r.parent_response ? (
                <Text style={[Typography.caption, { color: Colors.success, fontWeight: '600' }]}>
                  Réponse parent : {r.parent_response}
                </Text>
              ) : null}
            </Card>
          ))
        )}
      </ScrollView>

      <AppModal
        visible={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Nouvelle demande au parent"
      >
        <SelectField
          label="Classe"
          required
          value={classId}
          options={uniqueClasses.map((c) => ({ value: c.id, label: c.name }))}
          onChange={setClassId}
        />
        <SelectField
          label="Élève concerné"
          required
          value={studentId}
          options={students.map((s) => ({ value: s.id, label: `${s.full_name} (${s.student_number})` }))}
          onChange={setStudentId}
        />
        <SelectField
          label="Type de demande"
          required
          value={reqType}
          options={[
            { value: 'fournitures', label: REQUEST_TYPE_LABELS.fournitures },
            { value: 'document', label: REQUEST_TYPE_LABELS.document },
            { value: 'reunion', label: REQUEST_TYPE_LABELS.reunion },
            { value: 'comportement', label: REQUEST_TYPE_LABELS.comportement },
            { value: 'autre', label: REQUEST_TYPE_LABELS.autre },
          ]}
          onChange={(v) => setReqType(v as TeacherRequestType)}
        />
        <FormField label="Objet" required value={title} onChangeText={setTitle} />
        <FormField label="Détails de la demande" required value={description} onChangeText={setDescription} multiline />
        <View style={styles.modalFooter}>
          <PrimaryButton title="Annuler" variant="outline" onPress={() => setModalOpen(false)} />
          <PrimaryButton title="Envoyer" onPress={handleCreate} loading={saving} />
        </View>
      </AppModal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 16, fontWeight: '700', color: Colors.text },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
});
