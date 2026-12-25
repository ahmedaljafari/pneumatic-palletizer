"""Builds plc/Palletizer_FluidSIM.circ, the pneumatic and electrical circuit linked to CODESYS over OPC.

    python tools/fluidsim_build.py [output file]

The symbols are copied from the sample circuits of an installed FluidSIM 6 Pneumatics.
"""
import copy, glob, gzip, math, sys
from pathlib import Path
import xml.etree.ElementTree as ET

SAMPLES = r"C:\Program Files (x86)\Didactic\FluidSIM6\circ"
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent.parent / "plc" / "Palletizer_FluidSIM.circ"
OPC_SERVER, OPC_PATH = "CoDeSys.OPC.DA", "PLC_GW3.Application.GVL_FluidSIM."


class Sample:
    """A FluidSIM sample circuit from which components are copied."""
    def __init__(self, name):
        file = glob.glob(f"{SAMPLES}\\**\\{name}.circ", recursive=True)[0]
        self.root = ET.fromstring(gzip.open(file).read().decode("utf-8-sig"))
        self.section = {s.get("type"): s for s in self.root}
        self.objects = self.section["circuit-objects"]
        self.symbols = {s.get("ident"): s for s in self.section["symbol-graphics"]}
        self.group = {c: g for g in self.objects.iter("group") for c in g}

    def find(self, ref, k=0, test=lambda c: True):
        return [c for c in self.objects.iter("component") if c.get("object-ref") == ref and test(c)][k]


def port(c, symbol, name):
    """Absolute position of a connector."""
    layer, _, num = next(k.get("con-ref") for k in c.findall("connector") if k.get("ident") == name).rpartition(".")
    f = lambda e, a, d=0: float(e.get(a, d))
    for l in symbol.findall("symbol-layer"):
        for k in l.findall("connector") if l.get("ident") == layer else []:
            if k.get("ident") == num:
                x = (f(k, "cx") * f(l, "scale-x", 1) + f(l, "ref-x")) * f(c, "scale-x", 1)
                y = (f(k, "cy") * f(l, "scale-y", 1) + f(l, "ref-y")) * f(c, "scale-y", 1)
                a = -math.radians(f(c, "rotation"))
                return (f(c, "x1") + f(c, "width") / 2 + x * math.cos(a) - y * math.sin(a),
                        f(c, "y1") + f(c, "height") / 2 + x * math.sin(a) + y * math.cos(a))
    raise KeyError((c.get("object-ref"), name))


TP, AB, DDE = Sample("TP201_02"), Sample("Ablaufsteuerung_enerigieeffizienz-GRAFCET"), Sample("easyport")
VAC, RELAY, LAMP = Sample("TP230_05"), Sample("2-5a"), Sample("Grafcet05")
DETENT, BREAK, MOTOR = Sample("AAT_04a"), Sample("TP1211_02_d"), Sample("AECT_26")

root = copy.deepcopy(AB.root)
section = {s.get("type"): s for s in root}
O, SY = section["circuit-objects"], section["symbol-graphics"]
for s in (O, SY):
    for c in list(s):
        s.remove(c)
if "preview-images" in section:
    root.remove(section["preview-images"])
root.set("file-id", "7C40B1D9A2E54F6B93D8E017")
page = section["properties"].find("drawing-size")
page.set("width", "594"); page.set("height", "297"); page.set("landscape", "false")
division = section["properties"].find("page-division")
if division is not None:
    section["properties"].remove(division)

counter = 1000
comps, symbol_of, wires, used = {}, {}, [], {}


def new_id():
    global counter
    counter += 1
    return counter


def name_it(e, value):
    ET.SubElement(ET.SubElement(e, "dki-data"), "designation", value=value)


