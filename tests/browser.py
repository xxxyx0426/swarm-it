"""End-to-end checks for the actual offline bundle. Run after npm run build:web."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BUNDLE = ROOT / "dist" / "Swarm-it.html"
DIRECTIONS = dict(North="向北", East="向东", South="向南", West="向西", Wait="原地等待")
OUTCOMES = dict(Moved="正常移动", Waited="主动等待", Blocked="跟车受阻", Vertex="同格冲突",
                Swap="对向交换冲突", WallHit="撞墙受阻", GateHit="封路受阻")


def download(page, selector):
    with page.expect_download() as event:
        page.locator(selector).click()
    return event.value.path().read_text(encoding="utf-8-sig")


def upload(page, data):
    page.locator("#importFileInput").set_input_files({
        "name": "review.json", "mimeType": "application/json",
        "buffer": json.dumps(data).encode("utf-8"),
    })


def tick(page, t):
    page.locator("#timelineRange").evaluate(
        "(element, t) => {element.value=t; element.dispatchEvent(new Event('input'))}", t)
    expect(page.locator("#tickValue")).to_have_text(str(t))


def ready(page):
    expect(page.locator("#busyBanner")).to_be_hidden(timeout=60000)
    expect(page.locator("#decisionDetail h2")).to_be_visible()


def view(page, name):
    button = page.locator(f'[data-mode="{name}"]')
    button.click()
    expect(button).to_have_attribute("aria-selected", "true")


def playback(page):
    page.goto(BUNDLE.as_uri())
    ready(page)
    loc = page.locator
    click = page.click
    expect(loc("#warehouseMount canvas")).to_have_count(1)
    expect(loc("#robotSelect option")).to_have_count(8)
    source = json.loads(download(page, "#exportBtn"))
    records = source["records"]
    assert source["algorithm"] == "coordinated"
    assert len(records) > 12
    expect(loc("#warehouseDetails")).to_contain_text("0.00 / 0.00")
    click("#playBtn")
    page.wait_for_function("Number(document.querySelector('#tickValue').textContent) > 0")
    click("#playBtn")
    tick(page, 10)
    step_sum = sum(r["rewards"][0] for r in records[1:11])
    expect(loc("#warehouseDetails")).to_contain_text(f"/ {step_sum:.2f}")
    assert all(int(s[2:]) <= 10 for s in loc("#eventList time").all_text_contents())
    next_step = records[11]
    expect(loc("#decisionDetail")).to_contain_text(DIRECTIONS[next_step["actions"][0]["direction"]])
    expect(loc("#decisionDetail")).to_contain_text(OUTCOMES[next_step["frame"]["robots"][0]["last"]])
    expect(loc("#decisionDetail")).to_contain_text(f'{next_step["rewards"][0]:.2f}')
    for camera in ["follow", "robot-eye", "orbit", "top"]:
        click(f'[data-cam="{camera}"]')
    click("#expandStageBtn")
    assert loc("#stageCard").bounding_box()["width"] >= page.viewport_size["width"] - 2
    page.keyboard.press("Escape")
    expect(loc("#stageCard")).not_to_have_class("stage-card fullscreen")
    click("#addBlockBtn")
    loc("#warehouseMount canvas").click()
    ready(page)
    expect(loc("#undoBlockBtn")).to_be_visible()
    changed = json.loads(download(page, "#exportBtn"))
    assert changed["scenario"]["closures"][-1]["start"] == 10
    assert changed["records"][:10] == records[:10]
    click("#undoBlockBtn")
    ready(page)
    assert json.loads(download(page, "#exportBtn")) == source
    view(page, "paths")
    row = loc('#fleetPathsBody tr[data-pick-robot="2"]')
    expect(row).to_contain_text(OUTCOMES[next_step["frame"]["robots"][2]["last"]])
    row.click()
    expect(loc("#robotSelect")).to_have_value("2")
    view(page, "vision")
    expect(loc(".decision-inbox h3 span")).to_have_text(str(len(records[10]["views"][2]["messages"])))
    expect(loc(".sights figure")).to_have_count(2)
    assert len(loc(".sights figure").last.locator("i").all_text_contents()) == len(records[10]["views"][2]["tiles"])
    view(page, "neural")
    expect(loc("#neuralModeBadge")).to_contain_text("仅作参考")
    page.evaluate("""() => {
      const slider=document.querySelector('#timelineRange'), select=document.querySelector('#robotSelect')
      for (let t of [2, 7, 4, 8, 11, 5, 7, 10]) {
        slider.value=t; slider.dispatchEvent(new Event('input'))
        select.value=t%3; select.dispatchEvent(new Event('change'))
      }
    }""")
    expect(loc("#actionBars .action-row")).to_have_count(5)
    expect(loc("#decisionStrip")).to_contain_text("AGV #1 · T10")
    expect(loc("#decisionStrip")).to_contain_text(DIRECTIONS[next_step["actions"][1]["direction"]])
    tick(page, len(records) - 1)
    expect(loc(".decision-log")).to_contain_text("没有后续动作")
    expect(loc("#actionBars .action-row")).to_have_count(0)
    expect(loc("#neuralMount")).to_have_class("neural-canvas-wrap is-empty")
    for policy in ["q", "mlp"]:
        click(f'[data-policy="{policy}"]')
        ready(page)
        tick(page, 0)
        expect(loc("#actionBars .action-row")).to_have_count(5)
        if policy == "q":
            expect(loc("#tabularStateNote")).to_contain_text("实际表 Q")
        else:
            expect(loc("#neuralModeBadge")).to_contain_text("轨迹内置 MLP")
            expect(loc("#actionBars .is-recorded.is-chosen")).to_have_count(1)
    tick(page, 3)
    original = json.loads(download(page, "#exportBtn"))
    upload(page, {**source, "algorithm": "independent"})
    expect(loc("#toastNotice")).to_contain_text("校验失败")
    expect(loc("#reviewBanner")).to_be_hidden()
    upload(page, source)
    expect(loc("#reviewBanner")).to_be_visible()
    assert json.loads(download(page, "#exportBtn")) == source
    click('[data-policy="independent"]')
    ready(page)
    assert json.loads(download(page, "#exportBtn"))["scenario"] == source["scenario"]
    click("#returnFromReview")
    ready(page)
    expect(loc("#tickValue")).to_have_text("3")
    assert json.loads(download(page, "#exportBtn")) == original
    click("#batchBtn")
    loc("#batchCount").fill("2")
    click("#runBatchSubmit")
    expect(loc("#batchResultArea tbody tr")).to_have_count(4)
    report = json.loads(download(page, "#exportBatchJsonBtn"))
    assert len(report["trials"]) == 8
    assert len(download(page, "#exportBatchCsvBtn").strip().splitlines()) == 9
    click("#closeBatchBtn")
    click("#stressBtn")
    loc("#stressCount").fill("2")
    click("#stressRun")
    expect(loc("#stressResult")).to_be_visible(timeout=60000)
    sweep = json.loads(download(page, "#stressJSON"))
    assert len(sweep["points"]) == 5
    assert len(download(page, "#stressCSV").strip().splitlines()) == 41
    for metric in ["completion", "throughput", "attempts", "mean_wait", "deadlock_rate", "recovery_rate", "efficiency"]:
        loc("#stressMetric").select_option(metric)
        expect(loc("#stressSummary tbody tr")).to_have_count(5)
    loc("#stressDialog").screenshot(path=ROOT / "dist" / "stress.png")
    button = loc("#stressTrials button").first
    index = int(button.get_attribute("data-index"))
    expected = sweep["points"][-1]["trials"][index]
    button.click()
    expect(loc("#reviewTitle")).to_contain_text("强度 100%")
    selected = json.loads(download(page, "#exportBtn"))
    assert selected["records"][-1]["frame"]["metrics"] == expected["metrics"]
    assert selected["seed"] == expected["seed"]
    click("#returnFromReview")
    expect(loc("#stressDialog")).to_be_visible()
    click("#stressClose")
    assert json.loads(download(page, "#exportBtn")) == original
    print("browser: 40 stress trials, 7 curves, JSON/CSV, selected failed trial and return passed")
    print("browser: 4 views, cameras, timeline, grid closure, decisions, model audit, review, batch passed")


def responsive(page):
    page.set_viewport_size({"width": 390, "height": 844})
    view(page, "vision")
    page.click("#settingsBtn")
    page.fill("#cfgHorizon", "10")
    page.click("#applySettingsBtn")
    expect(page.locator("#settingsError")).to_be_visible()
    page.fill("#cfgWaves", "1")
    page.fill("#cfgFaults", "0")
    page.fill("#cfgLoss", "100")
    page.fill("#cfgRadius", "1")
    page.click("#applySettingsBtn")
    ready(page)
    trace = json.loads(download(page, "#exportBtn"))
    assert trace["scenario"]["settings"]["loss"] == 100
    assert len(trace["scenario"]["jobs"]) == 8 and trace["scenario"]["closures"] == []
    for selector in ["#timelineRange", "#speedSelect", "#endBadge", "#decisionDetail", "#settingsBtn"]:
        box = page.locator(selector).bounding_box()
        assert 0 <= box["x"] and box["x"] + box["width"] <= 390, (selector, box)
    print("browser: mobile layout, invalid release, custom load and loss passed")


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--channel", help="Use --channel chrome for an installed Chrome")
    options = args.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=options.channel, headless=True,
                                     args=["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        page = browser.new_page(viewport={"width": 1440, "height": 950}, offline=True)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: errors.append(r.url) if r.url.startswith(("http:", "https:")) else None)
        page.set_default_timeout(20000)
        expect.set_options(timeout=15000)
        try:
            playback(page)
            responsive(page)
            assert not errors, errors
        except Exception:
            print("Browser errors", errors)
            page.screenshot(path=ROOT / "dist" / "browser-failure.png", full_page=True)
            raise
        finally:
            browser.close()


if __name__ == "__main__":
    main()
