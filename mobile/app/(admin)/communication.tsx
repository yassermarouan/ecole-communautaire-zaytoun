import React, { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { adminService } from '../../src/services/adminService';
import { sharedService } from '../../src/services/sharedService';
import { useAuth } from '../../src/lib/auth';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { usePaginatedList } from '../../src/lib/usePaginatedList';
import {
  PickedFile,
  openOrDownloadPrivateFile,
  pickDocumentFile,
  pickImageFile,
  uploadPrivateFile,
} from '../../src/lib/storage';
import {
  EVENT_TYPE_LABELS,
  TARGET_TYPE_LABELS,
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
  SelectField,
  StatusBadge,
} from '../../src/components/UI';
import {
  AcademicLevel,
  Announcement,
  AnnouncementStatus,
  AnnouncementTargetType,
  EventType,
  SchoolClass,
  SchoolEvent,
} from '../../src/types/database';

type TabKey = 'announcements' | 'calendar' | 'info';

export default function AdminCommunicationScreen() {
  const { profile } = useAuth();
  const [tab, setTab] = useState<TabKey>('announcements');
  const [loading, setLoading] = useState(false);

  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [levels, setLevels] = useState<AcademicLevel[]>([]);
  const [infoLoaded, setInfoLoaded] = useState(false);

  // Announcement modal
  const [annModal, setAnnModal] = useState(false);
  const [editingAnn, setEditingAnn] = useState<Announcement | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annDesc, setAnnDesc] = useState('');
  const [annTargetType, setAnnTargetType] = useState<AnnouncementTargetType>('all_parents');
  const [annClassId, setAnnClassId] = useState('');
  const [annLevelId, setAnnLevelId] = useState('');
  const [annStatus, setAnnStatus] = useState<AnnouncementStatus>('publie');
  const [annImage, setAnnImage] = useState<PickedFile | null>(null);
  const [annDoc, setAnnDoc] = useState<PickedFile | null>(null);

  // Event modal
  const [evModal, setEvModal] = useState(false);
  const [evTitle, setEvTitle] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [evType, setEvType] = useState<EventType>('evenement');
  const [evDate, setEvDate] = useState(new Date().toISOString().slice(0, 10));
  const [evClassId, setEvClassId] = useState('');

  // School info
  const [directorName, setDirectorName] = useState('');
  const [schoolPhone, setSchoolPhone] = useState('');
  const [schoolEmail, setSchoolEmail] = useState('');
  const [schoolAddress, setSchoolAddress] = useState('');
  const [officeHours, setOfficeHours] = useState('');
  const [massarUrl, setMassarUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const annPager = usePaginatedList<Announcement>({
    pageSize: 15,
    enabled: tab === 'announcements',
    fetcher: useCallback(
      ({ offset, limit }) => sharedService.getAnnouncementsPage({ offset, limit }),
      []
    ),
  });

  const eventPager = usePaginatedList<SchoolEvent>({
    pageSize: 20,
    enabled: tab === 'calendar',
    fetcher: useCallback(
      ({ offset, limit }) => sharedService.getSchoolEventsPage({ offset, limit }),
      []
    ),
  });

  const loadSchoolInfo = useCallback(async (force = false) => {
    if (infoLoaded && !force) return;
    setLoading(true);
    try {
      const info = await sharedService.getSchoolInfo();
      if (info) {
        setDirectorName(info.director_name);
        setSchoolPhone(info.phone);
        setSchoolEmail(info.email);
        setSchoolAddress(info.address);
        setOfficeHours(info.office_hours);
        setMassarUrl(info.massar_url);
      }
      setInfoLoaded(true);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [infoLoaded]);

  const loadInfoIfNeeded = useCallback(async () => {
    if (tab === 'info') {
      await loadSchoolInfo();
    }
  }, [tab, loadSchoolInfo]);

  useAsyncLoad(loadInfoIfNeeded);

  const ensureTargetOptionsLoaded = async (): Promise<{
    cls: SchoolClass[];
    lvl: AcademicLevel[];
  }> => {
    if (classes.length > 0 && levels.length > 0) {
      return { cls: classes, lvl: levels };
    }
    const [cls, lvl] = await Promise.all([
      adminService.getClasses(),
      adminService.getAcademicLevels(),
    ]);
    setClasses(cls);
    setLevels(lvl);
    return { cls, lvl };
  };

  const openAnnForm = async (ann?: Announcement) => {
    try {
      const { cls, lvl } = await ensureTargetOptionsLoaded();
      if (ann) {
        setEditingAnn(ann);
        setAnnTitle(ann.title);
        setAnnDesc(ann.description);
        setAnnTargetType(ann.target_type);
        setAnnClassId(ann.target_class_id ?? '');
        setAnnLevelId(ann.target_level_id ?? '');
        setAnnStatus(ann.status);
      } else {
        setEditingAnn(null);
        setAnnTitle('');
        setAnnDesc('');
        setAnnTargetType('all_parents');
        setAnnClassId(cls[0]?.id ?? '');
        setAnnLevelId(lvl[0]?.id ?? '');
        setAnnStatus('publie');
      }
      setAnnImage(null);
      setAnnDoc(null);
      setAnnModal(true);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    }
  };

  const openEventForm = async () => {
    try {
      await ensureTargetOptionsLoaded();
      setEvModal(true);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    }
  };

  const handleSaveAnnouncement = async () => {
    if (!profile || !annTitle.trim() || !annDesc.trim()) {
      Alert.alert('Champs requis', 'Titre et description obligatoires.');
      return;
    }
    try {
      setSaving(true);
      let imagePath = editingAnn?.image_path ?? null;
      let attPath = editingAnn?.attachment_path ?? null;
      let attName = editingAnn?.attachment_name ?? null;
      const folderId = editingAnn?.id ?? `draft-${Date.now()}`;

      if (annImage) {
        const up = await uploadPrivateFile('announcement-images', folderId, annImage);
        imagePath = up.path;
      }
      if (annDoc) {
        const up = await uploadPrivateFile('announcement-images', folderId, annDoc);
        attPath = up.path;
        attName = up.name;
      }

      await adminService.saveAnnouncement({
        id: editingAnn?.id,
        title: annTitle.trim(),
        description: annDesc.trim(),
        target_type: annTargetType,
        target_class_id: annTargetType === 'class' ? annClassId : null,
        target_level_id: annTargetType === 'academic_level' ? annLevelId : null,
        status: annStatus,
        image_path: imagePath,
        attachment_path: attPath,
        attachment_name: attName,
        created_by: profile.id,
      });

      setAnnModal(false);
      await annPager.refresh();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Publication impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateEvent = async () => {
    if (!profile || !evTitle.trim() || !evDate.trim()) {
      Alert.alert('Champs requis', 'Titre et date obligatoires.');
      return;
    }
    try {
      setSaving(true);
      await adminService.createSchoolEvent({
        title: evTitle.trim(),
        description: evDesc.trim() || undefined,
        event_type: evType,
        event_date: evDate.trim(),
        target_class_id: evClassId || null,
        created_by: profile.id,
      });
      setEvModal(false);
      setEvTitle('');
      setEvDesc('');
      await eventPager.refresh();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Création impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSchoolInfo = async () => {
    try {
      setSaving(true);
      await adminService.updateSchoolInfo({
        director_name: directorName.trim(),
        phone: schoolPhone.trim(),
        email: schoolEmail.trim(),
        address: schoolAddress.trim(),
        office_hours: officeHours.trim(),
        massar_url: massarUrl.trim(),
      });
      Alert.alert('Succès', "Informations de contact de l'école mises à jour.");
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.tabsBar}>
        {(
          [
            ['announcements', 'Annonces / Nouveautés'],
            ['calendar', 'Calendrier'],
            ['info', 'Contact École'],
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

      {tab === 'announcements' &&
        (annPager.loading && annPager.items.length === 0 ? (
          <LoadingScreen message="Chargement des annonces..." />
        ) : (
          <FlatList
            data={annPager.items}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.content}
            refreshing={annPager.refreshing}
            onRefresh={annPager.refresh}
            onEndReached={annPager.loadMore}
            onEndReachedThreshold={0.4}
            ListHeaderComponent={
              <PrimaryButton
                title="Publier une annonce / nouveauté"
                icon="megaphone-outline"
                onPress={() => void openAnnForm()}
              />
            }
            ListEmptyComponent={<EmptyState title="Aucune annonce" />}
            ListFooterComponent={
              <PaginatedFooter
                loadingMore={annPager.loadingMore}
                hasMore={annPager.hasMore}
                itemCount={annPager.items.length}
              />
            }
            renderItem={({ item: a }) => (
              <Card style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.title, { flex: 1 }]}>{a.title}</Text>
                  <StatusBadge
                    label={a.status === 'publie' ? 'Publiée' : a.status === 'archive' ? 'Archivée' : 'Brouillon'}
                    tone={a.status === 'publie' ? 'success' : a.status === 'archive' ? 'neutral' : 'warning'}
                  />
                </View>
                <Text style={Typography.caption}>
                  Cible : {TARGET_TYPE_LABELS[a.target_type]}
                  {a.classes?.name ? ` (${a.classes.name})` : ''}
                  {a.academic_levels?.name ? ` (${a.academic_levels.name})` : ''}
                  {a.image_path ? ' • 📷 Photo jointe' : ''}
                </Text>
                <Text style={Typography.body}>{a.description}</Text>

                {a.attachment_path ? (
                  <TouchableOpacity
                    onPress={() =>
                      openOrDownloadPrivateFile('announcement-images', a.attachment_path!, a.attachment_name ?? undefined)
                    }
                  >
                    <Text style={styles.attachLink}>📎 {a.attachment_name ?? 'Pièce jointe'}</Text>
                  </TouchableOpacity>
                ) : null}

                <View style={styles.actionsRow}>
                  <TouchableOpacity style={styles.chip} onPress={() => void openAnnForm(a)}>
                    <Text style={styles.chipText}>Modifier</Text>
                  </TouchableOpacity>
                  {a.status !== 'publie' ? (
                    <TouchableOpacity
                      style={styles.chip}
                      onPress={async () => {
                        try {
                          await adminService.updateAnnouncementStatus(a.id, 'publie');
                          await annPager.refresh();
                        } catch (err) {
                          Alert.alert('Erreur', err instanceof Error ? err.message : 'Action impossible.');
                        }
                      }}
                    >
                      <Text style={styles.chipText}>Publier</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={styles.chip}
                      onPress={async () => {
                        try {
                          await adminService.updateAnnouncementStatus(a.id, 'brouillon');
                          await annPager.refresh();
                        } catch (err) {
                          Alert.alert('Erreur', err instanceof Error ? err.message : 'Action impossible.');
                        }
                      }}
                    >
                      <Text style={styles.chipText}>Dépublier</Text>
                    </TouchableOpacity>
                  )}
                  {a.status !== 'archive' ? (
                    <TouchableOpacity
                      style={styles.chip}
                      onPress={async () => {
                        try {
                          await adminService.updateAnnouncementStatus(a.id, 'archive');
                          await annPager.refresh();
                        } catch (err) {
                          Alert.alert('Erreur', err instanceof Error ? err.message : 'Action impossible.');
                        }
                      }}
                    >
                      <Text style={styles.chipText}>Archiver</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </Card>
            )}
          />
        ))}

      {tab === 'calendar' &&
        (eventPager.loading && eventPager.items.length === 0 ? (
          <LoadingScreen message="Chargement du calendrier..." />
        ) : (
          <FlatList
            data={eventPager.items}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.content}
            refreshing={eventPager.refreshing}
            onRefresh={eventPager.refresh}
            onEndReached={eventPager.loadMore}
            onEndReachedThreshold={0.4}
            ListHeaderComponent={
              <PrimaryButton
                title="Ajouter un événement"
                icon="calendar-outline"
                onPress={() => void openEventForm()}
              />
            }
            ListEmptyComponent={<EmptyState title="Aucun événement planifié" />}
            ListFooterComponent={
              <PaginatedFooter
                loadingMore={eventPager.loadingMore}
                hasMore={eventPager.hasMore}
                itemCount={eventPager.items.length}
              />
            }
            renderItem={({ item: ev }) => (
              <Card style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>{ev.title}</Text>
                    <Text style={Typography.caption}>
                      {formatDateFr(ev.event_date)} • {EVENT_TYPE_LABELS[ev.event_type]}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={async () => {
                      try {
                        await adminService.deleteSchoolEvent(ev.id);
                        await eventPager.refresh();
                      } catch (err) {
                        Alert.alert('Erreur', err instanceof Error ? err.message : 'Suppression impossible.');
                      }
                    }}
                  >
                    <Ionicons name="trash-outline" size={20} color={Colors.danger} />
                  </TouchableOpacity>
                </View>
                {ev.description ? <Text style={Typography.body}>{ev.description}</Text> : null}
              </Card>
            )}
          />
        ))}

      {tab === 'info' && (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={() => void loadSchoolInfo(true)} colors={[Colors.primary]} />
          }
        >
          <Card style={styles.card}>
            <Text style={Typography.title}>Page Contact de l’école</Text>
            <Text style={Typography.caption}>
              Ces informations sont affichées aux parents dans la page Contact et Mon compte (lien Massar).
            </Text>
            <FormField label="Directeur" value={directorName} onChangeText={setDirectorName} />
            <FormField label="Téléphone de l'école" value={schoolPhone} onChangeText={setSchoolPhone} />
            <FormField label="E-mail de l'école" value={schoolEmail} onChangeText={setSchoolEmail} autoCapitalize="none" />
            <FormField label="Adresse" value={schoolAddress} onChangeText={setSchoolAddress} />
            <FormField label="Horaires d'accueil" value={officeHours} onChangeText={setOfficeHours} />
            <FormField label="Lien portail Massar" value={massarUrl} onChangeText={setMassarUrl} autoCapitalize="none" />
            <PrimaryButton title="Enregistrer les coordonnées" icon="save-outline" onPress={handleSaveSchoolInfo} loading={saving} />
          </Card>
        </ScrollView>
      )}

      <AppModal
        visible={annModal}
        onClose={() => setAnnModal(false)}
        title={editingAnn ? 'Modifier l’annonce' : 'Nouvelle annonce / nouveauté'}
      >
        <FormField label="Titre" required value={annTitle} onChangeText={setAnnTitle} />
        <FormField label="Description" required value={annDesc} onChangeText={setAnnDesc} multiline />
        <SelectField
          label="Public cible"
          required
          value={annTargetType}
          options={[
            { value: 'all_parents', label: 'Tous les parents' },
            { value: 'all_teachers', label: 'Tous les enseignants' },
            { value: 'all', label: 'Toute l’école' },
            { value: 'class', label: 'Classe spécifique' },
            { value: 'academic_level', label: 'Niveau scolaire' },
          ]}
          onChange={(v) => setAnnTargetType(v as AnnouncementTargetType)}
        />
        {annTargetType === 'class' ? (
          <SelectField
            label="Classe cible"
            required
            value={annClassId}
            options={classes.map((c) => ({ value: c.id, label: c.name }))}
            onChange={setAnnClassId}
          />
        ) : null}
        {annTargetType === 'academic_level' ? (
          <SelectField
            label="Niveau cible"
            required
            value={annLevelId}
            options={levels.map((l) => ({ value: l.id, label: l.name }))}
            onChange={setAnnLevelId}
          />
        ) : null}
        <SelectField
          label="Statut"
          required
          value={annStatus}
          options={[
            { value: 'publie', label: 'Publier immédiatement' },
            { value: 'brouillon', label: 'Enregistrer en brouillon' },
          ]}
          onChange={(v) => setAnnStatus(v as AnnouncementStatus)}
        />

        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={styles.chip}
            onPress={async () => {
              try {
                const img = await pickImageFile();
                if (img) setAnnImage(img);
              } catch (err) {
                Alert.alert('Erreur', err instanceof Error ? err.message : 'Impossible de sélectionner une photo.');
              }
            }}
          >
            <Text style={styles.chipText}>{annImage ? `Photo : ${annImage.name}` : '+ Photo'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.chip}
            onPress={async () => {
              try {
                const doc = await pickDocumentFile();
                if (doc) setAnnDoc(doc);
              } catch (err) {
                Alert.alert('Erreur', err instanceof Error ? err.message : 'Impossible de sélectionner un fichier.');
              }
            }}
          >
            <Text style={styles.chipText}>{annDoc ? `Fichier : ${annDoc.name}` : '+ Pièce jointe'}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.modalFooter}>
          <PrimaryButton title="Annuler" variant="outline" onPress={() => setAnnModal(false)} />
          <PrimaryButton title="Enregistrer" onPress={handleSaveAnnouncement} loading={saving} />
        </View>
      </AppModal>

      <AppModal
        visible={evModal}
        onClose={() => setEvModal(false)}
        title="Nouvel événement scolaire"
      >
        <FormField label="Titre" required value={evTitle} onChangeText={setEvTitle} />
        <FormField label="Description" value={evDesc} onChangeText={setEvDesc} multiline />
        <SelectField
          label="Type d'événement"
          required
          value={evType}
          options={[
            { value: 'evenement', label: 'Événement scolaire' },
            { value: 'reunion', label: 'Réunion parents' },
            { value: 'vacances', label: 'Vacances scolaires' },
            { value: 'examen', label: 'Évaluation / Examen' },
            { value: 'autre', label: 'Autre date importante' },
          ]}
          onChange={(v) => setEvType(v as EventType)}
        />
        <FormField label="Date (AAAA-MM-JJ)" required value={evDate} onChangeText={setEvDate} />
        <SelectField
          label="Classe concernée (optionnel)"
          value={evClassId}
          options={[{ value: '', label: 'Toute l’école' }, ...classes.map((c) => ({ value: c.id, label: c.name }))]}
          onChange={setEvClassId}
        />
        <View style={styles.modalFooter}>
          <PrimaryButton title="Annuler" variant="outline" onPress={() => setEvModal(false)} />
          <PrimaryButton title="Publier" onPress={handleCreateEvent} loading={saving} />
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
  card: { gap: Spacing.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  title: { fontSize: 16, fontWeight: '700', color: Colors.text },
  attachLink: { fontSize: 13, fontWeight: '600', color: Colors.primary },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.sm, backgroundColor: Colors.primaryLight },
  chipText: { fontSize: 12, fontWeight: '700', color: Colors.primary },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, marginTop: Spacing.md },
});
