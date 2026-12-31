#!/usr/bin/env python3
# F161b: erzeugt die Konjugationstabellen js/data/konj-es.js, konj-fr.js, konj-it.js aus den Verben in js/shared/verben-sprachen.js.
# Die Regeln und Ausnahmen stehen hier (von Claude geschrieben, keine fremden Daten). Geprüft wird getrennt mit pruefen.py gegen eine unabhängige Quelle.
# Aufruf: python3 tools/konjugation/erzeugen.py   (aus dem Repo-Ordner; braucht node nur zum Lesen der Verbliste)
import json, subprocess, os, sys
ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", ".."))

def verbliste():
    js = ("const vm=require('vm'),fs=require('fs');const c={};vm.createContext(c);"
          "vm.runInContext(fs.readFileSync('js/shared/verben-sprachen.js','utf8')+';this.L={es:IRREGULAR_VERBS_ES,fr:IRREGULAR_VERBS_FR,it:IRREGULAR_VERBS_IT}',c);"
          "console.log(JSON.stringify(c.L))")
    return json.loads(subprocess.check_output(["node", "-e", js], cwd=ROOT))

def L(s): return s.split()      # Liste aus einem Leerzeichen-String

# ---------------------------------------------------------------- Spanisch
ES_PRES_END = {"ar": L("o as a amos áis an"), "er": L("o es e emos éis en"), "ir": L("o es e imos ís en")}
ES_IMPF_END = {"ar": L("aba abas aba ábamos abais aban"), "er": L("ía ías ía íamos íais ían"), "ir": L("ía ías ía íamos íais ían")}
ES_INDEF_END = {"ar": L("é aste ó amos asteis aron"), "er": L("í iste ió imos isteis ieron"), "ir": L("í iste ió imos isteis ieron")}
ES_FUT_END = L("é ás á emos éis án")
ES_HABER = L("he has ha hemos habéis han")
ES_PRES_X = {   # vollständige Präsensformen
  "ser": "soy eres es somos sois son", "estar": "estoy estás está estamos estáis están", "ir": "voy vas va vamos vais van",
  "tener": "tengo tienes tiene tenemos tenéis tienen", "hacer": "hago haces hace hacemos hacéis hacen", "decir": "digo dices dice decimos decís dicen",
  "saber": "sé sabes sabe sabemos sabéis saben", "venir": "vengo vienes viene venimos venís vienen", "poner": "pongo pones pone ponemos ponéis ponen",
  "ver": "veo ves ve vemos veis ven", "dar": "doy das da damos dais dan", "salir": "salgo sales sale salimos salís salen",
  "traer": "traigo traes trae traemos traéis traen", "oír": "oigo oyes oye oímos oís oyen", "reír": "río ríes ríe reímos reís ríen"}
# Stammwechsel (Personen 1, 2, 3, 6) und eigene Ich-Form
ES_BOOT = {"poder": ("o", "ue"), "querer": ("e", "ie"), "dormir": ("o", "ue"), "pedir": ("e", "i"), "volver": ("o", "ue"), "morir": ("o", "ue"),
  "empezar": ("e", "ie"), "pensar": ("e", "ie"), "encontrar": ("o", "ue"), "contar": ("o", "ue"), "jugar": ("u", "ue"), "seguir": ("e", "i"),
  "sentir": ("e", "ie"), "preferir": ("e", "ie"), "entender": ("e", "ie"), "perder": ("e", "ie"), "recordar": ("o", "ue"), "cerrar": ("e", "ie"),
  "almorzar": ("o", "ue"), "elegir": ("e", "i"), "conseguir": ("e", "i"), "repetir": ("e", "i"), "servir": ("e", "i"), "vestir": ("e", "i"),
  "mover": ("o", "ue"), "devolver": ("o", "ue")}
ES_YO = {"conocer": "conozco", "parecer": "parezco", "conducir": "conduzco", "caer": "caigo", "ofrecer": "ofrezco", "seguir": "sigo",
  "elegir": "elijo", "conseguir": "consigo"}
ES_INDEF_X = {
  "ser": "fui fuiste fue fuimos fuisteis fueron", "ir": "fui fuiste fue fuimos fuisteis fueron", "estar": "estuve estuviste estuvo estuvimos estuvisteis estuvieron",
  "tener": "tuve tuviste tuvo tuvimos tuvisteis tuvieron", "hacer": "hice hiciste hizo hicimos hicisteis hicieron", "decir": "dije dijiste dijo dijimos dijisteis dijeron",
  "poder": "pude pudiste pudo pudimos pudisteis pudieron", "querer": "quise quisiste quiso quisimos quisisteis quisieron",
  "saber": "supe supiste supo supimos supisteis supieron", "venir": "vine viniste vino vinimos vinisteis vinieron", "poner": "puse pusiste puso pusimos pusisteis pusieron",
  "ver": "vi viste vio vimos visteis vieron", "dar": "di diste dio dimos disteis dieron", "traer": "traje trajiste trajo trajimos trajisteis trajeron",
  "oír": "oí oíste oyó oímos oísteis oyeron", "caer": "caí caíste cayó caímos caísteis cayeron", "conducir": "conduje condujiste condujo condujimos condujisteis condujeron",
  "reír": "reí reíste rió/rio reímos reísteis rieron"}
