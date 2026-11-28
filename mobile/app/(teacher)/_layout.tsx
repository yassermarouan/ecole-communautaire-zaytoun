import React from 'react';
import { Drawer } from 'expo-router/drawer';
import {
  CustomDrawerContent,
  renderDrawerIcon,
  useDrawerScreenOptions,
} from '../../src/components/DrawerMenu';

export default function TeacherLayout() {
  const screenOptions = useDrawerScreenOptions();
  return (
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
        name="homework"
        options={{
          title: 'Devoirs & Corrections',
          drawerIcon: renderDrawerIcon('document-text-outline'),
        }}
      />
      <Drawer.Screen
        name="lessons"
        options={{
          title: 'Leçons & Ressources',
          drawerIcon: renderDrawerIcon('book-outline'),
        }}
      />
      <Drawer.Screen
        name="classwork"
        options={{
          title: 'Présences & Notes',
          drawerIcon: renderDrawerIcon('checkmark-done-outline'),
        }}
      />
      <Drawer.Screen
        name="requests"
        options={{
          title: 'Demandes aux parents',
          drawerIcon: renderDrawerIcon('hand-left-outline'),
        }}
      />
      <Drawer.Screen
        name="timetable"
        options={{
          title: 'Emploi du temps',
          drawerIcon: renderDrawerIcon('time-outline'),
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
          title: 'Mon profil',
          drawerIcon: renderDrawerIcon('person-circle-outline'),
        }}
      />
    </Drawer>
  );
}
