# Design: județul clientului pe factură (pentru importul Saga)

Data: 2026-07-10. Aprobat de utilizator, cu mandat de execuție completă.

## Scop

Manualul Saga recomandă `<ClientJudet>` (codul județului, ex. AB, B) pentru
partenerii din România — completează fișa partenerului la import. Adăugăm
câmpul opțional la emitere și îl transmitem în XML-ul Saga din pachet.

## Decizii

1. **`FacturaEmisa.judetClient: string | null`**, Zod `.default(null)` —
   modelul partajat `FacturaExtrasa` rămâne neatins; compat cu datele vechi.
2. **`salveazaFactura` primește al 4-lea parametru opțional**
   `judetClient: string | null = null`. (La al 5-lea parametru trecem pe
   obiect de opțiuni — notat, azi YAGNI.)
3. **Emitere**: body `judetClient` opțional — validare
   `z.string().trim().regex(/^[A-Za-z]{1,2}$/)` (codurile au 1–2 litere;
   B = București), normalizat la MAJUSCULE pe server; gol/absent → null.
4. **UI emitere**: câmp „Județ (opțional)" în secțiunea Client, cu
   `<datalist>` static — toate cele 42 de coduri cu numele județului ca
   etichetă. Pleacă în body la emitere.
5. **Generatorul Saga**: al 3-lea parametru opțional
   `judeteClienti?: (string | null)[]` (aliniat cu array-ul de facturi);
   valoare non-null → `<ClientJudet>` imediat după `<ClientCIF>`. Additiv —
   apelurile existente rămân valide.
6. **Pachetul**: la ieșiri, `genereazaSagaXml([f], conturi, [f.judetClient])`.
7. **`ClientTara` NU** — clienții modelului au CUI românesc; câmpul Saga e
   pentru externi (YAGNI).

## Testare (TDD)

- stocare: judetClient salvat/citit; facturi vechi → null
- saga: `<ClientJudet>` doar când există; fără param → XML neschimbat
- emite: body valid → salvat uppercase; „b" → „B"; invalid („ABC", „1A") →
  400; absent → null
- pachet: XML-ul ieșirii conține `<ClientJudet>` când factura îl are
- UI: verificare manuală

## Explicit amânat (YAGNI)

ClientTara/clienți externi, nomenclator de clienți persistent (județul se
completează per factură; autocomplete-ul de client vine cu nomenclatorul,
altă discuție), ClientLocalitate/Adresă în Saga XML.