ES_INDEF_3 = {"dormir": ("o", "u"), "morir": ("o", "u"), "sentir": ("e", "i"), "preferir": ("e", "i"), "pedir": ("e", "i"), "servir": ("e", "i"),
  "vestir": ("e", "i"), "repetir": ("e", "i"), "seguir": ("e", "i"), "elegir": ("e", "i"), "conseguir": ("e", "i")}
ES_INDEF_YO = {"empezar": "empecé", "jugar": "jugué", "almorzar": "almorcé"}
ES_FUT_STEM = {"tener": "tendr", "venir": "vendr", "poner": "pondr", "salir": "saldr", "hacer": "har", "decir": "dir", "poder": "podr", "querer": "querr", "saber": "sabr"}
ES_IMPF_X = {"ser": "era eras era éramos erais eran", "ir": "iba ibas iba íbamos ibais iban", "ver": "veía veías veía veíamos veíais veían"}

def repl_last(stem, old, new):
    i = stem.rfind(old)
    return stem[:i] + new + stem[i + len(old):]

def es(inf, part):
    t = inf[-2:] if inf[-2:] in ("ar", "er") else "ir"
    if inf.endswith("ír"): t = "ir"
    stem = inf[:-2]
    # Präsens
    if inf in ES_PRES_X: pres = L(ES_PRES_X[inf])
    else:
        ends = ES_PRES_END[t]; pres = [stem + e for e in ends]
        if inf in ES_BOOT:
            o, n = ES_BOOT[inf]; bs = repl_last(stem, o, n)
            for k in (0, 1, 2, 5): pres[k] = bs + ends[k]
        if inf in ES_YO: pres[0] = ES_YO[inf]
    # Imperfekt
    impf = L(ES_IMPF_X[inf]) if inf in ES_IMPF_X else [stem + e for e in ES_IMPF_END[t]]
    # Indefinido
    if inf in ES_INDEF_X: indef = [x.replace("/", " / ") for x in L(ES_INDEF_X[inf])]
    else:
        ends = ES_INDEF_END[t]; indef = [stem + e for e in ends]
        if inf in ES_INDEF_3:
            o, n = ES_INDEF_3[inf]; bs = repl_last(stem, o, n)
            indef[2] = bs + ends[2]; indef[5] = bs + ends[5]
        if inf in ES_INDEF_YO: indef[0] = ES_INDEF_YO[inf]
    # Futur
    fs = ES_FUT_STEM.get(inf, inf.replace("í", "i"))
    fut = [fs + e for e in ES_FUT_END]
    perf = [h + " " + part for h in ES_HABER]
    return {"pres": pres, "perf": perf, "impf": impf, "fut": fut, "indef": indef}

