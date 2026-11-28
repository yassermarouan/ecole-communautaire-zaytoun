import React, { useCallback, useState } from 'react';
import {
  Alert,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { sharedService } from '../services/sharedService';
import { CACHE_KEYS, getCached } from '../lib/cache';
import { useAsyncLoad } from '../lib/useAsyncLoad';
import {
  getCachedSignedFileUrl,
  getSignedFileUrls,
  openOrDownloadPrivateFile,
} from '../lib/storage';
import { TARGET_TYPE_LABELS, formatDateFr } from '../lib/format';
import { Colors, Radius, Spacing, Typography } from '../lib/theme';
import { Card, EmptyState, StatusBadge } from './UI';
import { Announcement } from '../types/database';

export function NouveautesView() {
  const initialPosts = getCached<Announcement[]>(CACHE_KEYS.publishedNews);
  const [posts, setPosts] = useState<Announcement[]>(initialPosts ?? []);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const a of initialPosts ?? []) {
      const cachedUrl = getCachedSignedFileUrl('announcement-images', a.image_path);
      if (cachedUrl) map[a.id] = cachedUrl;
    }
    return map;
  });
  const [loading, setLoading] = useState(!initialPosts);

  const loadNews = useCallback(async () => {
    const hasCached = Boolean(getCached<Announcement[]>(CACHE_KEYS.publishedNews));
    if (!hasCached) setLoading(true);
    try {
      const list = await sharedService.getPublishedNews();
      setPosts(list);

      const paths = list.map((a) => a.image_path).filter((p): p is string => Boolean(p));
      if (paths.length > 0) {
        const signedByPath = await getSignedFileUrls('announcement-images', paths);
        const urlMap: Record<string, string> = {};
        for (const a of list) {
          if (a.image_path && signedByPath[a.image_path]) {
            urlMap[a.id] = signedByPath[a.image_path];
          }
        }
        setImageUrls(urlMap);
      } else {
        setImageUrls({});
      }
    } catch (err) {
      Alert.alert('Erreur', err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useAsyncLoad(loadNews);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={loadNews} colors={[Colors.primary]} />}
    >
      <View style={styles.headerBox}>
        <Text style={Typography.title}>Nouveautés de l’école</Text>
        <Text style={Typography.caption}>
          Actualités, photos et annonces officielles publiées par l’administration
        </Text>
      </View>

      {posts.length === 0 ? (
        <Card>
          <EmptyState
            icon="newspaper-outline"
            title="Aucune nouveauté publiée"
            description="Les publications et photos de l’École Communautaire Zaytoun apparaîtront ici."
          />
        </Card>
      ) : (
        posts.map((post) => (
          <Card key={post.id} style={styles.postCard}>
            <View style={styles.rowBetween}>
              <StatusBadge label={TARGET_TYPE_LABELS[post.target_type]} tone="info" />
              <Text style={Typography.caption}>
                {formatDateFr(post.published_at ?? post.created_at)}
              </Text>
            </View>

            <Text style={styles.postTitle}>{post.title}</Text>

            {imageUrls[post.id] ? (
              <Image
                source={{ uri: imageUrls[post.id] }}
                style={styles.postImage}
                resizeMode="cover"
              />
            ) : null}

            <Text style={Typography.body}>{post.description}</Text>

            {post.attachment_path ? (
              <TouchableOpacity
                style={styles.attachBtn}
                onPress={() =>
                  openOrDownloadPrivateFile(
                    'announcement-images',
                    post.attachment_path!,
                    post.attachment_name ?? undefined
                  )
                }
              >
                <Ionicons name="document-attach-outline" size={16} color={Colors.primary} />
                <Text style={styles.attachText}>
                  {post.attachment_name ?? 'Télécharger la pièce jointe'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </Card>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  headerBox: { gap: 4 },
  postCard: { gap: Spacing.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  postTitle: { fontSize: 18, fontWeight: '700', color: Colors.text },
  postImage: {
    width: '100%',
    height: 200,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceWarm,
  },
  attachBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: Colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.sm,
  },
  attachText: { fontSize: 13, fontWeight: '700', color: Colors.primary },
});
