/** One real VAR decision. To add a decision, add one entry to DECISIONS below. */
export interface Decision {
  /** Short unique id */
  id: string;
  /** Player name, shown on the "More real decisions" buttons */
  name: string;
  /** Kind of decision, shown under the name */
  kind: string;
  /** Scoreboard: home team, away team, score and minute at the time of the check */
  home: string;
  away: string;
  score: string;
  minute: string;
  /** The line under the scoreboard, e.g. "Checking possible penalty - handball" */
  caption: string;
  /** One line describing the incident, shown if the clip can't play */
  what: string;
  /** The two choices fans vote on */
  options: [string, string];
  /** Colours for the two choices. Leave out for the default green and pink */
  colors?: [string, string];
  /** Which option VAR actually gave: 0 or 1 */
  won: 0 | 1;
  /** Simulated crowd only: range for the share picking option 0 on "What will VAR decide?" */
  refLean: [number, number];
  /** Simulated crowd only: range for the share picking option 0 on "What's the right call?" */
  pubLean: [number, number];
  /** Sky Sports' YouTube video id */
  youtubeId: string;
  /** Start and end of the incident in seconds. It must stop before the decision is shown */
  clip: [number, number];
  /** Start and end of the referee's announcement in seconds, if the video has one */
  review: [number, number] | null;
}

/* Real decisions. No offside decisions. */
export const DECISIONS: Decision[] = [
  { id: 'gyokeres', name: 'Gyökeres', kind: 'Handball', home: 'ARS', away: 'MCI', score: '2 - 2', minute: "90+6'", caption: 'Checking possible penalty - handball', what: "Gvardiol's header hits Gyökeres on the arm", options: ['Penalty', 'No penalty'], won: 1, refLean: [.55, .7], pubLean: [.72, .88], youtubeId: 'B69WsfeEsRk', clip: [162, 185], review: null },
  { id: 'haaland', name: 'Haaland', kind: 'Disallowed goal', home: 'MCI', away: 'FUL', score: '0 - 1', minute: "25'", caption: 'Checking disallowed goal - foul on goalkeeper', what: 'Haaland pokes it in. Did Leno have control?', options: ['Goal', 'No goal'], won: 1, refLean: [.35, .5], pubLean: [.45, .65], youtubeId: 'bMB52YNFKv4', clip: [57, 88], review: null },
  { id: 'yoro', name: 'Yoro', kind: 'Red card', home: 'LIV', away: 'MUN', score: '0 - 0', minute: "8'", caption: 'Checking red card - foul on Isak', what: 'Yoro brings Isak down. Clear goalscoring chance?', options: ['Red card', 'No red card'], colors: ['#ff4757', '#00f59b'], won: 0, refLean: [.55, .7], pubLean: [.3, .5], youtubeId: 'ArttthJA97s', clip: [16, 43], review: null },
  { id: 'gravenberch', name: 'Gravenberch', kind: 'Second yellow', home: 'LIV', away: 'MCI', score: '0 - 0', minute: "62'", caption: 'Checking second yellow - foul on Doku', what: 'Gravenberch catches Doku. Worth a second yellow?', options: ['Sent off', 'Stays on'], colors: ['#ff4757', '#00f59b'], won: 0, refLean: [.55, .72], pubLean: [.25, .42], youtubeId: 'EaTRrwlkXwQ', clip: [109, 125], review: null },
  { id: 'tarkowski', name: 'Tarkowski', kind: 'Red or yellow', home: 'BRE', away: 'EVE', score: '2 - 0', minute: "40'", caption: 'Checking yellow card - possible red', what: 'Tarkowski wins the ball, then catches Yarmoliuk', options: ['Red card', 'Yellow card'], colors: ['#ff4757', '#ffd21f'], won: 0, refLean: [.5, .66], pubLean: [.4, .6], youtubeId: 'GfdxJta1iao', clip: [94, 123], review: [124, 129] },
  { id: 'struijk', name: 'Struijk', kind: 'Red card', home: 'SUN', away: 'BHA', score: '0 - 1', minute: "57'", caption: 'Checking possible red card - foul on Isidor', what: 'Struijk and Isidor go down. Ref gives nothing', options: ['Red card', 'No red card'], colors: ['#ff4757', '#00f59b'], won: 0, refLean: [.4, .56], pubLean: [.25, .42], youtubeId: 'NSnwUdVSQLQ', clip: [124, 152], review: [153, 159] },
  { id: 'williams', name: 'Williams', kind: 'Handball goal', home: 'NFO', away: 'TOT', score: '0 - 0', minute: "67'", caption: 'Checking goal - possible handball', what: 'Neco Williams bundles it in. Did it come off his arm?', options: ['Goal', 'No goal'], won: 1, refLean: [.45, .62], pubLean: [.44, .64], youtubeId: 'S5aMfkxJJ6g', clip: [74, 120], review: [121, 137] },
  { id: 'gabriel', name: 'Gabriel', kind: 'Foul on keeper', home: 'ARS', away: 'MCI', score: '1 - 2', minute: "83'", caption: 'Checking goal - possible foul on goalkeeper', what: 'Timber scores. Did Gabriel foul Donnarumma first?', options: ['Goal', 'No goal'], won: 0, refLean: [.5, .64], pubLean: [.28, .45], youtubeId: 'B69WsfeEsRk', clip: [131, 154], review: null },
  { id: 'guimaraes', name: 'Guimarães', kind: 'Penalty', home: 'AVL', away: 'ARS', score: '0 - 1', minute: "90+8'", caption: 'Checking possible penalty - foul', what: 'Maatsen slides in on Bruno Guimarães in the box', options: ['Penalty', 'No penalty'], won: 1, refLean: [.55, .7], pubLean: [.72, .88], youtubeId: '86Nqfb1Cl_4', clip: [161, 180], review: null },
];
