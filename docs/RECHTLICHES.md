# Rechtliches: Checkliste vor der offenen Beta (F44)

Kein Rechtsrat. Die Texte in `impressum.html` und `datenschutz.html` sind Entwürfe und sollten vor der offenen Beta von einer Fachperson geprüft werden.

## Platzhalter ausfüllen (gelb markiert)
- Erledigt (22.12.2026): E-Mail-Adresse und Aufsichtsbehörde (BayLDA, Bayern) in beiden Seiten.
- **Noch offen:** die Anschrift (Straße, PLZ/Ort) in `impressum.html` und `datenschutz.html`. Bewusst nicht eingetragen, solange das Repository öffentlich ist und die Wahl eines Impressumsdienstes (F88) offen ist: eine eingecheckte Adresse bleibt in der Git-Historie.
- Ändert sich der Text der Datenschutzerklärung inhaltlich: neues Datum in `datenschutz.html` (`id="privacyVersion"`) **und** in `PRIVACY_VERSION` in `js/shared/rules.js` (ein Test prüft beides). Neue Registrierungen speichern diese Version in `profiles.consent_version`.

## Verträge zur Auftragsverarbeitung (Nachweise legt Stefan ab, nicht im Repo)
| Anbieter | Wofür | Was zu tun ist |
|---|---|---|
| Supabase | Datenbank, Anmeldung (Irland) | Der DPA ist Teil der Nutzungsbedingungen (Abschnitt 7b), man kann ihn nur ansehen, nicht unterschreiben: https://supabase.com/legal/customer-resources/data-processing-addendum. Den DPA als PDF mit Datum ablegen. |
| GitHub | Pages-Hosting (IP-Adressen) | Datenschutzvereinbarung (DPA) ist Teil der GitHub-Bedingungen; Stand mit Datum ablegen. |
| United Domains | SMTP-Versand | Auftragsverarbeitungsvertrag im Kundenmenü abschließen und ablegen. |
| Anthropic | KI-Funktionen des Betreibers und von Konten mit Freigabe (F47): Fotos von Buchseiten, Wörter für Beispielsätze und Set-Entwürfe | DPA ist Teil der Commercial Terms; Stand mit Datum ablegen. Es gehen keine Konto- oder Kinderdaten dorthin. |

## Inaktive Konten (F44b)
Konten ohne Anmeldung und Übung seit 24 Monaten bekommen eine Erinnerungs-Mail und werden 30 Tage später gelöscht (Regeln: `supabase/functions/_shared/inaktiv.ts`). Betreiber-Konten sind ausgenommen. Einrichtung im README, Abschnitt „Inaktive Konten“. Wegen der neuen Aussage in der Datenschutzerklärung (Abschnitt 6) erst live nehmen, wenn Function, Secrets und Zeitplan laufen. Die Version der Erklärung (`PRIVACY_VERSION`) blieb 2026-12-22 (Ergänzung ohne neue Datenarten); bei Bedarf anheben.
