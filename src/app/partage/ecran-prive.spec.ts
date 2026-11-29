import { estEcranPrive } from './ecran-prive';

describe('estEcranPrive', () => {
  it('reconnait les ecrans du patient, du medecin, de la secretaire et de la pharmacie', () => {
    for (const url of ['/mes-rendez-vous', '/moi/profil', '/medecin/agenda', '/secretaire', '/pharmacie', '/messagerie/c1', '/ordonnances/o1?x=1', '/notifications']) {
      expect(estEcranPrive(url)).withContext(url).toBeTrue();
    }
  });

  it('laisse les pages publiques, /ar et l\'administration de cote', () => {
    for (const url of ['/', '/ar', '/specialites/cardiologue', '/medecins/m1', '/aide', '/admin/avis', '/ar/aide', '/']) {
      expect(estEcranPrive(url)).withContext(url).toBeFalse();
    }
  });
});
