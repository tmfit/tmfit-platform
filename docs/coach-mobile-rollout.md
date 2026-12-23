# TMFIT — area professionista mobile
## Anteprima e pubblicazione
- Aprire la preview della PR con un account già autorizzato con ruolo professional; su smartphone si apre Centro attività, da desktop l'admin resta uguale.
- Per usare il profilo cliente Matteo e il profilo professionale sulla stessa identità è indispensabile una associazione server-side verificata: non concedere mai permessi da nome visualizzato o da un'impostazione sul telefono. In questa versione usare le credenziali professionista.
- Applicare la migrazione SQL soltanto dopo aver provato la preview su database di test. Non modifica storico o carichi; non invia notifiche retroattive.
- Su Upstash QStash creare uno schedule POST ogni minuto (cron */1 * * * *) verso https://app.tmfit.it/api/coach-workouts/deliver. Usa le chiavi QStash e VAPID già usate per il timer. La route verifica la firma. Verificare che il deployment supporti la durata di esecuzione.
- Su iPhone aggiungere TMFIT alla schermata Home, entrare con il profilo professionista e premere Attiva notifiche. Se si cambia account sullo stesso dispositivo, una eventuale subscription preesistente può richiedere nuova registrazione. Non assegnare subscription di altri account automaticamente.
## Checklist
- Client: avviare, interrompere, riprendere; offline salvare una seduta, vedere stato pending, ricollegarsi, confermare successo; controllare carichi, note e timer invariati.
- Admin: aprire una vecchia seduta con note e più di 500 log successivi, verificare conteggio e serie esatte. Aprire anche una seduta completata con zero log.
- Coach smartphone: confrontare lista con admin, filtrare note, leggere riepilogo, provare refresh, deep link. Verificare che un account cliente non acceda.
- Push: completare seduta di test con coach associato e poi una seduta offline; verificare una notifica per sessione e nessuna per bozza; e verificare che clic non fermi timer. Verificare revoca account/dispositivo e consegne 404/410.
- Per fermare le push sospendere schedule QStash; il salvataggio allenamento resta indipendente.
## Ambito
Centro attività dedicato agli allenamenti, con filtro note/lettura e riepiloghi per sessione. Gli altri strumenti (check-in, foto, promemoria) restano accessibili dall'admin completo. Risposte alle note, notifiche check-in/foto, associazione dell'account Matteo e editing delle schede mobile sono iterazioni successive e non sono attivi in questa PR.
