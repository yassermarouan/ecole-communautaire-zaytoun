# École Communautaire Zaytoun — المدرسة الجماعاتية الزيتون

Application mobile de gestion scolaire (**Android & iOS**) entièrement en **français**, propulsée par **React Native (Expo + TypeScript)** et **Supabase** (PostgreSQL, Auth, Row Level Security, Storage, Realtime et Edge Functions).

---

## Architecture du projet

```text
c:\schol app\
├── mobile/                        # Application mobile Android & iOS (Expo Router + TypeScript)
│   ├── app/
│   │   ├── (auth)/                # Connexion par nom d'utilisateur & récupération mot de passe
│   │   ├── (admin)/               # Espace Administration
│   │   ├── (teacher)/             # Espace Enseignant
│   │   ├── (parent)/              # Espace Parent (avec sélecteur multi-enfants)
│   │   ├── chat/[userId].tsx      # Messagerie temps réel
│   │   ├── notifications.tsx      # Centre de notifications
│   │   └── change-password.tsx    # Modification du mot de passe
│   ├── src/
│   │   ├── components/            # Composants réutilisables & logo Zaytoun
│   │   ├── lib/                   # Client Supabase, AuthContext, Notifications, Storage, Thème
│   │   ├── services/              # Couches d'accès aux données (admin, teacher, parent, shared)
│   │   └── types/                 # Modèles TypeScript alignés sur PostgreSQL
│   ├── eas.json                   # Profils de build Android (APK / AAB) & iOS (IPA)
│   └── .env.example
├── supabase/
│   ├── config.toml                # Configuration Supabase & Edge Functions
│   ├── migrations/
│   │   ├── 20260101000001_initial_schema.sql
│   │   ├── 20260101000002_rls_and_helpers.sql
│   │   ├── 20260101000003_storage_buckets_and_policies.sql
│   │   └── 20260101000004_realtime_triggers_and_rpc.sql
│   ├── functions/
│   │   ├── auth-login/            # Connexion sécurisée par nom d'utilisateur
│   │   ├── auth-recover-password/ # Demande de récupération de mot de passe
│   │   └── admin-users/           # Création/gestion comptes Auth par l'Admin
│   └── seed.sql                   # Classes A/B et matières des 6 niveaux primaires
└── scripts/
    ├── create-first-admin.mjs     # Création sécurisée du 1er administrateur
    ├── seed-demo-data.mjs         # Jeu de données réaliste pour les tests
    └── verify-rls.mjs             # Tests automatisés d'isolation RLS par rôle
```

---

## 1. Configuration du projet Supabase et Base de données

