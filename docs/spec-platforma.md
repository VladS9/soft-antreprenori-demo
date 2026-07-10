# Spec: platformă pentru antreprenori

Ideea originală (primită 2026-07-09) + analiza și ordinea de construcție.

## Viziunea

Mini-ERP pentru antreprenori: emitere facturi, stocuri, cash-flow,
profitabilitate pe proiecte. La final de lună, un buton „Descarcă pachetul
pentru contabil" — arhivă cu facturile emise (XML Saga), facturile primite
(e-Factura, asociate cu plățile) și registrul de casă/bancă. Contabilul
importă totul în Saga (Diverse → Import date) fără să culeagă manual nimic.

## Modulele din ideea originală

1. **Facturare** — emitere în sub 30 de secunde, mobil; autocomplete ANAF
   după CUI; trimitere e-Factura în SPV cu un click (bifă verde, fără XML
   vizibil pentru utilizator).
2. **Stocuri simple** — vizual, ca un magazin online: poze, stoc în timp
   real, notificări la epuizare, scanare coduri de bare cu telefonul.
3. **Cash-flow** — dashboard: bani disponibili (Open Banking), de încasat vs
   de plătit cu previziune 30 de zile, diagramă a cheltuielilor.
4. **Proiecte legate de bani** — task-uri + facturi de achiziții + facturi
   emise pe același proiect; profitabilitate = venituri − cheltuieli, live.

## Relația cu „Automatizare facturi"

Produs-frate: același motor (lib/ e copiat de acolo — model de date,
validări CUI/TVA/anomalii/ANAF, parser e-Factura, export Saga/Excel).
Acela servește contabilul (facturi primite → jurnal), acesta servește
antreprenorul (emitere → pachet pentru contabil). Bug reparat în lib/ aici
merită reparat și acolo (cod duplicat, decizie asumată la 2026-07-09).

## Ordinea de construcție (decisă, cu motivele)

1. ✅ **MVP emitere** (făcut): formular, autocomplete ANAF, XML e-Factura
   CIUS-RO descărcat manual pentru SPV, print/PDF.
2. ✅ **Cash-flow simplu** (făcut 2026-07-09): marcarea plăților pe facturi,
   stocare în date/facturi.json, pagina /cash-flow cu cifre + grafic pe
   luni. Fără Open Banking la început — scump și reglementat.
3. ✅ **Profitabilitate pe proiect** (făcut 2026-07-09): câmp proiect pe
   facturi + cheltuieli (manual sau din XML e-Factura) + pagina /proiecte.
   Diferențiatorul real față de SmartBill/Oblio/FGO.
4. ✅ **Pachetul lunar pentru contabil** (făcut 2026-07-10): ZIP cu XML
   Saga + registrul de casă (Excel), buton pe /cash-flow. Formatul Saga
   VALIDAT pe instalare reală (Saga C 3.0.604, 2026-07-10): import complet
   în Ieșiri — linii multiple, zecimale, cote 21/11, diacritice.
5. ✅ **SPV automat** (cod făcut 2026-07-10): OAuth ANAF cu anti-CSRF,
   trimitere + verificare stare, coloană SPV pe cash-flow. Activare prin
   env când există certificatul + aplicația OAuth — pașii în
   docs/ghid-spv.md; validarea pe mediul de test ANAF e blocată pe acte.
6. ✅ **Stocuri** (făcut 2026-07-10): catalog cu nume unice, mișcări cu
   istoric, stoc derivat, scădere automată la emitere, alerte sub prag,
   pagina /stocuri. Amânate: poze, barcode, notificări.

## Concurență (verificat 2026-07-09)

SmartBill, Oblio, FGO fac deja modulele 1–2 matur și ieftin. Diferențiatorii
acestui produs: profitabilitate pe proiect + pachetul complet pentru
contabil + (moștenit) verificările de conformitate ANAF.
