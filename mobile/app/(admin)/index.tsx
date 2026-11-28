import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { adminService } from '../../src/services/adminService';
import { sharedService } from '../../src/services/sharedService';
import { formatDateFr, EVENT_TYPE_LABELS } from '../../src/lib/format';
import { useAuth } from '../../src/lib/auth';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { Colors, Radius, Spacing, Typography } from '../../src/lib/theme';
import {
  Card,
  EmptyState,
  PrimaryButton,
  SectionHeader,
  StatCard,
  StatusBadge,
} from '../../src/components/UI';
import { AdminDashboardStats, Announcement, SchoolEvent } from '../../src/types/database';

export default function AdminDashboardScreen() {
  const { profile } = useAuth();
  const router = useRouter();
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [recentHomework, setRecentHomework] = useState<
    { id: string; title: string; deadline: string; status: string; classes?: { name: string }; subjects?: { name: string } }[]
  >([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [events, setEvents] = useState<SchoolEvent[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async () => {
    setRefreshing(true);
    try {
      const [st, hw, ann, ev] = await Promise.all([
        adminService.getDashboardStats(),
        adminService.getRecentHomework(4),
        sharedService.getAnnouncements(),
        sharedService.getSchoolEvents(),
      ]);
      setStats(st);
      setRecentHomework(hw as unknown as typeof recentHomework);
      setAnnouncements(ann.slice(0, 4));
      setEvents(ev.filter((e) => e.event_date >= new Date().toISOString().slice(0, 10)).slice(0, 4));
    } catch {
      // Errors handled gracefully
    } finally {
      setRefreshing(false);
    }
  }, []);

  useAsyncLoad(loadData);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadData} colors={[Colors.primary]} />}
    >
      <Card style={styles.bannerCard}>
        <Text style={styles.bannerRole}>ESPACE DIRECTION & ADMINISTRATION</Text>
        <Text style={styles.bannerName}>Bonjour, {profile?.full_name}</Text>
        <Text style={styles.bannerSub}>
          Pilotage des comptes, matières, classes, présences et communication scolaire
        </Text>
      </Card>

      {stats && stats.pending_reset_requests > 0 ? (
        <Card style={styles.alertCard}>
          <Text style={styles.alertTitle}>
            {stats.pending_reset_requests} demande(s) de réinitialisation de mot de passe en attente
          </Text>
          <PrimaryButton
            title="Traiter les demandes"
            variant="outline"
            onPress={() => router.push('/(admin)/users')}
          />
        </Card>
      ) : null}

      <SectionHeader title="Actions rapides" />
      <View style={styles.quickGrid}>
        {[
          { label: 'Élèves & Comptes', icon: 'person-add-outline' as const, route: '/(admin)/users' as const },
          { label: 'Matières & Profs', icon: 'book-outline' as const, route: '/(admin)/academics' as const },
          { label: 'Annonces & Dates', icon: 'megaphone-outline' as const, route: '/(admin)/communication' as const },
        ].map((q) => (
          <TouchableOpacity key={q.label} style={styles.quickItem} onPress={() => router.push(q.route)}>
            <Ionicons name={q.icon} size={20} color={Colors.primary} />
            <Text style={styles.quickLabel} numberOfLines={1}>
              {q.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.statsGrid}>
        <StatCard
          label="Élèves inscrits"
          value={stats?.total_students ?? '—'}
          icon="person-outline"
          onPress={() => router.push('/(admin)/users')}
        />
        <StatCard
          label="Parents actifs"
          value={stats?.total_parents ?? '—'}
          icon="people-outline"
          color={Colors.info}
          bgColor={Colors.infoBg}
          onPress={() => router.push('/(admin)/users')}
        />
        <StatCard
          label="Enseignants"
          value={stats?.total_teachers ?? '—'}
          icon="briefcase-outline"
          color={Colors.accent}
          bgColor={Colors.accentLight}
          onPress={() => router.push('/(admin)/users')}
        />
        <StatCard
          label="Classes actives"
          value={stats?.total_classes ?? '—'}
          icon="school-outline"
          onPress={() => router.push('/(admin)/academics')}
        />
      </View>

      <SectionHeader title="Présences du jour" />
      <Card>
        <View style={styles.attendanceRow}>
          <View style={styles.attCell}>
            <Text style={[styles.attCount, { color: Colors.success }]}>
              {stats?.attendance_today.present ?? 0}
            </Text>
            <Text style={Typography.caption}>Présents</Text>
          </View>
          <View style={styles.attCell}>
            <Text style={[styles.attCount, { color: Colors.danger }]}>
              {stats?.attendance_today.absent ?? 0}
            </Text>
            <Text style={Typography.caption}>Absents</Text>
          </View>
          <View style={styles.attCell}>
            <Text style={[styles.attCount, { color: Colors.warning }]}>
              {stats?.attendance_today.en_retard ?? 0}
            </Text>
            <Text style={Typography.caption}>En retard</Text>
          </View>
        </View>
      </Card>

      <SectionHeader
        title="Devoirs récents"
        actionLabel="Voir classes"
        onAction={() => router.push('/(admin)/academics')}
      />
      {recentHomework.length === 0 ? (
        <Card>
          <EmptyState title="Aucun devoir récent" />
        </Card>
      ) : (
        <View style={styles.stack}>
          {recentHomework.map((hw) => (
            <Card key={hw.id} style={styles.compactCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.itemTitle} numberOfLines={1}>
                  {hw.title}
                </Text>
                <StatusBadge
                  label={hw.status === 'publie' ? 'Publié' : hw.status === 'archive' ? 'Archivé' : 'Brouillon'}
                  tone={hw.status === 'publie' ? 'success' : 'neutral'}
                />
              </View>
              <Text style={Typography.caption}>
                {hw.subjects?.name ?? 'Matière'} • {hw.classes?.name ?? 'Classe'} • Échéance {formatDateFr(hw.deadline)}
              </Text>
            </Card>
          ))}
        </View>
      )}

      <SectionHeader
        title="Annonces récentes"
        actionLabel="Gérer"
        onAction={() => router.push('/(admin)/communication')}
      />
      {announcements.length === 0 ? (
        <Card>
          <EmptyState title="Aucune annonce publiée" />
        </Card>
      ) : (
        <View style={styles.stack}>
          {announcements.map((a) => (
            <Card key={a.id} style={styles.compactCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.itemTitle} numberOfLines={1}>
                  {a.title}
                </Text>
                <StatusBadge
                  label={a.status === 'publie' ? 'Publiée' : a.status === 'archive' ? 'Archivée' : 'Brouillon'}
                  tone={a.status === 'publie' ? 'success' : 'warning'}
                />
              </View>
              <Text style={Typography.caption} numberOfLines={2}>
                {a.description}
              </Text>
            </Card>
          ))}
        </View>
      )}

      <SectionHeader
        title="Événements à venir"
        actionLabel="Calendrier"
        onAction={() => router.push('/(admin)/communication')}
      />
      {events.length === 0 ? (
        <Card>
          <EmptyState title="Aucun événement à venir" />
        </Card>
      ) : (
        <View style={styles.stack}>
          {events.map((ev) => (
            <Card key={ev.id} style={styles.compactCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.itemTitle}>{ev.title}</Text>
                <StatusBadge label={EVENT_TYPE_LABELS[ev.event_type]} tone="info" />
              </View>
              <Text style={Typography.caption}>Date : {formatDateFr(ev.event_date)}</Text>
            </Card>
          ))}
        </View>
      )}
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
  bannerSub: { fontSize: 13, color: '#DCEEE3', lineHeight: 18 },
  quickGrid: { flexDirection: 'row', gap: Spacing.sm },
  quickItem: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xs,
    alignItems: 'center',
    gap: 6,
  },
  quickLabel: { fontSize: 12, fontWeight: '700', color: Colors.text, textAlign: 'center' },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.md,
    marginTop: Spacing.lg,
  },
  alertCard: {
    marginTop: Spacing.md,
    backgroundColor: Colors.warningBg,
    borderColor: Colors.warning,
    gap: Spacing.sm,
  },
  alertTitle: { fontSize: 14, fontWeight: '700', color: Colors.warning },
  attendanceRow: { flexDirection: 'row', justifyContent: 'space-around' },
  attCell: { alignItems: 'center', gap: 2 },
  attCount: { fontSize: 22, fontWeight: '700' },
  stack: { gap: Spacing.sm },
  compactCard: { padding: Spacing.md, gap: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  itemTitle: { fontSize: 15, fontWeight: '700', color: Colors.text, flex: 1 },
});
