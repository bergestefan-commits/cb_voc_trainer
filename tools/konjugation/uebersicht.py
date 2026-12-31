#!/usr/bin/env python3
# F161: schreibt die Übersichten zum Gegenlesen docs/unregelmaessige-verben-<sprache>.md (Liste mit Sätzen, dazu alle Tabellen) aus den Daten der App.
import json, os, subprocess
ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", ".."))
NAMES = {"es": "Spanisch", "fr": "Französisch", "it": "Italienisch"}
PERS = {"es": "yo, tú, él, nosotros, vosotros, ellos", "fr": "je, tu, il/elle, nous, vous, ils/elles", "it": "io, tu, lui/lei, noi, voi, loro"}
TENSE = {"pres": "Präsens", "perf": "Perfekt", "impf": "Imperfekt", "fut": "Futur", "indef": "Indefinido"}
def node(js): return json.loads(subprocess.check_output(["node", "-e", js], cwd=ROOT))
liste = node("const vm=require('vm'),fs=require('fs');const c={};vm.createContext(c);vm.runInContext(fs.readFileSync('js/shared/verben-sprachen.js','utf8')+';this.L={es:IRREGULAR_VERBS_ES,fr:IRREGULAR_VERBS_FR,it:IRREGULAR_VERBS_IT}',c);console.log(JSON.stringify(c.L))")
for l, name in NAMES.items():
    data = node("const c={window:{}};require('vm').createContext(c);for(const f of ['%s'])require('vm').runInContext(require('fs').readFileSync('js/data/konj-%s.js','utf8'),c);console.log(JSON.stringify(c.window.CONJ_DATA.%s))" % (l, l, l))
    out = [f"# Unregelmäßige Verben {name} – Liste und Tabellen zum Gegenlesen (Entwurf von Claude, F161)", "",
           "Nicht aus einem Schulbuch abgeschrieben. Bitte prüfen: Formen, deutsche Bedeutungen, Beispielsätze und ihre Übersetzungen.", "",
           "Die zwei Formen, die die App abfragt, sind die **Ich-Form im Präsens (ohne Pronomen)** und das **Partizip**. Der erste Satz enthält die Ich-Form, der zweite das Partizip im Perfekt.",
           "Die Tabellen unten sind erzeugt (`tools/konjugation/erzeugen.py`) und mit einer unabhängigen Quelle abgeglichen (`tools/konjugation/pruefen.py`, alle Formen ohne Abweichung; bewusste Ausnahmen stehen im Skript).", "",
           f"Personen in der Reihenfolge der Tabellen: {PERS[l]}.", "",
           "## Liste", "", "| Grundform | Deutsch | Ich-Form – Partizip | Satz mit der Ich-Form | Satz im Perfekt |", "|---|---|---|---|---|"]
    for e in liste[l]:
        out.append(f"| **{e[0]}** | {e[7]} | {e[1]} – {e[2]} | {e[3]}<br>_{e[4]}_ | {e[5]}<br>_{e[6]}_ |")
    out += ["", "## Tabellen", ""]
    for e in liste[l]:
        out.append(f"**{e[0]}**  ")
        for t, forms in data[e[0]].items():
            out.append(f"- {TENSE[t]}: {', '.join(forms)}")
        out.append("")
    with open(os.path.join(ROOT, "docs", f"unregelmaessige-verben-{l}.md"), "w", encoding="utf-8") as f: f.write("\n".join(out) + "\n")
    print(l, "ok")
