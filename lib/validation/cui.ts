const CHEIE = [7, 5, 3, 2, 1, 7, 5, 3, 2];

export function esteCuiValid(cui: string): boolean {
  const curat = cui.replace(/\s/g, '').replace(/^ro/i, '');
  if (!/^\d{2,10}$/.test(curat)) return false;

  const cifraControl = Number(curat[curat.length - 1]);
  const corp = curat.slice(0, -1).padStart(9, '0');

  const suma = corp
    .split('')
    .reduce((acc, cifra, i) => acc + Number(cifra) * CHEIE[i], 0);

  const rest = (suma * 10) % 11;
  const asteptat = rest === 10 ? 0 : rest;
  return asteptat === cifraControl;
}
