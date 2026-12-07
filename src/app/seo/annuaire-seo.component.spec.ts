import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Meta } from '@angular/platform-browser';
import { of } from 'rxjs';
import { AnnuaireService, Medecin } from '../annuaire/annuaire.service';
import { AnnuaireSeoComponent, dePlace } from './annuaire-seo.component';
import { REPONSE_HTTP } from './statut-http';
import { TEXTES_SEO } from './textes-seo';

/** Pages de l'annuaire : vraie 404 au rendu serveur, rubrique Pharmacies a part, accords « un / une ». */
function reponsePage<_T = unknown>(medecins: any, total = medecins.length) { return of({ medecins, total }); }

describe('AnnuaireSeoComponent', () => {
  let reponse: { status: jasmine.Spy };
  let annuaire: jasmine.SpyObj<AnnuaireService>;

  function creer(params: Record<string, string>, liste: Medecin[] = []) {
    reponse = { status: jasmine.createSpy('status') };
    annuaire = jasmine.createSpyObj<AnnuaireService>('AnnuaireService', ['rechercherPage', 'communes']);
    annuaire.rechercherPage.and.returnValue(reponsePage(liste));
    annuaire.communes.and.returnValue(of([]));
    TestBed.configureTestingModule({
      imports: [AnnuaireSeoComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: {} }, paramMap: of(convertToParamMap(params)) } },
        { provide: AnnuaireService, useValue: annuaire },
        { provide: REPONSE_HTTP, useValue: reponse },
      ],
    });
    const fixture = TestBed.createComponent(AnnuaireSeoComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('repond 404 (et non 200) pour une specialite ou une wilaya inexistante', () => {
    const f = creer({ specialite: 'nimportequoi' });
    expect(reponse.status).toHaveBeenCalledWith(404);
    expect(f.componentInstance.introuvable).toBeTrue();
    expect(annuaire.rechercherPage).not.toHaveBeenCalled();
  });

  it('ne touche pas au statut d une page existante', () => {
    creer({ specialite: 'cardiologue', wilaya: 'alger' });
    expect(reponse.status).not.toHaveBeenCalled();
    expect(annuaire.rechercherPage).toHaveBeenCalledWith('cardiologue', '16', undefined, undefined);
  });

  it('page specialite x wilaya sans praticien : noindex, follow ; avec praticien : index, follow', () => {
    creer({ specialite: 'hematologue', wilaya: 'tamanrasset' });
    expect(TestBed.inject(Meta).getTag('name="robots"')?.content).toBe('noindex, follow');
    TestBed.resetTestingModule();
    creer({ specialite: 'cardiologue', wilaya: 'alger' }, [{ id: '1', nomComplet: 'Dr A' } as unknown as Medecin]);
    expect(TestBed.inject(Meta).getTag('name="robots"')?.content).toBe('index, follow');
  });

  it('page wilaya : lien « Pharmacies à Alger », pharmacies absentes du maillage des specialites', () => {
    const f = creer({ wilaya: 'alger' });
    const el: HTMLElement = f.nativeElement;
    const lien = el.querySelector('a[href="/specialites/pharmacie/alger"]');
    expect(lien?.textContent).toContain('Pharmacies à Alger');
    expect(el.querySelectorAll('a[href="/specialites/pharmacie/alger"]').length).toBe(1);
    expect(f.componentInstance.specialitesAlpha.some((s) => s.slug === 'pharmacie')).toBeFalse();
  });

  it('page /specialites/pharmacie/alger : existe, sans « prendre rendez-vous »', () => {
    const f = creer({ specialite: 'pharmacie', wilaya: 'alger' });
    expect(reponse.status).not.toHaveBeenCalled();
    expect(f.componentInstance.titre).toBe('Pharmacies à Alger');
    expect(f.componentInstance.intro).not.toContain('rendez-vous');
    expect(annuaire.rechercherPage).toHaveBeenCalledWith('pharmacie', '16', undefined, undefined);
  });

  it('page pharmacie : textes de chargement, nombre et « aucun » propres aux pharmacies', () => {
    const f = creer({ specialite: 'pharmacie', wilaya: 'alger' });
    const t = f.componentInstance.t;
    expect(t.chargementPharma).toBe('Chargement des pharmacies…');
    expect(t.nombrePharma(3)).toBe('3 pharmacies');
    expect(f.nativeElement.textContent).toContain('Aucune pharmacie référencée');
    expect(f.nativeElement.textContent).not.toContain('praticien référencé');
  });

  it('accorde l article : « une sage-femme », « un ORL »', () => {
    let f = creer({ specialite: 'sage-femme' });
    expect(f.componentInstance.intro).toContain('Trouvez une sage-femme');
    TestBed.resetTestingModule();
    f = creer({ specialite: 'ORL', wilaya: 'oran' });
    expect(f.componentInstance.cible).toBe('avec un ORL à Oran');
  });

  describe('JSON-LD', () => {
    const ld = (id: string) => {
      const el = document.head.querySelector(`script#${id}`);
      return el ? JSON.parse(el.textContent || '{}') : null;
    };
    /** Noeud du @graph unique par type. */
    const noeud = (type: string) => ld('ld-page')?.['@graph'].find((n: { '@type': string }) => n['@type'] === type);
    // Ordre des tests aleatoire : d'autres specs (accueil) peuvent laisser leurs blocs JSON-LD dans le <head>.
    const viderJsonLd = () => document.head.querySelectorAll('script[type="application/ld+json"]').forEach((e) => e.remove());
    beforeEach(viderJsonLd);
    afterEach(viderJsonLd);

    it('FR : BreadcrumbList + FAQPage (memes questions que la FAQ visible) sur /specialites/:s/:w', () => {
      const f = creer({ specialite: 'cardiologue', wilaya: 'oran' });
      const fil = noeud('BreadcrumbList');
      expect(fil['@type']).toBe('BreadcrumbList');
      expect(fil.itemListElement.map((e: { name: string }) => e.name)).toEqual(['Accueil', 'Médecins', 'Cardiologue', 'Oran']);
      const faq = noeud('FAQPage');
      expect(faq['@type']).toBe('FAQPage');
      expect(faq.mainEntity.length).toBeGreaterThanOrEqual(3);
      expect(faq.mainEntity[faq.mainEntity.length - 3].name).toBe('Comment prendre rendez-vous avec un cardiologue à Oran ?');
      expect((f.nativeElement as HTMLElement).querySelectorAll('.seo-faq details').length).toBe(faq.mainEntity.length);
      expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://ndawik.com/specialites/cardiologue/oran');
      expect(document.head.querySelector('link[rel="alternate"][hreflang="ar"]')).toBeTruthy();
    });

    it('AR : FAQPage en arabe, canonical /ar, pas de FAQ pour une page introuvable', () => {
      TestBed.configureTestingModule({});
      reponse = { status: jasmine.createSpy('status') };
      annuaire = jasmine.createSpyObj<AnnuaireService>('AnnuaireService', ['rechercherPage', 'communes']);
      annuaire.rechercherPage.and.returnValue(reponsePage([]));
      annuaire.communes.and.returnValue(of([]));
      TestBed.configureTestingModule({
        imports: [AnnuaireSeoComponent],
        providers: [
          provideRouter([]),
          { provide: ActivatedRoute, useValue: { snapshot: { data: { langue: 'ar' } }, paramMap: of(convertToParamMap({ specialite: 'cardiologue', wilaya: 'oran' })) } },
          { provide: AnnuaireService, useValue: annuaire },
          { provide: REPONSE_HTTP, useValue: reponse },
        ],
      });
      const fixture = TestBed.createComponent(AnnuaireSeoComponent);
      fixture.detectChanges();
      // Le fil d'Ariane arabe ramene a l'accueil arabe, pas a l'accueil francais.
      expect(fixture.nativeElement.querySelector('.seo-accueil')?.getAttribute('href')).toBe('/ar');
      expect(noeud('FAQPage').inLanguage).toBe('ar');
      expect(noeud('FAQPage').mainEntity[0].name).toMatch(/[\u0600-\u06FF]/);
      expect(noeud('BreadcrumbList').itemListElement[0].name).toBe('الرئيسية');
      expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://ndawik.com/ar/specialites/cardiologue/oran');
      TestBed.resetTestingModule();
      creer({ specialite: 'nimportequoi' });
      expect(ld('ld-page')).toBeNull();
    });

    it('un seul bloc @graph : MedicalWebPage + ItemList de Physician (sans telephone) + BreadcrumbList + FAQPage', () => {
      reponse = { status: jasmine.createSpy('status') };
      annuaire = jasmine.createSpyObj<AnnuaireService>('AnnuaireService', ['rechercherPage', 'communes']);
      annuaire.communes.and.returnValue(of([]));
      annuaire.rechercherPage.and.returnValue(reponsePage<Medecin[]>([
        { id: 'a1', nomComplet: 'Dr Samir Benali', specialiteSlug: 'pediatre', specialiteFr: 'Pédiatre', wilayaCode: '19',
          wilayaFr: 'Sétif', ville: 'Sétif', telephoneCabinet: '0555000000', adresse: '12 rue privée' },
      ] as Medecin[]));
      TestBed.configureTestingModule({
        imports: [AnnuaireSeoComponent],
        providers: [
          provideRouter([]),
          { provide: ActivatedRoute, useValue: { snapshot: { data: {} }, paramMap: of(convertToParamMap({ specialite: 'pediatre', wilaya: 'setif' })) } },
          { provide: AnnuaireService, useValue: annuaire },
          { provide: REPONSE_HTTP, useValue: reponse },
        ],
      });
      TestBed.createComponent(AnnuaireSeoComponent).detectChanges();
      expect(document.head.querySelectorAll('script[type="application/ld+json"]').length).toBe(1);
      const types = ld('ld-page')['@graph'].map((n: { '@type': string }) => n['@type']);
      expect(types).toEqual(['MedicalWebPage', 'ItemList', 'BreadcrumbList', 'FAQPage']);
      const page = noeud('MedicalWebPage');
      expect(page.inLanguage).toBe('fr');
      expect(page.lastReviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(page.about['@type']).toBe('MedicalSpecialty');
      const item = noeud('ItemList').itemListElement[0].item;
      expect(item['@type']).toBe('Physician');
      expect(item.name).toBe('Dr Samir Benali');
      expect(item.url).toBe('https://ndawik.com/praticiens/a1/dr-samir-benali');
      expect(item.address).toEqual({ '@type': 'PostalAddress', addressCountry: 'DZ', addressLocality: 'Sétif', addressRegion: 'Sétif' });
      const brut = document.head.querySelector('script#ld-page')!.textContent!;
      expect(brut).not.toContain('0555000000');
      expect(brut).not.toContain('telephone');
      expect(brut).not.toContain('rue privée');
    });

    it('pharmacies : entrees Pharmacy, pas de MedicalSpecialty ni de FAQ', () => {
      reponse = { status: jasmine.createSpy('status') };
      annuaire = jasmine.createSpyObj<AnnuaireService>('AnnuaireService', ['rechercherPage', 'communes']);
      annuaire.communes.and.returnValue(of([]));
      annuaire.rechercherPage.and.returnValue(reponsePage<Medecin[]>([
        { id: 'p1', nomComplet: 'Pharmacie Centrale', specialiteSlug: 'pharmacie', specialiteFr: 'Pharmacie', wilayaCode: '16', wilayaFr: 'Alger', ville: 'Alger' },
      ] as Medecin[]));
      TestBed.configureTestingModule({
        imports: [AnnuaireSeoComponent],
        providers: [
          provideRouter([]),
          { provide: ActivatedRoute, useValue: { snapshot: { data: {} }, paramMap: of(convertToParamMap({ specialite: 'pharmacie', wilaya: 'alger' })) } },
          { provide: AnnuaireService, useValue: annuaire },
          { provide: REPONSE_HTTP, useValue: reponse },
        ],
      });
      TestBed.createComponent(AnnuaireSeoComponent).detectChanges();
      const item = noeud('ItemList').itemListElement[0].item;
      expect(item['@type']).toBe('Pharmacy');
      expect(item.medicalSpecialty).toBeUndefined();
      expect(noeud('MedicalWebPage').about).toBeUndefined();
      expect(noeud('FAQPage')).toBeUndefined();
    });
  });
  it('page arabe : aucun libelle de specialite francais (« Médecin… ») quand le slug du praticien est inconnu', () => {
    reponse = { status: jasmine.createSpy('status') };
    annuaire = jasmine.createSpyObj<AnnuaireService>('AnnuaireService', ['rechercherPage', 'communes']);
    annuaire.communes.and.returnValue(of([]));
    annuaire.rechercherPage.and.returnValue(reponsePage<Medecin[]>([
      { id: 'h1', nomComplet: 'Dr Karim Amrani', specialiteSlug: '', specialiteFr: 'Médecin hématologue', wilayaCode: '27', wilayaFr: 'Mostaganem', ville: 'Mostaganem' },
    ] as Medecin[]));
    TestBed.configureTestingModule({
      imports: [AnnuaireSeoComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: { langue: 'ar' } }, paramMap: of(convertToParamMap({ specialite: 'hematologue', wilaya: 'mostaganem' })) } },
        { provide: AnnuaireService, useValue: annuaire },
        { provide: REPONSE_HTTP, useValue: reponse },
      ],
    });
    const f = TestBed.createComponent(AnnuaireSeoComponent);
    f.detectChanges();
    const ligne = f.nativeElement.querySelector('.seo-med__txt small').textContent as string;
    expect(ligne).toContain('طبيب أمراض الدم');
    expect(ligne).not.toContain('Médecin');
  });

  it('page arabe d\'une wilaya seule (/ar/wilayas/adrar) : « طبيب » et jamais « Médecin » (#350)', () => {
    reponse = { status: jasmine.createSpy('status') };
    annuaire = jasmine.createSpyObj<AnnuaireService>('AnnuaireService', ['rechercherPage', 'communes']);
    annuaire.communes.and.returnValue(of([]));
    annuaire.rechercherPage.and.returnValue(reponsePage<Medecin[]>([
      { id: 'a1', nomComplet: 'Dr Samir Kaci', specialiteSlug: '', specialiteFr: 'Médecin généraliste', wilayaCode: '01', wilayaFr: 'Adrar', ville: 'Adrar' },
    ] as Medecin[]));
    TestBed.configureTestingModule({
      imports: [AnnuaireSeoComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: { langue: 'ar' } }, paramMap: of(convertToParamMap({ wilaya: 'adrar' })) } },
        { provide: AnnuaireService, useValue: annuaire },
        { provide: REPONSE_HTTP, useValue: reponse },
      ],
    });
    const f = TestBed.createComponent(AnnuaireSeoComponent);
    f.detectChanges();
    const ligne = f.nativeElement.querySelector('.seo-med__txt small').textContent as string;
    expect(ligne).toContain('طبيب');
    expect(f.nativeElement.textContent).not.toContain('Médecin');
  });

  it('lien « Vous êtes praticien ? » de la FAQ : /ar/praticien en arabe, /praticien en français (#277)', () => {
    for (const [langue, href] of [['ar', '/ar/praticien'], [undefined, '/praticien']] as const) {
      TestBed.resetTestingModule();
      reponse = { status: jasmine.createSpy('status') };
      annuaire = jasmine.createSpyObj<AnnuaireService>('AnnuaireService', ['rechercherPage', 'communes']);
      annuaire.communes.and.returnValue(of([]));
      annuaire.rechercherPage.and.returnValue(reponsePage<Medecin[]>([]));
      TestBed.configureTestingModule({
        imports: [AnnuaireSeoComponent],
        providers: [
          provideRouter([]),
          { provide: ActivatedRoute, useValue: { snapshot: { data: langue ? { langue } : {} }, paramMap: of(convertToParamMap({ wilaya: 'adrar' })) } },
          { provide: AnnuaireService, useValue: annuaire },
          { provide: REPONSE_HTTP, useValue: reponse },
        ],
      });
      const f = TestBed.createComponent(AnnuaireSeoComponent);
      f.detectChanges();
      const liens = Array.from(f.nativeElement.querySelectorAll('details a')) as HTMLAnchorElement[];
      expect(liens.some((a) => a.getAttribute('href') === href)).toBeTrue();
    }
  });

  it('page commune : cible et question FAQ avec « avec » / « مع » (FR et AR)', () => {
    const cas = [
      { langue: undefined, cible: 'avec un cardiologue à Sétif', q: 'Comment prendre rendez-vous avec un cardiologue à Sétif ?' },
      { langue: 'ar', cible: /^مع .+ في سطيف$/, q: /^كيف أحجز موعدًا مع .+ في سطيف؟$/ },
    ];
    for (const c of cas) {
      TestBed.resetTestingModule();
      reponse = { status: jasmine.createSpy('status') };
      annuaire = jasmine.createSpyObj<AnnuaireService>('AnnuaireService', ['rechercherPage', 'communes']);
      const gens = [1, 2, 3].map((i) => ({ id: `c${i}`, nomComplet: `Dr C${i}`, specialiteSlug: 'cardiologue', specialiteFr: 'Cardiologue', wilayaCode: '19', wilayaFr: 'Sétif', ville: 'Sétif' })) as Medecin[];
      annuaire.rechercherPage.and.returnValue(reponsePage(gens));
      annuaire.communes.and.returnValue(of([{ slug: 'setif-ville', nom: 'Sétif', nombre: 3 }] as any));
      TestBed.configureTestingModule({
        imports: [AnnuaireSeoComponent],
        providers: [
          provideRouter([]),
          { provide: ActivatedRoute, useValue: { snapshot: { data: c.langue ? { langue: c.langue } : {} }, paramMap: of(convertToParamMap({ specialite: 'cardiologue', wilaya: 'setif', commune: 'setif-ville' })) } },
          { provide: AnnuaireService, useValue: annuaire },
          { provide: REPONSE_HTTP, useValue: reponse },
        ],
      });
      const f = TestBed.createComponent(AnnuaireSeoComponent);
      f.detectChanges();
      const q = f.componentInstance.faqVisible().find((x) => x.q.includes(f.componentInstance.cible))!.q;
      if (typeof c.cible === 'string') { expect(f.componentInstance.cible).toBe(c.cible); expect(q).toBe(c.q as string); }
      else { expect(f.componentInstance.cible).toMatch(c.cible); expect(q).toMatch(c.q as RegExp); }
    }
  });

  it('page commune : le nombre annonce est le total de l\'API communes, pas la taille de la page', () => {
    TestBed.resetTestingModule();
    reponse = { status: jasmine.createSpy('status') };
    annuaire = jasmine.createSpyObj<AnnuaireService>('AnnuaireService', ['rechercherPage', 'communes']);
    const gens = Array.from({ length: 50 }, (_, i) => ({ id: `c${i}`, nomComplet: `Dr C${i}`, specialiteSlug: 'cardiologue', specialiteFr: 'Cardiologue', wilayaCode: '19', wilayaFr: 'Sétif', ville: 'Ain Arnat' })) as Medecin[];
    annuaire.rechercherPage.and.returnValue(reponsePage(gens));
    annuaire.communes.and.returnValue(of([{ slug: 'ain-arnat', nom: 'Ain Arnat', nombre: 120 }] as any));
    TestBed.configureTestingModule({
      imports: [AnnuaireSeoComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: {} }, paramMap: of(convertToParamMap({ specialite: 'cardiologue', wilaya: 'setif', commune: 'ain-arnat' })) } },
        { provide: AnnuaireService, useValue: annuaire },
        { provide: REPONSE_HTTP, useValue: reponse },
      ],
    });
    const f = TestBed.createComponent(AnnuaireSeoComponent);
    f.detectChanges();
    const c = f.componentInstance;
    expect(c.medecins().length).toBe(50);
    expect(c.totalAffiche()).toBe(120);
    expect(c.intro).toContain('120');
    expect(c.intro).not.toContain('50 ');
    expect((c as any).description).toContain('120');
  });

  it('page commune introuvable (< 3 praticiens) : titre, description, og et canonical comme une page introuvable (#337)', () => {
    const f = creer({ specialite: 'cardiologue', wilaya: 'setif', commune: 'ain-arnat' }, [
      { id: '1', nomComplet: 'Dr A', specialiteSlug: 'cardiologue', wilayaCode: '19', ville: 'Ain Arnat' } as unknown as Medecin,
    ]);
    expect(f.componentInstance.introuvable).toBeTrue();
    const meta = TestBed.inject(Meta), t = TEXTES_SEO.fr;
    expect(document.title).toBe(`${t.pageIntrouvable} | Ndawik`);
    expect(meta.getTag('name="description"')?.content).toBe(t.descIntrouvable);
    expect(meta.getTag('property="og:title"')?.content).toBe(`${t.pageIntrouvable} | Ndawik`);
    expect(meta.getTag('property="og:description"')?.content).toBe(t.descIntrouvable);
    expect(meta.getTag('name="robots"')?.content).toBe('noindex');
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
  });

  it('« Voir plus » : total reel affiche, page suivante chargee sans doublon, bouton masque quand tout est charge (#418)', () => {
    const fiche = (i: number) => ({ id: `m${i}`, nomComplet: `Dr M${i}`, specialiteSlug: 'medecin-generaliste', specialiteFr: 'Généraliste', wilayaCode: '16', wilayaFr: 'Alger', ville: 'Alger' }) as Medecin;
    const p0 = Array.from({ length: 50 }, (_, i) => fiche(i));
    const p1 = Array.from({ length: 20 }, (_, i) => fiche(i + 40)); // chevauche 40..49
    reponse = { status: jasmine.createSpy('status') };
    annuaire = jasmine.createSpyObj<AnnuaireService>('AnnuaireService', ['rechercherPage', 'communes']);
    annuaire.communes.and.returnValue(of([]));
    annuaire.rechercherPage.and.callFake((_s, _w, _q, _c, pg = 0) => reponsePage(pg ? p1 : p0, 70));
    TestBed.configureTestingModule({
      imports: [AnnuaireSeoComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: {} }, paramMap: of(convertToParamMap({ specialite: 'medecin-generaliste', wilaya: 'alger' })) } },
        { provide: AnnuaireService, useValue: annuaire },
        { provide: REPONSE_HTTP, useValue: reponse },
      ],
    });
    const h = TestBed.createComponent(AnnuaireSeoComponent);
    h.detectChanges();
    h.detectChanges();
    const n: HTMLElement = h.nativeElement;
    expect(n.querySelector('.seo-nb')?.textContent).toContain('70 praticiens');
    expect(n.querySelectorAll('.seo-medecins li').length).toBe(50);
    const bouton = n.querySelector('.seo-plus__btn') as HTMLButtonElement;
    expect(bouton.textContent).toContain('Voir plus');
    bouton.click();
    h.detectChanges();
    expect(annuaire.rechercherPage).toHaveBeenCalledWith('medecin-generaliste', '16', undefined, undefined, 1);
    expect(n.querySelectorAll('.seo-medecins li').length).toBe(60); // 50 + 10 nouveaux, 10 doublons ecartes
    expect(h.componentInstance.reste()).toBeFalse();
    expect(n.querySelector('.seo-plus__btn')).toBeNull();
  });

  it('« Voir plus » absent quand tout tient dans la premiere page ; textes FR/AR', () => {
    const f = creer({ specialite: 'medecin-generaliste', wilaya: 'alger' }, [{ id: '1', nomComplet: 'Dr A' } as unknown as Medecin]);
    expect(f.nativeElement.querySelector('.seo-plus__btn')).toBeNull();
    expect(f.componentInstance.t.nombre(50)).toBe('50 praticiens');
    expect(TEXTES_SEO.ar.voirPlus).toBe('عرض المزيد');
  });

  it('elide « de » devant une wilaya commencant par une voyelle (d\'Alger, d\'Oran, de Blida)', () => {
    expect(dePlace('Alger')).toBe("d'Alger");
    expect(dePlace('Oran')).toBe("d'Oran");
    expect(dePlace('Blida')).toBe('de Blida');
  });
});
