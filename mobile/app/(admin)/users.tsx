import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../src/lib/auth';
import { adminService } from '../../src/services/adminService';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { usePaginatedList } from '../../src/lib/usePaginatedList';
import { ATTENDANCE_STATUS_LABELS, formatDateFr, formatStudentClassName } from '../../src/lib/format';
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
import {
  AcademicLevel,
  AttendanceRecord,
  GradeRecord,
  ParentStudentLink,
  PasswordResetRequest,
  Profile,
  SchoolClass,
  Student,
  Teacher,
  TeacherAssignment,
} from '../../src/types/database';

type TabKey = 'students' | 'parents' | 'teachers' | 'admins' | 'resets';

export default function AdminUsersScreen() {
  const router = useRouter();
  const { profile: currentProfile } = useAuth();
  const [tab, setTab] = useState<TabKey>('students');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterClassId, setFilterClassId] = useState<string>('all');
  const [filterStudentsReviewOnly, setFilterStudentsReviewOnly] = useState(false);
  const [filterParentsReviewOnly, setFilterParentsReviewOnly] = useState(false);

  const [studentLinksMap, setStudentLinksMap] = useState<Record<string, ParentStudentLink[]>>({});
  const [parentLinksMap, setParentLinksMap] = useState<Record<string, ParentStudentLink[]>>({});
  const [teacherAssignmentsMap, setTeacherAssignmentsMap] = useState<
    Record<string, TeacherAssignment[]>
  >({});
  const [pendingResetsCount, setPendingResetsCount] = useState(0);

  // Lazy reference data for filters and modals
  const [levels, setLevels] = useState<AcademicLevel[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [pickerParents, setPickerParents] = useState<Profile[]>([]);
  const [pickerStudents, setPickerStudents] = useState<Student[]>([]);

  // Student Modal (no login needed for students)
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [stNumber, setStNumber] = useState('');
  const [stMassar, setStMassar] = useState('');
  const [stName, setStName] = useState('');
  const [stDob, setStDob] = useState('');
  const [stGender, setStGender] = useState<'M' | 'F' | ''>('M');
  const [stLevelId, setStLevelId] = useState('');
  const [stClassId, setStClassId] = useState('');

  // Student Academic Record Modal
  const [recordStudent, setRecordStudent] = useState<Student | null>(null);
  const [recordData, setRecordData] = useState<{ grades: GradeRecord[]; attendance: AttendanceRecord[] } | null>(null);

  // Account Modal (Parent / Teacher / Admin)
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<Profile | null>(null);
  const [uRole, setURole] = useState<'parent' | 'teacher' | 'admin'>('parent');
  const [uUsername, setUUsername] = useState('');
  const [uFullName, setUFullName] = useState('');
  const [uFullNameFr, setUFullNameFr] = useState('');
  const [uParentType, setUParentType] = useState<'mother' | 'father' | ''>('mother');
  const [uPhone, setUPhone] = useState('');
  const [uCin, setUCin] = useState('');
  const [uAddress, setUAddress] = useState('');
  const [uOccupation, setUOccupation] = useState('');
  const [uPassword, setUPassword] = useState('');
  const [uSpecialty, setUSpecialty] = useState('');

  // Link Parent <-> Student Modal
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkParentId, setLinkParentId] = useState('');
  const [linkStudentId, setLinkStudentId] = useState('');
  const [linkRelation, setLinkRelation] = useState<'Père' | 'Mère' | 'Tuteur légal' | 'Parent'>('Père');

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState<{ id: string; label: string } | null>(null);
  const [newPwd, setNewPwd] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const refreshPendingResetsCount = useCallback(async () => {
    try {
      const count = await adminService.getPendingResetCount();
      setPendingResetsCount(count);
    } catch {
      // Ignore badge count failure
    }
  }, []);

  useAsyncLoad(refreshPendingResetsCount);

  useEffect(() => {
    adminService.getClasses().then(setClasses).catch(() => {});
  }, []);

  const studentsPager = usePaginatedList<Student>({
    pageSize: 25,
    enabled: tab === 'students',
    deps: [filterClassId, filterStudentsReviewOnly, debouncedSearch],
    fetcher: useCallback(
      async ({ offset, limit }) => {
        const res = await adminService.getStudentsPage({
          offset,
          limit,
          includeArchived: true,
          classId: filterClassId,
          search: debouncedSearch,
          needsReviewOnly: filterStudentsReviewOnly,
        });
        const links = await adminService.getLinksForStudentIds(res.items.map((s) => s.id));
        setStudentLinksMap((prev) => {
          const next = offset === 0 ? {} : { ...prev };
          for (const st of res.items) next[st.id] = [];
          for (const lk of links) {
            (next[lk.student_id] ??= []).push(lk);
          }
          return next;
        });
        return res;
      },
      [filterClassId, filterStudentsReviewOnly, debouncedSearch]
    ),
  });

  const parentsPager = usePaginatedList<Profile>({
    pageSize: 25,
    enabled: tab === 'parents',
    deps: [filterParentsReviewOnly, debouncedSearch],
    fetcher: useCallback(
      async ({ offset, limit }) => {
        const res = await adminService.getProfilesPage('parent', {
          offset,
          limit,
          search: debouncedSearch,
          needsReviewOnly: filterParentsReviewOnly,
        });
        const links = await adminService.getLinksForParentIds(res.items.map((p) => p.id));
        setParentLinksMap((prev) => {
          const next = offset === 0 ? {} : { ...prev };
          for (const p of res.items) next[p.id] = [];
          for (const lk of links) {
            (next[lk.parent_id] ??= []).push(lk);
          }
          return next;
        });
        return res;
      },
      [filterParentsReviewOnly, debouncedSearch]
    ),
  });

  const teachersPager = usePaginatedList<Teacher>({
    pageSize: 25,
    enabled: tab === 'teachers',
    deps: [debouncedSearch],
    fetcher: useCallback(
      async ({ offset, limit }) => {
        const res = await adminService.getTeachersPage({
          offset,
          limit,
          search: debouncedSearch,
        });
        const assigns = await adminService.getAssignmentsForTeacherIds(res.items.map((t) => t.id));
        setTeacherAssignmentsMap((prev) => {
          const next = offset === 0 ? {} : { ...prev };
          for (const t of res.items) next[t.id] = [];
          for (const a of assigns) {
            (next[a.teacher_id] ??= []).push(a);
          }
          return next;
        });
        return res;
      },
      [debouncedSearch]
    ),
  });

  const adminsPager = usePaginatedList<Profile>({
    pageSize: 25,
    enabled: tab === 'admins',
    deps: [debouncedSearch],
    fetcher: useCallback(
      ({ offset, limit }) =>
        adminService.getProfilesPage('admin', { offset, limit, search: debouncedSearch }),
      [debouncedSearch]
    ),
  });

  const resetsPager = usePaginatedList<PasswordResetRequest>({
    pageSize: 20,
    enabled: tab === 'resets',
    deps: [debouncedSearch],
    fetcher: useCallback(
      ({ offset, limit }) =>
        adminService.getPasswordResetRequestsPage({ offset, limit, search: debouncedSearch }),
      [debouncedSearch]
    ),
  });

  const refreshActiveTab = useCallback(async () => {
    if (tab === 'students') await studentsPager.refresh();
    else if (tab === 'parents') await parentsPager.refresh();
    else if (tab === 'teachers') await teachersPager.refresh();
    else if (tab === 'admins') await adminsPager.refresh();
    else await Promise.all([resetsPager.refresh(), refreshPendingResetsCount()]);
  }, [tab, studentsPager, parentsPager, teachersPager, adminsPager, resetsPager, refreshPendingResetsCount]);

  const ensureLevelsAndClasses = async () => {
    const [lvl, cls] = await Promise.all([
      levels.length > 0 ? Promise.resolve(levels) : adminService.getAcademicLevels(),
      classes.length > 0 ? Promise.resolve(classes) : adminService.getClasses(),
    ]);
    setLevels(lvl);
    setClasses(cls);
    return { lvl, cls };
  };

  const openLinkModal = async (presetParentId?: string, presetStudentId?: string) => {
    try {
      const [par, st] = await Promise.all([
        pickerParents.length > 0 ? Promise.resolve(pickerParents) : adminService.getProfiles('parent'),
        pickerStudents.length > 0 ? Promise.resolve(pickerStudents) : adminService.getStudents(false),
      ]);
      setPickerParents(par);
      setPickerStudents(st);
      setLinkParentId(presetParentId ?? par[0]?.id ?? '');
      setLinkStudentId(presetStudentId ?? st[0]?.id ?? '');
      setLinkModalOpen(true);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    }
  };

  const openStudentForm = async (student?: Student) => {
    try {
      const { lvl } = await ensureLevelsAndClasses();
      if (student) {
        setEditingStudent(student);
        setStNumber(student.student_number);
        setStMassar(student.massar_code ?? '');
        setStName(student.full_name);
        setStDob(student.date_of_birth ?? '');
        setStGender(student.gender ?? '');
        setStLevelId(student.academic_level_id);
        setStClassId(student.class_id ?? '');
      } else {
        setEditingStudent(null);
        setStNumber(`ZYT-${new Date().getFullYear()}-${String(studentsPager.items.length + 1).padStart(3, '0')}`);
        setStMassar('');
        setStName('');
        setStDob('2019-01-01');
        setStGender('M');
        setStLevelId(lvl[0]?.id ?? '');
        setStClassId('');
      }
      setStudentModalOpen(true);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    }
  };

  const handleSaveStudent = async () => {
    if (!stName.trim() || !stNumber.trim() || !stLevelId) {
      Alert.alert('Champs requis', "Veuillez renseigner le matricule, le nom complet et le niveau.");
      return;
    }
    try {
      setSaving(true);
      await adminService.saveStudent({
        id: editingStudent?.id,
        student_number: stNumber.trim(),
        massar_code: stMassar.trim() || null,
        full_name: stName.trim(),
        date_of_birth: stDob.trim() || null,
        gender: stGender === 'M' || stGender === 'F' ? stGender : null,
        academic_level_id: stLevelId,
        class_id: stClassId || null,
      });
      setStudentModalOpen(false);
      setPickerStudents([]);
      await refreshActiveTab();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const openStudentRecord = async (student: Student) => {
    setRecordStudent(student);
    setRecordData(null);
    try {
      const data = await adminService.getStudentGradesAndAttendance(student.id);
      setRecordData(data as unknown as { grades: GradeRecord[]; attendance: AttendanceRecord[] });
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Impossible de charger le dossier.');
    }
  };

  const openUserForm = (role: 'parent' | 'teacher' | 'admin', profile?: Profile, specialty?: string | null) => {
    setURole(role);
    if (profile) {
      setEditingUser(profile);
      setUUsername(profile.username);
      setUFullName(profile.full_name);
      setUFullNameFr(profile.full_name_fr ?? '');
      setUParentType(profile.parent_type ?? '');
      setUPhone(profile.phone ?? '');
      setUCin(profile.cin ?? '');
      setUAddress(profile.address ?? '');
      setUOccupation(profile.occupation ?? '');
      setUPassword('');
      setUSpecialty(specialty ?? '');
    } else {
      setEditingUser(null);
      setUUsername('');
      setUFullName('');
      setUFullNameFr('');
      setUParentType(role === 'parent' ? 'mother' : '');
      setUPhone('');
      setUCin('');
      setUAddress('');
      setUOccupation('');
      setUPassword('');
      setUSpecialty('');
    }
    setUserModalOpen(true);
  };

  const handleSaveUser = async () => {
    if (!uFullName.trim() || !uUsername.trim()) {
      Alert.alert('Champs requis', "Nom d'utilisateur et nom complet obligatoires.");
      return;
    }
    if (!editingUser && uPassword.length < 8) {
      Alert.alert('Mot de passe invalide', 'Le mot de passe initial doit contenir au moins 8 caractères.');
      return;
    }
    try {
      setSaving(true);
      const parentFields =
        uRole === 'parent'
          ? {
              parent_type: (uParentType === 'mother' || uParentType === 'father' ? uParentType : null) as
                | 'mother'
                | 'father'
                | null,
              full_name_fr: uFullNameFr.trim() || undefined,
              cin: uCin.trim() || undefined,
              address: uAddress.trim() || undefined,
              occupation: uOccupation.trim() || undefined,
            }
          : {};
      if (editingUser) {
        await adminService.updateUser({
          user_id: editingUser.id,
          full_name: uFullName.trim(),
          username: uUsername.trim(),
          phone: uPhone.trim() || undefined,
          specialty: uRole === 'teacher' ? uSpecialty.trim() : undefined,
          ...parentFields,
        });
      } else {
        await adminService.createUser({
          username: uUsername.trim(),
          full_name: uFullName.trim(),
          role: uRole,
          password: uPassword,
          phone: uPhone.trim() || undefined,
          specialty: uRole === 'teacher' ? uSpecialty.trim() : undefined,
          ...parentFields,
        });
      }
      setUserModalOpen(false);
      setPickerParents([]);
      await refreshActiveTab();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Opération impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async () => {
    if (!resetTarget || newPwd.length < 8) {
      Alert.alert('Erreur', 'Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    try {
      setSaving(true);
      await adminService.resetUserPassword(resetTarget.id, newPwd);
      setResetTarget(null);
      setNewPwd('');
      Alert.alert('Succès', 'Mot de passe réinitialisé.');
      await Promise.all([refreshActiveTab(), refreshPendingResetsCount()]);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Échec réinitialisation.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (prof: Profile) => {
    try {
      await adminService.toggleUserActive(prof.id, !prof.is_active);
      await refreshActiveTab();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Modification impossible.');
    }
  };

  const handleDeleteUser = (prof: Profile, detailMessage: string) => {
    Alert.alert(
      'Supprimer le compte ?',
      `Supprimer définitivement ${prof.full_name} (${prof.username}) ? ${detailMessage}`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: async () => {
            try {
              setSaving(true);
              await adminService.deleteUser(prof.id);
              await Promise.all([refreshActiveTab(), refreshPendingResetsCount()]);
            } catch (err) {
              Alert.alert('Erreur', err instanceof Error ? err.message : 'Suppression impossible.');
            } finally {
              setSaving(false);
            }
          },
        },
      ]
    );
  };

  const handleDeleteStudent = (st: Student) => {
    Alert.alert(
      'Supprimer l’élève ?',
      `Supprimer définitivement ${st.full_name} (N° ${st.student_number}) ainsi que ses notes, présences et liens parents ? Cette action est irréversible.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: async () => {
            try {
              setSaving(true);
              await adminService.deleteStudent(st.id);
              await refreshActiveTab();
            } catch (err) {
              Alert.alert('Erreur', err instanceof Error ? err.message : 'Suppression impossible.');
            } finally {
              setSaving(false);
            }
          },
        },
      ]
    );
  };

  const handleCreateLink = async () => {
    if (!linkParentId || !linkStudentId) {
      Alert.alert('Champs requis', 'Sélectionnez un parent et un élève.');
      return;
    }
    try {
      setSaving(true);
      await adminService.linkParentStudent(linkParentId, linkStudentId, linkRelation);
      setLinkModalOpen(false);
      await refreshActiveTab();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Liaison impossible.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.tabsBar}>
        {(
          [
            ['students', 'Élèves'],
            ['parents', 'Parents'],
            ['teachers', 'Enseignants'],
            ['admins', 'Admins'],
            ['resets', `Demandes (${pendingResetsCount})`],
          ] as [TabKey, string][]
        ).map(([key, label]) => (
          <TouchableOpacity
            key={key}
            style={[styles.tabPill, tab === key && styles.tabPillActive]}
            onPress={() => setTab(key)}
          >
            <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.toolbar}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Rechercher par nom, matricule ou identifiant..."
          placeholderTextColor={Colors.textMuted}
          style={styles.searchInput}
        />
        {tab === 'students' ? (
          <TouchableOpacity style={styles.addBtn} onPress={() => void openStudentForm()}>
            <Ionicons name="add" size={22} color="#FFFFFF" />
          </TouchableOpacity>
        ) : tab === 'parents' ? (
          <TouchableOpacity style={styles.addBtn} onPress={() => openUserForm('parent')}>
            <Ionicons name="add" size={22} color="#FFFFFF" />
          </TouchableOpacity>
        ) : tab === 'teachers' ? (
          <TouchableOpacity style={styles.addBtn} onPress={() => openUserForm('teacher')}>
            <Ionicons name="add" size={22} color="#FFFFFF" />
          </TouchableOpacity>
        ) : tab === 'admins' ? (
          <TouchableOpacity style={styles.addBtn} onPress={() => openUserForm('admin')}>
            <Ionicons name="add" size={22} color="#FFFFFF" />
          </TouchableOpacity>
        ) : null}
      </View>

      {tab === 'students' &&
        (studentsPager.loading && studentsPager.items.length === 0 ? (
          <LoadingScreen message="Chargement des élèves..." />
        ) : (
          <FlatList
            data={studentsPager.items}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.scrollContent}
            refreshing={studentsPager.refreshing}
            onRefresh={studentsPager.refresh}
            onEndReached={studentsPager.loadMore}
            onEndReachedThreshold={0.4}
            ListHeaderComponent={
              <View style={{ gap: Spacing.md }}>
                <PrimaryButton
                  title="Lier un parent à un élève"
                  variant="secondary"
                  icon="link-outline"
                  onPress={() => void openLinkModal()}
                />

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                  <TouchableOpacity
                    style={[styles.filterPill, filterStudentsReviewOnly && styles.filterPillActive]}
                    onPress={() => setFilterStudentsReviewOnly((v) => !v)}
                  >
                    <Text style={[styles.filterText, filterStudentsReviewOnly && styles.filterTextActive]}>
                      À vérifier / Sans parent
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.filterPill, filterClassId === 'all' && styles.filterPillActive]}
                    onPress={() => setFilterClassId('all')}
                  >
                    <Text style={[styles.filterText, filterClassId === 'all' && styles.filterTextActive]}>
                      Toutes les classes
                    </Text>
                  </TouchableOpacity>
                  {classes.map((c) => (
                    <TouchableOpacity
                      key={c.id}
                      style={[styles.filterPill, filterClassId === c.id && styles.filterPillActive]}
                      onPress={() => setFilterClassId(c.id)}
                    >
                      <Text style={[styles.filterText, filterClassId === c.id && styles.filterTextActive]}>
                        {c.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            }
            ListEmptyComponent={<EmptyState title="Aucun élève trouvé" />}
            ListFooterComponent={
              <PaginatedFooter
                loadingMore={studentsPager.loadingMore}
                hasMore={studentsPager.hasMore}
                itemCount={studentsPager.items.length}
              />
            }
            renderItem={({ item: st }) => {
              const stLinks = studentLinksMap[st.id] ?? [];
              return (
                <Card style={styles.itemCard}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{st.full_name}</Text>
                      <Text style={Typography.caption}>
                        N° {st.student_number} {st.internal_code ? `• Int. ${st.internal_code}` : ''} •{' '}
                        {st.academic_levels?.name ?? st.original_level_name ?? ''} •{' '}
                        {formatStudentClassName(st.classes?.name, st.original_class_code)}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <StatusBadge
                        label={st.is_archived ? 'Archivé' : 'Actif'}
                        tone={st.is_archived ? 'neutral' : 'success'}
                      />
                      {st.missing_parent_info ? (
                        <StatusBadge label="Parents manquants" tone="danger" />
                      ) : st.needs_manual_review ? (
                        <StatusBadge label="À vérifier" tone="warning" />
                      ) : null}
                    </View>
                  </View>
                  {st.manual_review_notes ? (
                    <Text style={[Typography.caption, { color: Colors.warning }]}>
                      {st.manual_review_notes}
                    </Text>
                  ) : null}

                  {stLinks.length > 0 ? (
                    <View style={styles.accountBox}>
                      {stLinks.map((lk) => (
                        <View key={lk.id} style={styles.linkRow}>
                          <Text style={styles.accountText}>
                            {lk.relationship} : {lk.profiles?.full_name ?? 'Parent'} ({lk.profiles?.username})
                          </Text>
                          <TouchableOpacity
                            onPress={() =>
                              Alert.alert('Confirmer', 'Retirer ce lien parent-élève ?', [
                                { text: 'Annuler', style: 'cancel' },
                                {
                                  text: 'Retirer',
                                  style: 'destructive',
                                  onPress: async () => {
                                    await adminService.unlinkParentStudent(lk.id);
                                    await studentsPager.refresh();
                                  },
                                },
                              ])
                            }
                          >
                            <Ionicons name="close-circle" size={18} color={Colors.danger} />
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  ) : (
                    <Text style={[Typography.caption, { color: Colors.warning }]}>
                      Aucun parent lié pour le moment
                    </Text>
                  )}

                  <View style={styles.actionsRow}>
                    <TouchableOpacity style={styles.actionChip} onPress={() => void openStudentForm(st)}>
                      <Text style={styles.actionChipText}>Modifier</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.actionChip} onPress={() => void openStudentRecord(st)}>
                      <Text style={styles.actionChipText}>Dossier scolaire</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.actionChip}
                      onPress={() => void openLinkModal(undefined, st.id)}
                    >
                      <Text style={styles.actionChipText}>+ Parent</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.actionChip}
                      onPress={async () => {
                        try {
                          await adminService.archiveStudent(st.id, !st.is_archived);
                          await studentsPager.refresh();
                        } catch (err) {
                          Alert.alert('Erreur', err instanceof Error ? err.message : 'Action impossible.');
                        }
                      }}
                    >
                      <Text style={styles.actionChipText}>{st.is_archived ? 'Restaurer' : 'Archiver'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionChip, styles.dangerChip]}
                      onPress={() => handleDeleteStudent(st)}
                    >
                      <Text style={styles.dangerChipText}>Supprimer</Text>
                    </TouchableOpacity>
                  </View>
                </Card>
              );
            }}
          />
        ))}

      {tab === 'parents' &&
        (parentsPager.loading && parentsPager.items.length === 0 ? (
          <LoadingScreen message="Chargement des parents..." />
        ) : (
          <FlatList
            data={parentsPager.items}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.scrollContent}
            refreshing={parentsPager.refreshing}
            onRefresh={parentsPager.refresh}
            onEndReached={parentsPager.loadMore}
            onEndReachedThreshold={0.4}
            ListHeaderComponent={
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                <TouchableOpacity
                  style={[styles.filterPill, !filterParentsReviewOnly && styles.filterPillActive]}
                  onPress={() => setFilterParentsReviewOnly(false)}
                >
                  <Text style={[styles.filterText, !filterParentsReviewOnly && styles.filterTextActive]}>
                    Tous les parents
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.filterPill, filterParentsReviewOnly && styles.filterPillActive]}
                  onPress={() => setFilterParentsReviewOnly(true)}
                >
                  <Text style={[styles.filterText, filterParentsReviewOnly && styles.filterTextActive]}>
                    À vérifier
                  </Text>
                </TouchableOpacity>
              </ScrollView>
            }
            ListEmptyComponent={<EmptyState title="Aucun compte parent" />}
            ListFooterComponent={
              <PaginatedFooter
                loadingMore={parentsPager.loadingMore}
                hasMore={parentsPager.hasMore}
                itemCount={parentsPager.items.length}
              />
            }
            renderItem={({ item: p }) => {
              const pLinks = parentLinksMap[p.id] ?? [];
              const typeLabel =
                p.parent_type === 'mother'
                  ? 'Mère'
                  : p.parent_type === 'father'
                    ? 'Père'
                    : null;
              return (
                <Card style={styles.itemCard}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>
                        {p.full_name}
                        {p.full_name_fr ? ` (${p.full_name_fr})` : ''}
                      </Text>
                      <Text style={Typography.caption}>
                        @{p.username}
                        {p.cin ? ` • CIN : ${p.cin}` : ''}
                        {p.phone ? ` • ${p.phone}` : ''}
                      </Text>
                      {p.address || p.occupation ? (
                        <Text style={Typography.caption}>
                          {[p.occupation, p.address].filter(Boolean).join(' • ')}
                        </Text>
                      ) : null}
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      {typeLabel ? (
                        <StatusBadge
                          label={typeLabel}
                          tone={p.parent_type === 'mother' ? 'info' : 'warning'}
                        />
                      ) : null}
                      <StatusBadge
                        label={p.is_active ? 'Actif' : 'Désactivé'}
                        tone={p.is_active ? 'success' : 'danger'}
                      />
                    </View>
                  </View>

                  {pLinks.length > 0 ? (
                    <View style={styles.accountBox}>
                      {pLinks.map((l) => (
                        <View key={l.id} style={styles.linkRow}>
                          <Text style={[styles.accountText, { flex: 1 }]}>
                            • {l.students?.full_name} — {l.students?.academic_levels?.name ?? ''}{' '}
                            {formatStudentClassName(l.students?.classes?.name, l.students?.original_class_code)}
                          </Text>
                          <TouchableOpacity
                            onPress={() =>
                              Alert.alert('Confirmer', 'Retirer ce lien parent-élève ?', [
                                { text: 'Annuler', style: 'cancel' },
                                {
                                  text: 'Retirer',
                                  style: 'destructive',
                                  onPress: async () => {
                                    await adminService.unlinkParentStudent(l.id);
                                    await parentsPager.refresh();
                                  },
                                },
                              ])
                            }
                          >
                            <Ionicons name="close-circle" size={18} color={Colors.danger} />
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  ) : (
                    <Text style={Typography.caption}>Enfants liés : Aucun enfant lié</Text>
                  )}

                  {p.needs_review && p.review_notes ? (
                    <Text style={[Typography.caption, { color: Colors.warning }]}>
                      À vérifier : {p.review_notes}
                    </Text>
                  ) : null}

                  <View style={styles.actionsRow}>
                    <TouchableOpacity style={styles.actionChip} onPress={() => openUserForm('parent', p)}>
                      <Text style={styles.actionChipText}>Modifier</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.actionChip}
                      onPress={() => void openLinkModal(p.id)}
                    >
                      <Text style={styles.actionChipText}>+ Enfant</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.actionChip}
                      onPress={() => setResetTarget({ id: p.id, label: p.full_name })}
                    >
                      <Text style={styles.actionChipText}>Mot de passe</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.actionChip} onPress={() => void handleToggleActive(p)}>
                      <Text style={[styles.actionChipText, { color: p.is_active ? Colors.danger : Colors.success }]}>
                        {p.is_active ? 'Désactiver' : 'Activer'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionChip, styles.dangerChip]}
                      onPress={() =>
                        handleDeleteUser(
                          p,
                          'Ses enfants resteront enregistrés mais ne seront plus liés à ce compte.'
                        )
                      }
                    >
                      <Text style={styles.dangerChipText}>Supprimer</Text>
                    </TouchableOpacity>
                  </View>
                </Card>
              );
            }}
          />
        ))}

      {tab === 'teachers' &&
        (teachersPager.loading && teachersPager.items.length === 0 ? (
          <LoadingScreen message="Chargement des enseignants..." />
        ) : (
          <FlatList
            data={teachersPager.items}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.scrollContent}
            refreshing={teachersPager.refreshing}
            onRefresh={teachersPager.refresh}
            onEndReached={teachersPager.loadMore}
            onEndReachedThreshold={0.4}
            ListEmptyComponent={<EmptyState title="Aucun enseignant" />}
            ListFooterComponent={
              <PaginatedFooter
                loadingMore={teachersPager.loadingMore}
                hasMore={teachersPager.hasMore}
                itemCount={teachersPager.items.length}
              />
            }
            renderItem={({ item: t }) => {
              const p = t.profiles;
              if (!p) return null;
              const tAssigns = teacherAssignmentsMap[t.id] ?? [];
              return (
                <Card style={styles.itemCard}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{p.full_name}</Text>
                      <Text style={Typography.caption}>
                        Identifiant : {p.username} {t.specialty ? `• ${t.specialty}` : ''}
                      </Text>
                    </View>
                    <StatusBadge
                      label={p.is_active ? 'Actif' : 'Désactivé'}
                      tone={p.is_active ? 'success' : 'danger'}
                    />
                  </View>

                  {tAssigns.length > 0 ? (
                    <View style={styles.accountBox}>
                      {tAssigns.map((a) => (
                        <Text key={a.id} style={styles.accountText}>
                          • {a.subjects?.name} — {a.classes?.name}
                        </Text>
                      ))}
                    </View>
                  ) : (
                    <Text style={[Typography.caption, { color: Colors.warning }]}>
                      Aucune matière / classe encore affectée
                    </Text>
                  )}

                  <View style={styles.actionsRow}>
                    <TouchableOpacity
                      style={styles.actionChip}
                      onPress={() => openUserForm('teacher', p, t.specialty)}
                    >
                      <Text style={styles.actionChipText}>Modifier</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.actionChip}
                      onPress={() => router.push('/(admin)/academics')}
                    >
                      <Text style={styles.actionChipText}>Affecter matières</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.actionChip}
                      onPress={() => setResetTarget({ id: p.id, label: p.full_name })}
                    >
                      <Text style={styles.actionChipText}>Mot de passe</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.actionChip} onPress={() => void handleToggleActive(p)}>
                      <Text style={[styles.actionChipText, { color: p.is_active ? Colors.danger : Colors.success }]}>
                        {p.is_active ? 'Désactiver' : 'Activer'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionChip, styles.dangerChip]}
                      onPress={() =>
                        handleDeleteUser(
                          p,
                          'Ses affectations et contenus pédagogiques associés seront supprimés.'
                        )
                      }
                    >
                      <Text style={styles.dangerChipText}>Supprimer</Text>
                    </TouchableOpacity>
                  </View>
                </Card>
              );
            }}
          />
        ))}

      {tab === 'admins' &&
        (adminsPager.loading && adminsPager.items.length === 0 ? (
          <LoadingScreen message="Chargement des administrateurs..." />
        ) : (
          <FlatList
            data={adminsPager.items}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.scrollContent}
            refreshing={adminsPager.refreshing}
            onRefresh={adminsPager.refresh}
            onEndReached={adminsPager.loadMore}
            onEndReachedThreshold={0.4}
            ListEmptyComponent={<EmptyState title="Aucun administrateur" />}
            ListFooterComponent={
              <PaginatedFooter
                loadingMore={adminsPager.loadingMore}
                hasMore={adminsPager.hasMore}
                itemCount={adminsPager.items.length}
              />
            }
            renderItem={({ item: a }) => (
              <Card style={styles.itemCard}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{a.full_name}</Text>
                    <Text style={Typography.caption}>
                      Identifiant : {a.username} {a.phone ? `• ${a.phone}` : ''}
                    </Text>
                  </View>
                  <StatusBadge
                    label={a.is_active ? 'Actif' : 'Désactivé'}
                    tone={a.is_active ? 'success' : 'danger'}
                  />
                </View>
                <View style={styles.actionsRow}>
                  <TouchableOpacity style={styles.actionChip} onPress={() => openUserForm('admin', a)}>
                    <Text style={styles.actionChipText}>Modifier</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.actionChip}
                    onPress={() => setResetTarget({ id: a.id, label: a.full_name })}
                  >
                    <Text style={styles.actionChipText}>Mot de passe</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.actionChip} onPress={() => void handleToggleActive(a)}>
                    <Text style={[styles.actionChipText, { color: a.is_active ? Colors.danger : Colors.success }]}>
                      {a.is_active ? 'Désactiver' : 'Activer'}
                    </Text>
                  </TouchableOpacity>
                  {a.id !== currentProfile?.id ? (
                    <TouchableOpacity
                      style={[styles.actionChip, styles.dangerChip]}
                      onPress={() =>
                        handleDeleteUser(a, 'Ce compte administrateur sera supprimé définitivement.')
                      }
                    >
                      <Text style={styles.dangerChipText}>Supprimer</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </Card>
            )}
          />
        ))}

      {tab === 'resets' &&
        (resetsPager.loading && resetsPager.items.length === 0 ? (
          <LoadingScreen message="Chargement des demandes..." />
        ) : (
          <FlatList
            data={resetsPager.items}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.scrollContent}
            refreshing={resetsPager.refreshing}
            onRefresh={resetsPager.refresh}
            onEndReached={resetsPager.loadMore}
            onEndReachedThreshold={0.4}
            ListEmptyComponent={<EmptyState title="Aucune demande de réinitialisation" />}
            ListFooterComponent={
              <PaginatedFooter
                loadingMore={resetsPager.loadingMore}
                hasMore={resetsPager.hasMore}
                itemCount={resetsPager.items.length}
              />
            }
            renderItem={({ item: req }) => (
              <Card style={styles.itemCard}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{req.profiles?.full_name ?? req.username}</Text>
                    <Text style={Typography.caption}>
                      Identifiant : {req.username} • {formatDateFr(req.created_at)}
                    </Text>
                  </View>
                  <StatusBadge
                    label={req.status === 'en_attente' ? 'En attente' : 'Traitée'}
                    tone={req.status === 'en_attente' ? 'warning' : 'success'}
                  />
                </View>
                {req.status === 'en_attente' ? (
                  <PrimaryButton
                    title="Définir un nouveau mot de passe"
                    variant="secondary"
                    onPress={() => setResetTarget({ id: req.user_id, label: req.username })}
                  />
                ) : null}
              </Card>
            )}
          />
        ))}

      {/* Modal Élève */}
      <AppModal
        visible={studentModalOpen}
        onClose={() => setStudentModalOpen(false)}
        title={editingStudent ? 'Modifier l’élève' : 'Nouvel élève'}
      >
        <FormField label="Matricule élève" required value={stNumber} onChangeText={setStNumber} />
        <FormField label="Code Massar (optionnel)" value={stMassar} onChangeText={setStMassar} autoCapitalize="characters" />
        <FormField label="Nom complet" required value={stName} onChangeText={setStName} />
        <FormField
          label="Date de naissance (AAAA-MM-JJ)"
          value={stDob}
          onChangeText={setStDob}
          placeholder="2019-05-14 (optionnel)"
        />
        <SelectField
          label="Sexe"
          value={stGender}
          options={[
            { value: '', label: 'Non renseigné' },
            { value: 'M', label: 'Garçon (M)' },
            { value: 'F', label: 'Fille (F)' },
          ]}
          onChange={(v) => setStGender(v as 'M' | 'F' | '')}
        />
        <SelectField
          label="Niveau scolaire"
          required
          value={stLevelId}
          options={levels.map((l) => ({ value: l.id, label: l.name }))}
          onChange={(v) => {
            setStLevelId(v);
            setStClassId('');
          }}
        />
        <SelectField
          label="Classe"
          value={stClassId}
          options={classes
            .filter((c) => !stLevelId || c.academic_level_id === stLevelId)
            .map((c) => ({ value: c.id, label: `${c.name} (${c.school_year})` }))}
          onChange={setStClassId}
        />
        <View style={styles.modalFooter}>
          <PrimaryButton title="Annuler" variant="outline" onPress={() => setStudentModalOpen(false)} />
          <PrimaryButton title="Enregistrer" onPress={handleSaveStudent} loading={saving} />
        </View>
      </AppModal>

      {/* Modal Dossier Élève */}
      <AppModal
        visible={Boolean(recordStudent)}
        onClose={() => setRecordStudent(null)}
        title={`Dossier de ${recordStudent?.full_name ?? ''}`}
      >
        <Text style={Typography.caption}>
          Matricule : {recordStudent?.student_number} • Né(e) le {formatDateFr(recordStudent?.date_of_birth)}
        </Text>
        <Text style={Typography.subtitle}>Notes récentes</Text>
        {!recordData ? (
          <Text style={Typography.caption}>Chargement...</Text>
        ) : recordData.grades.length === 0 ? (
          <Text style={Typography.caption}>Aucune note enregistrée.</Text>
        ) : (
          recordData.grades.map((g) => (
            <Text key={g.id} style={Typography.body}>
              • {g.subjects?.name}: {g.grade}/{g.evaluations?.max_score ?? 20} ({g.evaluations?.title})
            </Text>
          ))
        )}
        <Text style={Typography.subtitle}>Assiduité récente</Text>
        {recordData?.attendance.slice(0, 8).map((a) => (
          <Text key={a.id} style={Typography.body}>
            • {formatDateFr(a.attendance_date)} : {ATTENDANCE_STATUS_LABELS[a.status]}
          </Text>
        ))}
        <PrimaryButton title="Fermer" onPress={() => setRecordStudent(null)} />
      </AppModal>

      {/* Modal Compte (Parent / Enseignant / Admin) */}
      <AppModal
        visible={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title={
          editingUser
            ? 'Modifier le compte'
            : uRole === 'parent'
              ? 'Nouveau compte Parent'
              : uRole === 'teacher'
                ? 'Nouveau compte Enseignant'
                : 'Nouveau compte Administrateur'
        }
      >
        <FormField
          label="Nom d'utilisateur unique"
          required
          value={uUsername}
          onChangeText={setUUsername}
          autoCapitalize="none"
          placeholder={
            uRole === 'parent'
              ? 'Ex. parent.karim'
              : uRole === 'teacher'
                ? 'Ex. prof.amina'
                : 'Ex. admin.karim'
          }
        />
        <FormField label="Nom complet" required value={uFullName} onChangeText={setUFullName} />
        {uRole === 'parent' ? (
          <>
            <SelectField
              label="Type de compte parent"
              value={uParentType}
              options={[
                { value: 'mother', label: 'Mère' },
                { value: 'father', label: 'Père' },
                { value: '', label: 'Non précisé' },
              ]}
              onChange={(v) => setUParentType(v as 'mother' | 'father' | '')}
            />
            <FormField label="Nom en français / latin" value={uFullNameFr} onChangeText={setUFullNameFr} />
            <FormField label="CIN (ر.ب.و)" value={uCin} onChangeText={setUCin} autoCapitalize="characters" />
            <FormField label="Profession" value={uOccupation} onChangeText={setUOccupation} />
            <FormField label="Adresse" value={uAddress} onChangeText={setUAddress} multiline />
          </>
        ) : null}
        <FormField label="Téléphone" value={uPhone} onChangeText={setUPhone} keyboardType="phone-pad" />
        {uRole === 'teacher' ? (
          <FormField label="Spécialité" value={uSpecialty} onChangeText={setUSpecialty} />
        ) : null}
        {!editingUser ? (
          <FormField
            label="Mot de passe initial"
            required
            value={uPassword}
            onChangeText={setUPassword}
            secureTextEntry
            placeholder="Minimum 8 caractères"
          />
        ) : null}
        <View style={styles.modalFooter}>
          <PrimaryButton title="Annuler" variant="outline" onPress={() => setUserModalOpen(false)} />
          <PrimaryButton title="Enregistrer" onPress={handleSaveUser} loading={saving} />
        </View>
      </AppModal>

      {/* Modal Lien Parent <-> Élève */}
      <AppModal
        visible={linkModalOpen}
        onClose={() => setLinkModalOpen(false)}
        title="Lier un parent à un élève"
      >
        <SelectField
          label="Parent"
          required
          value={linkParentId}
          options={pickerParents.map((p) => ({ value: p.id, label: `${p.full_name} (${p.username})` }))}
          onChange={setLinkParentId}
        />
        <SelectField
          label="Élève"
          required
          value={linkStudentId}
          options={pickerStudents.map((s) => ({ value: s.id, label: `${s.full_name} (${s.student_number})` }))}
          onChange={setLinkStudentId}
        />
        <SelectField
          label="Lien de parenté"
          required
          value={linkRelation}
          options={[
            { value: 'Père', label: 'Père' },
            { value: 'Mère', label: 'Mère' },
            { value: 'Tuteur légal', label: 'Tuteur légal' },
            { value: 'Parent', label: 'Parent' },
          ]}
          onChange={(v) => setLinkRelation(v as typeof linkRelation)}
        />
        <View style={styles.modalFooter}>
          <PrimaryButton title="Annuler" variant="outline" onPress={() => setLinkModalOpen(false)} />
          <PrimaryButton title="Valider le lien" onPress={handleCreateLink} loading={saving} />
        </View>
      </AppModal>

      {/* Modal Réinitialisation Mot de Passe */}
      <AppModal
        visible={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title="Réinitialiser le mot de passe"
      >
        <Text style={Typography.caption}>Compte : {resetTarget?.label}</Text>
        <FormField
          label="Nouveau mot de passe"
          required
          secureTextEntry
          value={newPwd}
          onChangeText={setNewPwd}
          placeholder="Minimum 8 caractères"
        />
        <View style={styles.modalFooter}>
          <PrimaryButton title="Annuler" variant="outline" onPress={() => setResetTarget(null)} />
          <PrimaryButton title="Confirmer" onPress={handleResetPassword} loading={saving} />
        </View>
      </AppModal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  tabsBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  tabPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.full,
    backgroundColor: Colors.surfaceWarm,
  },
  tabPillActive: { backgroundColor: Colors.primary },
  tabText: { fontSize: 13, fontWeight: '600', color: Colors.textSecondary },
  tabTextActive: { color: '#FFFFFF' },
  toolbar: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
  },
  searchInput: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    height: 44,
    color: Colors.text,
  },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: Radius.sm,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  filterRow: { gap: Spacing.xs, paddingBottom: 4 },
  filterPill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.full, backgroundColor: Colors.surfaceWarm },
  filterPillActive: { backgroundColor: Colors.primary },
  filterText: { fontSize: 12, fontWeight: '600', color: Colors.textSecondary },
  filterTextActive: { color: '#FFFFFF' },
  itemCard: { gap: Spacing.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  itemTitle: { fontSize: 16, fontWeight: '700', color: Colors.text },
  accountBox: { backgroundColor: Colors.surfaceWarm, borderRadius: Radius.sm, padding: Spacing.sm, gap: 4 },
  linkRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  accountText: { fontSize: 13, fontWeight: '600', color: Colors.primaryDark },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: 4 },
  actionChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    backgroundColor: Colors.primaryLight,
  },
  actionChipText: { fontSize: 12, fontWeight: '700', color: Colors.primary },
  dangerChip: { backgroundColor: Colors.dangerBg },
  dangerChipText: { fontSize: 12, fontWeight: '700', color: Colors.danger },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, marginTop: Spacing.md },
});
