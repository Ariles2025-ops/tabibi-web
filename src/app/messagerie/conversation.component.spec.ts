import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { LOCALE_ID, signal } from '@angular/core';
import { registerLocaleData } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import localeFr from '@angular/common/locales/fr';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { AnnuaireService, Medecin } from '../annuaire/annuaire.service';
import { AuthService } from '../auth/auth.service';
import { RoleService } from '../auth/role.service';
import { PatientsService } from '../medecin/patients.service';
import { Moi } from '../moi/moi.service';
import { LangueService } from '../partage/langue.service';
import { ConversationComponent } from './conversation.component';
import { Conversation, Message, MessagerieService } from './messagerie.service';

const PATIENT = '22222222-2222-2222-2222-222222222222';
const MEDECIN_ID = '33333333-3333-3333-3333-333333333333';

const CONVERSATION: Conversation = {
  id: 'c1',
  patientId: PATIENT,
  medecinId: MEDECIN_ID,
  creeLe: '2026-09-18T10:00:00Z',
  dernierMessageLe: '2026-09-18T10:05:00Z',
  nonLus: 1,
  fermee: false,
};

const DU_PATIENT: Message = {
  id: 'm1',
  conversationId: 'c1',
  auteurId: PATIENT,
  contenu: 'Bonjour docteur, dois-je poursuivre le traitement ?',
  envoyeLe: '2026-09-18T10:05:00Z',
  luLe: '2026-09-18T10:06:00Z',
};

const DU_MEDECIN: Message = {
  id: 'm2',
  conversationId: 'c1',
  auteurId: MEDECIN_ID,
  contenu: 'Oui, jusqu au prochain rendez-vous.',
  envoyeLe: '2026-09-18T10:07:00Z',
  luLe: null,
};

const MEDECIN: Medecin = {
  id: MEDECIN_ID,
  nomComplet: 'Dr Amina Belkacem',
  specialiteSlug: 'generaliste',
  specialiteFr: 'Généraliste',
  wilayaCode: '16',
  wilayaFr: 'Alger',
  ville: 'Alger',
};

