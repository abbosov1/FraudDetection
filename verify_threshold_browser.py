"""Native browser threshold provenance; real pinned model, fictional transactions only."""
import csv
from hashlib import sha1
import io
import json
from pathlib import Path
import subprocess
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "webapp"
BASE = "3760aeb87d80ee711698e0fdfec9a986a489fc66"
OLD_APP = "61953b0a0d2aa29ceebc9866d8628f39f7ee6ba7"
FIX = json.loads((ROOT/"threshold_fixture.json").read_text())
MODEL = json.loads((WEB/"model.json").read_bytes())
ORIGIN = "http://pinned.local/"
HISTORICAL = FIX["threshold"]
CUSTOM = FIX["custom"]
ROW = FIX["row"]
SCORE = FIX["score"]
COLS = MODEL["cols"]
ROWS = [dict(zip(COLS, MODEL["examples"][0]),Class=0),
        dict(ROW,Class=1),
        dict(zip(COLS, MODEL["examples"][1]),Class=1)]
assert MODEL["threshold"] == HISTORICAL
assert CUSTOM <= SCORE < HISTORICAL

def blob(data):return sha1(b"blob %d\0"%len(data)+data).hexdigest()

def run(browser, app, candidate):
    page=browser.new_page(accept_downloads=True)
    errors=[]
    page.on("pageerror",lambda exc:errors.append(str(exc)))
    def serve(r):
        url=urlsplit(r.request.url)
        if url.hostname!="pinned.local":return r.abort()
        path=url.path.lstrip("/") or "index.html"
        if path=="favicon.ico":return r.fulfill(status=204,body="")
        if path not in ("index.html","app.js","tools.js","triage.mjs","model.json","report.json",
                        "papaparse.min.js","common.css","finish.css","assist.js"):
            return r.abort()
        data=app if path=="app.js" else (WEB/path).read_bytes()
        mime={"html":"text/html","json":"application/json","js":"text/javascript","mjs":"text/javascript","css":"text/css"}[path.rsplit(".",1)[-1]]
        return r.fulfill(status=200,body=data,content_type=mime)
    page.route("**/*",serve)
    try:
        page.goto(ORIGIN, wait_until="networkidle")
        expect(page.locator("#summary .big")).to_be_visible()
        slider=page.locator("#limit")
        assert slider.input_value()=="0.199"
        if candidate:
            expect(page.locator("#cut")).to_have_text("Sinov (aniq) · "+str(HISTORICAL))
            expect(page.locator("#slider-cut")).to_have_text("0.199")
            expect(page.locator("#slider-state")).to_contain_text("hozir faol emas")
            expect(page.locator("#apply-limit")).to_be_enabled()
        else:
            assert page.locator("#cut").inner_text() in ("0,1994","0.1994")
            assert page.locator("#apply-limit").count()==0
        # Real pinned model, synthetic boundary row; actual native form entry.
        page.locator("#tx details summary").click()
        for key in COLS:page.locator(f'#tx [name="{key}"]').fill(str(ROW[key]))
        expect(page.locator("#summary")).to_contain_text("Ballni qayta hisoblang")
        page.locator("#tx button").click()
        score_text=page.locator("#summary .big").inner_text()
        assert score_text.replace(",",".")=="0.19922"
        factors=page.locator("#importance").inner_html()
        assert factors
        expect(page.locator("#summary")).to_contain_text("Chegaradan past")
        stream=io.StringIO(newline="")
        writer=csv.DictWriter(stream,fieldnames=COLS+["Class"])
        writer.writeheader();writer.writerows(ROWS)
        page.locator("#file").set_input_files({"name":"threshold-fixture.csv","mimeType":"text/csv","buffer":stream.getvalue().encode()})
        expect(page.locator("#notice")).to_have_text("CSV tekshirildi.")
        def exported(selector):
            with page.expect_download() as dl:page.locator(selector).click()
            return list(csv.DictReader(io.StringIO(Path(dl.value.path()).read_text(encoding="utf-8-sig"))))
        def state(cut,flag):
            risk=exported("#download");queue=exported("#queueSave")
            assert len(risk)==3 and {int(r["row"]) for r in risk}=={1,2,3}
            assert all(float(r["threshold"])==cut for r in risk+queue)
            expected={1:MODEL["expected"][0],2:SCORE,3:MODEL["expected"][1]}
            assert all(abs(float(r["score"])-expected[int(r["row"])])<1e-12 for r in risk+queue)
            assert [int(r["row"]) for r in queue]==([3,2] if flag else [3])
            assert {int(r["row"]):r["review"] for r in risk}=={1:"false",2:str(flag).lower(),3:"true"}
            expect(page.locator("#batch")).to_contain_text(f"3 qatordan {2 if flag else 1} tasi")
            expect(page.locator("#verified")).to_contain_text(f"Navbatda topildi {2 if flag else 1} / 2")
            assert page.locator("#summary .big").inner_text()==score_text
            assert page.locator("#importance").inner_html()==factors
            expect(page.locator("#summary")).to_contain_text("Tekshiruvga ajrating" if flag else "Chegaradan past")
            return {"cut":cut,"risk":risk,"queue":queue}
        exact=state(HISTORICAL,False)
        if candidate:
            # Apply native rounded starting value without needing to move away.
            page.locator("#apply-limit").click()
            expect(page.locator("#cut")).to_have_text("Maxsus · 0.199")
            expect(page.locator("#slider-state")).to_contain_text("faol")
            expect(page.locator("#apply-limit")).to_be_disabled()
        else:
            # Baseline physically displays .199 but uses historical until a
            # native movement; moving away and back exposes the discrepancy.
            slider.press("ArrowRight");slider.press("ArrowLeft")
            assert slider.input_value()=="0.199"
        custom=state(CUSTOM,True)
        slider.press("ArrowRight")
        assert slider.input_value()=="0.2"
        other=state(.2,False)
        if candidate:expect(page.locator("#cut")).to_have_text("Maxsus · 0.2")
        page.locator("#restore").click()
        assert slider.input_value()=="0.199"
        assert state(HISTORICAL,False)==exact
        if candidate:
            expect(page.locator("#cut")).to_have_text("Sinov (aniq) · "+str(HISTORICAL))
            expect(page.locator("#apply-limit")).to_be_enabled()
        # Existing dirty single-result lifecycle must not regress.
        page.locator('#tx [name="Amount"]').fill("96")
        expect(page.locator("#summary")).to_contain_text("Ballni qayta hisoblang")
        if candidate:page.locator("#apply-limit").click()
        else:slider.press("ArrowRight");slider.press("ArrowLeft")
        expect(page.locator("#summary .big")).to_have_count(0)
        expect(page.locator("#importance")).to_be_empty()
        assert exported("#download")==custom["risk"] and exported("#queueSave")==custom["queue"]
        page.locator("#restore").click()
        expect(page.locator("#summary .big")).to_have_count(0)
        assert exported("#download")==exact["risk"] and exported("#queueSave")==exact["queue"]
        page.locator("#safe").click()
        expect(page.locator("#summary .big")).to_have_text("0,00059")
        assert not errors,errors
        return {"exact":exact,"custom":custom,"other":other,"score_text":score_text,"factors":factors}
    finally:page.close()

if __name__=="__main__":
    old=subprocess.check_output(["git","show",BASE+":webapp/app.js"],cwd=ROOT)
    assert blob(old)==OLD_APP
    assert blob((WEB/"model.json").read_bytes())==FIX["model_blob"]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="chrome",headless=True)
        try:
            before=run(browser,old,False)
            after=run(browser,(WEB/"app.js").read_bytes(),True)
            assert before==after
        finally:browser.close()
    print(json.dumps({"synthetic_score":SCORE,"native_slider_initial":CUSTOM,"active_historical":HISTORICAL,
      "active_custom":CUSTOM,"old_new_equal_scores_factors_and_exports_at_equal_cut":True,
      "default_queue_rows":[3],"custom_queue_rows":[3,2],"reset_default_exact":True,"dirty_single_stays_pending":True}))
