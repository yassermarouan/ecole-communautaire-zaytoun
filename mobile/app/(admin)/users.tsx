import React, { useCallback, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { adminService } from '../../src/services/adminService';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { ATTENDANCE_STATUS_LABELS, formatDateFr } from '../../src/lib/format';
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
  const [tab, setTab] = useState<TabKey>('students');
  const [search, setSearch] = useState('');
  const [filterClassId, setFilterClassId] = useState<string>('all');
  const [loading, setLoading] = useState(false);

  const [students, setStudents] = useState<Student[]>([]);
  const [parents, setParents] = useState<Profile[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [admins, setAdmins] = useState<Profile[]>([]);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [levels, setLevels] = useState<AcademicLevel[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [links, setLinks] = useState<ParentStudentLink[]>([]);
  const [resetRequests, setResetRequests] = useState<PasswordResetRequest[]>([]);

  // Student Modal (no login needed for students)
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [stNumber, setStNumber] = useState('');
  const [stMassar, setStMassar] = useState('');
  const [stName, setStName] = useState('');
  const [stDob, setStDob] = useState('2018-01-01');
  const [stGender, setStGender] = useState<'M' | 'F'>('M');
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
  const [uPhone, setUPhone] = useState('');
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

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [st, par, tea, adm, ass, lvl, cls, lnk, reqs] = await Promise.all([
        adminService.getStudents(true),
        adminService.getProfiles('parent'),
        adminService.getTeachers(),
        adminService.getProfiles('admin'),
        adminService.getTeacherAssignments(),
        adminService.getAcademicLevels(),
        adminService.getClasses(),
        adminService.getParentStudentLinks(),
        adminService.getPasswordResetRequests(),
      ]);
      setStudents(st);
      setParents(par);
      setTeachers(tea);
      setAdmins(adm);
      setAssignments(ass);
      setLevels(lvl);
      setClasses(cls);
      setLinks(lnk);
      setResetRequests(reqs);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useAsyncLoad(loadAll);

  const openStudentForm = (student?: Student) => {
    if (student) {
      setEditingStudent(student);
      setStNumber(student.student_number);
      setStMassar(student.massar_code ?? '');
      setStName(student.full_name);
      setStDob(student.date_of_birth);
      setStGender(student.gender);
      setStLevelId(student.academic_level_id);
      setStClassId(student.class_id ?? '');
    } else {
      setEditingStudent(null);
      setStNumber(`ZYT-${new Date().getFullYear()}-${String(students.length + 1).padStart(3, '0')}`);
      setStMassar('');
      setStName('');
      setStDob('2019-01-01');
      setStGender('M');
      setStLevelId(levels[0]?.id ?? '');
      setStClassId('');
    }
    setStudentModalOpen(true);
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
        date_of_birth: stDob.trim(),
        gender: stGender,
        academic_level_id: stLevelId,
        class_id: stClassId || null,
      });
      setStudentModalOpen(false);
      await loadAll();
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
      setUPhone(profile.phone ?? '');
      setUPassword('');
      setUSpecialty(specialty ?? '');
    } else {
      setEditingUser(null);
      setUUsername('');
      setUFullName('');
      setUPhone('');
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
      if (editingUser) {
        await adminService.updateUser({
          user_id: editingUser.id,
          full_name: uFullName.trim(),
          username: uUsername.trim(),
          phone: uPhone.trim() || undefined,
          specialty: uRole === 'teacher' ? uSpecialty.trim() : undefined,
        });
      } else {
        await adminService.createUser({
          username: uUsername.trim(),
          full_name: uFullName.trim(),
          role: uRole,
          password: uPassword,
          phone: uPhone.trim() || undefined,
          specialty: uRole === 'teacher' ? uSpecialty.trim() : undefined,
        });
      }
      setUserModalOpen(false);
      await loadAll();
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
      await loadAll();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Échec réinitialisation.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (prof: Profile) => {
    try {
      await adminService.toggleUserActive(prof.id, !prof.is_active);
      await loadAll();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Modification impossible.');
    }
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
      await loadAll();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Liaison impossible.');
    } finally {
      setSaving(false);
    }
  };

  const q = search.trim().toLowerCase();
  const filteredStudents = students.filter(
    (s) =>
      (filterClassId === 'all' || s.class_id === filterClassId) &&
      (s.full_name.toLowerCase().includes(q) ||
        s.student_number.toLowerCase().includes(q) ||
        (s.massar_code ?? '').toLowerCase().includes(q))
  );
  const filteredParents = parents.filter(
    (p) => p.full_name.toLowerCase().includes(q) || p.username.toLowerCase().includes(q)
  );
  const filteredTeachers = teachers.filter(
    (t) =>
      (t.profiles?.full_name ?? '').toLowerCase().includes(q) ||
      (t.profiles?.username ?? '').toLowerCase().includes(q)
  );
  const filteredAdmins = admins.filter(
    (a) => a.full_name.toLowerCase().includes(q) || a.username.toLowerCase().includes(q)
  );

  return (
    <View style={styles.container}>
      <View style={styles.tabsBar}>
        {(
          [
            ['students', 'Élèves'],
            ['parents', 'Parents'],
            ['teachers', 'Enseignants'],
            ['admins', 'Admins'],
            ['resets', `Demandes (${resetRequests.filter((r) => r.status === 'en_attente').length})`],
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
          <TouchableOpacity style={styles.addBtn} onPress={() => openStudentForm()}>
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

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadAll} colors={[Colors.primary]} />}
      >
        {tab === 'students' && (
          <>
            <PrimaryButton
              title="Lier un parent à un élève"
              variant="secondary"
              icon="link-outline"
              onPress={() => {
                setLinkParentId(parents[0]?.id ?? '');
                setLinkStudentId(students[0]?.id ?? '');
                setLinkModalOpen(true);
              }}
            />

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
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

            {filteredStudents.length === 0 ? (
              <EmptyState title="Aucun élève trouvé" />
            ) : (
              filteredStudents.map((st) => {
                const stLinks = links.filter((l) => l.student_id === st.id);
                return (
                  <Card key={st.id} style={styles.itemCard}>
                    <View style={styles.rowBetween}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.itemTitle}>{st.full_name}</Text>
                        <Text style={Typography.caption}>
                          N° {st.student_number} {st.massar_code ? `• Massar : ${st.massar_code}` : ''} •{' '}
                          {st.academic_levels?.name ?? ''} • {st.classes?.name ?? 'Sans classe'}
                        </Text>
                      </View>
                      <StatusBadge
                        label={st.is_archived ? 'Archivé' : 'Actif'}
                        tone={st.is_archived ? 'neutral' : 'success'}
                      />
                    </View>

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
                                      loadAll();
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
                      <TouchableOpacity style={styles.actionChip} onPress={() => openStudentForm(st)}>
                        <Text style={styles.actionChipText}>Modifier</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.actionChip} onPress={() => openStudentRecord(st)}>
                        <Text style={styles.actionChipText}>Dossier scolaire</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.actionChip}
                        onPress={() => {
                          setLinkParentId(parents[0]?.id ?? '');
                          setLinkStudentId(st.id);
                          setLinkModalOpen(true);
                        }}
                      >
                        <Text style={styles.actionChipText}>+ Parent</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.actionChip}
                        onPress={async () => {
                          try {
                            await adminService.archiveStudent(st.id, !st.is_archived);
                            await loadAll();
                          } catch (err) {
                            Alert.alert('Erreur', err instanceof Error ? err.message : 'Action impossible.');
                          }
                        }}
                      >
                        <Text style={styles.actionChipText}>{st.is_archived ? 'Restaurer' : 'Archiver'}</Text>
                      </TouchableOpacity>
                    </View>
                  </Card>
                );
              })
            )}
          </>
        )}

        {tab === 'parents' &&
          (filteredParents.length === 0 ? (
            <EmptyState title="Aucun compte parent" />
          ) : (
            filteredParents.map((p) => {
              const pLinks = links.filter((l) => l.parent_id === p.id);
              return (
                <Card key={p.id} style={styles.itemCard}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{p.full_name}</Text>
                      <Text style={Typography.caption}>
                        Identifiant : {p.username} {p.phone ? `• ${p.phone}` : ''}
                      </Text>
                    </View>
                    <StatusBadge
                      label={p.is_active ? 'Actif' : 'Désactivé'}
                      tone={p.is_active ? 'success' : 'danger'}
                    />
                  </View>

                  <Text style={Typography.caption}>
                    Enfants liés :{' '}
                    {pLinks.length > 0
                      ? pLinks.map((l) => l.students?.full_name).join(', ')
                      : 'Aucun enfant lié'}
                  </Text>

                  <View style={styles.actionsRow}>
                    <TouchableOpacity style={styles.actionChip} onPress={() => openUserForm('parent', p)}>
                      <Text style={styles.actionChipText}>Modifier</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.actionChip}
                      onPress={() => {
                        setLinkParentId(p.id);
                        setLinkStudentId(students[0]?.id ?? '');
                        setLinkModalOpen(true);
                      }}
                    >
                      <Text style={styles.actionChipText}>+ Enfant</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.actionChip}
                      onPress={() => setResetTarget({ id: p.id, label: p.full_name })}
                    >
                      <Text style={styles.actionChipText}>Mot de passe</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.actionChip} onPress={() => handleToggleActive(p)}>
                      <Text style={[styles.actionChipText, { color: p.is_active ? Colors.danger : Colors.success }]}>
                        {p.is_active ? 'Désactiver' : 'Activer'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </Card>
              );
            })
          ))}

        {tab === 'teachers' &&
          (filteredTeachers.length === 0 ? (
            <EmptyState title="Aucun enseignant" />
          ) : (
            filteredTeachers.map((t) => {
              const p = t.profiles;
              if (!p) return null;
              const tAssigns = assignments.filter((a) => a.teacher_id === t.id);
              return (
                <Card key={t.id} style={styles.itemCard}>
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
                    <TouchableOpacity style={styles.actionChip} onPress={() => handleToggleActive(p)}>
                      <Text style={[styles.actionChipText, { color: p.is_active ? Colors.danger : Colors.success }]}>
                        {p.is_active ? 'Désactiver' : 'Activer'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </Card>
              );
            })
          ))}

        {tab === 'admins' &&
          (filteredAdmins.length === 0 ? (
            <EmptyState title="Aucun administrateur" />
          ) : (
            filteredAdmins.map((a) => (
              <Card key={a.id} style={styles.itemCard}>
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
                  <TouchableOpacity style={styles.actionChip} onPress={() => handleToggleActive(a)}>
                    <Text style={[styles.actionChipText, { color: a.is_active ? Colors.danger : Colors.success }]}>
                      {a.is_active ? 'Désactiver' : 'Activer'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </Card>
            ))
          ))}

        {tab === 'resets' &&
          (resetRequests.length === 0 ? (
            <EmptyState title="Aucune demande de réinitialisation" />
          ) : (
            resetRequests.map((req) => (
              <Card key={req.id} style={styles.itemCard}>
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
            ))
          ))}
      </ScrollView>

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
          required
          value={stDob}
          onChangeText={setStDob}
          placeholder="2019-05-14"
        />
        <SelectField
          label="Sexe"
          required
          value={stGender}
          options={[
            { value: 'M', label: 'Garçon (M)' },
            { value: 'F', label: 'Fille (F)' },
          ]}
          onChange={(v) => setStGender(v as 'M' | 'F')}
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
          options={parents.map((p) => ({ value: p.id, label: `${p.full_name} (${p.username})` }))}
          onChange={setLinkParentId}
        />
        <SelectField
          label="Élève"
          required
          value={linkStudentId}
          options={students
            .filter((s) => !s.is_archived)
            .map((s) => ({ value: s.id, label: `${s.full_name} (${s.student_number})` }))}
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
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, marginTop: Spacing.md },
});