def text(x, y, txt, h=10, link=None, bold=False):
    n = new_id()
    w = max(12, len(txt) * h * .62)
    sy = ET.SubElement(SY, "symbol", ident=f"sym{n}", width=str(w), height=str(h * 1.725))
    t = ET.SubElement(ET.SubElement(sy, "symbol-layer"), "text", x1="0", y1="0", height=str(h), font="Arial", valign="top")
    t.text = txt + (".~ObjectID" if link else "")
    if bold:
        t.set("style", "bold")
    b = ET.SubElement(O, "text-box", {"ident": f"O{n}", "x1": str(x), "y1": str(y), "width": str(w), "height": str(h * 1.725), "symbol-ref": f"sym{n}", "value": txt, "layer-ref": "1"})
    if link:
        b.set("is-link", "true"); b.set("link-refs", link[1:])
        comps[link].find("dki-data/designation").set("display-ref", f"O{n}")
    name_it(b, f"?{n}")


def adopt(src, c, dx, dy, name, consts=None):
    """Gives a copied component a new identity and position."""
    n = new_id(); i = f"O{n}"
    sy = copy.deepcopy(src.symbols[c.get("symbol-ref")]); sy.set("ident", f"sym{n}"); SY.append(sy)
    c.set("ident", i); c.set("symbol-ref", f"sym{n}")
    c.set("x1", str(float(c.get("x1")) + dx)); c.set("y1", str(float(c.get("y1")) + dy))
    comps[i], symbol_of[i] = c, sy
    d = c.find("dki-data/designation"); old = d.get("value")
    for a in ("old", "display-ref", "component-id", "circuit-id"):
        d.attrib.pop(a, None)
    d.set("value", name or f"?{n}")
    for k in sy.iter("connector"):
        k.attrib.pop("display-ref", None); k.attrib.pop("old", None)
        if name and k.get("designation") == old:
            k.set("designation", name)
    for a in c.iter("attribute"):
        a.attrib.pop("display-ref", None)
    for k, v in (consts or {}).items():
        e = next((x for x in c if x.tag in ("const", "parameter") and x.get("ident") == k), None)
        if e is None:
            e = ET.Element("const", ident=k); c.insert(0, e)
        e.set("value", str(v))
    return i


def put(src, ref, name=None, at=(0, 0), anchor=None, consts=None, k=0, label=None, test=lambda c: True):
    """Copies a component; `at` is the position of the connector `anchor`, or of the centre."""
    original = src.find(ref, k, test)
    c = copy.deepcopy(original)
    if anchor:
        p = port(c, src.symbols[c.get("symbol-ref")], anchor)
    else:
        p = float(c.get("x1")) + float(c.get("width")) / 2, float(c.get("y1")) + float(c.get("height")) / 2
    O.append(c)
    i = adopt(src, c, at[0] - p[0], at[1] - p[1], name, consts)
    if label:
        text(at[0] + label[0], at[1] + label[1], name, link=i)
    return i


def put_valve(src, ref, name, at, anchor, k=0, test=lambda c: True):
    """Copies a valve together with its silencers."""
    original = src.find(ref, k, test)
    p = port(original, src.symbols[original.get("symbol-ref")], anchor)
    dx, dy = at[0] - p[0], at[1] - p[1]
    g = copy.deepcopy(src.group[original]); O.append(g)
    n = new_id(); g.set("ident", f"O{n}"); g.find("dki-data/designation").set("value", f"?{n}")
    g.set("x1", str(float(g.get("x1")) + dx)); g.set("y1", str(float(g.get("y1")) + dy))
    valve = None
    for q in g.findall("component"):
        is_valve = q.get("object-ref") == ref
        i = adopt(src, q, dx, dy, name if is_valve else None)
        valve = i if is_valve else valve
    text(float(comps[valve].get("x1")) - 4, float(comps[valve].get("y1")) - 20, name, link=valve)
    return valve


def pos(i, p):
    return port(comps[i], symbol_of[i], p)


