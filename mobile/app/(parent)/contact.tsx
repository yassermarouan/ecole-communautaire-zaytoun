import React, { useCallback, useState } from 'react';
import { Linking, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { sharedService } from '../../src/services/sharedService';
import { useAsyncLoad } from '../../src/lib/useAsyncLoad';
import { CACHE_KEYS, getCached } from '../../src/lib/cache';
import { Colors, Spacing, Typography } from '../../src/lib/theme';
import { ZaytounLogo } from '../../src/components/ZaytounLogo';
import { Card, PrimaryButton } from '../../src/components/UI';
import { SchoolInfo } from '../../src/types/database';

export default function ParentContactScreen() {
  const router = useRouter();
  const cached = getCached<SchoolInfo | null>(CACHE_KEYS.schoolInfo);
  const [info, setInfo] = useState<SchoolInfo | null>(cached ?? null);
  const [loading, setLoading] = useState(cached === undefined);

  const loadInfo = useCallback(async () => {
    if (getCached(CACHE_KEYS.schoolInfo) === undefined) setLoading(true);
    try {
      setInfo(await sharedService.getSchoolInfo());
    } finally {
      setLoading(false);
    }
  }, []);

  useAsyncLoad(loadInfo);

  const phone = info?.phone ?? '+212 5 00 00 00 00';
  const email = info?.email ?? 'contact@ecolezaytoun.ma';
  const director = info?.director_name ?? 'Abdelmonaim Marouan';
  const address = info?.address ?? 'Douar Zaytoun, Maroc';
  const hours = info?.office_hours ?? 'Lundi – Samedi : 08h30 – 12h00 / 14h00 – 16h30';
  const massarUrl = info?.massar_url ?? 'https://massarservice.men.gov.ma/moutamadris/Account';

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={loadInfo} colors={[Colors.primary]} />}
    >
      <Card style={styles.hero}>
        <ZaytounLogo />
      </Card>

      <Card style={{ gap: Spacing.md }}>
        <Text style={Typography.title}>Coordonnées de l’établissement</Text>

        <View style={styles.row}>
          <Ionicons name="person-outline" size={20} color={Colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={Typography.caption}>Direction</Text>
            <Text style={styles.value}>M. {director}</Text>
          </View>
        </View>

        <View style={styles.row}>
          <Ionicons name="call-outline" size={20} color={Colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={Typography.caption}>Téléphone</Text>
            <Text style={styles.value}>{phone}</Text>
          </View>
        </View>

        <View style={styles.row}>
          <Ionicons name="mail-outline" size={20} color={Colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={Typography.caption}>E-mail</Text>
            <Text style={styles.value}>{email}</Text>
          </View>
        </View>

        <View style={styles.row}>
          <Ionicons name="location-outline" size={20} color={Colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={Typography.caption}>Adresse</Text>
            <Text style={styles.value}>{address}</Text>
          </View>
        </View>

        <View style={styles.row}>
          <Ionicons name="time-outline" size={20} color={Colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={Typography.caption}>Horaires d’accueil</Text>
            <Text style={styles.value}>{hours}</Text>
          </View>
        </View>
      </Card>

      <View style={{ gap: Spacing.sm }}>
        <PrimaryButton
          title="Appeler l’école"
          icon="call-outline"
          onPress={() => Linking.openURL(`tel:${phone.replace(/\s+/g, '')}`)}
        />
        <PrimaryButton
          title="Écrire à l’administration"
          variant="secondary"
          icon="chatbubbles-outline"
          onPress={() => router.push('/(parent)/admin-messages')}
        />
        <PrimaryButton
          title="Envoyer un e-mail"
          variant="outline"
          icon="mail-outline"
          onPress={() => Linking.openURL(`mailto:${email}`)}
        />
        <PrimaryButton
          title="Accéder au portail Massar"
          variant="outline"
          icon="open-outline"
          onPress={() => Linking.openURL(massarUrl)}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  hero: { alignItems: 'center', paddingVertical: Spacing.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  value: { fontSize: 15, fontWeight: '600', color: Colors.text },
});
