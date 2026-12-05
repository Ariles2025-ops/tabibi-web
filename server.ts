import { APP_BASE_HREF } from '@angular/common';
import { CommonEngine } from '@angular/ssr/node';
import express, { Request, Response } from 'express';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIGURATION_PAR_DEFAUT, ConfigurationApplication, configurationDepuisEnvironnement, configurationServeur } from './src/app/config/config.service';
import bootstrap from './src/main.server';
import { redirectionIndex, redirectionSeo } from './src/app/seo/anciennes-adresses';
import { htmlAvecLangue } from './src/app/seo/page-seo';
import { REPONSE_HTTP } from './src/app/seo/statut-http';
import { MIN_PRATICIENS_COMMUNE, slugCommune } from './src/app/seo/communes';
import { SPECIALITES_SEO, WILAYAS_SEO } from './src/app/seo/referentiel-seo';

/**
 * Serveur node du front web (image Docker) : fichiers statiques du build et rendu cote serveur (SSR) des pages par
 * Angular, pour le referencement des pages publiques (annuaire, fiches des praticiens). La configuration (API,
 * Keycloak) vient des variables d'environnement, les memes que celles de docker/entrypoint.sh, qui ecrit aussi
 * assets/config.json pour le navigateur. Les en-tetes de securite sont poses ici (pas de reverse proxy suppose).
 */

/** Au-dela de ce delai (API lente), la page est envoyee sans rendu serveur : le navigateur la rend lui-meme. */
const DELAI_RENDU_MS = Number(process.env['TABIBI_SSR_DELAI_MS'] || 10_000);

/** Origine (schema://hote[:port]) d'une URL pour la directive connect-src de la CSP ; vide si ce n'est pas une URL. */
function origine(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}

/**
 * En-tetes de securite, identiques sur les fichiers statiques et les pages rendues. La CSP autorise les styles
 * inline (composants Angular) et les appels XHR / fetch vers l'API et Keycloak (discovery, jetons) ; la
 * teleconsultation s'ouvre dans un autre onglet (Jitsi), la page n'a besoin ni de la camera ni du micro.
 */
export function entetesSecurite(config: Partial<ConfigurationApplication>): Record<string, string> {
  const connectSrc = [
    "'self'",
    origine(config.apiUrl || CONFIGURATION_PAR_DEFAUT.apiUrl),
    origine(config.keycloakIssuer || CONFIGURATION_PAR_DEFAUT.keycloakIssuer),
  ].filter((o) => o);
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy':
      `default-src 'self'; connect-src ${connectSrc.join(' ')}; frame-ancestors 'none'; img-src 'self' data:; ` +
      "style-src 'self' 'unsafe-inline'; font-src 'self'; " +
      "script-src 'self'; base-uri 'self'; object-src 'none'; form-action 'self'",
  };
}

/** Politique de cache d'un fichier statique du build (voir aussi le no-store des pages rendues). */
function cacheControl(chemin: string): string {
  // Point d'entree et configuration a l'execution : remplaces a chaque deploiement, jamais mis en cache.
  if (chemin.endsWith('.html') || chemin.endsWith(`${sep}assets${sep}config.json`)) return 'no-store';
  // Autres fichiers de assets/ (sans empreinte) : cache court avec revalidation.
  if (chemin.includes(`${sep}assets${sep}`)) return 'public, max-age=3600';
  // Bundles a empreinte (main-XXXXXXXX.js, styles-XXXXXXXX.css) : un contenu different a un nom different.
  return 'public, max-age=31536000, immutable';
}

