import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useOptionalParent } from '../lib/parentContext';
import { Colors, Radius, Spacing } from '../lib/theme';

interface ChildSwitcherProps {
  variant?: 'default' | 'drawer';
}

export function ChildSwitcher({ variant = 'default' }: ChildSwitcherProps) {
  const parentCtx = useOptionalParent();
  if (!parentCtx || parentCtx.childrenList.length === 0) return null;

  const { childrenList, selectedChild, selectChild } = parentCtx;
  const isDrawer = variant === 'drawer';

  return (
    <View style={isDrawer ? styles.drawerWrapper : styles.wrapper}>
      {isDrawer ? <Text style={styles.drawerLabel}>ENFANT SUIVI</Text> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {childrenList.map(({ student }) => {
          const active = selectedChild?.student.id === student.id;
          return (
            <TouchableOpacity
              key={student.id}
              style={[
                isDrawer ? styles.drawerPill : styles.pill,
                active && (isDrawer ? styles.drawerPillActive : styles.pillActive),
              ]}
              onPress={() => selectChild(student.id)}
            >
              <Ionicons
                name={active ? 'checkmark-circle' : student.gender === 'F' ? 'person-circle' : 'person-circle-outline'}
                size={16}
                color={
                  isDrawer
                    ? active
                      ? Colors.primaryDark
                      : '#DCEEE3'
                    : active
                    ? '#FFFFFF'
                    : Colors.primary
                }
              />
              <Text
                style={[
                  isDrawer ? styles.drawerPillText : styles.pillText,
                  active && (isDrawer ? styles.drawerPillTextActive : styles.pillTextActive),
                ]}
              >
                {student.full_name}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 0,
  },
  drawerWrapper: {
    gap: 6,
  },
  drawerLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: '#B8DEC6',
  },
  row: {
    gap: Spacing.sm,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.full,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  pillActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  pillText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.text,
  },
  pillTextActive: {
    color: '#FFFFFF',
  },
  drawerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  drawerPillActive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
  },
  drawerPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#EAF6EE',
  },
  drawerPillTextActive: {
    color: Colors.primaryDark,
    fontWeight: '700',
  },
});

