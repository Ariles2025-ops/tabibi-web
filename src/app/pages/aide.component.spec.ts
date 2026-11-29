import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { AideComponent } from './aide.component';

/** Centre d'aide : en arabe, les liens des questions restent sur les pages arabes (/ar/...). */
describe('AideComponent : liens de la version arabe', () => {
  function creer(langue?: 'ar') {
    TestBed.configureTestingModule({ imports: [AideComponent], providers: [provideRouter([])] });
    TestBed.inject(ActivatedRoute).snapshot.data = langue ? { langue } : {};
    const fixture = TestBed.createComponent(AideComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('en arabe, « هل أنت طبيب؟ » et « حذف حسابي » mènent aux pages /ar/', () => {
    const hrefs = Array.from(creer('ar').querySelectorAll('details a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('/ar/praticien');
    expect(hrefs).toContain('/ar/supprimer-mon-compte');
    expect(hrefs.filter((h) => h === '/praticien' || h === '/supprimer-mon-compte')).toEqual([]);
  });

  it('en français, les liens mènent aux pages françaises', () => {
    const hrefs = Array.from(creer().querySelectorAll('details a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('/praticien');
    expect(hrefs).toContain('/supprimer-mon-compte');
  });
});