# ---------------------------------------------------------------- Französisch
FR_PRES_X = {
  "être": "suis es est sommes êtes sont", "avoir": "ai as a avons avez ont", "aller": "vais vas va allons allez vont", "faire": "fais fais fait faisons faites font",
  "dire": "dis dis dit disons dites disent", "pouvoir": "peux peux peut pouvons pouvez peuvent", "vouloir": "veux veux veut voulons voulez veulent",
  "savoir": "sais sais sait savons savez savent", "venir": "viens viens vient venons venez viennent", "voir": "vois vois voit voyons voyez voient",
  "prendre": "prends prends prend prenons prenez prennent", "mettre": "mets mets met mettons mettez mettent", "devoir": "dois dois doit devons devez doivent",
  "recevoir": "reçois reçois reçoit recevons recevez reçoivent", "croire": "crois crois croit croyons croyez croient", "boire": "bois bois boit buvons buvez boivent",
  "lire": "lis lis lit lisons lisez lisent", "écrire": "écris écris écrit écrivons écrivez écrivent",
  "ouvrir": "ouvre ouvres ouvre ouvrons ouvrez ouvrent", "offrir": "offre offres offre offrons offrez offrent",
  "partir": "pars pars part partons partez partent", "sortir": "sors sors sort sortons sortez sortent", "dormir": "dors dors dort dormons dormez dorment",
  "sentir": "sens sens sent sentons sentez sentent", "courir": "cours cours court courons courez courent", "vivre": "vis vis vit vivons vivez vivent",
  "connaître": "connais connais connaît connaissons connaissez connaissent", "apprendre": "apprends apprends apprend apprenons apprenez apprennent",
  "comprendre": "comprends comprends comprend comprenons comprenez comprennent", "suivre": "suis suis suit suivons suivez suivent",
  "tenir": "tiens tiens tient tenons tenez tiennent", "devenir": "deviens deviens devient devenons devenez deviennent", "rire": "ris ris rit rions riez rient",
  "cuire": "cuis cuis cuit cuisons cuisez cuisent", "conduire": "conduis conduis conduit conduisons conduisez conduisent", "mourir": "meurs meurs meurt mourons mourez meurent",
  "construire": "construis construis construit construisons construisez construisent", "découvrir": "découvre découvres découvre découvrons découvrez découvrent",
  "couvrir": "couvre couvres couvre couvrons couvrez couvrent", "souffrir": "souffre souffres souffre souffrons souffrez souffrent",
  "servir": "sers sers sert servons servez servent", "sourire": "souris souris sourit sourions souriez sourient",
  "éteindre": "éteins éteins éteint éteignons éteignez éteignent", "peindre": "peins peins peint peignons peignez peignent",
  "permettre": "permets permets permet permettons permettez permettent", "promettre": "promets promets promet promettons promettez promettent",
  "paraître": "parais parais paraît paraissons paraissez paraissent", "revenir": "reviens reviens revient revenons revenez reviennent",
  "obtenir": "obtiens obtiens obtient obtenons obtenez obtiennent", "cueillir": "cueille cueilles cueille cueillons cueillez cueillent"}
FR_FUT_X = {"être": "ser", "avoir": "aur", "aller": "ir", "faire": "fer", "pouvoir": "pourr", "vouloir": "voudr", "savoir": "saur", "venir": "viendr", "voir": "verr",
  "devoir": "devr", "recevoir": "recevr", "courir": "courr", "mourir": "mourr", "cueillir": "cueiller", "tenir": "tiendr", "devenir": "deviendr",
  "revenir": "reviendr", "obtenir": "obtiendr"}
FR_ETRE = {"aller", "venir", "partir", "sortir", "devenir", "mourir", "revenir"}   # Perfekt mit être
FR_FUT_END = L("ai as a ons ez ont")
FR_IMPF_END = L("ais ais ait ions iez aient")

def fr(inf, part):
    pres = L(FR_PRES_X[inf])
    # Imperfekt aus der Wir-Form
    ist = {"être": "ét"}.get(inf) or pres[3][:-3]
    impf = [ist + e for e in FR_IMPF_END]
    fs = FR_FUT_X.get(inf) or (inf[:-1] if inf.endswith("re") else inf)
    fut = [fs + e for e in FR_FUT_END]
    if inf in FR_ETRE:
        aux = L("suis es est sommes êtes sont"); fem = part + "e"
        plm = part + "s"; plf = part + "es"
        perf = [f"{aux[0]} {part} / {aux[0]} {fem}", f"{aux[1]} {part} / {aux[1]} {fem}", f"{aux[2]} {part} / {aux[2]} {fem}",
                f"{aux[3]} {plm} / {aux[3]} {plf}", f"{aux[4]} {plm} / {aux[4]} {plf} / {aux[4]} {part} / {aux[4]} {fem}", f"{aux[5]} {plm} / {aux[5]} {plf}"]
    else:
        perf = [a + " " + part for a in L("ai as a avons avez ont")]
    return {"pres": pres, "perf": perf, "impf": impf, "fut": fut}

# ---------------------------------------------------------------- Italienisch
IT_PRES_END = {"are": L("o i a iamo ate ano"), "ere": L("o i e iamo ete ono"), "ire": L("o i e iamo ite ono")}
IT_PRES_X = {
  "essere": "sono sei è siamo siete sono", "avere": "ho hai ha abbiamo avete hanno", "andare": "vado vai va andiamo andate vanno",
  "fare": "faccio fai fa facciamo fate fanno", "dire": "dico dici dice diciamo dite dicono", "potere": "posso puoi può possiamo potete possono",
  "volere": "voglio vuoi vuole vogliamo volete vogliono", "dovere": "devo devi deve dobbiamo dovete devono", "sapere": "so sai sa sappiamo sapete sanno",
  "venire": "vengo vieni viene veniamo venite vengono", "dare": "do dai dà diamo date danno", "stare": "sto stai sta stiamo state stanno",
  "uscire": "esco esci esce usciamo uscite escono", "bere": "bevo bevi beve beviamo bevete bevono", "tenere": "tengo tieni tiene teniamo tenete tengono",
  "scegliere": "scelgo scegli sceglie scegliamo scegliete scelgono", "rimanere": "rimango rimani rimane rimaniamo rimanete rimangono",
  "salire": "salgo sali sale saliamo salite salgono", "morire": "muoio muori muore moriamo morite muoiono",
  "conoscere": "conosco conosci conosce conosciamo conoscete conoscono", "spegnere": "spengo spegni spegne spegniamo spegnete spengono",
  "togliere": "tolgo togli toglie togliamo togliete tolgono", "dipingere": "dipingo dipingi dipinge dipingiamo dipingete dipingono",
  "tradurre": "traduco traduci traduce traduciamo traducete traducono", "cuocere": "cuocio cuoci cuoce cuociamo cuocete cuociono"}