def wire(kind, a, pa, b, pb, via=()):
    A, B = pos(a, pa), pos(b, pb)
    pts = [A, *via, B]
    for u, v in zip(pts, pts[1:]):
        if abs(u[0] - v[0]) > .6 and abs(u[1] - v[1]) > .6:
            print("not orthogonal:", comps[a].get("object-ref"), pa, comps[b].get("object-ref"), pb, u, v)
    n = new_id()
    l = ET.Element("line", {"ident": f"O{n}", "object-ref": {"air": "Pneu.Supply.LongLine", "el": "ET.Basic.Wire"}[kind]})
    name_it(l, f"?{n}")
    rel = " ".join(f"{x - A[0]:.4f},{y - A[1]:.4f}" for x, y in pts)
    c = ET.Element("connect", {"con1": f"{a}.{pa}", "con2": f"{b}.{pb}", "ident": f"{a}.{pa}_{b}.{pb}", "line-ref": f"O{n}", "points": rel, "tube-list": "false"})
    wires.append((l, c))


def node(kind, x, y):
    i = put(AB, {"el": "ET.Interface.MultiPin", "air": "Pneu.Interface.MultiPin"}[kind], at=(x, y)); used[i] = 0
    return i


def pin(i):
    used[i] += 1
    assert used[i] < 5
    return f"connectors.{used[i]}"


def rail(kind, nodes):
    nodes = sorted(nodes, key=lambda n: float(comps[n].get("x1")))
    for a, b in zip(nodes, nodes[1:]):
        wire(kind, a, pin(a), b, pin(b))


# ------------------------------------------------------------------ 1. pneumatics
text(60, 30, "1. Pneumatic circuit", 16, bold=True)
RAIL, STEP, X0 = 460, 258, 130
air, valves = [], {}

#       cylinder, name, coils, stroke, marks {label: (from, to)}, throttles %
CYL = [("1A", "Gantry, belt - pallet", ("1M1", "1M2"), 1900, {"1S1": (0, 5), "1S2": (1895, 1900)}, 80),
       ("2A", "Lift, 0 = up", ("2M1", "2M2"), 850, {"2S1": (0, 5), "2S2": (350, 850), "2S3": (550, 850), "2S4": (650, 850), "2S5": (750, 850)}, 45),
       None,
       ("4A", "Clamp", ("4M1",), 50, {}, 50),
       ("5A", "Stopper row 1", ("5M1",), 100, {}, 50), ("6A", "Stopper row 2", ("6M1",), 100, {}, 50),
       ("7A", "Stopper row 3", ("7M1",), 100, {}, 50), ("8A", "Stopper row 4", ("8M1",), 100, {}, 50)]


def centre(c):
    return float(c.get("x1")) + float(c.get("width")) / 2, float(c.get("y1")) + float(c.get("height")) / 2


