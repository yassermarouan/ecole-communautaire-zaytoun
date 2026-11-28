import React, { useEffect, useState } from 'react';
import { useParent } from '../../src/lib/parentContext';
import { parentService } from '../../src/services/parentService';
import { sharedService } from '../../src/services/sharedService';
import { ProfileAccountView } from '../../src/components/ProfileAccountView';

export default function ParentAccountScreen() {
  const { childrenList, refreshChildren } = useParent();
  const [massarUrl, setMassarUrl] = useState('https://massarservice.men.gov.ma/moutamadris/Account');

  useEffect(() => {
    sharedService
      .getSchoolInfo()
      .then((info) => {
        if (info?.massar_url) setMassarUrl(info.massar_url);
      })
      .catch(() => {});
  }, []);

  return (
    <ProfileAccountView
      childrenStudents={childrenList.map((c) => c.student)}
      massarUrl={massarUrl}
      onSaveMassarCode={async (studentId, code) => {
        await parentService.updateChildMassarCode(studentId, code);
        await refreshChildren();
      }}
    />
  );
}
