/* The sponsor slot. Change this one object to switch sponsor.
   logo is a file in public/ (leave it '' for name only). note is shown beside it:
   there is no sponsor deal yet, so it says this is a concept. */
export const SPONSOR = {
  name: 'ClickHouse',
  logo: '/sponsors/clickhouse.svg',
  note: 'Concept demo',
};
// export const SPONSOR = { name: 'Microsoft', logo: '/sponsors/microsoft.svg', note: 'Concept demo' };
// export const SPONSOR = { name: 'AWS', logo: '/sponsors/aws.svg', note: 'Concept demo' };

/** Fill an element with "Brought to you by [logo] Name · note" */
export function sponsorLine(el: HTMLElement) {
  el.textContent = 'Brought to you by ';
  if (SPONSOR.logo) {
    const img = new Image();
    img.alt = '';
    img.onerror = () => img.remove(); // no logo file yet: the name alone still reads fine
    img.src = SPONSOR.logo;
    el.append(img);
  }
  const name = document.createElement('b'), note = document.createElement('small');
  name.textContent = SPONSOR.name;
  note.textContent = SPONSOR.note;
  el.append(name, note);
}
