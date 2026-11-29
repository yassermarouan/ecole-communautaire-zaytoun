import React, { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { adminService } from '../../src/services/adminService';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { usePaginatedList } from '../../src/lib/usePaginatedList';
import { DAY_OF_WEEK_LABELS } from '../../src/lib/format';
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
  SchoolClass,
  Student,
  Subject,
  Teacher,
  TeacherAssignment,
  TimetableEntry,
} from '../../src/types/database';

type TabKey = 'classes' | 'subjects' | 'assignments' | 'timetable';

export default function AdminAcademicsScreen() {
  const [tab, setTab] = useState<TabKey>('classes');
  const [loading, setLoading] = useState(false);

  const [levels, setLevels] = useState<AcademicLevel[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [classStudentCounts, setClassStudentCounts] = useState<Record<string, number>>({});
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);

  const [filterClassId, setFilterClassId] = useState<string>('all');

  // Class modal
  const [classModal, setClassModal] = useState(false);
  const [editingClass, setEditingClass] = useState<SchoolClass | null>(null);
  const [cName, setCName] = useState('');
  const [cLevelId, setCLevelId] = useState('');
  const [cYear, setCYear] = useState('2026-2027');
  const [cCapacity, setCCapacity] = useState('30');

  const [rosterClass, setRosterClass] = useState<SchoolClass | null>(null);
  const [rosterStudents, setRosterStudents] = useState<Student[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);

  // Subject modal
  const [subjectModal, setSubjectModal] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [sName, setSName] = useState('');
  const [sLevelId, setSLevelId] = useState('');
  const [sCode, setSCode] = useState('');

  // Assignment modal
  const [assignModal, setAssignModal] = useState(false);
  const [aTeacherId, setATeacherId] = useState('');
  const [aClassId, setAClassId] = useState('');
  const [aSubjectId, setASubjectId] = useState('');

  // Timetable modal
  const [ttModal, setTtModal] = useState(false);
  const [ttClassId, setTtClassId] = useState('');
  const [ttSubjectId, setTtSubjectId] = useState('');
  const [ttTeacherId, setTtTeacherId] = useState('');
  const [ttDay, setTtDay] = useState('1');
  const [ttStart, setTtStart] = useState('08:30');
  const [ttEnd, setTtEnd] = useState('09:30');
  const [ttRoom, setTtRoom] = useState('');

  const [saving, setSaving] = useState(false);

  const loadActiveTabData = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'classes') {
        const [cls, counts, ass] = await Promise.all([
          adminService.getClasses(),
          adminService.getClassStudentCounts(),
          adminService.getTeacherAssignments(),
        ]);
        setClasses(cls);
        setClassStudentCounts(counts);
        setAssignments(ass);
      } else if (tab === 'subjects') {
        const [lvl, sub, ass] = await Promise.all([
          adminService.getAcademicLevels(),
          adminService.getSubjects(),
          adminService.getTeacherAssignments(),
        ]);
        setLevels(lvl);
        setSubjects(sub);
        setAssignments(ass);
      } else {
        const cls = await adminService.getClasses();
        setClasses(cls);
      }
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useAsyncLoad(loadActiveTabData);

  const assignmentsPager = usePaginatedList<TeacherAssignment>({
    pageSize: 25,
    enabled: tab === 'assignments',
    deps: [filterClassId],
    fetcher: useCallback(
      ({ offset, limit }) =>
        adminService.getTeacherAssignmentsPage({ offset, limit, classId: filterClassId }),
      [filterClassId]
    ),
  });

  const timetablePager = usePaginatedList<TimetableEntry>({
    pageSize: 25,
    enabled: tab === 'timetable',
    deps: [filterClassId],
    fetcher: useCallback(
      ({ offset, limit }) =>
        adminService.getTimetableEntriesPage({ offset, limit, classId: filterClassId }),
      [filterClassId]
    ),
  });

  const ensureLevelsLoaded = async () => {
    if (levels.length > 0) return levels;
    const lvl = await adminService.getAcademicLevels();
    setLevels(lvl);
    return lvl;
  };

  const ensurePickerDataLoaded = async () => {
    const [cls, tea, sub] = await Promise.all([
      classes.length > 0 ? Promise.resolve(classes) : adminService.getClasses(),
      teachers.length > 0 ? Promise.resolve(teachers) : adminService.getTeachers(),
      subjects.length > 0 ? Promise.resolve(subjects) : adminService.getSubjects(),
    ]);
    setClasses(cls);
    setTeachers(tea);
    setSubjects(sub);
    return { cls, tea, sub };
  };

  const openClassRoster = async (cls: SchoolClass) => {
    setRosterClass(cls);
    setRosterStudents([]);
    setRosterLoading(true);
    try {
      const list = await adminService.getClassRoster(cls.id);
      setRosterStudents(list);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setRosterLoading(false);
    }
  };

  const openClassForm = async (cls?: SchoolClass) => {
    try {
      const lvl = await ensureLevelsLoaded();
      if (cls) {
        setEditingClass(cls);
        setCName(cls.name);
        setCLevelId(cls.academic_level_id);
        setCYear(cls.school_year);
        setCCapacity(String(cls.capacity));
      } else {
        setEditingClass(null);
        setCName('');
        setCLevelId(lvl[0]?.id ?? '');
        setCYear('2026-2027');
        setCCapacity('30');
      }
      setClassModal(true);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    }
  };

  const handleSaveClass = async () => {
    if (!cName.trim() || !cLevelId) {
      Alert.alert('Champs requis', 'Nom de classe et niveau obligatoires.');
      return;
    }
    try {
      setSaving(true);
      await adminService.saveClass({
        id: editingClass?.id,
        name: cName.trim(),
        academic_level_id: cLevelId,
        school_year: cYear.trim() || '2026-2027',
        capacity: Math.max(1, parseInt(cCapacity, 10) || 30),
      });
      setClassModal(false);
      await loadActiveTabData();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Sauvegarde impossible.');
    } finally {
      setSaving(false);
    }
  };

  const openSubjectForm = async (sub?: Subject) => {
    try {
      const lvl = await ensureLevelsLoaded();
      if (sub) {
        setEditingSubject(sub);
        setSName(sub.name);
        setSLevelId(sub.academic_level_id);
        setSCode(sub.code ?? '');
      } else {
        setEditingSubject(null);
        setSName('');
        setSLevelId(lvl[0]?.id ?? '');
        setSCode('');
      }
      setSubjectModal(true);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    }
  };

  const handleSaveSubject = async () => {
    if (!sName.trim() || !sLevelId) {
      Alert.alert('Champs requis', 'Nom de matière et niveau obligatoires.');
      return;
    }
    try {
      setSaving(true);
      if (editingSubject) {
        await adminService.updateSubject({
          id: editingSubject.id,
          name: sName.trim(),
          academic_level_id: sLevelId,
          code: sCode.trim() || undefined,
        });
      } else {
        await adminService.createSubject({
          name: sName.trim(),
          academic_level_id: sLevelId,
          code: sCode.trim() || undefined,
        });
      }
      setSubjectModal(false);
      await loadActiveTabData();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const openAssignForm = async (presetClassId?: string, presetSubjectId?: string) => {
    try {
      const { cls, tea } = await ensurePickerDataLoaded();
      setATeacherId(tea[0]?.id ?? '');
      setAClassId(presetClassId ?? cls[0]?.id ?? '');
      setASubjectId(presetSubjectId ?? '');
      setAssignModal(true);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    }
  };

  const openTimetableForm = async () => {
    try {
      const { cls, tea } = await ensurePickerDataLoaded();
      setTtClassId(filterClassId !== 'all' ? filterClassId : cls[0]?.id ?? '');
      setTtTeacherId(tea[0]?.id ?? '');
      setTtSubjectId('');
      setTtModal(true);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    }
  };

  const handleCreateAssignment = async () => {
    if (!aTeacherId || !aClassId || !aSubjectId) {
      Alert.alert('Champs requis', 'Sélectionnez enseignant, classe et matière.');
      return;
    }
    try {
      setSaving(true);
      await adminService.createTeacherAssignment(aTeacherId, aSubjectId, aClassId);
      setAssignModal(false);
      await Promise.all([loadActiveTabData(), assignmentsPager.refresh()]);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Affectation impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateTimetable = async () => {
    if (!ttClassId || !ttSubjectId || !ttTeacherId || !ttStart.trim() || !ttEnd.trim()) {
      Alert.alert('Champs requis', 'Classe, matière, enseignant et horaires sont obligatoires.');
      return;
    }
    try {
      setSaving(true);
      await adminService.createTimetableEntry({
        class_id: ttClassId,
        subject_id: ttSubjectId,
        teacher_id: ttTeacherId,
        day_of_week: Number(ttDay),
        start_time: ttStart.trim(),
        end_time: ttEnd.trim(),
        room: ttRoom.trim() || undefined,
      });
      setTtModal(false);
      await timetablePager.refresh();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Ajout impossible.');
    } finally {
      setSaving(false);
    }
  };

  const selectedClassObj = classes.find((c) => c.id === aClassId);
  const ttClassObj = classes.find((c) => c.id === ttClassId);

  const renderClassFilterHeader = () => (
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
  );

  return (
    <View style={styles.container}>
      <View style={styles.tabsBar}>
        {(
          [
            ['classes', 'Classes'],
            ['subjects', 'Matières'],
            ['assignments', 'Profs / Matières'],
            ['timetable', 'Emploi du temps'],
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

      {tab === 'classes' && (
        <FlatList
          data={classes}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.content}
          refreshing={loading}
          onRefresh={() => void loadActiveTabData()}
          ListHeaderComponent={
            <PrimaryButton title="Créer une classe" icon="add-circle-outline" onPress={() => void openClassForm()} />
          }
          ListEmptyComponent={<EmptyState title="Aucune classe enregistrée" />}
          renderItem={({ item: cls }) => {
            const count = classStudentCounts[cls.id] ?? 0;
            const clsAssigns = assignments.filter((a) => a.class_id === cls.id);
            const uniqueTeachersCount = new Set(clsAssigns.map((a) => a.teacher_id)).size;
            return (
              <Card style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>{cls.name}</Text>
                    <Text style={Typography.caption}>
                      {cls.academic_levels?.name} • Année {cls.school_year}
                    </Text>
                  </View>
                  <StatusBadge label={`${count}/${cls.capacity} élèves`} tone="info" />
                </View>
                <Text style={Typography.caption}>
                  {clsAssigns.length} matière(s) attribuée(s) • {uniqueTeachersCount} enseignant(s)
                </Text>
                <View style={styles.actionsRow}>
                  <TouchableOpacity style={styles.chip} onPress={() => void openClassRoster(cls)}>
                    <Text style={styles.chipText}>Détails & Équipe</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.chip} onPress={() => void openAssignForm(cls.id)}>
                    <Text style={styles.chipText}>+ Matière / Prof</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.chip} onPress={() => void openClassForm(cls)}>
                    <Text style={styles.chipText}>Modifier</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.chip}
                    onPress={() =>
                      Alert.alert('Supprimer', `Supprimer la classe ${cls.name} ?`, [
                        { text: 'Annuler', style: 'cancel' },
                        {
                          text: 'Supprimer',
                          style: 'destructive',
                          onPress: async () => {
                            await adminService.deleteClass(cls.id);
                            await loadActiveTabData();
                          },
                        },
                      ])
                    }
                  >
                    <Text style={[styles.chipText, { color: Colors.danger }]}>Supprimer</Text>
                  </TouchableOpacity>
                </View>
              </Card>
            );
          }}
        />
      )}

      {tab === 'subjects' && (
        <FlatList
          data={levels}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.content}
          refreshing={loading}
          onRefresh={() => void loadActiveTabData()}
          ListHeaderComponent={
            <PrimaryButton title="Ajouter une matière" icon="book-outline" onPress={() => void openSubjectForm()} />
          }
          renderItem={({ item: lvl }) => {
            const lvlSubjects = subjects.filter((s) => s.academic_level_id === lvl.id);
            return (
              <Card style={styles.card}>
                <Text style={styles.title}>{lvl.name}</Text>
                {lvlSubjects.length === 0 ? (
                  <Text style={Typography.caption}>Aucune matière configurée.</Text>
                ) : (
                  lvlSubjects.map((sub) => {
                    const subTeachers = assignments.filter((a) => a.subject_id === sub.id);
                    return (
                      <View key={sub.id} style={styles.subRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={Typography.body}>
                            • {sub.name} {sub.code ? `(${sub.code})` : ''}
                          </Text>
                          <Text style={Typography.caption}>
                            {subTeachers.length > 0
                              ? `${subTeachers.length} classe(s) attribuée(s)`
                              : 'Aucun enseignant attribué'}
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', gap: 12 }}>
                          <TouchableOpacity onPress={() => void openSubjectForm(sub)}>
                            <Ionicons name="create-outline" size={18} color={Colors.primary} />
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() =>
                              Alert.alert('Supprimer', `Supprimer la matière ${sub.name} ?`, [
                                { text: 'Annuler', style: 'cancel' },
                                {
                                  text: 'Supprimer',
                                  style: 'destructive',
                                  onPress: async () => {
                                    await adminService.deleteSubject(sub.id);
                                    await loadActiveTabData();
                                  },
                                },
                              ])
                            }
                          >
                            <Ionicons name="trash-outline" size={18} color={Colors.danger} />
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })
                )}
              </Card>
            );
          }}
        />
      )}

      {tab === 'assignments' &&
        (assignmentsPager.loading && assignmentsPager.items.length === 0 ? (
          <LoadingScreen message="Chargement des affectations..." />
        ) : (
          <FlatList
            data={assignmentsPager.items}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.content}
            refreshing={assignmentsPager.refreshing}
            onRefresh={assignmentsPager.refresh}
            onEndReached={assignmentsPager.loadMore}
            onEndReachedThreshold={0.4}
            ListHeaderComponent={
              <View style={{ gap: Spacing.md }}>
                {renderClassFilterHeader()}
                <PrimaryButton
                  title="Affecter un enseignant à une matière"
                  icon="person-add-outline"
                  onPress={() => void openAssignForm()}
                />
              </View>
            }
            ListEmptyComponent={<EmptyState title="Aucune affectation définie" />}
            ListFooterComponent={
              <PaginatedFooter
                loadingMore={assignmentsPager.loadingMore}
                hasMore={assignmentsPager.hasMore}
                itemCount={assignmentsPager.items.length}
              />
            }
            renderItem={({ item: a }) => (
              <Card style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>{a.subjects?.name ?? 'Matière'}</Text>
                    <Text style={Typography.caption}>
                      Enseignant : {a.teachers?.profiles?.full_name ?? '—'} • {a.classes?.name}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={async () => {
                      try {
                        await adminService.deleteTeacherAssignment(a.id);
                        await Promise.all([loadActiveTabData(), assignmentsPager.refresh()]);
                      } catch (err) {
                        Alert.alert('Erreur', err instanceof Error ? err.message : 'Suppression impossible.');
                      }
                    }}
                  >
                    <Ionicons name="trash-outline" size={20} color={Colors.danger} />
                  </TouchableOpacity>
                </View>
              </Card>
            )}
          />
        ))}

      {tab === 'timetable' &&
        (timetablePager.loading && timetablePager.items.length === 0 ? (
          <LoadingScreen message="Chargement de l'emploi du temps..." />
        ) : (
          <FlatList
            data={timetablePager.items}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.content}
            refreshing={timetablePager.refreshing}
            onRefresh={timetablePager.refresh}
            onEndReached={timetablePager.loadMore}
            onEndReachedThreshold={0.4}
            ListHeaderComponent={
              <View style={{ gap: Spacing.md }}>
                {renderClassFilterHeader()}
                <PrimaryButton
                  title="Ajouter une séance à l'emploi du temps"
                  icon="time-outline"
                  onPress={() => void openTimetableForm()}
                />
              </View>
            }
            ListEmptyComponent={<EmptyState title="Aucune séance planifiée" />}
            ListFooterComponent={
              <PaginatedFooter
                loadingMore={timetablePager.loadingMore}
                hasMore={timetablePager.hasMore}
                itemCount={timetablePager.items.length}
              />
            }
            renderItem={({ item: slot }) => (
              <Card style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>
                      {DAY_OF_WEEK_LABELS[slot.day_of_week]} • {slot.start_time} – {slot.end_time}
                    </Text>
                    <Text style={Typography.caption}>
                      {slot.classes?.name} • {slot.subjects?.name} • Prof. {slot.teachers?.profiles?.full_name}
                      {slot.room ? ` • Salle ${slot.room}` : ''}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={async () => {
                      try {
                        await adminService.deleteTimetableEntry(slot.id);
                        await timetablePager.refresh();
                      } catch (err) {
                        Alert.alert('Erreur', err instanceof Error ? err.message : 'Suppression impossible.');
                      }
                    }}
                  >
                    <Ionicons name="trash-outline" size={20} color={Colors.danger} />
                  </TouchableOpacity>
                </View>
              </Card>
            )}
          />
        ))}

      {/* Modals */}
      <AppModal
        visible={classModal}
        onClose={() => setClassModal(false)}
        title={editingClass ? 'Modifier la classe' : 'Nouvelle classe'}
      >
        <SelectField
          label="Niveau scolaire"
          required
          value={cLevelId}
          options={levels.map((l) => ({ value: l.id, label: l.name }))}
          onChange={setCLevelId}
        />
        <FormField label="Nom de la classe" required value={cName} onChangeText={setCName} placeholder="Ex. 1ère année primaire A" />
        <FormField label="Année scolaire" value={cYear} onChangeText={setCYear} />
        <FormField label="Capacité maximale" value={cCapacity} onChangeText={setCCapacity} keyboardType="numeric" />
        <View style={styles.modalFooter}>
          <PrimaryButton title="Annuler" variant="outline" onPress={() => setClassModal(false)} />
          <PrimaryButton title="Enregistrer" onPress={handleSaveClass} loading={saving} />
        </View>
      </AppModal>

      <AppModal
        visible={Boolean(rosterClass)}
        onClose={() => setRosterClass(null)}
        title={rosterClass?.name ?? 'Détails de la classe'}
      >
        <Text style={Typography.subtitle}>Matières & Enseignants attribués</Text>
        {assignments.filter((a) => a.class_id === rosterClass?.id).length === 0 ? (
          <Text style={Typography.caption}>Aucun enseignant encore affecté à cette classe.</Text>
        ) : (
          assignments
            .filter((a) => a.class_id === rosterClass?.id)
            .map((a) => (
              <View key={a.id} style={styles.subRow}>
                <Text style={Typography.body}>
                  • {a.subjects?.name} : {a.teachers?.profiles?.full_name}
                </Text>
                <TouchableOpacity
                  onPress={async () => {
                    try {
                      await adminService.deleteTeacherAssignment(a.id);
                      await loadActiveTabData();
                    } catch (err) {
                      Alert.alert('Erreur', err instanceof Error ? err.message : 'Suppression impossible.');
                    }
                  }}
                >
                  <Ionicons name="close-circle" size={18} color={Colors.danger} />
                </TouchableOpacity>
              </View>
            ))
        )}
        <PrimaryButton
          title="+ Affecter une matière / enseignant"
          variant="secondary"
          onPress={() => {
            const id = rosterClass?.id;
            setRosterClass(null);
            if (id) void openAssignForm(id);
          }}
        />
        <Text style={Typography.subtitle}>Élèves inscrits</Text>
        {rosterLoading ? (
          <Text style={Typography.caption}>Chargement des élèves...</Text>
        ) : rosterStudents.length === 0 ? (
          <Text style={Typography.caption}>Aucun élève inscrit dans cette classe.</Text>
        ) : (
          rosterStudents.map((s) => (
            <Text key={s.id} style={Typography.body}>
              • {s.full_name} ({s.student_number})
            </Text>
          ))
        )}
        <PrimaryButton title="Fermer" onPress={() => setRosterClass(null)} />
      </AppModal>

      <AppModal
        visible={subjectModal}
        onClose={() => setSubjectModal(false)}
        title={editingSubject ? 'Modifier la matière' : 'Nouvelle matière'}
      >
        <SelectField
          label="Niveau scolaire"
          required
          value={sLevelId}
          options={levels.map((l) => ({ value: l.id, label: l.name }))}
          onChange={setSLevelId}
        />
        <FormField label="Nom de la matière" required value={sName} onChangeText={setSName} />
        <FormField label="Code (optionnel)" value={sCode} onChangeText={setSCode} placeholder="Ex. MATH" />
        <View style={styles.modalFooter}>
          <PrimaryButton title="Annuler" variant="outline" onPress={() => setSubjectModal(false)} />
          <PrimaryButton title="Enregistrer" onPress={handleSaveSubject} loading={saving} />
        </View>
      </AppModal>

      <AppModal
        visible={assignModal}
        onClose={() => setAssignModal(false)}
        title="Affecter un enseignant"
      >
        <SelectField
          label="Enseignant"
          required
          value={aTeacherId}
          options={teachers.map((t) => ({
            value: t.id,
            label: t.profiles?.full_name ?? 'Enseignant',
            subtitle: t.specialty ?? undefined,
          }))}
          onChange={setATeacherId}
        />
        <SelectField
          label="Classe"
          required
          value={aClassId}
          options={classes.map((c) => ({ value: c.id, label: c.name }))}
          onChange={(val) => {
            setAClassId(val);
            setASubjectId('');
          }}
        />
        <SelectField
          label="Matière"
          required
          value={aSubjectId}
          options={subjects
            .filter((s) => !selectedClassObj || s.academic_level_id === selectedClassObj.academic_level_id)
            .map((s) => ({ value: s.id, label: s.name }))}
          onChange={setASubjectId}
        />
        <View style={styles.modalFooter}>
          <PrimaryButton title="Annuler" variant="outline" onPress={() => setAssignModal(false)} />
          <PrimaryButton title="Affecter" onPress={handleCreateAssignment} loading={saving} />
        </View>
      </AppModal>

      <AppModal
        visible={ttModal}
        onClose={() => setTtModal(false)}
        title="Nouvelle séance d’emploi du temps"
      >
        <SelectField
          label="Classe"
          required
          value={ttClassId}
          options={classes.map((c) => ({ value: c.id, label: c.name }))}
          onChange={(val) => {
            setTtClassId(val);
            setTtSubjectId('');
          }}
        />
        <SelectField
          label="Matière"
          required
          value={ttSubjectId}
          options={subjects
            .filter((s) => !ttClassObj || s.academic_level_id === ttClassObj.academic_level_id)
            .map((s) => ({ value: s.id, label: s.name }))}
          onChange={setTtSubjectId}
        />
        <SelectField
          label="Enseignant"
          required
          value={ttTeacherId}
          options={teachers.map((t) => ({ value: t.id, label: t.profiles?.full_name ?? 'Enseignant' }))}
          onChange={setTtTeacherId}
        />
        <SelectField
          label="Jour"
          required
          value={ttDay}
          options={[1, 2, 3, 4, 5, 6].map((d) => ({ value: String(d), label: DAY_OF_WEEK_LABELS[d] }))}
          onChange={setTtDay}
        />
        <FormField label="Heure début" required value={ttStart} onChangeText={setTtStart} placeholder="08:30" />
        <FormField label="Heure fin" required value={ttEnd} onChangeText={setTtEnd} placeholder="09:30" />
        <FormField label="Salle (optionnel)" value={ttRoom} onChangeText={setTtRoom} placeholder="Ex. Salle 2" />
        <View style={styles.modalFooter}>
          <PrimaryButton title="Annuler" variant="outline" onPress={() => setTtModal(false)} />
          <PrimaryButton title="Ajouter" onPress={handleCreateTimetable} loading={saving} />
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
  tabPill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.full, backgroundColor: Colors.surfaceWarm },
  tabPillActive: { backgroundColor: Colors.primary },
  tabText: { fontSize: 12, fontWeight: '600', color: Colors.textSecondary },
  tabTextActive: { color: '#FFFFFF' },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  filterRow: { gap: Spacing.xs, paddingBottom: 4 },
  filterPill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.full, backgroundColor: Colors.surfaceWarm },
  filterPillActive: { backgroundColor: Colors.primary },
  filterText: { fontSize: 12, fontWeight: '600', color: Colors.textSecondary },
  filterTextActive: { color: '#FFFFFF' },
  card: { gap: Spacing.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  title: { fontSize: 16, fontWeight: '700', color: Colors.text },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.sm, backgroundColor: Colors.primaryLight },
  chipText: { fontSize: 12, fontWeight: '700', color: Colors.primary },
  subRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, marginTop: Spacing.md },
});
