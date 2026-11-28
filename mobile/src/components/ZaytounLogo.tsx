import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Radius, Spacing } from '../lib/theme';

interface ZaytounLogoProps {
  compact?: boolean;
  light?: boolean;
}

export function ZaytounLogo({ compact = false, light = false }: ZaytounLogoProps) {
  const titleColor = light ? '#FFFFFF' : Colors.primaryDark;
  const arabicColor = light ? Colors.primaryLight : Colors.accent;

  return (
    <View style={[styles.container, compact && styles.compactContainer]}>
      <View style={[styles.emblem, compact && styles.emblemCompact, light && styles.emblemLight]}>
        <Ionicons
          name="leaf"
          size={compact ? 18 : 34}
          color={light ? Colors.primary : '#FFFFFF'}
        />
      </View>
      <View style={compact ? styles.textInline : styles.textCentered}>
        <Text
          style={[styles.arabicTitle, compact && styles.arabicCompact, { color: arabicColor }]}
          numberOfLines={1}
        >
          المدرسة الجماعاتية الزيتون
        </Text>
        <Text
          style={[styles.frenchTitle, compact && styles.frenchCompact, { color: titleColor }]}
          numberOfLines={1}
        >
          {compact ? 'ÉCOLE ZAYTOUN' : 'ECOLE COMMUNAUTAIRE ZAYTOUN'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: Spacing.md,
  },
  compactContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    maxWidth: 230,
  },
  emblem: {
    width: 68,
    height: 68,
    borderRadius: Radius.full,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: Colors.accentLight,
  },
  emblemCompact: {
    width: 34,
    height: 34,
    borderWidth: 1.5,
  },
  emblemLight: {
    backgroundColor: '#FFFFFF',
    borderColor: Colors.primaryLight,
  },
  textCentered: {
    alignItems: 'center',
    gap: 2,
  },
  textInline: {
    flexShrink: 1,
    gap: 1,
  },
  arabicTitle: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  arabicCompact: {
    fontSize: 11,
    textAlign: 'left',
  },
  frenchTitle: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.6,
    textAlign: 'center',
  },
  frenchCompact: {
    fontSize: 12,
    letterSpacing: 0.4,
    textAlign: 'left',
  },
});
