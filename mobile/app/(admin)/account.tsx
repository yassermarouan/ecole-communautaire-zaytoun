import { AppUpdateCard } from '../../src/components/AppUpdateCard';
import { ProfileAccountView } from '../../src/components/ProfileAccountView';

export default function AdminAccountScreen() {
  return <ProfileAccountView extraSection={<AppUpdateCard />} />;
}
