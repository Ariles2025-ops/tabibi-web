import { Meta, Title } from '@angular/platform-browser';
import { liensLangues } from './referentiel-seo';

/** Titre, description, robots, lien canonique et hreflang d'une page publique simple (chemin sans prefixe /ar). */
export function referencerPage(
  doc: Document, title: Title, meta: Meta,
  page: { titre: string; description: string; chemin: string; ar: boolean; indexable?: boolean; bilingue?: boolean },
): void {
  title.setTitle(`${page.titre} | Ndawik`);
  meta.updateTag({ name: 'description', content: page.description });
  meta.updateTag({ property: 'og:title', content: `${page.titre} | Ndawik` });
  meta.updateTag({ property: 'og:description', content: page.description });
  meta.updateTag({ property: 'og:locale', content: page.ar ? 'ar_DZ' : 'fr_DZ' });
  meta.updateTag({ name: 'robots', content: page.indexable === false ? 'noindex' : 'index, follow' });
  let lien = doc.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!lien) {
    lien = doc.createElement('link');
    lien.setAttribute('rel', 'canonical');
    doc.head.appendChild(lien);
  }
  lien.setAttribute('href', `https://ndawik.com${page.ar ? '/ar' : ''}${page.chemin === '/' && page.ar ? '' : page.chemin}`);
  if (page.bilingue !== false) {
    liensLangues(doc, page.chemin);
  } else {
    doc.head.querySelectorAll('link[rel="alternate"][hreflang]').forEach((l) => l.remove());
  }
  poserLangueDocument(doc, page.ar);
}

/** Pose lang et dir sur <html> (ar/rtl ou fr/ltr) : lecteurs d'ecran et moteurs de recherche lisent la racine. */
export function poserLangueDocument(doc: Document, ar: boolean): void {
  doc.documentElement.setAttribute('lang', ar ? 'ar' : 'fr');
  doc.documentElement.setAttribute('dir', ar ? 'rtl' : 'ltr');
}

/** Pages uniquement en francais (sans version arabe) : /bientot, /verifier, /supprimer-mon-compte, /praticien. */
export function estPageFrancaiseSeule(url: string): boolean {
  const chemin = url.split(/[?#]/)[0].replace(/\/+$/, '');
  return ['/bientot', '/verifier', '/supprimer-mon-compte', '/praticien'].includes(chemin);
}

/** Remet <html lang="fr" dir="ltr"> (apres un passage par une page /ar, qui laisse lang="ar" sur le document). */
export function remettreDocumentFrancais(doc: Document): void {
  doc.documentElement.setAttribute('lang', 'fr');
  doc.documentElement.setAttribute('dir', 'ltr');
}

/**
 * Pose lang="ar" dir="rtl" dans le texte HTML d'une page /ar (page de secours sans rendu serveur, ou rendu sans
 * mise a jour du document) : lecteurs d'ecran et Google lisent la racine avant tout JavaScript.
 */
export function htmlAvecLangue(html: string, url: string): string {
  const chemin = url.split(/[?#]/)[0];
  if (chemin !== '/ar' && !chemin.startsWith('/ar/')) return html;
  return html.replace(/<html\b([^>]*)>/i, (_m, attrs: string) => {
    const sans = attrs.replace(/\s(lang|dir)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    return `<html${sans} lang="ar" dir="rtl">`;
  });
}
