// Les versions arabes doivent dire la meme chose que les versions francaises
// sur la suppression de compte (#346). Lancer : npm run test:legal
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const lire = (p) => readFileSync(new URL(`../src/legal/${p}.html`, import.meta.url), 'utf8');

test('cgu.html : suppression via « ملفي الشخصي » (appli) et « حسابي » (site)', () => {
  const html = lire('cgu');
  assert.match(html, /«ملفي الشخصي» \(التطبيق\) أو «حسابي» \(الموقع\)/);
});

test('confidentialite.html : l\'e-mail est efface a la suppression (AR)', () => {
  const html = lire('confidentialite');
  assert.match(html, /يُمحى البريد الإلكتروني ورقم الهاتف والاسم والملف الشخصي/);
});
