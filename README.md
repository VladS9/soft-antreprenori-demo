# Soft pentru antreprenori

> **Proiect demonstrativ (portofoliu).** Rulează local, cu date introduse de
> tine. Nu e pregătit pentru producție — vezi „Limite cunoscute".

**Tehnologii:** Next.js 16, React 19, TypeScript, Zod, Vitest.

Emitere facturi cu e-Factura, fără birocrație. Produsul-frate al aplicației
„Automatizare facturi" (unealta contabilului) — împart același motor de
validare, model de facturi și integrare ANAF.

## Capturi

Firmele, CUI-urile și sumele din imagini sunt fictive.

**Emitere factură**
![Formular de emitere cu furnizor, client, linii și total calculat](docs/capturi/facturare.png)

**Cash-flow**
![Total emis, încasat și de încasat, grafic pe luni și lista facturilor](docs/capturi/cash-flow.png)

**Profitabilitate pe proiecte**
![Venituri, cheltuieli, profit și marjă pentru trei proiecte](docs/capturi/proiecte.png)

**Stocuri**
![Catalog de produse cu stoc curent și alertă sub prag](docs/capturi/stocuri.png)

## Ce face acum (MVP)

- Formular de emitere: firma ta (salvată în browser), client, linii, cote TVA 21/11/0
- Completare automată de la ANAF după CUI: nume, adresă, plătitor de TVA,
  avertisment dacă firma e inactivă fiscal
- Calcul automat al valorilor, TVA-ului și totalurilor
- Validări la fiecare tastă (CUI, aritmetică, cote istorice)
- Descarcă XML e-Factura (UBL / CIUS-RO) de urcat manual în SPV
- Printează / salvează PDF din browser
- Facturile emise se salvează pe server (`date/facturi.json`)
- Pagina `/cash-flow`: total emis / încasat / de încasat, grafic pe luni,
  marcarea încasărilor pe facturi
- Câmp „Proiect" pe factură (autocomplete) și cheltuieli pe proiect —
  manual sau din XML e-Factura
- Pagina `/proiecte`: venituri / cheltuieli / profit / marjă pe proiect
- Pachetul lunar pentru contabil: ZIP cu XML Saga (facturile emise și cele
  primite din e-Factura) și registrul de casă (Excel), de pe pagina de
  cash-flow
- Trimitere e-Factura în SPV cu un click, cu stare pe factură (cere
  certificat digital + aplicație OAuth ANAF — pașii în `docs/ghid-spv.md`)
- Stocuri: catalog de produse, intrări/ieșiri cu istoric, scădere automată
  la emitere, alerte sub prag (pagina `/stocuri`)

## Pornire

```bash
npm install
npm run dev
```

## Teste

```bash
npx vitest run
```

Include testul de rotund complet: XML-ul generat e citit înapoi de parserul
e-Factura fără pierderi.

## Limite cunoscute

- Fără autentificare: aplicația e gândită pentru rulare locală, un singur utilizator.
  De aceea serverul ascultă doar pe `127.0.0.1`, iar API-ul respinge cererile
  care modifică date venite de pe alte site-uri (`proxy.ts`)
- Datele stau în fișiere JSON locale (`date/`), nu într-o bază de date
- Trimiterea în SPV e acoperită de teste automate, dar nevalidată pe mediul ANAF
  (cere certificat digital)

## Urmează (din spec)

- Open Banking pentru soldul disponibil
- Poze de produse, scanare de coduri de bare, notificări de stoc
