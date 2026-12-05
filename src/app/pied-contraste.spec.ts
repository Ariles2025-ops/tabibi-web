/** #382 : la mention « anciennement Tabibi » du pied de page ne doit pas etre attenuee (contraste axe >= 4,5:1). */
describe('Pied de page : contraste de .siteft__ancien', () => {
  it("n'applique aucune transparence au texte", () => {
    const el = document.createElement('small');
    el.className = 'siteft__ancien';
    document.body.appendChild(el);
    const opacite = getComputedStyle(el).opacity;
    el.remove();
    expect(opacite).toBe('1');
  });
});
