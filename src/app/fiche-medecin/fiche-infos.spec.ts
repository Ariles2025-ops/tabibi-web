import { aDesInfos, lieuCourt, lieuDetail, libelleLangue, lienTelephone, telephoneAlgerienValide } from './fiche-infos';

describe('fiche-infos', () => {
  it('accepte les formats de telephone algeriens', () => {
    for (const t of ['021 12 34 56', '0550 12 34 56', '0550123456', '+213 550 12 34 56', '00213550123456']) {
      expect(telephoneAlgerienValide(t)).withContext(t).toBeTrue();
    }
  });

  it('refuse les numeros invalides', () => {
    for (const t of ['', 'abc', '12 34', '+33 6 12 34 56 78', '0550']) {
      expect(telephoneAlgerienValide(t)).withContext(t).toBeFalse();
    }
  });

  it('traduit les langues en francais et en arabe', () => {
    expect(libelleLangue('ar', false)).toBe('Arabe');
    expect(libelleLangue('fr', true)).toBe('الفرنسية');
    expect(libelleLangue('xx', false)).toBe('xx');
  });

  it('detecte les fiches sans information', () => {
    expect(aDesInfos({})).toBeFalse();
    expect(aDesInfos({ adresse: '  ', langues: [] })).toBeFalse();
    expect(aDesInfos({ horaires: 'Dim–Jeu 9h–16h' })).toBeTrue();
  });
});

describe('lienTelephone', () => {
  it('retire espaces, points, tirets et parenthèses, comme l\'appli', () => {
    expect(lienTelephone('023 45 67 89')).toBe('tel:023456789');
    expect(lienTelephone('0555.12.34.56')).toBe('tel:0555123456');
    expect(lienTelephone('+213 (0) 555-12-34-56')).toBe('tel:+2130555123456');
  });
  it('ne produit jamais « null » ou « undefined »', () => {
    expect(lienTelephone(null)).toBe('tel:');
    expect(lienTelephone(undefined)).toBe('tel:');
  });
});

describe('lieu du médecin', () => {
  it('affiche Ville (Wilaya) quand la ville est renseignée', () => {
    expect(lieuCourt('Bab Ezzouar', 'Alger')).toBe('Bab Ezzouar (Alger)');
    expect(lieuDetail('Bab Ezzouar', 'Alger', 'wilaya de')).toBe('Bab Ezzouar, wilaya de Alger');
  });
  it('ne répète pas la wilaya quand la ville est vide ou identique', () => {
    expect(lieuCourt('', 'Alger')).toBe('Alger');
    expect(lieuCourt('  ', 'Alger')).toBe('Alger');
    expect(lieuCourt(null, 'الجزائر')).toBe('الجزائر');
    expect(lieuCourt('Alger', 'Alger')).toBe('Alger');
    expect(lieuDetail(undefined, 'Alger', 'wilaya de')).toBe('wilaya de Alger');
    expect(lieuDetail('Alger', 'Alger', 'wilaya de')).toBe('wilaya de Alger');
  });
});
