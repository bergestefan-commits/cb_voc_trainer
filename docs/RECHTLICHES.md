# Rechtliches: Checkliste vor der offenen Beta (F44)

Kein Rechtsrat. Die Texte in `impressum.html` und `datenschutz.html` sind Entwürfe und sollten vor der offenen Beta von einer Fachperson geprüft werden.

## Platzhalter ausfüllen (gelb markiert)
- `impressum.html`: Straße, PLZ/Ort, E-Mail-Adresse. Für eine öffentliche Beta ist ein Impressumsservice (Postanschrift gegen Gebühr) eine Option.
- `datenschutz.html`: Anschrift, E-Mail-Adresse, Bundesland (zuständige Aufsichtsbehörde).
- Ändert sich der Text der Datenschutzerklärung inhaltlich: neues Datum in `datenschutz.html` (`id="privacyVersion"`) **und** in `PRIVACY_VERSION` in `js/shared/rules.js` (ein Test prüft beides). Neue Registrierungen speichern diese Version in `profiles.consent_version`.

## Verträge zur Auftragsverarbeitung (Nachweise legt Stefan ab, nicht im Repo)
| Anbieter | Wofür | Was zu tun ist |
|---|---|---|
| Supabase | Datenbank, Anmeldung (Frankfurt) | Der DPA ist Teil der Nutzungsbedingungen (Abschnitt 7b), man kann ihn nur ansehen, nicht unterschreiben: https://supabase.com/legal/customer-resources/data-processing-addendum. Den DPA als PDF mit Datum ablegen. |
| GitHub | Pages-Hosting (IP-Adressen) | Datenschutzvereinbarung (DPA) ist Teil der GitHub-Bedingungen; Stand mit Datum ablegen. |
| United Domains | SMTP-Versand | Auftragsverarbeitungsvertrag im Kundenmenü abschließen und ablegen. |
| Anthropic | nur Betreiber-Import (Fotos von Buchseiten) | DPA ist Teil der Commercial Terms; Stand mit Datum ablegen. Es gehen keine Konto- oder Kinderdaten dorthin. |

## Noch nicht gebaut
- Automatisches Löschen inaktiver Konten (24 Monate, vorher Erinnerungs-E-Mail): braucht Mailversand per Function und einen Zeitplan. Der Satz dazu kommt erst in die Datenschutzerklärung, wenn es das gibt.