five_two = TP.find("Pneu.DirectionalValve.FivePins")
C1_52 = port(five_two, TP.symbols[five_two.get("symbol-ref")], "C1")
for col, spec in enumerate(CYL):
    dx, dy = X0 + col * STEP - 42, 85
    if spec is None:  # vacuum
        x = X0 + col * STEP + 40
        v = put_valve(VAC, "Pneu.DirectionalValve.ThreePins", "3V1", (x, C1_52[1] + dy), "C1")
        gen = put(VAC, "Pneu.Vacuum.VacuumGenerator_05H", "3Z1", (x, 190), "C1", label=(-34, 24))
        sw = put(VAC, "Pneu.Vacuum.VacuumSwitch", "3S1", (x + 100, 270), "A", label=(-2, -32))
        n = node("air", pos(gen, "C2")[0], 270)
        cup = put(VAC, "Pneu.Vacuum.VacuumSuctionCup", "3A", (pos(gen, "C2")[0], 300), "A", consts={"d": 50, "qLeak": 1}, label=(16, 8))
        up = pos(v, "C1")
        wire("air", v, "C1", gen, "C1")
        wire("air", gen, "C2", n, pin(n)); wire("air", n, pin(n), sw, "A"); wire("air", n, pin(n), cup, "A")
        text(x - 30, 130, "Suction cups (1 of 5)")
        text(x + 60, 296, "vacuum confirmed")
        supply = "C2"; valves["3M1"] = (v, "Y1")
    else:
        cyl, title, coils, stroke, marks, level = spec
        flow = 150 if stroke > 100 else 45  # l/min, fully open
        def tc(ref, name, k=0, consts=None):
            p = centre(TP.find(ref, k)); return put(TP, ref, name, (p[0] + dx, p[1] + dy), k=k, consts=consts)
        c = tc("Pneu.Actuator.CYL_CONF", cyl, consts={"xMax": stroke, "d_piston": 32, "d_rod": 12, "A_piston": 8.0425, "A_ring": 6.9115} if stroke > 100 else {"xMax": stroke})
        r1 = tc("Pneu.FlowValve.ThrottleCheckValve", cyl[0] + "V2", 0, {"level": level, "qNN_n": flow, "qNN_cv": flow * 1.5})
        r2 = tc("Pneu.FlowValve.ThrottleCheckValve", cyl[0] + "V3", 1, {"level": level, "qNN_n": flow, "qNN_cv": flow * 1.5})
        cx, cy = float(comps[c].get("x1")), float(comps[c].get("y1"))
        if marks:
            consts = {}
            for m, (label, (a, b)) in enumerate(marks.items(), 1):
                consts |= {f"x{m}1": a, f"x{m}2": b, f"label{m}": label}
            rule = put(AB, "Mech.FS3.DistanceRule", at=(cx + 27, cy - 5), k=1, consts=consts)
            for t, label in zip([t for t in symbol_of[rule].iter("text") if t.text], marks):
                t.text = label
        text(cx - 38, cy + 14, cyl, link=c)
        text(cx - 52, cy + 118, cyl[0] + "V2", link=r1); text(cx + 128, cy + 118, cyl[0] + "V3", link=r2)
        text(cx - 38, cy - 58, title)
        at = (C1_52[0] + dx, C1_52[1] + dy)
        if len(coils) == 2:  # 5/3 valve, closed centre
            v = put_valve(AB, "Pneu.DirectionalValve.FivePins", cyl[0] + "V1", at, "C1", test=lambda q: q.get("ident") == "O1437851")
        else:
            v = put_valve(TP, "Pneu.DirectionalValve.FivePins", cyl[0] + "V1", at, "C1")
        for coil, y in zip(coils, ("Y1", "Y2")):
            valves[coil] = (v, y)
        wire("air", c, "A", r1, "B"); wire("air", r1, "A", v, "C1")
        b, rb = pos(c, "B"), pos(r2, "B")
        wire("air", c, "B", r2, "B", [(b[0], b[1] + 21), (rb[0], b[1] + 21)])
        v2, ra = pos(v, "C2"), pos(r2, "A")
        wire("air", r2, "A", v, "C2", [(ra[0], v2[1] - 27), (v2[0], v2[1] - 27)])
        supply = "C4"
    p = pos(v, supply)
    n = node("air", p[0], RAIL); wire("air", v, supply, n, pin(n)); air.append(n)
rail("air", air)
unit = put(AB, "Pneu.Supply.AirServiceUnit01", "0Z1", (X0 + 6, RAIL), "C2", label=(-50, -34))
first = air[0]
wire("air", unit, "C2", first, pin(first))
u = pos(unit, "C1")
source = put(AB, "Pneu.Supply.AirSupply", "0P1", (u[0] - 14, u[1] + 20), "A", label=(12, 6))
wire("air", source, "A", unit, "C1", [(u[0] - 14, u[1])])

# ------------------------------------------------------------------ 2. inputs
def opc(ref, name, at, item):
    i = put(DDE, ref, name, at); c = comps[i]; c.attrib.pop("rotation", None)
    k = {x.get("ident"): x for x in c if x.tag == "const"}
    for key, value in (("OPC_SERVER", OPC_SERVER), ("OPC_ITEM", OPC_PATH + item), ("OPCMode", "True"), ("BEHAVIOR", "0")):
        k[key].set("value", value)
    return i