1. Créez un projet sur [Supabase](https://supabase.com) (ou démarrez Supabase localement avec Docker : `npx supabase start`).
2. Liez votre projet local :
   ```bash
   npx supabase login
   npx supabase link --project-ref <VOTRE_PROJECT_REF>
   ```
3. Exécutez toutes les **migrations SQL** (tables, contraintes, index, 6 niveaux primaires, RLS, buckets Storage privés, triggers de notifications automatiques, Realtime, RPC) :
   ```bash
   npx supabase db push
   ```
4. Optionnel — insérez les classes (1ère à 6ème année primaire A/B) et matières standard du programme marocain :
   Exécutez le contenu de `supabase/seed.sql` dans l’éditeur SQL de Supabase (ou via `psql`).
5. Déployez les **3 Edge Functions** (la fonction `auth-login` et `auth-recover-password` ont `verify_jwt = false` configuré dans `supabase/config.toml`) :
   ```bash
   npx supabase functions deploy auth-login --no-verify-jwt
   npx supabase functions deploy auth-recover-password --no-verify-jwt
   npx supabase functions deploy admin-users
   ```

---

## 2. Création du premier compte Administrateur (côté serveur uniquement)

Ne placez **jamais** `SUPABASE_SERVICE_ROLE_KEY` dans l’application mobile. Utilisez uniquement les variables côté serveur :

```bash
cd "c:\schol app"
npm install @supabase/supabase-js --no-save   # si exécuté hors mobile/
```

Sous PowerShell :
```powershell
$env:SUPABASE_URL="https://VOTRE-PROJET.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY="VOTRE_CLE_SERVICE_ROLE"
node scripts/create-first-admin.mjs directeur "MotDePasseFort!2026" "Abdelmonaim Marouan" "0661000001"
```

Pour charger un jeu complet de données de démonstration (2 enseignants, 2 parents, 3 élèves, devoirs, leçons, présences, notes, annonces, événements) :
```powershell
node scripts/seed-demo-data.mjs
```

---

## 3. Configuration et lancement de l’application mobile

1. Copiez `mobile/.env.example` vers `mobile/.env` et renseignez uniquement l’URL publique et la clé `anon` (publishable) :
   ```env
   EXPO_PUBLIC_SUPABASE_URL=https://VOTRE-PROJET.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=VOTRE_CLE_ANON_PUBLIQUE
   ```
2. Installez les dépendances et lancez Expo :
   ```bash
   cd mobile
   npm install
   npx expo start
   ```
   - Appuyez sur `a` pour ouvrir sur émulateur Android, `i` pour simulateur iOS (macOS), ou scannez le QR code avec **Expo Go** sur Android / iOS.

---

## 4. Gestion des comptes et des liens (depuis l’Espace Administration)

Connectez-vous avec le compte Administrateur (`directeur`) :
- **Créer des comptes Enseignants** : onglet *Comptes & Élèves* → *Enseignants* → bouton `+`. Puis dans *Classes & Matières* → *Affectations*, attribuez chaque enseignant à ses classes et matières.
- **Créer des comptes Parents** : onglet *Comptes & Élèves* → *Parents* → bouton `+`.
- **Créer des élèves & lier aux parents** : onglet *Comptes & Élèves* → *Élèves* → bouton `+`, puis *Lier un parent à un élève* (un parent peut suivre plusieurs enfants, et plusieurs parents/tuteurs peuvent être liés au même élève).
- **Activer / Désactiver / Réinitialiser un mot de passe** : depuis la fiche de chaque parent ou enseignant, ou depuis l’onglet *Demandes* lorsqu’un utilisateur utilise « Mot de passe oublié ? ».

---

## 5. Tests par rôle et vérification de sécurité (RLS)

### Tests unitaires et statiques (dans `mobile/`)
```bash
cd mobile
npm run typecheck
npm test
```

### Vérification automatisée RLS sur Supabase réel
```powershell
$env:SUPABASE_URL="https://VOTRE-PROJET.supabase.co"
$env:SUPABASE_ANON_KEY="VOTRE_CLE_ANON_PUBLIQUE"
node scripts/verify-rls.mjs
```

### Scénarios manuels recommandés
1. **Administrateur (`directeur`)** : vérifier les statistiques du tableau de bord, créer une classe, affecter un enseignant, publier une annonce et un événement scolaire.
2. **Enseignant (`prof.amina`)** : publier un devoir (avec pièce jointe), publier une leçon, faire l’appel (*Présent / Absent / En retard*), créer une évaluation et saisir des notes, corriger une remise. Vérifier qu’aucune classe non assignée n’apparaît.
3. **Parent (`parent.karim`)** : basculer entre les deux enfants (*Salma* et *Adam*), consulter les devoirs, marquer un devoir *En cours* puis *Remis* avec pièce jointe, consulter notes, absences, leçons, annonces, notifications temps réel et envoyer un message à l’enseignant. Vérifier qu’un autre élève (*Lina Idrissi*) n’est jamais visible.

---

## 6. Compilation Android & iOS (Production)

Installez EAS CLI (`npm install -g eas-cli`) puis connectez votre compte Expo (`eas login`) :

### Build Android (APK de test ou AAB Play Store)
```bash
cd mobile
# APK installable directement sur téléphone Android :
eas build --platform android --profile preview
# App Bundle (.aab) pour Google Play Store :
eas build --platform android --profile production
```
*(En local avec Android Studio / JDK installés : `npx expo prebuild --platform android && npx expo run:android --variant release`.)*

### Build iOS (App Store / TestFlight)
```bash
cd mobile
# Build cloud sans Mac requis via EAS :
eas build --platform ios --profile production
```
*(En local sur macOS avec Xcode : `npx expo prebuild --platform ios && npx expo run:ios --configuration Release`.)*
