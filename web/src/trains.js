// Active NYC subway car classes. Facts from Wikipedia's rolling stock table and the MTA Subway Rolling Stock
// dataset (data.ny.gov kir5-i9xt). Line assignments marked `verified` were confirmed on a cited page;
// the rest are typical assignments still to verify (they change often).
export const DIV = { A: { w: 8.75, h: 11.9 }, B: { w: 10, h: 12.1 } };
export const CARS = [
  { id: 'R62', div: 'A', len: 51, builder: 'Kawasaki', years: '1983–1985', count: 315, doors: 3, lines: { typical: ['3'] } },
  { id: 'R62A', div: 'A', len: 51, builder: 'Bombardier', years: '1984–1987', count: 823, doors: 3, lines: { typical: ['1', '6', 'S'] } },
  { id: 'R142', div: 'A', len: 51, builder: 'Bombardier', years: '1999–2003', count: 1025, doors: 3, lines: { typical: ['2', '4', '5'] } },
  { id: 'R142A', div: 'A', len: 51, builder: 'Kawasaki', years: '1999–2005', count: 220, doors: 3, lines: { typical: ['4', '6'] } },
  { id: 'R188', div: 'A', len: 51, builder: 'Kawasaki', years: '2010–2016', count: 506, doors: 3, lines: { verified: ['7'] }, cbtc: true },
  { id: 'R46', div: 'B', len: 75, builder: 'Pullman', years: '1975–1978', count: 168, doors: 4, lines: { typical: ['A', 'C', 'F', 'R'] } },
  { id: 'R68', div: 'B', len: 75, builder: 'Westinghouse-Amrail', years: '1986–1988', count: 421, doors: 4, lines: { verified: ['S'], typical: ['B', 'D', 'N', 'Q'] }, note: 'Cars 2916–2924 run the Franklin Av Shuttle.' },
  { id: 'R68A', div: 'B', len: 75, builder: 'Kawasaki', years: '1988–1989', count: 200, doors: 4, lines: { typical: ['B', 'G', 'Q'] } },
  { id: 'R143', div: 'B', len: 60, builder: 'Kawasaki', years: '2001–2003', count: 212, doors: 4, lines: { typical: ['L'] }, cbtc: true },
  { id: 'R160', div: 'B', len: 60, builder: 'Alstom (R160A), Kawasaki (R160B)', years: '2005–2010', count: 1662, doors: 4, lines: { typical: ['E', 'F', 'J', 'Z', 'L', 'M', 'N', 'Q', 'R', 'W'] } },
  { id: 'R179', div: 'B', len: 60, builder: 'Bombardier', years: '2016–2019', count: 318, doors: 4, lines: { typical: ['A', 'C', 'J', 'Z'] } },
  { id: 'R211A', div: 'B', len: 60, builder: 'Kawasaki', years: '2021–present', count: 985, doors: 4, lines: { verified: ['A', 'B', 'C', 'D', 'S'] }, wide: true, note: 'Wider 58 in doors; cited on the D and the Rockaway Park Shuttle by MTA press releases.' },
  { id: 'R211T', div: 'B', len: 60, builder: 'Kawasaki', years: '2021', count: 20, doors: 4, lines: { verified: ['G'] }, wide: true, gangway: true, note: 'Open-gangway pilot train: you can walk the whole length.' },
  { id: 'R211S', div: 'B', len: 60, builder: 'Kawasaki', years: '2022–2024', count: 75, doors: 4, lines: { verified: ['SIR'] }, wide: true, sir: true, note: 'Staten Island Railway fleet.' },
];
export const TRAIN_SOURCES = ['wiki-rolling-stock', 'mta-rolling-stock', 'mta-r211-d', 'mta-r211-h'];
