import React, { useCallback, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../../src/lib/auth';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { teacherService } from '../../src/services/teacherService';
import { formatDateFr } from '../../src/lib/format';
import { Colors, Spacing, Typography } from '../../src/lib/theme';
import {
  AppModal,
  Card,
  EmptyState,
  PrimaryButton,
  SectionHeader,
  StatCard,
  StatusBadge,
} from '../../src/components/UI';
import { Announcement, Homework, Student, Teacher, TeacherAssignment } from '../../src/types/database';

export default function TeacherDashboardScreen() {
  const { profile } = useAuth();
  const router = useRouter();
  const [teacher, setTeacher] = useState<Teacher | null>(null);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [publishedCount, setPublishedCount] = useState(0);
  const [homework, setHomework] = useState<Homework[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const [classRoster, setClassRoster] = useState<{ className: string; students: Student[] } | null>(null);

  const profileId = profile?.id;

  const loadData = useCallback(async () => {
    if (!profileId) return;
    setRefreshing(true);
    try {
      const t = await teacherService.getMyTeacherRecord(profileId);
      setTeacher(t);
      const [ass, summary] = await Promise.all([
        teacherService.getMyAssignments(t.id),
        teacherService.getDashboardSummary(t.id),
      ]);
      setAssignments(ass);
      setPublishedCount(summary.publishedHomeworkCount);
      setHomework(summary.recentHomework);
      setAnnouncements(summary.announcements);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setRefreshing(false);
    }
  }, [profileId]);

  useAsyncLoad(loadData);

  const uniqueClasses = Array.from(
    new Map(assignments.filter((a) => a.classes).map((a) => [a.class_id, a.classes!])).values()
  );

  const openClassRoster = async (classId: string, className: string) => {
    try {
      const students = await teacherService.getStudentsInClass(classId);
      setClassRoster({ className, students });
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadData} colors={[Colors.primary]} />}
    >
      <Card style={styles.bannerCard}>
        <Text style={styles.bannerRole}>ESPACE ENSEIGNANT</Text>
        <Text style={styles.bannerName}>Bonjour, {profile?.full_name}</Text>
        <Text style={styles.bannerSub}>
          {teacher?.specialty ? `Spécialité : ${teacher.specialty}` : 'Gestion de vos classes et matières assignées'}
        </Text>
      </Card>

      <View style={styles.statsGrid}>
        <StatCard label="Classes assignées" value={uniqueClasses.length} icon="school-outline" />
        <StatCard
          label="Devoirs publiés"
          value={publishedCount}
          icon="document-text-outline"
          color={Colors.info}
          bgColor={Colors.infoBg}
          onPress={() => router.push('/(teacher)/homework')}
        />
      </View>

      <SectionHeader title="Mes classes et matières" />
      {assignments.length === 0 ? (
        <Card>
          <EmptyState
            title="Aucune classe assignée"
            description="L'administration doit vous affecter à vos classes et matières."
          />
        </Card>
      ) : (
        <View style={styles.stack}>
          {assignments.map((a) => (
            <Card
              key={a.id}
              style={styles.itemCard}
              onPress={() => openClassRoster(a.class_id, a.classes?.name ?? 'Classe')}
            >
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemTitle}>{a.classes?.name}</Text>
                  <Text style={Typography.caption}>Matière : {a.subjects?.name}</Text>
                </View>
                <StatusBadge label="Voir élèves" tone="info" />
              </View>
            </Card>
          ))}
        </View>
      )}

      <SectionHeader
        title="Devoirs récents"
        actionLabel="Gérer"
        onAction={() => router.push('/(teacher)/homework')}
      />
      {homework.length === 0 ? (
        <Card>
          <EmptyState title="Aucun devoir créé" />
        </Card>
      ) : (
        <View style={styles.stack}>
          {homework.slice(0, 3).map((hw) => (
            <Card key={hw.id} style={styles.itemCard}>
              <Text style={styles.itemTitle}>{hw.title}</Text>
              <Text style={Typography.caption}>
                {hw.subjects?.name} • {hw.classes?.name} • Échéance {formatDateFr(hw.deadline)}
              </Text>
            </Card>
          ))}
        </View>
      )}

      <SectionHeader title="Annonces de l'école" />
      {announcements.length === 0 ? (
        <Card>
          <EmptyState title="Aucune annonce récente" />
        </Card>
      ) : (
        <View style={styles.stack}>
          {announcements.map((a) => (
            <Card key={a.id} style={styles.itemCard}>
              <Text style={styles.itemTitle}>{a.title}</Text>
              <Text style={Typography.caption} numberOfLines={2}>
                {a.description}
              </Text>
            </Card>
          ))}
        </View>
      )}

      <AppModal
        visible={Boolean(classRoster)}
        onClose={() => setClassRoster(null)}
        title={`Élèves — ${classRoster?.className ?? ''}`}
      >
        {classRoster?.students.length === 0 ? (
          <Text style={Typography.caption}>Aucun élève inscrit dans cette classe.</Text>
        ) : (
          classRoster?.students.map((st) => (
            <Text key={st.id} style={Typography.body}>
              • {st.full_name} ({st.student_number})
            </Text>
          ))
        )}
        <View style={{ marginTop: Spacing.sm }}>
          <PrimaryButton title="Fermer" onPress={() => setClassRoster(null)} />
        </View>
      </AppModal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, paddingBottom: Spacing.xxl },
  bannerCard: {
    backgroundColor: Colors.primaryDark,
    borderColor: Colors.primary,
    gap: 4,
  },
  bannerRole: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, color: Colors.primaryLight },
  bannerName: { fontSize: 21, fontWeight: '800', color: '#FFFFFF' },
  bannerSub: { fontSize: 13, color: '#DCEEE3' },
  statsGrid: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.lg },
  stack: { gap: Spacing.sm },
  itemCard: { padding: Spacing.md, gap: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  itemTitle: { fontSize: 15, fontWeight: '700', color: Colors.text },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center' },
  modalScroll: { padding: Spacing.lg },
});
