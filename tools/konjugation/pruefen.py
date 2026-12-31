#!/usr/bin/env python3
# F161b: gleicht die Tabellen in js/data/konj-*.js mit einer unabhängigen Quelle ab (Python-Paket verbecc, LGPL-3.0, nur als Prüfwerkzeug,
# nichts daraus steht im Repo) und meldet jede Abweichung. Ausgang 1, wenn etwas abweicht.
# Einrichten: python3 -m venv /tmp/v && /tmp/v/bin/pip install verbecc ; Aufruf: /tmp/v/bin/python tools/konjugation/pruefen.py [es|fr|it]
import json, os, re, subprocess, sys, logging
logging.disable(logging.CRITICAL)
from verbecc import CompleteConjugator
ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", ".."))
# Zeit in der Datei → (Modus, Zeit) bei verbecc
MAP = {
  "es": {"pres": ("indicativo", "presente"), "perf": ("indicativo", "pretérito-perfecto-compuesto"), "impf": ("indicativo", "pretérito-imperfecto"),
         "fut": ("indicativo", "futuro"), "indef": ("indicativo", "pretérito-perfecto-simple")},
  "fr": {"pres": ("indicatif", "présent"), "perf": ("indicatif", "passé-composé"), "impf": ("indicatif", "imparfait"), "fut": ("indicatif", "futur-simple")},
  "it": {"pres": ("indicativo", "presente"), "perf": ("indicativo", "passato-prossimo"), "impf": ("indicativo", "imperfetto"), "fut": ("indicativo", "futuro")}}
# Pronomen der Quelle → Person 0..5 (andere, z. B. „vos“, „on“, werden übergangen)
PERS = {"es": {"yo": 0, "tú": 1, "él": 2, "ella": 2, "usted": 2, "nosotros": 3, "nosotras": 3, "vosotros": 4, "vosotras": 4, "ellos": 5, "ellas": 5, "ustedes": 5},
        "fr": {"je": 0, "j'": 0, "tu": 1, "il": 2, "elle": 2, "nous": 3, "vous": 4, "ils": 5, "elles": 5},
        "it": {"io": 0, "tu": 1, "lui": 2, "lei": 2, "noi": 3, "voi": 4, "loro": 5}}
def strip_pron(lang, s, pr):
    s = s.strip()
    if lang == "fr" and s.startswith("j'"): return s[2:]
    if s.startswith(pr + " "): return s[len(pr) + 1:]
    return s
def lade(lang):
    js = "const c={window:{}};require('vm').createContext(c);require('vm').runInContext(require('fs').readFileSync('js/data/konj-%s.js','utf8'),c);console.log(JSON.stringify(c.window.CONJ_DATA.%s))" % (lang, lang)
    return json.loads(subprocess.check_output(["node", "-e", js], cwd=ROOT))
def alts(s): return {a.strip() for a in s.split(" / ")}
def quelle_formen(s):   # die Quelle schreibt Alternativen mit „/“ („ho veduto/visto“, „faccio/fo“): jede wird eine eigene Form mit gleichem Vorspann
    erst, *rest = s.split("/")
    vor = erst.rsplit(" ", 1)[0] + " " if " " in erst else ""
    return [erst.strip()] + [(vor + r).strip() for r in rest]
# Bewusst akzeptierte Abweichungen (von Hand geprüft): (Sprache, Verb, Zeit, Person oder None) → Grund
AKZEPTIERT = {
  ("es", "reír", "indef", 2): "RAE 2010 schreibt „rio“ ohne Akzent, in der Schule steht oft „rió“; beide stehen in der Datei",
  ("es", "elegir", "perf", None): "„electo“ ist nur das Adjektiv („presidente electo“); das Partizip fürs Perfekt ist „elegido“",
  ("fr", None, "perf", 4): "„vous“ kann auch eine Person höflich anreden („vous êtes allé“); die Quelle kennt nur die Mehrzahl",
  ("it", "perdere", "perf", None): "„perso“ ist die übliche Form (auch „perduto“); die Quelle führt nur „perduto“ und einen Fehler („perdo“)",
  ("it", "salire", "perf", None): "intransitiv mit essere („sono salito“); mit Akkusativ auch avere („ho salito le scale“), das ist hier nicht gemeint",
  ("it", "scendere", "perf", None): "intransitiv mit essere („sono sceso“); mit Akkusativ auch avere („ho sceso le scale“), das ist hier nicht gemeint"}
def akzeptiert(lang, inf, z, i):
    for k in ((lang, inf, z, i), (lang, inf, z, None), (lang, None, z, i)):
        if k in AKZEPTIERT: return AKZEPTIERT[k]
    return None
def main():
    langs = [a for a in sys.argv[1:] if not a.startswith("--")] or ["es", "fr", "it"]; bad = 0; total = 0
    for lang in langs:
        data = lade(lang); conj = CompleteConjugator(lang=lang)
        for inf, tab in data.items():
            d = json.loads(conj.conjugate(inf).to_json())["moods"]
            for z, rows in tab.items():
                mood, tense = MAP[lang][z]
                ref = [set() for _ in range(6)]
                for e in d[mood][tense]:
                    p = PERS[lang].get(e["pr"])
                    if p is None: continue
                    for c in e["c"]: ref[p].update(quelle_formen(strip_pron(lang, c, e["pr"])))
                for i in range(6):
                    total += 1; mine = alts(rows[i])
                    # die Quelle kennt oft mehr Alternativen (z. B. „-ara/-ase“); unsere Form muss in ihr stehen, bei Aufzählungen vollständig
                    if not mine <= ref[i] and akzeptiert(lang, inf, z, i):
                        print(f"akzeptiert {lang} {inf} {z} Person {i+1}: {sorted(mine)} – {akzeptiert(lang, inf, z, i)}")
                    elif not mine <= ref[i]:
                        bad += 1; print(f"ABWEICHUNG {lang} {inf} {z} Person {i+1}: Datei {sorted(mine)} – Quelle {sorted(ref[i])}")
                    elif mine != ref[i] and "--hinweise" in sys.argv:
                        print(f"hinweis    {lang} {inf} {z} Person {i+1}: Datei {sorted(mine)} – Quelle kennt zusätzlich {sorted(ref[i]-mine)}")
    print(f"{total} Formen geprüft, {bad} Abweichungen")
    sys.exit(1 if bad else 0)
main()
