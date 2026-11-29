/**
 * Ecrans prives du site (espaces patient, medecin, secretaire, pharmacie) : leur langue suit le choix du menu
 * (`LangueService`), pas l'URL. L'administration reste en francais et n'en fait pas partie, comme les pages
 * publiques (/, /specialites, /medecins/:id...) dont la langue est portee par /ar.
 */
const ECRANS_PRIVES = new Set([
  'mes-rendez-vous', 'mes-ordonnances', 'mes-avis', 'ordonnances', 'avis', 'moi', 'notifications', 'messagerie',
  'dawini', 'liste-attente', 'invitations', 'teleconsultations', 'medecin', 'secretaire', 'pharmacie',
]);

export function estEcranPrive(url: string): boolean {
  const premier = url.split(/[?#]/)[0].split('/').filter((s) => s.length > 0)[0];
  return premier !== undefined && ECRANS_PRIVES.has(premier);
}