Y = 560
text(60, Y, "2. Buttons and sensors to CODESYS", 16, bold=True)
P24 = Y + 64
a1 = opc("ET.IO.DDEOut", "A1", (330, Y + 330), "bFromFluid1")
a2 = opc("ET.IO.DDEOut", "A2", (720, Y + 330), "bFromFluid2")
text(150, Y + 322, "A1 > bFromFluid1", 11); text(825, Y + 322, "A2 > bFromFluid2", 11)
IN = [("START", "push"), ("STOP", "push"), ("RESET", "push"), ("E-STOP", "break"), ("1S1", "mark"), ("1S2", "mark"), ("2S1", "mark"), ("3S1", "mark"),
      ("2S2", "mark"), ("2S3", "mark"), ("2S4", "mark"), ("2S5", "mark"), ("linked", None)]
BIT = [(a1, k) for k in range(8)] + [(a2, 0), (a2, 1), (a2, 2), (a2, 3), (a2, 7)]
xs = [100 + k * 66 for k in range(len(IN))]
src = put(AB, "ET.Source.Pot24V", at=(50, P24), anchor="A")
nodes = []
goal = [pos(m, f"C{b + 1}") for m, b in BIT]
def levels(xs, goal, base, step):
    """One horizontal lane per wire, so that no two wires overlap."""
    left = [k for k in range(len(xs)) if xs[k] <= goal[k][0]]
    right = [k for k in range(len(xs)) if xs[k] > goal[k][0]]
    return {k: base + r * step for group in (left, right[::-1]) for r, k in enumerate(group)}
lane1 = levels(xs[:8], goal[:8], goal[0][1] - 24, -8)
lane2 = levels(xs[8:], goal[8:], goal[0][1] - 24, -8)
for k, ((name, kind), x) in enumerate(zip(IN, xs)):
    n = node("el", x, P24); nodes.append(n)
    lane = lane1[k] if k < 8 else lane2[k - 8]
    top = P24 + 48
    if kind is None:
        text(x - 44, top + 40, name); wire("el", n, pin(n), *(BIT[k][0], f"C{BIT[k][1] + 1}"), [(x, lane), (goal[k][0], lane)])
        continue
    if kind == "push": i = put(TP, "ET.Switch.MakeSwitchManualNoDetent", name, (x, top), "A")
    elif kind == "break": i = put(BREAK, "ET.Switch.BreakSwitchManualDetent", name, (x, top), "A", test=lambda c: not float(c.get("rotation", 0)))
    else: i = put(AB, "ET.Switch.MakeSwitch", name, (x, top), "A")
    text(x - 8 - len(name) * 5, top - 28, name, link=i)
    wire("el", i, "A", n, pin(n))
    b = pos(i, "B")
    wire("el", i, "B", BIT[k][0], f"C{BIT[k][1] + 1}", [(b[0], lane), (goal[k][0], lane)])
s = node("el", 76, P24); wire("el", src, "A", s, pin(s)); nodes.append(s)
rail("el", nodes)

# ------------------------------------------------------------------ 3. outputs
XO = 1060
text(XO, Y, "3. Outputs from CODESYS", 16, bold=True)
OUT_ = [("1M1", "to pallet"), ("1M2", "to belt"), ("2M1", "down"), ("2M2", "up"), ("3M1", "vacuum"), ("4M1", "clamp"), ("K1", "belt"), ("K2", "pallet fwd"),
        ("K3", "pallet rev"), ("5M1", "row 1"), ("6M1", "row 2"), ("7M1", "row 3"), ("8M1", "row 4"), ("H1", "run"), ("H2", "alarm"), ("H3", "done")]