describe('ConversationComponent', () => {
  let fixture: ComponentFixture<ConversationComponent>;
  let service: jasmine.SpyObj<MessagerieService>;
  let annuaire: jasmine.SpyObj<AnnuaireService>;
  let patients: jasmine.SpyObj<PatientsService>;
  let auth: { pret: () => Promise<void>; estConnecte: () => boolean; seConnecter: jasmine.Spy };
  let profil: Moi | null;
  let estMedecin: ReturnType<typeof signal<boolean>>;

  beforeEach(() => {
    registerLocaleData(localeFr);
    profil = { sujet: PATIENT, nom: 'patient.demo', roles: ['PATIENT'] };
    estMedecin = signal(false);
    service = jasmine.createSpyObj<MessagerieService>('MessagerieService', ['mesConversations', 'messages', 'envoyer', 'fermer']);
    service.mesConversations.and.returnValue(of([CONVERSATION]));
    service.messages.and.returnValue(of([DU_PATIENT, DU_MEDECIN]));
    annuaire = jasmine.createSpyObj<AnnuaireService>('AnnuaireService', ['medecin']);
    annuaire.medecin.and.returnValue(of(MEDECIN));
    patients = jasmine.createSpyObj<PatientsService>('PatientsService', ['patientsDuMedecin']);
    patients.patientsDuMedecin.and.returnValue(of(new Map()));
    auth = { pret: () => Promise.resolve(), estConnecte: () => true, seConnecter: jasmine.createSpy('seConnecter') };

    TestBed.configureTestingModule({
      imports: [ConversationComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'c1' })) } },
        { provide: MessagerieService, useValue: service },
        { provide: AnnuaireService, useValue: annuaire },
        { provide: PatientsService, useValue: patients },
        { provide: AuthService, useValue: auth },
        { provide: RoleService, useValue: { charger: () => Promise.resolve(profil), estMedecin } },
        { provide: LOCALE_ID, useValue: 'fr' },
      ],
    });
    fixture = TestBed.createComponent(ConversationComponent);
  });

  /**
   * Lance ngOnInit (etat de connexion, profil, lecture du fil) puis rafraichit la vue ; a appeler dans fakeAsync.
   * Le second tick laisse le ngModel du formulaire (affiche apres la lecture du fil) s'enregistrer, ce qui est asynchrone.
   */
  function afficher() {
    fixture.detectChanges();
    tick();
    fixture.detectChanges();
    tick();
    fixture.detectChanges();
  }

  function texte(): string {
    return fixture.nativeElement.textContent;
  }

  function bulles(): HTMLLIElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('li'));
  }

  function zone(): HTMLTextAreaElement {
    return fixture.nativeElement.querySelector('textarea');
  }

  function boutonEnvoyer(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('button[type="submit"]');
  }

  function saisir(valeur: string) {
    const z = zone();
    z.value = valeur;
    z.dispatchEvent(new Event('input'));
    afficher();
  }

  it('affiche le fil avec mes messages a droite, ceux du medecin a gauche, les dates et le nom du medecin', fakeAsync(() => {
    afficher();

    expect(service.messages).toHaveBeenCalledWith('c1');
    expect(fixture.nativeElement.querySelector('h1').textContent).toContain('Dr Amina Belkacem');
    const items = bulles();
    expect(items.length).toBe(2);
    expect(items[0].classList).toContain('message-moi');
    expect(items[0].textContent).toContain('Bonjour docteur, dois-je poursuivre le traitement ?');
    expect(items[0].textContent).toContain('18 septembre');
    expect(items[0].textContent).toContain('· lu');
    expect(items[1].classList).toContain('message-autre');
    expect(items[1].textContent).toContain('Oui, jusqu au prochain rendez-vous.');
    expect(items[1].textContent).not.toContain('· lu');
    expect(texte()).toContain('0 / 2000');
    expect(boutonEnvoyer().disabled).toBeTrue();

    fixture.destroy();
  }));

  it('écrit « date inconnue » (comme l appli) pour un message sans date d envoi', fakeAsync(() => {
    service.messages.and.returnValue(of([{ ...DU_MEDECIN, envoyeLe: '' }]));
    afficher();

    expect(bulles()[0].textContent).toContain('date inconnue');

    fixture.destroy();
  }));

  it('écrit « date inconnue » pour une date d envoi illisible, sans erreur du filtre date', fakeAsync(() => {
    service.messages.and.returnValue(of([{ ...DU_MEDECIN, envoyeLe: 'pas-une-date' }]));
    afficher();

    expect(bulles()[0].textContent).toContain('date inconnue');

    fixture.destroy();
  }));

  it('invite à écrire le premier message quand le fil est vide (comme l appli mobile)', fakeAsync(() => {
    service.messages.and.returnValue(of([]));
    afficher();

    expect(texte()).toContain('Aucun message pour le moment. Écrivez le premier.');

    fixture.destroy();
  }));

  it('place les messages du medecin a droite et nomme le patient par un identifiant abrege quand je suis le medecin', fakeAsync(() => {
    profil = { sujet: MEDECIN_ID, nom: 'medecin.demo', roles: ['MEDECIN'] };
    estMedecin.set(true);
    afficher();

    expect(fixture.nativeElement.querySelector('h1').textContent).toContain('Patient 22222222');
    expect(bulles()[0].classList).toContain('message-autre');
    expect(bulles()[1].classList).toContain('message-moi');
    expect(annuaire.medecin).not.toHaveBeenCalled();

    fixture.destroy();
  }));

  it('affiche le nom du patient (liste des patients du medecin) quand je suis le medecin', fakeAsync(() => {
    profil = { sujet: MEDECIN_ID, nom: 'medecin.demo', roles: ['MEDECIN'] };
    estMedecin.set(true);
    patients.patientsDuMedecin.and.returnValue(
      of(new Map([[PATIENT, { patientId: PATIENT, nomComplet: 'Lina Mansouri', telephone: null, email: null }]])),
    );
    afficher();

    expect(fixture.nativeElement.querySelector('h1').textContent).toContain('Lina Mansouri');
    expect(fixture.nativeElement.querySelector('h1').textContent).not.toContain('Patient 2222');

    fixture.destroy();
  }));

  it('n abonne ni la route ni le minuteur de 30 s si la page est detruite avant la fin de ngOnInit', fakeAsync(() => {
    fixture.detectChanges();
    fixture.destroy();
    tick(60_000);

    expect(service.messages).not.toHaveBeenCalled();
    expect(service.mesConversations).not.toHaveBeenCalled();
  }));

  it('active « Envoyer » des qu un texte est saisi, envoie le message puis recharge le fil et vide le champ', fakeAsync(() => {
    service.envoyer.and.returnValue(of({ ...DU_PATIENT, id: 'm3', contenu: 'Merci docteur.' }));
    afficher();

    saisir('  Merci docteur.  ');
    expect(texte()).toContain('18 / 2000');
    expect(boutonEnvoyer().disabled).toBeFalse();

    boutonEnvoyer().click();
    afficher();

    expect(service.envoyer).toHaveBeenCalledWith('c1', 'Merci docteur.');
    expect(service.messages).toHaveBeenCalledTimes(2);
    expect(zone().value).toBe('');
    expect(boutonEnvoyer().disabled).toBeTrue();

    fixture.destroy();
  }));

  it('n envoie pas un texte vide ni un texte de plus de 2000 caracteres', fakeAsync(() => {
    afficher();

    saisir('   ');
    expect(boutonEnvoyer().disabled).toBeTrue();
    fixture.componentInstance.envoyer();
    expect(service.envoyer).not.toHaveBeenCalled();

    saisir('a'.repeat(2001));
    expect(texte()).toContain('2001 / 2000');
    expect(boutonEnvoyer().disabled).toBeTrue();
    fixture.componentInstance.envoyer();
    expect(service.envoyer).not.toHaveBeenCalled();

    fixture.destroy();
  }));

  it('affiche le motif { erreur } d un 400 sans recharger le fil ni perdre le texte', fakeAsync(() => {
    service.envoyer.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 400, error: { erreur: 'Le message ne peut pas depasser 2000 caracteres.' } })),
    );
    afficher();

    saisir('Bonjour');
    boutonEnvoyer().click();
    afficher();

    expect(texte()).toContain('Le message ne peut pas depasser 2000 caracteres.');
    expect(service.messages).toHaveBeenCalledTimes(1);
    expect(zone().value).toBe('Bonjour');

    fixture.destroy();
  }));

  it('remplace le champ par une phrase claire quand le medecin a ferme la conversation', fakeAsync(() => {
    service.mesConversations.and.returnValue(of([{ ...CONVERSATION, fermee: true }]));
    afficher();

    expect(texte()).toContain('Le médecin a fermé cette conversation.');
    expect(zone()).toBeNull();

    fixture.destroy();
  }));

  it('le medecin ferme la conversation apres confirmation, une seule fois malgre le double clic', fakeAsync(() => {
    profil = { sujet: MEDECIN_ID, nom: 'dr.demo', roles: ['MEDECIN'] };
    estMedecin.set(true);
    const sujet = new Subject<unknown>();
    service.fermer.and.returnValue(sujet);
    spyOn(window, 'confirm').and.returnValue(true);
    afficher();

    const bouton = (): HTMLButtonElement => fixture.nativeElement.querySelector('[data-testid="fermer-conversation"]');
    bouton().click();
    afficher();
    bouton().click();
    expect(service.fermer).toHaveBeenCalledOnceWith('c1');

    sujet.next({});
    sujet.complete();
    afficher();

    expect(bouton()).toBeNull();
    expect(texte()).toContain('Cette conversation est fermée.');
    expect(zone()).toBeNull();

    fixture.destroy();
  }));

  it('ne ferme rien si le medecin refuse la confirmation, et le patient n a pas le bouton', fakeAsync(() => {
    profil = { sujet: MEDECIN_ID, nom: 'dr.demo', roles: ['MEDECIN'] };
    estMedecin.set(true);
    spyOn(window, 'confirm').and.returnValue(false);
    afficher();
    fixture.nativeElement.querySelector('[data-testid="fermer-conversation"]').click();
    expect(service.fermer).not.toHaveBeenCalled();
    fixture.destroy();

    profil = { sujet: PATIENT, nom: 'patient.demo', roles: ['PATIENT'] };
    estMedecin.set(false);
    fixture = TestBed.createComponent(ConversationComponent);
    afficher();
    expect(fixture.nativeElement.querySelector('[data-testid="fermer-conversation"]')).toBeNull();
    fixture.destroy();
  }));

  it('sur un 409 a l envoi, affiche la conversation fermee en retirant le champ', fakeAsync(() => {
    service.envoyer.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { erreur: 'Conversation fermee.' } })));
    afficher();

    saisir('Bonjour');
    boutonEnvoyer().click();
    afficher();

    expect(texte()).toContain('Le médecin a fermé cette conversation.');
    expect(texte()).not.toContain('Conversation fermee.');
    expect(zone()).toBeNull();

    fixture.destroy();
  }));

  it('sur un 403 a l envoi, invite le patient a reprendre rendez-vous (et non « ne vous concerne pas »)', fakeAsync(() => {
    service.envoyer.and.returnValue(throwError(() => new HttpErrorResponse({ status: 403, error: { erreur: 'Vous ne pouvez plus ecrire a ce medecin.' } })));
    afficher();

    saisir('Bonjour');
    boutonEnvoyer().click();
    afficher();

    expect(texte()).toContain('prenez un nouveau rendez-vous');
    expect(texte()).not.toContain('ne vous concerne pas');
    expect(fixture.nativeElement.querySelector('[data-testid="envoi-interdit"] a').getAttribute('href')).toBe('/medecins/' + MEDECIN_ID);
    expect(zone()).toBeNull();

    fixture.destroy();
  }));

  it('relit le fil toutes les 30 secondes tant que la page est ouverte, et s arrete a la destruction', fakeAsync(() => {
    afficher();
    expect(service.messages).toHaveBeenCalledTimes(1);

    service.messages.and.returnValue(of([DU_PATIENT, DU_MEDECIN, { ...DU_MEDECIN, id: 'm3', contenu: 'Bonne journee.' }]));
    tick(30_000);
    fixture.detectChanges();
    expect(service.messages).toHaveBeenCalledTimes(2);
    expect(bulles().length).toBe(3);

    // Une erreur passagere laisse le fil tel quel et la relecture continue.
    service.messages.and.returnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    tick(30_000);
    fixture.detectChanges();
    expect(service.messages).toHaveBeenCalledTimes(3);
    expect(bulles().length).toBe(3);

    fixture.destroy();
    tick(60_000);
    expect(service.messages).toHaveBeenCalledTimes(3);
  }));

  it('indique qu une conversation ne me concerne pas sur un 403, sans champ de saisie', fakeAsync(() => {
    service.messages.and.returnValue(throwError(() => new HttpErrorResponse({ status: 403, error: { erreur: 'Acces refuse.' } })));
    afficher();

    expect(texte()).toContain('Cette conversation ne vous concerne pas.');
    expect(zone()).toBeNull();

    fixture.destroy();
  }));

  it('redirige vers la connexion si l utilisateur n est pas connecte', fakeAsync(() => {
    auth.estConnecte = () => false;
    afficher();

    expect(auth.seConnecter).toHaveBeenCalled();
    expect(service.messages).not.toHaveBeenCalled();

    fixture.destroy();
  }));

  it('affiche le fil en arabe (de droite a gauche) avec les memes mots que l appli', fakeAsync(() => {
    TestBed.inject(LangueService).ar.set(true);
    try {
      afficher();

      expect(fixture.nativeElement.querySelector('main').getAttribute('dir')).toBe('rtl');
      expect(texte()).toContain('العودة إلى الرسائل');
      expect(texte()).toContain('رسالتك');
      expect(texte()).toContain('إرسال');
      expect(texte()).not.toContain('Envoyer');
      expect(texte()).not.toContain('Retour à la messagerie');

      service.messages.and.returnValue(of([]));
      fixture.destroy();
      fixture = TestBed.createComponent(ConversationComponent);
      afficher();
      expect(texte()).toContain('لا توجد رسائل حاليًا. اكتب أول رسالة.');
      fixture.destroy();
    } finally {
      TestBed.inject(LangueService).ar.set(false);
    }
  }));
});
