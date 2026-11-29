import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Alert, Linking, Platform } from 'react-native';
import { supabase } from './supabase';

export type StorageBucket =
  | 'homework-files'
  | 'lesson-materials'
  | 'announcement-images'
  | 'homework-submissions'
  | 'avatars';

export interface PickedFile {
  uri: string;
  name: string;
  mimeType: string;
}

const SUPPORTED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function inferMimeType(uriOrName: string, providedMime?: string | null, fallback = 'image/jpeg'): string {
  const normalized = providedMime?.toLowerCase().trim();
  if (normalized === 'image/jpg') return 'image/jpeg';
  if (normalized) return normalized;

  const ext = uriOrName.split('.').pop()?.toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'heic' || ext === 'heif') return 'image/heic';
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  return fallback;
}

/** Converts unsupported camera image formats (such as HEIC/HEIF) to JPEG for Storage & cross-device rendering. */
async function ensureSupportedImage(file: PickedFile): Promise<PickedFile> {
  const mime = inferMimeType(file.uri || file.name, file.mimeType);
  if (mime === 'application/pdf' || SUPPORTED_IMAGE_MIME_TYPES.has(mime)) {
    return { ...file, mimeType: mime };
  }

  const context = ImageManipulator.manipulate(file.uri);
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({
    compress: 0.85,
    format: SaveFormat.JPEG,
  });

  const baseName = file.name.replace(/\.[^./\\]+$/, '');
  return {
    uri: saved.uri,
    name: `${baseName || `image-${Date.now()}`}.jpg`,
    mimeType: 'image/jpeg',
  };
}

export async function pickDocumentFile(): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
    copyToCacheDirectory: true,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  const fileName = asset.name ?? `document-${Date.now()}.pdf`;
  const mimeType = inferMimeType(fileName, asset.mimeType, 'application/pdf');
  return ensureSupportedImage({
    uri: asset.uri,
    name: fileName,
    mimeType,
  });
}

async function mapImageAsset(asset: ImagePicker.ImagePickerAsset): Promise<PickedFile> {
  const ext = asset.uri.split('.').pop()?.toLowerCase() ?? 'jpg';
  const name = asset.fileName ?? `image-${Date.now()}.${ext}`;
  const mimeType = inferMimeType(asset.uri, asset.mimeType, 'image/jpeg');
  return ensureSupportedImage({
    uri: asset.uri,
    name,
    mimeType,
  });
}

export async function pickImageFile(): Promise<PickedFile | null> {
  // Modern Android Photo Picker and iOS PHPicker do not require library permission upfront.
  // Only request media library permission or use the document picker as a fallback if needed.
  try {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (result.canceled || !result.assets?.[0]) return null;
    return await mapImageAsset(result.assets[0]);
  } catch {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.granted) {
      const retry = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      });
      if (retry.canceled || !retry.assets?.[0]) return null;
      return await mapImageAsset(retry.assets[0]);
    }

    const doc = await DocumentPicker.getDocumentAsync({
      type: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
      copyToCacheDirectory: true,
    });
    if (doc.canceled || !doc.assets?.[0]) return null;
    const asset = doc.assets[0];
    const name = asset.name ?? `image-${Date.now()}.jpg`;
    return ensureSupportedImage({
      uri: asset.uri,
      name,
      mimeType: inferMimeType(name, asset.mimeType, 'image/jpeg'),
    });
  }
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export async function uploadPrivateFile(
  bucket: StorageBucket,
  folderPath: string,
  file: PickedFile
): Promise<{ path: string; name: string; mimeType: string }> {
  const safeName = `${Date.now()}_${sanitizeFileName(file.name)}`;
  const fullPath = `${folderPath}/${safeName}`;

  const response = await fetch(file.uri);
  const arrayBuffer = await response.arrayBuffer();

  const { error } = await supabase.storage.from(bucket).upload(fullPath, arrayBuffer, {
    contentType: file.mimeType,
    upsert: true,
  });

  if (error) {
    throw new Error(`Échec du téléversement du fichier : ${error.message}`);
  }

  return { path: fullPath, name: file.name, mimeType: file.mimeType };
}

const SIGNED_URL_TTL_MS = 45 * 60 * 1000;
const MAX_SIGNED_URL_ENTRIES = 80;
const MAX_CACHED_DOWNLOAD_FILES = 12;
const DOWNLOAD_CACHE_MAX_AGE_MS = 48 * 60 * 60 * 1000;
const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

