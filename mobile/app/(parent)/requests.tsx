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
import { useParent } from '../../src/lib/parentContext';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { CACHE_KEYS, getCached } from '../../src/lib/cache';
import { parentService } from '../../src/services/parentService';
import {
  REQUEST_STATUS_LABELS,
  REQUEST_TYPE_LABELS,
  formatDateFr,
} from '../../src/lib/format';
import { Colors, Radius, Spacing, Typography } from '../../src/lib/theme';
import {
  AppModal,
  Card,
  EmptyState,
  FormField,
  PrimaryButton,
  StatusBadge,
} from '../../src/components/UI';
import { TeacherRequest } from '../../src/types/database';

export default function ParentRequestsScreen() {
  const { selectedChild } = useParent();
  const [requests, setRequests] = useState<TeacherRequest[]>([]);
  const [loading, setLoading] = useState(false);

  const [activeReq, setActiveReq] = useState<TeacherRequest | null>(null);
  const [replyText, setReplyText] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    const stId = selectedChild?.student.id;
    if (!stId) {
      setRequests([]);
      return;
    }
    const cached = getCached<TeacherRequest[]>(CACHE_KEYS.childRequests(stId));
    if (cached) {
      setRequests(cached);
    } else {
      setLoading(true);
    }
    try {
      const list = await parentService.getChildTeacherRequests(stId);
      setRequests(list);
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [selectedChild?.student.id]);

  useAsyncLoad(loadData);

  const openRespond = (req: TeacherRequest) => {
    setActiveReq(req);
    setReplyText(req.parent_response ?? '');
  };

  const handleRespond = async (status: 'vu' | 'resolu') => {
    if (!activeReq) return;
    try {
      setSaving(true);
      await parentService.respondToTeacherRequest(activeReq.id, status, replyText);
      setActiveReq(null);
      await loadData();
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Mise à jour impossible.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadData} colors={[Colors.primary]} />}
      >
        <Text style={Typography.title}>Mes demandes</Text>
        <Text style={Typography.caption}>
          Demandes envoyées par les enseignants pour {selectedChild?.student.full_name ?? 'votre enfant'}
        </Text>

        {requests.length === 0 ? (
          <Card>
            <EmptyState
              icon="hand-left-outline"
              title="Aucune demande en cours"
              description="Lorsqu’un enseignant a une demande particulière (fournitures, document, rendez-vous), elle apparaîtra ici."
            />
          </Card>
        ) : (
          requests.map((r) => (
            <Card key={r.id} style={{ gap: Spacing.sm }} onPress={() => openRespond(r)}>
              <View style={styles.rowBetween}>
                <StatusBadge label={REQUEST_TYPE_LABELS[r.request_type]} tone="info" />
                <StatusBadge
                  label={REQUEST_STATUS_LABELS[r.status]}
                  tone={r.status === 'resolu' ? 'success' : r.status === 'vu' ? 'info' : 'warning'}
                />
              </View>
              <Text style={styles.title}>{r.title}</Text>
              <Text style={Typography.body}>{r.description}</Text>
              <Text style={Typography.caption}>
                De {r.teachers?.profiles?.full_name ?? 'Enseignant'} • {formatDateFr(r.created_at)}
              </Text>
              {r.parent_response ? (
                <View style={styles.replyBox}>
                  <Text style={styles.replyText}>Votre réponse : {r.parent_response}</Text>
                </View>
              ) : null}
              <TouchableOpacity style={styles.chip} onPress={() => openRespond(r)}>
                <Text style={styles.chipText}>Répondre / Mettre à jour</Text>
              </TouchableOpacity>
            </Card>
          ))
        )}
      </ScrollView>

      <AppModal
        visible={Boolean(activeReq)}
        onClose={() => setActiveReq(null)}
        title={activeReq?.title ?? 'Demande enseignant'}
      >
        {activeReq ? (
          <>
            <Text style={Typography.body}>{activeReq.description}</Text>
            <FormField
              label="Votre réponse / commentaire"
              value={replyText}
              onChangeText={setReplyText}
              multiline
              placeholder="Ex. Fournitures achetées, document prêt pour demain..."
            />
            <View style={styles.modalActions}>
              <PrimaryButton
                title="Marquer Vu"
                variant="outline"
                onPress={() => handleRespond('vu')}
                loading={saving}
              />
              <PrimaryButton
                title="Marquer Résolu"
                onPress={() => handleRespond('resolu')}
                loading={saving}
              />
            </View>
          </>
        ) : null}
      </AppModal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 16, fontWeight: '700', color: Colors.text },
  replyBox: { backgroundColor: Colors.successBg, padding: Spacing.sm, borderRadius: Radius.sm },
  replyText: { fontSize: 13, color: Colors.success, fontWeight: '600' },
  chip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    backgroundColor: Colors.primaryLight,
  },
  chipText: { fontSize: 12, fontWeight: '700', color: Colors.primary },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
});
