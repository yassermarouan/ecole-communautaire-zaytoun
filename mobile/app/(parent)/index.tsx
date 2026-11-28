import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../src/lib/auth';
import { useParent } from '../../src/lib/parentContext';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { CACHE_KEYS, getCached } from '../../src/lib/cache';
import { parentService } from '../../src/services/parentService';
import { sharedService } from '../../src/services/sharedService';
import { SUBMISSION_STATUS_LABELS, formatDateFr } from '../../src/lib/format';
import { Colors, Radius, Spacing, Typography } from '../../src/lib/theme';
import {
  Card,
  EmptyState,
  LoadingScreen,
  SectionHeader,
  StatusBadge,
} from '../../src/components/UI';
import {
  Announcement,
  AttendanceRecord,
  GradeRecord,
  Homework,
  HomeworkSubmission,
  TeacherRequest,
} from '../../src/types/database';

export default function ParentDashboardScreen() {
  const { profile } = useAuth();
  const { selectedChild, loading: childrenLoading, refreshChildren } = useParent();
  const router = useRouter();

  const [homework, setHomework] = useState<Homework[]>([]);
  const [submissions, setSubmissions] = useState<Record<string, HomeworkSubmission>>({});
  const [grades, setGrades] = useState<GradeRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [requests, setRequests] = useState<TeacherRequest[]>([]);
  const [news, setNews] = useState<Announcement[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const studentId = selectedChild?.student.id;
  const classId = selectedChild?.student.class_id;

  const loadDashboard = useCallback(async () => {
    if (!studentId) return;
    const cachedHw = classId
      ? getCached<{ homework: Homework[]; submissionsByHomework: Record<string, HomeworkSubmission> }>(
          CACHE_KEYS.childHomework(classId, studentId)
        )
      : undefined;
    const cachedGr = getCached<GradeRecord[]>(CACHE_KEYS.childGrades(studentId));
    const cachedAtt = getCached<AttendanceRecord[]>(CACHE_KEYS.childAttendance(studentId));
    const cachedReq = getCached<TeacherRequest[]>(CACHE_KEYS.childRequests(studentId));
    const cachedNews = getCached<Announcement[]>(CACHE_KEYS.publishedNews);

    if (cachedHw) {
      setHomework(cachedHw.homework);
      setSubmissions(cachedHw.submissionsByHomework);
    }
    if (cachedGr) setGrades(cachedGr);
    if (cachedAtt) setAttendance(cachedAtt);
    if (cachedReq) setRequests(cachedReq);
    if (cachedNews) setNews(cachedNews.slice(0, 3));

    const hasAllCached = Boolean(cachedGr && cachedAtt && cachedReq && cachedNews);
    if (!hasAllCached) setRefreshing(true);
    try {
      const [hwData, gr, att, reqs, ann] = await Promise.all([
        classId
          ? parentService.getChildHomework(classId, studentId)
          : Promise.resolve({ homework: [], submissionsByHomework: {} }),
        parentService.getChildGrades(studentId),
        parentService.getChildAttendance(studentId),
        parentService.getChildTeacherRequests(studentId),
        sharedService.getPublishedNews(),
      ]);
      setHomework(hwData.homework);
      setSubmissions(hwData.submissionsByHomework);
      setGrades(gr);
      setAttendance(att);
      setRequests(reqs);
      setNews(ann.slice(0, 3));
    } finally {
      setRefreshing(false);
    }
  }, [studentId, classId]);

  useAsyncLoad(loadDashboard);

  if (childrenLoading && !selectedChild) {
    return <LoadingScreen message="Chargement des profils enfants..." />;
  }

  const st = selectedChild?.student;
  const absencesCount = attendance.filter((a) => a.status === 'absent').length;
  const lateCount = attendance.filter((a) => a.status === 'en_retard').length;
  const presentCount = attendance.filter((a) => a.status === 'present').length;
  const pendingReqs = requests.filter((r) => r.status === 'en_attente').length;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            await refreshChildren();
            await loadDashboard();
          }}
          colors={[Colors.primary]}
        />
      }
    >
      <Text style={Typography.title}>Bienvenue, {profile?.full_name}</Text>
      <Text style={[Typography.caption, { marginBottom: Spacing.md }]}>
        Espace Parent — Suivez chacun de vos enfants individuellement
      </Text>

      {!st ? (
        <Card>
          <EmptyState
            icon="people-outline"
            title="Aucun enfant associé"
            description="Veuillez contacter l'administration pour relier votre compte à vos enfants."
          />
        </Card>
      ) : (
        <>
          <Card style={styles.profileCard}>
            <Text style={styles.roleTag}>FICHE ENFANT ({selectedChild.relationship.toUpperCase()})</Text>
            <Text style={styles.childName}>{st.full_name}</Text>
            <Text style={styles.childMeta}>
              {st.academic_levels?.name ?? 'Niveau primaire'} • {st.classes?.name ?? 'Classe non attribuée'}
            </Text>
            <Text style={styles.massarLine}>
              N° élève : {st.student_number} {st.massar_code ? `• Massar : ${st.massar_code}` : ''}
            </Text>
          </Card>

          {pendingReqs > 0 ? (
            <Card style={styles.reqAlert} onPress={() => router.push('/(parent)/requests')}>
              <Text style={styles.reqAlertText}>
                {pendingReqs} demande(s) d’enseignant(s) en attente pour {st.full_name} →
              </Text>
            </Card>
          ) : null}

          <SectionHeader
            title="Matières & Enseignants"
            actionLabel="Emploi du temps"
            onAction={() => router.push('/(parent)/timetable')}
          />
          {selectedChild.teachers.length === 0 ? (
            <Card>
              <EmptyState title="Aucun enseignant affecté à cette classe" />
            </Card>
          ) : (
            <View style={styles.stack}>
              {selectedChild.teachers.map((t, i) => (
                <Card key={`${t.id}-${t.subject_name}-${i}`} style={styles.compactCard}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{t.subject_name}</Text>
                      <Text style={Typography.caption}>Enseignant : {t.full_name}</Text>
                    </View>
                    {t.id ? (
                      <TouchableOpacity
                        style={styles.contactChip}
                        onPress={() =>
                          router.push({ pathname: '/chat/[userId]', params: { userId: t.id, name: t.full_name } })
                        }
                      >
                        <Ionicons name="chatbubble-outline" size={14} color={Colors.primary} />
                        <Text style={styles.contactChipText}>Écrire</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </Card>
              ))}
            </View>
          )}

          <SectionHeader
            title="Devoirs à faire"
            actionLabel="Tous les devoirs"
            onAction={() => router.push('/(parent)/homework')}
          />
          {homework.length === 0 ? (
            <Card>
              <EmptyState title="Aucun devoir en cours" />
            </Card>
          ) : (
            <View style={styles.stack}>
              {homework.slice(0, 3).map((hw) => {
                const subStatus = submissions[hw.id]?.status ?? 'a_faire';
                return (
                  <Card key={hw.id} onPress={() => router.push('/(parent)/homework')} style={styles.compactCard}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.itemTitle} numberOfLines={1}>
                        {hw.title}
                      </Text>
                      <StatusBadge
                        label={SUBMISSION_STATUS_LABELS[subStatus]}
                        tone={subStatus === 'corrige' ? 'success' : subStatus === 'remis' ? 'info' : 'warning'}
                      />
                    </View>
                    <Text style={Typography.caption}>
                      {hw.subjects?.name} • Pour le {formatDateFr(hw.deadline)}
                    </Text>
                  </Card>
                );
              })}
            </View>
          )}

          <SectionHeader
            title="Résumé des présences"
            actionLabel="Historique"
            onAction={() => router.push('/(parent)/progress')}
          />
          <Card>
            <View style={styles.attRow}>
              <View style={styles.attItem}>
                <Text style={[styles.attNum, { color: Colors.success }]}>{presentCount}</Text>
                <Text style={Typography.caption}>Présences</Text>
              </View>
              <View style={styles.attItem}>
                <Text style={[styles.attNum, { color: Colors.danger }]}>{absencesCount}</Text>
                <Text style={Typography.caption}>Absences</Text>
              </View>
              <View style={styles.attItem}>
                <Text style={[styles.attNum, { color: Colors.warning }]}>{lateCount}</Text>
                <Text style={Typography.caption}>Retards</Text>
              </View>
            </View>
          </Card>

          <SectionHeader
            title="Dernières notes"
            actionLabel="Voir tout"
            onAction={() => router.push('/(parent)/progress')}
          />
          {grades.length === 0 ? (
            <Card>
              <EmptyState title="Aucune note publiée pour le moment" />
            </Card>
          ) : (
            <View style={styles.stack}>
              {grades.slice(0, 3).map((g) => (
                <Card key={g.id} style={styles.compactCard}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{g.subjects?.name}</Text>
                      <Text style={Typography.caption}>{g.evaluations?.title}</Text>
                    </View>
                    <StatusBadge
                      label={`${g.grade}/${g.evaluations?.max_score ?? 20}`}
                      tone="success"
                    />
                  </View>
                </Card>
              ))}
            </View>
          )}

          <SectionHeader
            title="Nouveautés de l'école"
            actionLabel="Voir tout"
            onAction={() => router.push('/(parent)/nouveautes')}
          />
          {news.length === 0 ? (
            <Card>
              <EmptyState title="Aucune nouveauté récente" />
            </Card>
          ) : (
            <View style={styles.stack}>
              {news.map((a) => (
                <Card key={a.id} style={styles.compactCard} onPress={() => router.push('/(parent)/nouveautes')}>
                  <Text style={styles.itemTitle}>{a.title}</Text>
                  <Text style={Typography.caption} numberOfLines={2}>
                    {a.description}
                  </Text>
                </Card>
              ))}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, paddingBottom: Spacing.xxl },
  profileCard: {
    backgroundColor: Colors.primaryDark,
    borderColor: Colors.primary,
    gap: 4,
  },
  roleTag: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, color: Colors.primaryLight },
  childName: { fontSize: 21, fontWeight: '800', color: '#FFFFFF' },
  childMeta: { fontSize: 14, color: Colors.primaryLight, fontWeight: '600' },
  massarLine: { fontSize: 12, color: '#DCEEE3', marginTop: 2 },
  reqAlert: {
    marginTop: Spacing.md,
    backgroundColor: Colors.warningBg,
    borderColor: Colors.warning,
  },
  reqAlertText: { fontSize: 14, fontWeight: '700', color: Colors.warning },
  stack: { gap: Spacing.sm },
  compactCard: { padding: Spacing.md, gap: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  itemTitle: { fontSize: 15, fontWeight: '700', color: Colors.text, flex: 1 },
  contactChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.full,
  },
  contactChipText: { fontSize: 12, fontWeight: '700', color: Colors.primary },
  attRow: { flexDirection: 'row', justifyContent: 'space-around' },
  attItem: { alignItems: 'center', gap: 2 },
  attNum: { fontSize: 22, fontWeight: '700' },
});
