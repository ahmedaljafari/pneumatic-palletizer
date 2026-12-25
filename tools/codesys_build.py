# Runs inside CODESYS (IronPython), started by codesys.ps1.
#   build     creates plc/Palletizer.project and plc/Palletizer.xml from plc/src
#   scenario  runs PRG_Scenario in the CODESYS simulation and records the log
#   link      runs the FluidSIM link against an emulated circuit in the CODESYS simulation
from __future__ import print_function
from System import Guid
import codecs, hashlib, json, os, time, traceback

ROOT = os.environ["PALLETIZER_ROOT"]
MODE = os.environ["PALLETIZER_MODE"]
WORK = os.environ["PALLETIZER_WORK"]
SRC = os.path.join(ROOT, "plc", "src")
LINK = os.path.join(ROOT, "plc", "fluidsim")
SCENARIO = os.path.join(ROOT, "tests", "scenario", "PRG_Scenario.st")
report = codecs.open(os.path.join(WORK, "report.txt"), "w", "utf-8")


def log(text):
    report.write(u"%s\n" % text)
    report.flush()


def read(path):
    f = codecs.open(path, encoding="utf-8")
    text = f.read().replace("\r", "")
    f.close()
    return text


def add_unit(app, name, text):
    """Splits a source file into declaration and body and adds it to the application."""
    if "VAR_GLOBAL" in text:
        app.create_gvl(name).textual_declaration.replace(text)
        return
    kind = "FUNCTION_BLOCK" if "\nFUNCTION_BLOCK " in text else "PROGRAM"
    end = text.rindex("END_VAR") + len("END_VAR")
    body = text[end:text.rindex("END_" + kind)].strip("\n") + "\n"
    pou = app.create_pou(name, PouType.FunctionBlock if kind == "FUNCTION_BLOCK" else PouType.Program)
    pou.textual_declaration.replace(text[:end] + "\n")
    pou.textual_implementation.replace(body)


def build(path, scenario=None):
    if projects.primary:
        projects.primary.close()
    project = projects.create(path, True)
    project.add("Device", 4096, "0000 0001", "3.5.11.40")
    app = project.find("Application", True)[0]
    project.active_application = app
    app.find("Library Manager", True)[0].add_placeholder("Standard", "Standard, * (System)")
    for f in sorted(os.listdir(SRC)):
        if f.endswith(".st"):
            add_unit(app, f[:-3], read(os.path.join(SRC, f)))
    for f in sorted(os.listdir(LINK)):
        if f.endswith(".st") and scenario != "PRG_Scenario":
            add_unit(app, f[:-3], read(os.path.join(LINK, f)))
    if scenario:
        add_unit(app, scenario, read(os.path.join(ROOT, "tests", "scenario", scenario + ".st")))
    task = app.create_task_configuration().create_task("MainTask")
    task.kind_of_task = KindOfTask.Cyclic
    task.interval, task.interval_unit, task.priority = "20", "ms", "1"
    if scenario == "PRG_LinkTest":
        task.pous.add(scenario)
    if scenario != "PRG_Scenario":
        task.pous.add("PRG_FluidSIM")
        app.create_symbol_config(True, True, Guid("{0141eb75-141b-4ea1-9a8c-75f952b22a6c}"))
    task.pous.add("PLC_PRG")
    if scenario == "PRG_Scenario":
        task.pous.add(scenario)
    app.rebuild()
    for category in system.get_message_categories(True):
        for m in system.get_message_objects(category):
            log(u"MSG %s: %s" % (m.severity, m.text))
    project.save()
    return project, app


def source_hash():
    files = dict((f, os.path.join(SRC, f)) for f in os.listdir(SRC) if f.endswith(".st"))
    files["PRG_Scenario.st"] = SCENARIO
    h = hashlib.sha256()
    for f in sorted(files):
        h.update((f + "\n" + read(files[f])).encode("utf-8"))
    return h.hexdigest()


def number(text):
    return int(text.split("#")[-1])


try:
    if MODE == "build":
        project, app = build(os.path.join(ROOT, "plc", "Palletizer.project"))
        project.export_xml(app.get_children(True), os.path.join(ROOT, "plc", "Palletizer.xml"), False, False, True)
        project.close()
    else:
        POU = "PRG_Scenario" if MODE == "scenario" else "PRG_LinkTest"
        project, app = build(os.path.join(WORK, "Scenario.project"), POU)
        project.find("Device", False)[0].set_simulation_mode(True)
        plc = online.create_online_application(app)
        plc.login(OnlineChangeOption.Never, True)
        plc.start()
        t0 = time.time()
        while time.time() - t0 < 300 and plc.read_value(POU + ".xFinished") != "TRUE":
            time.sleep(1)
        finished = plc.read_value(POU + ".xFinished") == "TRUE"
        if MODE == "link":
            for v in ("iPhase", "iAlarmMax", "iMaxLayer", "xOk"):
                log("%s=%s" % (v, plc.read_value(POU + "." + v)))
            plc.logout()
            raise SystemExit
        n = number(plc.read_value("PRG_Scenario.iCount"))
        data = {"sourceHash": source_hash(), "finished": finished}
        for key, var in (("station", "aiStation"), ("value", "aiValue"), ("scan", "aiScan")):
            data[key] = [number(plc.read_value("PRG_Scenario.%s[%d]" % (var, i))) for i in range(1, n + 1)]
        plc.logout()
        if finished:
            f = open(os.path.join(ROOT, "tests", "scenario", "codesys-log.json"), "w")
            f.write(json.dumps(data, sort_keys=True) + "\n")
            f.close()
        log("finished=%s entries=%d seconds=%d" % (finished, n, time.time() - t0))
        project.close()
    log("DONE")
except SystemExit:
    project.close()
    log("DONE")
except Exception:
    log(traceback.format_exc())
report.close()
system.exit()