export function app(): express.Express {
  const server = express();
  const serverDistFolder = dirname(fileURLToPath(import.meta.url));
  const browserDistFolder = resolve(serverDistFolder, '../browser');
  const indexHtml = join(serverDistFolder, 'index.server.html');
  // Page sans rendu serveur (le navigateur rend tout), servie en secours : index.csr.html avec SSR, sinon index.html.
  const cheminCsr = [join(browserDistFolder, 'index.csr.html'), join(browserDistFolder, 'index.html')].find((c) => existsSync(c));
  const pageCsr = cheminCsr ? readFileSync(cheminCsr, 'utf-8') : '';
  // Noms de domaine autorises pour le rendu serveur (protection SSRF, CVE-2026-27739 corrigee dans Angular 19.2.21) :
  // le domaine du site, www, et les adresses locales (sondes de sante du conteneur). Liste etendue par TABIBI_SSR_HOTES.
  // SITE_DOMAINE = adresse publique du site (canonical, sitemaps...). DOMAINE reste celui de l'API (api.DOMAINE) et de
  // Keycloak (auth.DOMAINE) : il vaut tabibi.doctor en production et n'est pas utilise pour l'adresse du site.
  const siteDomaine = process.env['SITE_DOMAINE']?.trim() || 'ndawik.com';
  const domaine = process.env['DOMAINE']?.trim();
  // Anciennes adresses (tabibi.doctor) gardees : le serveur de bord y fait une redirection 301 vers ndawik.com.
  const hotesAutorises = [...new Set([siteDomaine, `www.${siteDomaine}`, ...(domaine ? [domaine, `www.${domaine}`] : []),
    'ndawik.com', 'www.ndawik.com', 'tabibi.doctor', 'www.tabibi.doctor']), 'localhost', '127.0.0.1',
    ...(process.env['TABIBI_SSR_HOTES'] || '').split(',').map((h) => h.trim()).filter(Boolean)];
  const commonEngine = new CommonEngine({ allowedHosts: hotesAutorises });
  const entetes = entetesSecurite(configurationDepuisEnvironnement(process.env));

  server.disable('x-powered-by');
  // Derriere Caddy : schema et adresse du client lus dans les en-tetes X-Forwarded-*.
  server.set('trust proxy', true);
  server.use((_req, res, next) => {
    res.set(entetes);
    next();
  });

  // Plans du site pour les moteurs de recherche : un index, les pages fixes (fichier du build) et une page publique
  // par praticien, tiree de l'API (GET /api/medecins/plan, 5 000 fiches par fichier) et gardee 12 h en memoire.
  const site = 'https://' + siteDomaine;
  const api = (configurationServeur(process.env).apiUrl || CONFIGURATION_PAR_DEFAUT.apiUrl).replace(/\/$/, '');
  const cachePlans = new Map<string, { xml: string; le: number }>();
  const DUREE_CACHE_MS = 12 * 3600 * 1000;
  const lirePlan = async (page: number) => {
    const r = await fetch(`${api}/api/medecins/plan?page=${page}`);
    if (!r.ok) throw new Error(`API ${r.status}`);
    return (await r.json()) as { total: number; taille: number; medecins: { id: string; nomComplet: string }[] };
  };
  const slug = (t: string) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'praticien';
  const echapper = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const envoyerXml = async (res: Response, cle: string, produire: () => Promise<string>) => {
    try {
      const enCache = cachePlans.get(cle);
      const xml = enCache && Date.now() - enCache.le < DUREE_CACHE_MS ? enCache.xml : await produire();
      cachePlans.set(cle, { xml, le: Date.now() });
      res.set('Cache-Control', 'public, max-age=3600').type('application/xml').send(xml);
    } catch (e) {
      console.error('Plan du site indisponible', e);
      res.status(503).type('text').send('Plan du site momentanement indisponible');
    }
  };
  server.get('/sitemap.xml', (_req, res) => envoyerXml(res, 'index', async () => {
    const { total, taille } = await lirePlan(0);
    const pages = Math.ceil(total / taille);
    const fichiers = ['sitemap-pages.xml', 'sitemap-pages-ar.xml', 'sitemap-specialites.xml', 'sitemap-specialites-ar.xml', 'sitemap-communes.xml', 'sitemap-communes-ar.xml',
      ...Array.from({ length: pages }, (_, i) => `sitemap-praticiens-${i}.xml`),
      ...Array.from({ length: pages }, (_, i) => `sitemap-praticiens-ar-${i}.xml`)];
    return '<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
      + fichiers.map((f) => `  <sitemap><loc>${site}/${f}</loc></sitemap>\n`).join('') + '</sitemapindex>\n';
  }));
  // Pages specialite x wilaya : uniquement celles qui ont au moins un praticien (pas de page vide).
  // Source : GET /api/medecins?specialite=&wilaya= (une requete par couple, resultat garde 12 h).
  server.get(/^\/sitemap-specialites(-ar)?\.xml$/, (req, res) => {
    const prefixe = (req.params as unknown as string[])[0] ? '/ar' : '';
    return envoyerXml(res, `specialites${prefixe}`, async () => {
      const couples = SPECIALITES_SEO.flatMap((sp) => WILAYAS_SEO.map((w) => ({ sp, w })));
      const urls: string[] = [];
      let prochain = 0, echecs = 0;
      const ouvrier = async () => {
        while (prochain < couples.length) {
          const { sp, w } = couples[prochain++];
          try {
            const r = await fetch(`${api}/api/medecins?specialite=${encodeURIComponent(sp.slug)}&wilaya=${encodeURIComponent(w.code)}`);
            if (!r.ok) throw new Error(`API ${r.status}`);
            const lignes = (await r.json()) as unknown[];
            if (Array.isArray(lignes) && lignes.length > 0) urls.push(`${sp.slug}/${w.slug}`);
          } catch { echecs++; }
        }
      };
      await Promise.all(Array.from({ length: 8 }, ouvrier));
      if (echecs > couples.length / 2) throw new Error(`API medecins indisponible (${echecs}/${couples.length})`);
      return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + urls.sort().map((u) => `  <url><loc>${site}${prefixe}/specialites/${u}</loc></url>\n`).join('')
        + '</urlset>\n';
    });
  });
  // Pages specialite x wilaya x commune : uniquement les combinaisons d'au moins 3 praticiens (pas de page vide).
  // Source : GET /api/medecins/communes?specialite=&wilaya= -> [{ slug, nom, nombre }], une requete par couple
  // specialite x wilaya (resultat garde 12 h, requetes limitees en parallele).
  server.get(/^\/sitemap-communes(-ar)?\.xml$/, (req, res) => {
    const prefixe = (req.params as unknown as string[])[0] ? '/ar' : '';
    return envoyerXml(res, `communes${prefixe}`, async () => {
      const couples = SPECIALITES_SEO.filter((x) => x.slug !== 'pharmacie')
        .flatMap((sp) => WILAYAS_SEO.map((w) => ({ sp, w })));
      const urls: string[] = [];
      let prochain = 0, echecs = 0;
      const ouvrier = async () => {
        while (prochain < couples.length) {
          const { sp, w } = couples[prochain++];
          try {
            const r = await fetch(`${api}/api/medecins/communes?specialite=${encodeURIComponent(sp.slug)}&wilaya=${encodeURIComponent(w.code)}`);
            if (!r.ok) throw new Error(`API ${r.status}`);
            const lignes = (await r.json()) as { slug: string; nombre: number }[];
            for (const l of lignes) {
              const c = slugCommune(l.slug);
              if (c && c === l.slug && c !== w.slug && (Number(l.nombre) || 0) >= MIN_PRATICIENS_COMMUNE) urls.push(`${sp.slug}/${w.slug}/${c}`);
            }
          } catch { echecs++; }
        }
      };
      await Promise.all(Array.from({ length: 8 }, ouvrier));
      // Un plan incomplet ne doit pas etre garde 12 h en cache : on le refuse (503) si la moitie des appels a echoue.
      if (echecs > couples.length / 2) throw new Error(`API communes indisponible (${echecs}/${couples.length})`);
      return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + urls.sort().map((u) => `  <url><loc>${site}${prefixe}/specialites/${u}</loc></url>\n`).join('')
        + '</urlset>\n';
    });
  });
  server.get(/^\/sitemap-praticiens-(ar-)?(\d+)\.xml$/, (req, res) => {
    const prefixe = (req.params as unknown as string[])[0] ? '/ar' : '';
    const page = Number((req.params as unknown as string[])[1]);
    return envoyerXml(res, `praticiens${prefixe}-${page}`, async () => {
      const { medecins } = await lirePlan(page);
      return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + medecins.map((m) => `  <url><loc>${site}${prefixe}/praticiens/${m.id}/${echapper(slug(m.nomComplet))}</loc></url>\n`).join('')
        + '</urlset>\n';
    });
  });

  // Pages legales : adresse sans .html (celle donnee a Google Play et dans l'appli) -> page statique .html.
  server.get(/^\/legal\/(confidentialite|mentions-legales|cgu)\/?$/, (req, res) => {
    res.redirect(301, `/legal/${(req.params as unknown as string[])[0]}.html`);
  });

  // Anciennes adresses de l'ancien site, encore affichees par Google : 301 vers les pages actuelles (jamais de 404).
  server.get(/^(\/ar)?\/seo\/[^/]+\/?$/, (req, res) => res.redirect(301, redirectionSeo(req.path) || '/'));
  server.get('/index.html', (req, res) => res.redirect(301, redirectionIndex(req.query['specialty'], req.query['wilaya'])));
  // Lien court à donner aux patients et médecins : ndawik.com/appli -> fiche Google Play.
  // Liens courts a donner aux medecins (l'identifiant Play dz.tabibi.app ne peut pas changer) ; /ar/... ouvre la fiche en arabe.
  server.get(/^(\/ar)?\/(appli|app|android|telecharger)\/?$/, (req, res) =>
    res.redirect(302, 'https://play.google.com/store/apps/details?id=dz.tabibi.app' + (req.path.startsWith('/ar/') ? '&hl=ar' : '&hl=fr')));
  server.get(/^\/(about|blog)\/?$/, (_req, res) => res.redirect(301, '/'));

  // Fichiers du build (chemins avec extension) : bundles a empreinte en cache long, index et config jamais.
  // Un fichier introuvable est un 404, pas une page rendue (favicon, sondes de robots).
  server.get(
    '*.*',
    express.static(browserDistFolder, {
      index: false,
      redirect: false,
      setHeaders: (res, chemin) => res.set('Cache-Control', cacheControl(chemin)),
    }),
    (_req: Request, res: Response) => res.status(404).type('text').send('Introuvable'),
  );

  // Toutes les autres routes : rendu cote serveur par Angular. En cas d'echec ou de lenteur, la page est envoyee
  // sans rendu (comme sans SSR) plutot qu'une erreur 500 : l'application reste utilisable.
  server.get('**', (req: Request, res: Response) => {
    const { protocol, originalUrl, baseUrl, headers } = req;
    res.set('Cache-Control', 'no-store');
    let repondu = false;
    const secours = (motif: string, detail?: unknown) => {
      if (repondu) return;
      repondu = true;
      console.error(`Rendu serveur de ${originalUrl} abandonne (${motif}) : page sans rendu envoyee.`, detail ?? '');
      res.type('html').send(htmlAvecLangue(pageCsr, originalUrl));
    };
    const delai = setTimeout(() => secours(`plus de ${DELAI_RENDU_MS} ms`), DELAI_RENDU_MS);

    commonEngine
      .render({
        bootstrap,
        documentFilePath: indexHtml,
        url: `${protocol}://${headers.host}${originalUrl}`,
        publicPath: browserDistFolder,
        // Pas de CSS critique inline : l'attribut onload qu'il ajoute serait bloque par script-src 'self'.
        inlineCriticalCss: false,
        // REPONSE_HTTP : une page « introuvable » (route inconnue, specialite, wilaya ou praticien inexistant)
        // pose le statut 404 sur la reponse (StatutHttpService), au lieu d'un 200 (soft 404).
        providers: [{ provide: APP_BASE_HREF, useValue: baseUrl }, { provide: REPONSE_HTTP, useValue: res }],
      })
      .then((html) => {
        clearTimeout(delai);
        if (repondu) return;
        repondu = true;
        res.type('html').send(htmlAvecLangue(html, originalUrl));
      })
      .catch((erreur) => {
        clearTimeout(delai);
        secours('erreur', erreur);
      });
  });

  return server;
}

function run(): void {
  const port = Number(process.env['PORT'] || 4000);
  const server = app();
  server.listen(port, () => {
    console.log(`tabibi-web : serveur node (SSR) a l'ecoute sur le port ${port}`);
  });
}

run();
