import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ImageResizeMode,
  ImageStyle,
  StyleProp,
  StyleSheet,
  View,
} from 'react-native';
import { getCachedSignedFileUrl, getSignedFileUrl, StorageBucket } from '../lib/storage';
import { Colors, Radius } from '../lib/theme';

interface LazySignedImageProps {
  bucket: StorageBucket;
  path?: string | null;
  isVisible?: boolean;
  style?: StyleProp<ImageStyle>;
  resizeMode?: ImageResizeMode;
}

/**
 * Signs and mounts a private Supabase Storage image only when visible in the viewport
 * (or once previously resolved & cached in signedUrlCache).
 */
export function LazySignedImage({
  bucket,
  path,
  isVisible = true,
  style,
  resizeMode = 'cover',
}: LazySignedImageProps) {
  const cachedUri = getCachedSignedFileUrl(bucket, path);
  const [resolved, setResolved] = useState<{ key: string; url: string } | null>(null);
  const cacheKey = path ? `${bucket}:${path}` : '';

  useEffect(() => {
    if (!path || !isVisible || getCachedSignedFileUrl(bucket, path)) return;

    let active = true;
    const targetKey = `${bucket}:${path}`;
    getSignedFileUrl(bucket, path)
      .then((signed) => {
        if (active) {
          setResolved({ key: targetKey, url: signed });
        }
      })
      .catch(() => {
        // Ignore unavailable image quietly to avoid blocking feed rendering
      });

    return () => {
      active = false;
    };
  }, [bucket, path, isVisible]);

  if (!path) return null;

  const uri = cachedUri ?? (resolved?.key === cacheKey ? resolved.url : null);

  if (!uri) {
    return (
      <View style={[styles.placeholder, style]}>
        {isVisible ? <ActivityIndicator size="small" color={Colors.primary} /> : null}
      </View>
    );
  }

  return <Image source={{ uri }} style={style} resizeMode={resizeMode} />;
}

const styles = StyleSheet.create({
  placeholder: {
    backgroundColor: Colors.surfaceWarm,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