function setSignedUrlEntry(cacheKey: string, url: string, expiresAt: number) {
  if (signedUrlCache.has(cacheKey)) {
    signedUrlCache.delete(cacheKey);
  } else if (signedUrlCache.size >= MAX_SIGNED_URL_ENTRIES) {
    const now = Date.now();
    for (const [k, v] of signedUrlCache.entries()) {
      if (v.expiresAt <= now) signedUrlCache.delete(k);
    }
    while (signedUrlCache.size >= MAX_SIGNED_URL_ENTRIES) {
      const oldest = signedUrlCache.keys().next().value;
      if (oldest === undefined) break;
      signedUrlCache.delete(oldest);
    }
  }
  signedUrlCache.set(cacheKey, { url, expiresAt });
}

export function getCachedSignedFileUrl(bucket: StorageBucket, path?: string | null): string | null {
  if (!path) return null;
  const cacheKey = `${bucket}:${path}`;
  const cached = signedUrlCache.get(cacheKey);
  if (!cached || cached.expiresAt <= Date.now()) {
    signedUrlCache.delete(cacheKey);
    return null;
  }
  signedUrlCache.delete(cacheKey);
  signedUrlCache.set(cacheKey, cached);
  return cached.url;
}

export function clearSignedUrlCache(): void {
  signedUrlCache.clear();
}

function getDownloadsDirectory(): Directory {
  return new Directory(Paths.cache, 'zaytoun-downloads');
}

/** Keeps local attachment downloads bounded so disk usage does not grow indefinitely. */
export function pruneDownloadedFilesCache(
  maxFiles = MAX_CACHED_DOWNLOAD_FILES,
  maxAgeMs = DOWNLOAD_CACHE_MAX_AGE_MS
): void {
  if (Platform.OS === 'web') return;
  try {
    const dir = getDownloadsDirectory();
    if (!dir.exists) return;
    const now = Date.now();
    const files: { file: File; modifiedAt: number }[] = [];

    for (const entry of dir.list()) {
      if (entry instanceof File) {
        const info = entry.info();
        const mod = info.modificationTime ?? 0;
        if (mod > 0 && now - mod > maxAgeMs) {
          entry.delete();
        } else {
          files.push({ file: entry, modifiedAt: mod });
        }
      }
    }

    if (files.length > maxFiles) {
      files.sort((a, b) => a.modifiedAt - b.modifiedAt);
      for (const item of files.slice(0, files.length - maxFiles)) {
        item.file.delete();
      }
    }
  } catch {
    // Ignore filesystem cleanup errors safely
  }
}

export function clearDownloadedFilesCache(): void {
  if (Platform.OS === 'web') return;
  try {
    const dir = getDownloadsDirectory();
    if (dir.exists) {
      dir.delete();
    }
  } catch {
    // Ignore filesystem cleanup errors safely
  }
}

export async function getSignedFileUrl(bucket: StorageBucket, path: string): Promise<string> {
  const cached = getCachedSignedFileUrl(bucket, path);
  if (cached) return cached;

  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) {
    throw new Error("Impossible d'accéder à ce document.");
  }
  setSignedUrlEntry(`${bucket}:${path}`, data.signedUrl, Date.now() + SIGNED_URL_TTL_MS);
  return data.signedUrl;
}

export async function getSignedFileUrls(
  bucket: StorageBucket,
  paths: string[]
): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  const missing: string[] = [];

  for (const path of paths) {
    if (!path) continue;
    const cached = getCachedSignedFileUrl(bucket, path);
    if (cached) {
      result[path] = cached;
    } else if (!missing.includes(path)) {
      missing.push(path);
    }
  }

  if (missing.length > 0) {
    const { data, error } = await supabase.storage.from(bucket).createSignedUrls(missing, 3600);
    if (!error && data) {
      const expiresAt = Date.now() + SIGNED_URL_TTL_MS;
      for (const item of data) {
        if (item.path && item.signedUrl) {
          result[item.path] = item.signedUrl;
          setSignedUrlEntry(`${bucket}:${item.path}`, item.signedUrl, expiresAt);
        }
      }
    }
  }

  return result;
}

export async function openOrDownloadPrivateFile(
  bucket: StorageBucket,
  path: string,
  fileName?: string
): Promise<void> {
  try {
    const signedUrl = await getSignedFileUrl(bucket, path);
    if (Platform.OS === 'web') {
      await Linking.openURL(signedUrl);
      return;
    }

    const dir = getDownloadsDirectory();
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }
    pruneDownloadedFilesCache(MAX_CACHED_DOWNLOAD_FILES - 1);

    const destination = new File(
      dir,
      sanitizeFileName(fileName ?? path.split('/').pop() ?? 'fichier')
    );
    const downloaded = await File.downloadFileAsync(signedUrl, destination, { idempotent: true });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(downloaded.uri);
    } else {
      await Linking.openURL(signedUrl);
    }
  } catch (err) {
    Alert.alert(
      'Document indisponible',
      err instanceof Error ? err.message : "Impossible d'ouvrir ce document."
    );
  }
}
