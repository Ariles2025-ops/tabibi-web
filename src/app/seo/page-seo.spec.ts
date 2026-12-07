import { estPageFrancaiseSeule, htmlAvecLangue, poserLangueDocument, remettreDocumentFrancais } from './page-seo';

describe('pages sans version arabe', () => {
  it('reconnait /bientot, /verifier, /supprimer-mon-compte et /praticien (pas /praticiens/..., pas /ar/...)', () => {
    for (const u of ['/bientot', '/verifier', '/supprimer-mon-compte', '/praticien', '/verifier?x=1', '/bientot/']) {
      expect(estPageFrancaiseSeule(u)).withContext(u).toBeTrue();
    }
    for (const u of ['/ar/bientot', '/ar/praticien', '/ar/verifier', '/praticiens/abc', '/', '/ar']) {
      expect(estPageFrancaiseSeule(u)).withContext(u).toBeFalse();
    }
  });

  it('remet <html lang="fr" dir="ltr">', () => {
    document.documentElement.setAttribute('lang', 'ar');
    document.documentElement.setAttribute('dir', 'rtl');
    remettreDocumentFrancais(document);
    expect(document.documentElement.getAttribute('lang')).toBe('fr');
    expect(document.documentElement.getAttribute('dir')).toBe('ltr');
  });

  it('poserLangueDocument : ar -> lang=ar dir=rtl, fr -> lang=fr dir=ltr', () => {
    poserLangueDocument(document, true);
    expect(document.documentElement.getAttribute('lang')).toBe('ar');
    expect(document.documentElement.getAttribute('dir')).toBe('rtl');
    poserLangueDocument(document, false);
    expect(document.documentElement.getAttribute('lang')).toBe('fr');
    expect(document.documentElement.getAttribute('dir')).toBe('ltr');
  });
});

describe('htmlAvecLangue', () => {
  const page = '<!doctype html><html lang="fr"><head></head><body></body></html>';

  it('pose lang="ar" dir="rtl" sur les pages /ar', () => {
    for (const u of ['/ar', '/ar/', '/ar/wilayas', '/ar/aide?x=1', '/ar/specialites/cardiologue']) {
      const html = htmlAvecLangue(page, u);
      expect(html).withContext(u).toContain('<html lang="ar" dir="rtl">');
      expect(html).withContext(u).not.toContain('lang="fr"');
    }
  });

  it('laisse les pages francaises intactes (y compris /arbre)', () => {
    for (const u of ['/', '/aide', '/arbre', '/bientot']) {
      expect(htmlAvecLangue(page, u)).withContext(u).toBe(page);
    }
  });
});
