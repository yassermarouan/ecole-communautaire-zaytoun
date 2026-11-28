import React, { useState } from 'react';
import { Alert, Platform, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Radius, Spacing, Typography } from '../lib/theme';
import { AppModal, Card, PrimaryButton } from './UI';

type UpdateStatus =
  | { kind: 'idle' }
  | { kind: 'up-to-date' }
  | { kind: 'available' }
  | { kind: 'dev-unsupported' }
  | { kind: 'error'; message: string };

function formatUpdateError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : '';
  if (
    /UnknownHostException|Unable to resolve host|Network request failed|Failed to connect|SocketTimeoutException/i.test(
      raw
    )
  ) {
    return "Impossible de joindre le serveur de mise à jour (u.expo.dev). Vérifiez votre connexion Internet/DNS sur le téléphone ou désactivez un VPN/DNS privé, puis réessayez.";
  }
  return raw || fallback;
}

/** Administrator application-update controls using Expo EAS Update (Android & iOS). */
export function AppUpdateCard() {
  const [checking, setChecking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [status, setStatus] = useState<UpdateStatus>({ kind: 'idle' });

  const appVersion = Constants.expoConfig?.version ?? '1.0.0';
  const runtimeVersion = Updates.runtimeVersion ?? appVersion;
  const channelName = Updates.channel ?? (Updates.isEnabled ? 'default' : 'local / dev');
  const activeUpdateLabel = Updates.updateId
    ? Updates.updateId.slice(0, 8)
    : 'Intégrée (initiale)';

  const handleCheckForUpdate = async () => {
    if (Platform.OS === 'web') {
      setStatus({
        kind: 'error',
        message: 'Les mises à jour EAS Update sont disponibles uniquement sur Android et iOS.',
      });
      return;
    }

    if (__DEV__ || !Updates.isEnabled) {
      setStatus({ kind: 'dev-unsupported' });
      return;
    }

    try {
      setChecking(true);
      setStatus({ kind: 'idle' });
      const result = await Updates.checkForUpdateAsync();
      if (result.isAvailable) {
        setStatus({ kind: 'available' });
        setConfirmVisible(true);
      } else {
        setStatus({ kind: 'up-to-date' });
      }
    } catch (err) {
      const msg = formatUpdateError(err, 'Impossible de vérifier les mises à jour.');
      setStatus({ kind: 'error', message: msg });
      Alert.alert('Erreur de mise à jour', msg);
    } finally {
      setChecking(false);
    }
  };

  const handleUpdateNow = async () => {
    try {
      setDownloading(true);
      const fetched = await Updates.fetchUpdateAsync();
      if (fetched.isNew) {
        setConfirmVisible(false);
        await Updates.reloadAsync();
        return;
      }
      setConfirmVisible(false);
      setStatus({ kind: 'up-to-date' });
    } catch (err) {
      const msg = formatUpdateError(err, 'Échec du téléchargement de la mise à jour.');
      setStatus({ kind: 'error', message: msg });
      Alert.alert('Erreur de mise à jour', msg);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <>
      <Card style={styles.card}>
        <View style={styles.headerRow}>
          <Ionicons name="settings-outline" size={20} color={Colors.primaryDark} />
          <Text style={Typography.subtitle}>Paramètres de l’application</Text>
        </View>

        <View style={styles.metaBox}>
          <View style={styles.metaRow}>
            <Text style={Typography.caption}>Version installée</Text>
            <Text style={styles.metaValue}>v{appVersion}</Text>
          </View>
          <View style={styles.metaRow}>
            <Text style={Typography.caption}>Runtime / Canal</Text>
            <Text style={styles.metaValue}>
              {runtimeVersion} • {channelName}
            </Text>
          </View>
          <View style={styles.metaRow}>
            <Text style={Typography.caption}>Mise à jour active</Text>
            <Text style={styles.metaValue}>{activeUpdateLabel}</Text>
          </View>
        </View>

        {status.kind === 'up-to-date' ? (
          <View style={[styles.statusBanner, { backgroundColor: Colors.successBg }]}>
            <Ionicons name="checkmark-circle" size={18} color={Colors.success} />
            <Text style={[styles.statusText, { color: Colors.success }]}>
              Your app is up to date
            </Text>
          </View>
        ) : null}

        {status.kind === 'available' ? (
          <View style={[styles.statusBanner, { backgroundColor: Colors.primaryLight }]}>
            <Ionicons name="cloud-download-outline" size={18} color={Colors.primary} />
            <Text style={[styles.statusText, { color: Colors.primaryDark }]}>
              Une nouvelle mise à jour est disponible.
            </Text>
          </View>
        ) : null}

        {status.kind === 'dev-unsupported' ? (
          <View style={[styles.statusBanner, { backgroundColor: Colors.warningBg }]}>
            <Ionicons name="information-circle-outline" size={18} color={Colors.warning} />
            <Text style={[styles.statusText, { color: Colors.warning }]}>
              EAS Update est actif uniquement dans une version compilée (APK / IPA), pas en mode développement ou Expo Go.
            </Text>
          </View>
        ) : null}

        {status.kind === 'error' ? (
          <View style={[styles.statusBanner, { backgroundColor: Colors.dangerBg }]}>
            <Ionicons name="alert-circle-outline" size={18} color={Colors.danger} />
            <Text style={[styles.statusText, { color: Colors.danger }]}>{status.message}</Text>
          </View>
        ) : null}

        <PrimaryButton
          title="Update App"
          icon="refresh-outline"
          onPress={handleCheckForUpdate}
          loading={checking}
          disabled={checking || downloading}
        />

        {status.kind === 'available' && !confirmVisible ? (
          <PrimaryButton
            title="Update Now"
            icon="cloud-download-outline"
            variant="secondary"
            onPress={() => setConfirmVisible(true)}
            disabled={downloading}
          />
        ) : null}
      </Card>

      <AppModal
        visible={confirmVisible}
        onClose={() => {
          if (!downloading) setConfirmVisible(false);
        }}
        title="Update Available"
      >
        <Text style={Typography.body}>
          Une nouvelle mise à jour de l’application École Zaytoun est disponible. Voulez-vous la télécharger et redémarrer l’application pour l’appliquer maintenant ?
        </Text>
        <View style={styles.modalActions}>
          <PrimaryButton
            title="Annuler"
            variant="outline"
            onPress={() => setConfirmVisible(false)}
            disabled={downloading}
          />
          <PrimaryButton
            title="Update Now"
            icon="cloud-download-outline"
            onPress={handleUpdateNow}
            loading={downloading}
          />
        </View>
      </AppModal>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  metaBox: {
    backgroundColor: Colors.surfaceWarm,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 6,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  metaValue: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.text,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.sm,
    padding: Spacing.md,
  },
  statusText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.sm,
    marginTop: Spacing.md,
  },
});
