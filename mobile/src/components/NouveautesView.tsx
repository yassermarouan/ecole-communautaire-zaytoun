import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { sharedService } from '../services/sharedService';
import { realtimeHub } from '../lib/realtime';
import { usePaginatedList } from '../lib/usePaginatedList';
import { openOrDownloadPrivateFile } from '../lib/storage';
import { TARGET_TYPE_LABELS, formatDateFr } from '../lib/format';
import { Colors, Radius, Spacing, Typography } from '../lib/theme';
import { Card, EmptyState, LoadingScreen, PaginatedFooter, StatusBadge } from './UI';
import { LazySignedImage } from './LazySignedImage';
import { Announcement } from '../types/database';

const PAGE_SIZE = 10;

export function NouveautesView() {
  const [visibleIds, setVisibleIds] = useState<Set<string>>(() => new Set());

  const {
    items: posts,
    setItems: setPosts,
    loading,
    refreshing,
    loadingMore,
    hasMore,
    refresh,
    loadMore,
  } = usePaginatedList<Announcement>({
    pageSize: PAGE_SIZE,
    maxItems: 60,
    fetcher: useCallback(
      ({ offset, limit }) => sharedService.getPublishedNewsPage({ offset, limit }),
      []
    ),
  });

  useEffect(() => {
    return realtimeHub.onAnnouncement((eventType, ann) => {
      if (eventType === 'DELETE' || ann.status !== 'publie') {
        setPosts((prev) => prev.filter((p) => p.id !== ann.id));
        return;
      }
      setPosts((prev) => {
        const idx = prev.findIndex((p) => p.id === ann.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...prev[idx], ...ann };
          return next;
        }
        return [ann, ...prev].slice(0, 60);
      });
    });
  }, [setPosts]);

  const viewabilityConfig = useMemo(() => ({ itemVisiblePercentThreshold: 10 }), []);
  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: { item?: unknown }[] }) => {
      setVisibleIds((prev) => {
        let changed = false;
        const next = new Set(prev);
        for (const token of viewableItems) {
          const item = token.item as Announcement | undefined;
          if (item?.id && !next.has(item.id)) {
            next.add(item.id);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    },
    []
  );

  if (loading && posts.length === 0) {
    return <LoadingScreen message="Chargement des nouveautés..." />;
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      data={posts}
      keyExtractor={(item) => item.id}
      refreshing={refreshing}
      onRefresh={refresh}
      onEndReached={loadMore}
      onEndReachedThreshold={0.4}
      initialNumToRender={4}
      maxToRenderPerBatch={4}
      windowSize={3}
      removeClippedSubviews={Platform.OS === 'android'}
      viewabilityConfig={viewabilityConfig}
      onViewableItemsChanged={onViewableItemsChanged}
      ListHeaderComponent={
        <View style={styles.headerBox}>
          <Text style={Typography.title}>Nouveautés de l’école</Text>
          <Text style={Typography.caption}>
            Actualités, photos et annonces officielles publiées par l’administration
          </Text>
        </View>
      }
      ListEmptyComponent={
        <Card>
          <EmptyState
            icon="newspaper-outline"
            title="Aucune nouveauté publiée"
            description="Les publications et photos de l’École Communautaire Zaytoun apparaîtront ici."
          />
        </Card>
      }
      ListFooterComponent={
        <PaginatedFooter loadingMore={loadingMore} hasMore={hasMore} itemCount={posts.length} />
      }
      renderItem={({ item: post, index }) => (
        <Card style={styles.postCard}>
          <View style={styles.rowBetween}>
            <StatusBadge label={TARGET_TYPE_LABELS[post.target_type]} tone="info" />
            <Text style={Typography.caption}>
              {formatDateFr(post.published_at ?? post.created_at)}
            </Text>
          </View>

          <Text style={styles.postTitle}>{post.title}</Text>

          {post.image_path ? (
            <LazySignedImage
              bucket="announcement-images"
              path={post.image_path}
              isVisible={index < 2 || visibleIds.has(post.id)}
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
      )}
    />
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