a3 = opc("ET.IO.DDEIn", "A3", (XO + 270, Y + 90), "bToFluid1")
a4 = opc("ET.IO.DDEIn", "A4", (XO + 800, Y + 90), "bToFluid2")
text(XO + 90, Y + 58, "A3 < bToFluid1", 11); text(XO + 890, Y + 58, "A4 < bToFluid2", 11)
xs = [XO + 40 + k * 67 for k in range(16)]
goal = [pos(a3 if k < 8 else a4, f"C{k % 8 + 1}") for k in range(16)]
LOAD, P0 = Y + 290, Y + 400
lane = levels(xs[:8], goal[:8], goal[0][1] + 20, 9)
lane |= {k + 8: v for k, v in levels(xs[8:], goal[8:], goal[0][1] + 20, 9).items()}
zero = []
for k, ((name, what), x) in enumerate(zip(OUT_, xs)):
    pa, pb = "A", "B"
    if name[0] == "H":
        i = put(LAMP, "ET.Sensor.IndicatorLight", name, (x, LOAD), "p", consts={"sig_color": {"H1": "65280", "H2": "255", "H3": "65535"}[name]}); pa, pb = "p", "n"
    elif name[0] == "K":
        i = put(RELAY, "ET.Relay.Relay", name, (x, LOAD), "A")
    else:
        i = put(AB, "ET.Relay.ValveSolenoid", name, (x, LOAD), "A")
        valve, y = valves[name]
        link = {c.get("ident"): c for c in comps[valve].findall("connector")}
        if link[y].find("link-props/target") is None:  # second coil: same link as the first
            for old in link[y].findall("link-props"):
                link[y].remove(old)
            link[y].append(copy.deepcopy(link["Y1"].find("link-props")))
        t = link[y].find("link-props/target")
        t.set("value", name); t.set("comp-ref", i); t.set("int-target", i[1:])
        layer = link[y].get("con-ref").rpartition(".")[0]
        for l in symbol_of[valve].findall("symbol-layer"):
            if l.get("ident") == layer:
                for q in l.findall("connector"):
                    q.set("designation", name)
    text(x + 5, LOAD - 22, name, link=i); text(x - 18, P0 + 8, what, 9)
    wire("el", a3 if k < 8 else a4, f"C{k % 8 + 1}", i, pa, [(goal[k][0], lane[k]), (x, lane[k])])
    n = node("el", pos(i, pb)[0], P0); zero.append(n); wire("el", i, pb, n, pin(n))
gnd = put(AB, "ET.Source.Pot0V", at=(XO - 6, P0), anchor="A")
s = node("el", XO + 12, P0); wire("el", gnd, "A", s, pin(s)); zero.append(s)
rail("el", zero)

text(60, Y + 470, "4. Link to CODESYS (OPC)", 16, bold=True)
for q, t in enumerate(("The PLC program runs in CODESYS. This circuit replaces the two axes, the vacuum and the operator buttons of the machine model.",
                       "Belt, boxes and pallet are simulated in CODESYS (PRG_Plant). 2S2..2S5 mark the lift strokes at which the cups meet a load.",
                       "E-STOP is a normally closed contact: click it once to press, click again to release. Click the suction cup 3A once to rest it on the boxes.")):
    text(60, Y + 506 + q * 24, t, 12)

for part in (0, 1):
    for w in wires:
        O.append(w[part])
ids = [x.get("ident") for x in O.iter() if x.tag in ("component", "text-box", "group", "line") and x.get("ident")]
assert len(ids) == len(set(ids))
for e in root.iter():  # the sample's author and dates do not belong here
    for a in ("author", "last-author", "user", "company"):
        if a in e.attrib:
            e.set(a, "")
ET.indent(root)
data = b"\xef\xbb\xbf" + ET.tostring(root, encoding="utf-8", xml_declaration=True)
with open(OUT, "wb") as raw, gzip.GzipFile(OUT.name, "wb", fileobj=raw, mtime=0) as f:
    f.write(data)
print(f"{OUT.name}: {len(comps)} components, {len(wires)} connections")
