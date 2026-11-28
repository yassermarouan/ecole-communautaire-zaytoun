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
import { Ionicons } from '@expo/vector-icons';
import { adminService } from '../../src/services/adminService';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { DAY_OF_WEEK_LABELS } from '../../src/lib/format';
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
  const [students, setStudents] = useState<Student[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [timetable, setTimetable] = useState<TimetableEntry[]>([]);

  const [filterClassId, setFilterClassId] = useState<string>('all');

  // Class modal
  const [classModal, setClassModal] = useState(false);
  const [editingClass, setEditingClass] = useState<SchoolClass | null>(null);
  const [cName, setCName] = useState('');
  const [cLevelId, setCLevelId] = useState('');
  const [cYear, setCYear] = useState('2026-2027');
  const [cCapacity, setCCapacity] = useState('30');

  const [rosterClass, setRosterClass] = useState<SchoolClass | null>(null);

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

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [lvl, cls, st, sub, tea, ass, tt] = await Promise.all([
        adminService.getAcademicLevels(),
        adminService.getClasses(),
        adminService.getStudents(false),
        adminService.getSubjects(),
        adminService.getTeachers(),
        adminService.getTeacherAssignments(),
        adminService.getTimetableEntries(),
      ]);
      setLevels(lvl);
      setClasses(cls);
      setStudents(st);
      setSubjects(sub);
      setTeachers(tea);
      setAssignments(ass);
      setTimetable(tt);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useAsyncLoad(loadData);

  const openClassForm = (cls?: SchoolClass) => {
    if (cls) {
      setEditingClass(cls);
      setCName(cls.name);
      setCLevelId(cls.academic_level_id);
      setCYear(cls.school_year);
      setCCapacity(String(cls.capacity));
    } else {
      setEditingClass(null);
      setCName('');
      setCLevelId(levels[0]?.id ?? '');
      setCYear('2026-2027');
      setCCapacity('30');
    }
    setClassModal(true);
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
      await loadData();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Sauvegarde impossible.');
    } finally {
      setSaving(false);
    }
  };

  const openSubjectForm = (sub?: Subject) => {
    if (sub) {
      setEditingSubject(sub);
      setSName(sub.name);
      setSLevelId(sub.academic_level_id);
      setSCode(sub.code ?? '');
    } else {
      setEditingSubject(null);
      setSName('');
      setSLevelId(levels[0]?.id ?? '');
      setSCode('');
    }
    setSubjectModal(true);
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
      await loadData();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const openAssignForm = (presetClassId?: string, presetSubjectId?: string) => {
    setATeacherId(teachers[0]?.id ?? '');
    setAClassId(presetClassId ?? classes[0]?.id ?? '');
    setASubjectId(presetSubjectId ?? '');
    setAssignModal(true);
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
      await loadData();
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
      await loadData();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Ajout impossible.');
    } finally {
      setSaving(false);
    }
  };

  const selectedClassObj = classes.find((c) => c.id === aClassId);
  const ttClassObj = classes.find((c) => c.id === ttClassId);
  const filteredAssignments =
    filterClassId === 'all' ? assignments : assignments.filter((a) => a.class_id === filterClassId);
  const filteredTimetable =
    filterClassId === 'all' ? timetable : timetable.filter((t) => t.class_id === filterClassId);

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

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadData} colors={[Colors.primary]} />}
      >
        {tab === 'classes' && (
          <>
            <PrimaryButton title="Créer une classe" icon="add-circle-outline" onPress={() => openClassForm()} />
            {classes.length === 0 ? (
              <EmptyState title="Aucune classe enregistrée" />
            ) : (
              classes.map((cls) => {
                const count = students.filter((s) => s.class_id === cls.id).length;
                const clsAssigns = assignments.filter((a) => a.class_id === cls.id);
                const uniqueTeachersCount = new Set(clsAssigns.map((a) => a.teacher_id)).size;
                return (
                  <Card key={cls.id} style={styles.card}>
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
                      <TouchableOpacity style={styles.chip} onPress={() => setRosterClass(cls)}>
                        <Text style={styles.chipText}>Détails & Équipe</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.chip} onPress={() => openAssignForm(cls.id)}>
                        <Text style={styles.chipText}>+ Matière / Prof</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.chip} onPress={() => openClassForm(cls)}>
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
                                loadData();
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
              })
            )}
          </>
        )}

        {tab === 'subjects' && (
          <>
            <PrimaryButton title="Ajouter une matière" icon="book-outline" onPress={() => openSubjectForm()} />
            {levels.map((lvl) => {
              const lvlSubjects = subjects.filter((s) => s.academic_level_id === lvl.id);
              return (
                <Card key={lvl.id} style={styles.card}>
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
                            <TouchableOpacity onPress={() => openSubjectForm(sub)}>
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
                                      loadData();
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
            })}
          </>
        )}

        {(tab === 'assignments' || tab === 'timetable') && (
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
        )}

        {tab === 'assignments' && (
          <>
            <PrimaryButton
              title="Affecter un enseignant à une matière"
              icon="person-add-outline"
              onPress={() => openAssignForm()}
            />
            {filteredAssignments.length === 0 ? (
              <EmptyState title="Aucune affectation définie" />
            ) : (
              filteredAssignments.map((a) => (
                <Card key={a.id} style={styles.card}>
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
                          await loadData();
                        } catch (err) {
                          Alert.alert('Erreur', err instanceof Error ? err.message : 'Suppression impossible.');
                        }
                      }}
                    >
                      <Ionicons name="trash-outline" size={20} color={Colors.danger} />
                    </TouchableOpacity>
                  </View>
                </Card>
              ))
            )}
          </>
        )}

        {tab === 'timetable' && (
          <>
            <PrimaryButton
              title="Ajouter une séance à l'emploi du temps"
              icon="time-outline"
              onPress={() => {
                setTtClassId(filterClassId !== 'all' ? filterClassId : classes[0]?.id ?? '');
                setTtTeacherId(teachers[0]?.id ?? '');
                setTtSubjectId('');
                setTtModal(true);
              }}
            />
            {filteredTimetable.length === 0 ? (
              <EmptyState title="Aucune séance planifiée" />
            ) : (
              filteredTimetable.map((slot) => (
                <Card key={slot.id} style={styles.card}>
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
                          await loadData();
                        } catch (err) {
                          Alert.alert('Erreur', err instanceof Error ? err.message : 'Suppression impossible.');
                        }
                      }}
                    >
                      <Ionicons name="trash-outline" size={20} color={Colors.danger} />
                    </TouchableOpacity>
                  </View>
                </Card>
              ))
            )}
          </>
        )}
      </ScrollView>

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
                      await loadData();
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
            if (id) openAssignForm(id);
          }}
        />
        <Text style={Typography.subtitle}>Élèves inscrits</Text>
        {students.filter((s) => s.class_id === rosterClass?.id).length === 0 ? (
          <Text style={Typography.caption}>Aucun élève inscrit dans cette classe.</Text>
        ) : (
          students
            .filter((s) => s.class_id === rosterClass?.id)
            .map((s) => (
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
