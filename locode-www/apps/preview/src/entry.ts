import { openHostEntry } from '../../documents/homepage/client';

openHostEntry(import.meta.env.BASE_URL, {
  workbench: () => import('./main'),
  template: () => import('../../locode-shell/src/template-entry'),
  async specialty() {
    const [{ mountSpecialty }, { specialtyHost }] = await Promise.all([
      import('@locode/specialty'),
      import('../../documents/homepage/specialty-host'),
    ]);
    mountSpecialty(specialtyHost(import.meta.env.BASE_URL));
  },
});
