import React from 'react';
import { Drawer } from 'expo-router/drawer';
import { ParentProvider } from '../../src/lib/parentContext';
import {
  CustomDrawerContent,
  renderDrawerIcon,
  useDrawerScreenOptions,
} from '../../src/components/DrawerMenu';

export default function ParentLayout() {
  const screenOptions = useDrawerScreenOptions();
  return (
    <ParentProvider>
      <Drawer
        drawerContent={(props) => <CustomDrawerContent {...props} />}
        screenOptions={screenOptions}
      >
        <Drawer.Screen
          name="index"
          options={{
            title: 'Accueil',
            drawerIcon: renderDrawerIcon('home-outline'),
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
          name="timetable"
          options={{
            title: 'Suivi pédagogique',
            drawerIcon: renderDrawerIcon('time-outline'),
          }}
        />
        <Drawer.Screen
          name="homework"
          options={{
            title: 'Devoirs',
            drawerIcon: renderDrawerIcon('document-text-outline'),
          }}
        />
        <Drawer.Screen
          name="lessons"
          options={{
            title: 'Leçons & Révisions',
            drawerIcon: renderDrawerIcon('book-outline'),
          }}
        />
        <Drawer.Screen
          name="progress"
          options={{
            title: 'Notes & Assiduité',
            drawerIcon: renderDrawerIcon('stats-chart-outline'),
          }}
        />
        <Drawer.Screen
          name="requests"
          options={{
            title: 'Mes demandes',
            drawerIcon: renderDrawerIcon('hand-left-outline'),
          }}
        />
        <Drawer.Screen
          name="admin-messages"
          options={{
            title: 'Boîte Administration',
            drawerIcon: renderDrawerIcon('mail-outline'),
          }}
        />
        <Drawer.Screen
          name="messages"
          options={{
            title: 'Messagerie Enseignants',
            drawerIcon: renderDrawerIcon('chatbubbles-outline'),
          }}
        />
        <Drawer.Screen
          name="calendar"
          options={{
            title: 'Calendrier scolaire',
            drawerIcon: renderDrawerIcon('calendar-outline'),
          }}
        />
        <Drawer.Screen
          name="contact"
          options={{
            title: 'Contact',
            drawerIcon: renderDrawerIcon('call-outline'),
          }}
        />
        <Drawer.Screen
          name="account"
          options={{
            title: 'Mon compte',
            drawerIcon: renderDrawerIcon('person-circle-outline'),
          }}
        />
      </Drawer>
    </ParentProvider>
  );
}
