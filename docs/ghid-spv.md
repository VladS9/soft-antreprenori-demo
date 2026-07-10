# Ghid: activarea trimiterii automate în SPV

Softul are integrarea gata — mai trebuie doar actele de la ANAF. Pașii, în
ordine:

## 1. Cumpără un certificat digital calificat

De la un furnizor acreditat: certSIGN, DigiSign, AlfaSign sau Trans Sped.
Costă ~40–60 €/an, pe token USB sau în cloud. E semnătura electronică a
firmei tale.

## 2. Înrolează-te în SPV (Spațiul Privat Virtual)

Pe [anaf.ro](https://www.anaf.ro) → Spațiul Privat Virtual → înregistrare
persoană juridică, cu certificatul de la pasul 1. Durează câteva zile
lucrătoare până aprobă ANAF.

## 3. Înregistrează aplicația OAuth

Din contul SPV → secțiunea de administrare aplicații OAuth → înregistrează
o aplicație nouă. La „redirect URI" pune exact:

    http://localhost:3000/api/spv/callback

Primești un `client_id` și un `client_secret`.

## 4. Completează variabilele de mediu

Creează fișierul `.env.local` în rădăcina proiectului (nu intră în git):

    ANAF_CLIENT_ID=client_id-ul primit
    ANAF_CLIENT_SECRET=client_secret-ul primit
    ANAF_MEDIU=test

Repornește aplicația (`npm run dev`).

## 5. Testează pe mediul de test ANAF

Pe pagina de cash-flow apare „Conectează-te la SPV" → te loghezi cu
certificatul → emite o factură de probă → „Trimite în SPV" → butonul
„Verifică" până apare bifa verde. Mediul `test` nu produce facturi reale.

Tot acum se verifică și presupunerile tehnice ale integrării (formatul
exact al răspunsurilor ANAF) — dacă ceva pică, mesajul de eroare spune ce.

## 6. Treci pe producție

Când testul merge: `ANAF_MEDIU=prod` în `.env.local`, repornește. De aici
încolo facturile trimise sunt reale.
