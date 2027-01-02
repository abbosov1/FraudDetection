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

def run(browser, app, candidate, provenance=False):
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
            if provenance:
                assert all(r["queue_capacity"]=="25" for r in risk+queue)
                selected={r["row"]:r["priority"] for r in queue}
                assert all(r["queued"]==str(r["row"] in selected).lower() and r["queue_priority"]==selected.get(r["row"],"") for r in risk)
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
        if candidate:
            # At custom cut two rows are eligible. Capacity controls actual queue
            # membership, never the original score or threshold-review field.
            page.locator("#apply-limit").click()
            capacity=page.locator("#capacity")
            for cap in (1,2):
                capacity.fill(str(cap))
                risk=exported("#download");queue=exported("#queueSave")
                selected={r["row"]:r["priority"] for r in queue}
                assert len(queue)==cap
                assert [int(r["row"]) for r in queue]==[3,2][:cap]
                if provenance:
                    assert all(r["queue_capacity"]==str(cap) for r in risk+queue)
                    assert all(r["queued"]==str(r["row"] in selected).lower() and r["queue_priority"]==selected.get(r["row"],"") for r in risk)
                else:
                    assert all("queued" not in r and "queue_capacity" not in r and "queue_priority" not in r for r in risk+queue)
                    assert sum(r["review"]=="true" for r in risk)==2
                assert [{k:v for k,v in r.items() if not k.startswith("queue") } for r in risk]==[{k:v for k,v in r.items() if not k.startswith("queue")} for r in custom["risk"]]
                if provenance:
                    expect(page.locator("#batch")).to_contain_text("Navbatda · 1")
                    if cap==1:expect(page.locator("#batch")).to_contain_text("Chegaraga yetdi · sig‘madi")
                else:expect(page.locator("#batch")).to_contain_text("3 qatordan 2 tasi tekshiruvga ajratildi")
            for invalid in ("","0","1.5","10001"):
                capacity.fill(invalid)
                expect(page.locator("#queueSave")).to_be_disabled()
                expect(page.locator("#verified")).to_be_empty()
                risk=exported("#download")
                if provenance:
                    expect(page.locator("#batch")).to_contain_text("Navbat noma’lum")
                    assert all(r["queued"]==r["queue_priority"]==r["queue_capacity"]=="" for r in risk)
                else:assert all("queued" not in r for r in risk)
                assert [r["review"] for r in risk]==[r["review"] for r in custom["risk"]]
            capacity.fill("1")
            assert len(exported("#queueSave"))==1
            page.locator("#restore").click()
            assert [int(r["row"]) for r in exported("#queueSave")]==[3]
        if provenance:
            # Exact identical model inputs with opposing historical labels.
            def upload_tie(first,second):
                stream=io.StringIO(newline="")
                writer=csv.DictWriter(stream,fieldnames=COLS+["Class"])
                writer.writeheader()
                writer.writerow(dict(ROWS[2],Class=first))
                stream.write("\r\n")
                writer.writerow(dict(ROWS[2],Class=second))
                writer.writerow(dict(ROWS[0],Class=1))
                page.locator("#file").set_input_files({"name":"tie.csv","mimeType":"text/csv","buffer":stream.getvalue().encode()})
                expect(page.locator("#notice")).to_have_text("CSV tekshirildi.")
            upload_tie(0,1)
            capacity.fill("1")
            expect(page.locator("#boundary-tie")).to_contain_text("aynan teng 2 ta ball")
            expect(page.locator("#verified")).to_contain_text("Precision 0%")
            a=exported("#download");q=exported("#queueSave")
            assert [int(r["row"]) for r in q]==[1]
            assert all(r["queue_boundary_tied"]=="true" and r["queue_boundary_candidates"]=="2" and r["queue_boundary_slots"]=="1" and abs(float(r["queue_boundary_score"])-MODEL["expected"][1])<1e-12 for r in a+q)
            upload_tie(1,0)
            expect(page.locator("#verified")).to_contain_text("Precision 100%")
            b=exported("#download")
            assert [{k:v for k,v in r.items() if k!="label"} for r in a]==[{k:v for k,v in r.items() if k!="label"} for r in b]
            capacity.fill("2")
            expect(page.locator("#boundary-tie")).to_be_empty()
            assert all(r["queue_boundary_tied"]=="false" and r["queue_boundary_slots"]=="" for r in exported("#download"))
            capacity.fill("0")
            expect(page.locator("#boundary-tie")).to_be_empty()
            assert all(r["queue_boundary_tied"]==r["queue_boundary_score"]==r["queue_boundary_candidates"]==r["queue_boundary_slots"]=="" for r in exported("#download"))
            print("Native tied boundary: pinned model duplicate score, row-order swap, exact selection and CSV receipt; fully fitting and invalid capacity controls passed.")
        assert not errors,errors
        return {"exact":exact,"custom":custom,"other":other,"score_text":score_text,"factors":factors}
    finally:page.close()

if __name__=="__main__":
    old=subprocess.check_output(["git","show",BASE+":webapp/app.js"],cwd=ROOT)
    assert blob(old)==OLD_APP
    prior=subprocess.check_output(["git","show","45ae392c1ddcdbc3ea828e2d6dc7ac60c65e46fa:webapp/app.js"],cwd=ROOT)
    assert blob(prior)=="197bcf27b16d24c59327b4a052629c531bc616d1"
    assert blob((WEB/"model.json").read_bytes())==FIX["model_blob"]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="chrome",headless=True)
        try:
            before=run(browser,old,False)
            baseline=run(browser,prior,True)
            after=run(browser,(WEB/"app.js").read_bytes(),True,True)
            for state in ("exact","custom","other"):
                for kind in ("risk","queue"):
                    after[state][kind]=[{k:v for k,v in r.items() if not k.startswith("queue")} for r in after[state][kind]]
            assert before==baseline==after
        finally:browser.close()
    print(json.dumps({"synthetic_score":SCORE,"native_slider_initial":CUSTOM,"active_historical":HISTORICAL,
      "active_custom":CUSTOM,"old_new_equal_scores_factors_and_exports_at_equal_cut":True,
      "default_queue_rows":[3],"custom_queue_rows":[3,2],"reset_default_exact":True,"dirty_single_stays_pending":True,"native_capacity_provenance":True,"invalid_capacity_blank":True}))
