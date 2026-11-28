import React from 'react';
import { Drawer } from 'expo-router/drawer';
import {
  CustomDrawerContent,
  renderDrawerIcon,
  useDrawerScreenOptions,
} from '../../src/components/DrawerMenu';

export default function AdminLayout() {
  const screenOptions = useDrawerScreenOptions();
  return (
    <Drawer
      drawerContent={(props) => <CustomDrawerContent {...props} />}
      screenOptions={screenOptions}
    >
      <Drawer.Screen
        name="index"
        options={{
          title: 'Tableau de bord',
          drawerIcon: renderDrawerIcon('grid-outline'),
        }}
      />
      <Drawer.Screen
        name="nouveautes"
        options={{
          title: 'Nouveautés',
          drawerIcon: renderDrawerIcon('newspaper-outline'),
        }}
      />
      <Drawer.Screen
        name="users"
        options={{
          title: 'Élèves, Parents & Comptes',
          drawerIcon: renderDrawerIcon('people-outline'),
        }}
      />
      <Drawer.Screen
        name="academics"
        options={{
          title: 'Classes, Matières & Emploi',
          drawerIcon: renderDrawerIcon('school-outline'),
        }}
      />
      <Drawer.Screen
        name="communication"
        options={{
          title: 'Annonces, Calendrier & École',
          drawerIcon: renderDrawerIcon('megaphone-outline'),
        }}
      />
      <Drawer.Screen
        name="messages"
        options={{
          title: 'Messagerie',
          drawerIcon: renderDrawerIcon('chatbubbles-outline'),
        }}
      />
      <Drawer.Screen
        name="account"
        options={{
          title: 'Paramètres & Profil',
          drawerIcon: renderDrawerIcon('settings-outline'),
        }}
      />
    </Drawer>
  );
}
