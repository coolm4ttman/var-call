/* The sponsor slot. Change this one object to switch sponsor.
   line is the wording before the logo. "Powered by" is simply true here: the app runs on ClickHouse.
   Wording such as "Brought to you by" claims a sponsorship, so only use it once there is a deal.
   logo is a file in public/ that includes the name (leave it '' to show the name as text).
   note is an optional small tag after it, such as 'Concept demo'. */
export const SPONSOR = {
  line: 'Powered by',
  name: 'ClickHouse',
  logo: '/sponsors/clickhouse.svg',
  note: '',
};
// export const SPONSOR = { line: 'Powered by', name: 'Microsoft', logo: '/sponsors/microsoft.svg', note: '' };
// export const SPONSOR = { line: 'Powered by', name: 'AWS', logo: '/sponsors/aws.svg', note: '' };

/** Fill an element with "Powered by [logo]", falling back to the name as text if there is no logo */
export function sponsorLine(el: HTMLElement) {
  el.textContent = SPONSOR.line + ' ';
  const name = document.createElement('b');
  name.textContent = SPONSOR.name;
  if (SPONSOR.logo) {
    const img = new Image();
    img.alt = SPONSOR.name;
    img.onerror = () => img.replaceWith(name);
    img.src = SPONSOR.logo;
    el.append(img);
  } else el.append(name);
  if (SPONSOR.note) { const note = document.createElement('small'); note.textContent = SPONSOR.note; el.append(note); }
}
