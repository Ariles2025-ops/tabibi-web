import { Component, OnInit, inject, signal } from '@angular/core';
import { lienTelephone } from '../fiche-medecin/fiche-infos';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { LangueService } from '../partage/langue.service';
import { SelecteurLangueComponent } from '../partage/selecteur-langue.component';
import { AuthService } from '../auth/auth.service';
import { InscriptionAttente, ListeAttenteService, instantInscription, trierParInscription } from '../liste-attente/liste-attente.service';
import { PatientsService, RepertoirePatients, nomPatient, telephonePatient } from './patients.service';

/**
 * Liste d'attente du medecin (GET /api/medecin/liste-attente) : patients inscrits, du plus ancien au plus recent,
 * designes par leur nom (et telephone) et leur date d'inscription. Ils sont prevenus par l'API des qu'un creneau
 * s'ouvre ou se libere.
 */
@Component({
    selector: 'app-liste-attente-medecin',
    imports: [CommonModule, RouterLink, SelecteurLangueComponent],
    template: `
    <main style="max-width:720px;margin:32px auto;padding:0 16px" [attr.dir]="l.ar() ? 'rtl' : null" [attr.lang]="l.ar() ? 'ar' : null">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
        <h1 style="color:var(--blue);margin:0 0 8px">{{ l.t("Liste d'attente", 'قائمة الانتظار') }}</h1>
        <app-selecteur-langue />
      </div>
      <p style="color:var(--text3);margin:0 0 20px">
        {{ l.t("Patients qui attendent un créneau chez vous, du plus ancien au plus récent. Ils sont prévenus dès que vous ouvrez un créneau ou qu'un rendez-vous est annulé.", 'المرضى الذين ينتظرون موعدًا عندك، من الأقدم إلى الأحدث. يتم إعلامهم فور فتحك موعدًا أو إلغاء موعد.') }}
      </p>

      <p *ngIf="charge()" style="color:var(--text3)">{{ l.t('Chargement…', 'جارٍ التحميل…') }}</p>
      <p *ngIf="erreur()" role="alert" style="color:var(--red)">{{ erreur() }}</p>

      <ol style="list-style:none;padding:0;margin:0;display:grid;gap:10px">
        <li *ngFor="let i of inscriptions(); let n = index"
            style="background:#fff;border:1px solid var(--border);border-radius:var(--r12);box-shadow:var(--s1);padding:12px 16px;display:flex;align-items:center;gap:12px">
          <span style="flex:none;width:28px;height:28px;border-radius:999px;background:var(--blue-l);color:var(--blue-d);display:grid;place-items:center;font-weight:700;font-size:.85rem">{{ n + 1 }}</span>
          <span>
            <strong style="color:var(--ink)">{{ nom(i.patientId) }}</strong>
            <a *ngIf="telephone(i.patientId) as tel" [href]="lienTel(tel)" dir="ltr" style="color:var(--text3);margin-inline-start:8px;text-decoration:none">
              <i class="fa fa-phone fa-xs"></i> {{ tel }}
            </a><br>
            <span style="color:var(--text3);font-size:.9rem" *ngIf="!date(i)">{{ l.t("Date d'inscription inconnue", 'تاريخ التسجيل غير معروف') }}</span>
            <span style="color:var(--text3);font-size:.9rem" *ngIf="date(i)">{{ l.t('Inscrit le', 'سُجّل في') }} <span [attr.dir]="l.ar() ? 'ltr' : null">{{ i.inscritLe | date:(l.ar() ? 'dd/MM/yyyy HH:mm' : "d MMMM yyyy à HH:mm") }}</span></span>
          </span>
        </li>
      </ol>
      <p *ngIf="!charge() && !erreur() && inscriptions().length === 0">
        {{ l.t("Aucun patient en liste d'attente pour le moment.", 'لا يوجد مرضى في قائمة الانتظار حاليًا.') }}
        <a routerLink="/medecin/disponibilites" style="color:var(--blue)">{{ l.t('Ouvrir des créneaux', 'فتح مواعيد') }}</a>
      </p>
    </main>
  `
})
export class ListeAttenteMedecinComponent implements OnInit {
  l = inject(LangueService);
  private auth = inject(AuthService);
  private service = inject(ListeAttenteService);
  private patients = inject(PatientsService);

  inscriptions = signal<InscriptionAttente[]>([]);
  charge = signal(false);
  repertoire = signal<RepertoirePatients>(new Map());
  erreur = signal('');

  /** Instant d'inscription, null si la date est absente ou illisible (message « Date d'inscription inconnue »). */
  date(i: InscriptionAttente): number | null {
    return instantInscription(i);
  }

  ngOnInit() {
    this.patients.patientsDuMedecin().subscribe({ next: (r) => this.repertoire.set(r), error: () => undefined });
    this.charge.set(true);
    this.service.duMedecin().subscribe({
      next: (liste) => {
        this.inscriptions.set(trierParInscription(liste));
        this.charge.set(false);
      },
      error: (e: HttpErrorResponse) => {
        this.charge.set(false);
        if (e.status === 401) {
          this.auth.seConnecter();
        } else if (e.status === 403) {
          this.erreur.set(this.l.t('Cette page est réservée aux médecins.', 'هذه الصفحة مخصّصة للأطباء.'));
        } else {
          this.erreur.set(e.error?.erreur ?? this.l.t("Impossible de charger la liste d'attente.", 'تعذّر تحميل قائمة الانتظار.'));
        }
      },
    });
  }

  nom(patientId: string): string {
    return nomPatient(this.repertoire(), patientId, this.l.ar());
  }

  /** Lien `tel:` nettoye (sans espaces ni points), comme l'appli. */
  lienTel = lienTelephone;

  telephone(patientId: string): string {
    return telephonePatient(this.repertoire(), patientId);
  }
}