IT_IMPF_END = {"are": L("avo avi ava avamo avate avano"), "ere": L("evo evi eva evamo evate evano"), "ire": L("ivo ivi iva ivamo ivate ivano")}
IT_IMPF_X = {"essere": "ero eri era eravamo eravate erano"}
IT_IMPF_STEM = {"fare": "fac", "dire": "dic", "bere": "bev", "tradurre": "traduc"}   # Stamm vor -evo
IT_FUT_X = {"essere": "sar", "avere": "avr", "andare": "andr", "fare": "far", "potere": "potr", "volere": "vorr", "dovere": "dovr", "sapere": "sapr",
  "venire": "verr", "vedere": "vedr", "dare": "dar", "stare": "star", "bere": "berr", "tenere": "terr", "rimanere": "rimarr", "cadere": "cadr",
  "vivere": "vivr", "tradurre": "tradurr"}
IT_FUT_END = L("ò ai à emo ete anno")
IT_ESSERE = {"essere", "andare", "venire", "uscire", "rimanere", "salire", "scendere", "cadere", "morire", "stare"}

def it(inf, part):
    t = inf[-3:] if inf[-3:] in ("are", "ere", "ire") else "ere"   # tradurre, porre: wie -ere
    stem = inf[:-3] if inf[-3:] in ("are", "ere", "ire") else inf[:-3]
    if inf == "tradurre": stem = "tradu"
    pres = L(IT_PRES_X[inf]) if inf in IT_PRES_X else [stem + e for e in IT_PRES_END[t]]
    if inf in IT_IMPF_X: impf = L(IT_IMPF_X[inf])
    elif inf in ("dare", "stare"): impf = [stem + e for e in IT_IMPF_END["are"]]
    else:
        s = IT_IMPF_STEM.get(inf, stem); impf = [s + e for e in IT_IMPF_END["ere" if inf in IT_IMPF_STEM else t]]
    if inf in IT_FUT_X: fs = IT_FUT_X[inf]
    elif t == "are": fs = stem + "er"
    else: fs = inf[:-1]
    fut = [fs + e for e in IT_FUT_END]
    if inf in IT_ESSERE:
        base = part[:-1]; aux = L("sono sei è siamo siete sono")
        sg = [f"{a} {part} / {a} {base}a" for a in aux[:3]]
        pl = [f"{a} {base}i / {a} {base}e" for a in aux[3:]]
        perf = sg + pl
    else:
        perf = [a + " " + part for a in L("ho hai ha abbiamo avete hanno")]
    return {"pres": pres, "perf": perf, "impf": impf, "fut": fut}

GEN = {"es": es, "fr": fr, "it": it}

def main():
    liste = verbliste()
    for lang, rows in liste.items():
        data = {}
        for r in rows:
            inf, part = r[0], r[2]
            tab = GEN[lang](inf, part)
            assert all(len(v) == 6 for v in tab.values()), inf
            data[inf] = tab
        tenses = list(next(iter(data.values())).keys())
        out = ["// Vokabelheft – F161b: Konjugationstabellen (" + lang + "), erzeugt mit tools/konjugation/erzeugen.py, nicht von Hand ändern.",
               "// Je Verb und Zeit 6 Formen ohne Personalpronomen: ich, du, er/sie, wir, ihr, sie. Perfekt mit Hilfsverb, Alternativen mit \" / \".",
               "// Geprüft mit tools/konjugation/pruefen.py (Abgleich mit einer unabhängigen Quelle).",
               "window.CONJ_DATA = window.CONJ_DATA || {};", "window.CONJ_DATA." + lang + " = {"]
        for inf, tab in data.items():
            out.append("  " + json.dumps(inf, ensure_ascii=False) + ": " + json.dumps(tab, ensure_ascii=False, separators=(",", ":")) + ",")
        out.append("};")
        path = os.path.join(ROOT, "js", "data", "konj-" + lang + ".js")
        with open(path, "w", encoding="utf-8") as f: f.write("\n".join(out) + "\n")
        print(lang, len(data), "Verben →", path)
main()
