const BANNER_ID = "__packly_watch_banner__";

let state = {
    caseName: "",
    totalSteps: 0,
    currentStep: 0,
    startedAt: Date.now(),
    results: [],
};

function formatTime(date = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function formatDuration(ms) {
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
}

function initWatch(totalSteps = 0, caseName = "") {
    state = {
        caseName,
        totalSteps,
        currentStep: 0,
        startedAt: Date.now(),
        results: [],
    };
    if (caseName) {
        const title = `Test Case: ${caseName}`;
        const width = Math.max(40, title.length + 2);
        console.log(`\n┌${"─".repeat(width)}┐`);
        console.log(`│ ${title.padEnd(width - 1)}│`);
        console.log(`└${"─".repeat(width)}┘`);
    }
}

function formatStepLabel(stepNum, totalSteps, name) {
    const stepPart = totalSteps > 0 ? `Step ${stepNum}/${totalSteps}` : `Step ${stepNum}`;
    return `[${formatTime()}] ${stepPart}: ${name}`;
}

/**
 * Inject or update a fixed dark banner at the top of the browser page.
 */
async function updateBanner(page, text, isError = false) {
    if (!page || page.isClosed()) return;
    try {
        await page.evaluate(
            ({ id, msg, err }) => {
                if (!document.body) return;
                let banner = document.getElementById(id);
                if (!banner) {
                    banner = document.createElement("div");
                    banner.id = id;
                    Object.assign(banner.style, {
                        position: "fixed",
                        top: "0",
                        left: "0",
                        right: "0",
                        zIndex: "2147483647",
                        padding: "8px 14px",
                        fontFamily: "Consolas, Monaco, monospace",
                        fontSize: "13px",
                        fontWeight: "600",
                        color: "#ffffff",
                        textAlign: "left",
                        boxShadow: "0 2px 8px rgba(0,0,0,0.35)",
                        pointerEvents: "none",
                        transition: "background-color 0.2s ease",
                    });
                    document.body.appendChild(banner);
                }
                banner.style.backgroundColor = err ? "#991b1b" : "#111827";
                banner.textContent = msg;
            },
            { id: BANNER_ID, msg: text, err: isError }
        );
    } catch {
        // Ignore if page is navigating or closing
    }
}

/**
 * Run a named step, logging progress to terminal and updating the browser banner.
 */
async function step(page, name, action) {
    state.currentStep += 1;
    const stepNum = state.currentStep;
    const label = formatStepLabel(stepNum, state.totalSteps, name);

    console.log(label);
    await updateBanner(page, label, false);

    const start = Date.now();
    try {
        const result = await action();
        const durationMs = Date.now() - start;
        console.log(`  -> done (${formatDuration(durationMs)})`);
        state.results.push({ name, status: "pass", durationMs });
        return result;
    } catch (err) {
        const durationMs = Date.now() - start;
        const safeErr = err && err.message ? err.message.split("\n")[0] : String(err);
        console.error(`  -> FAILED (${formatDuration(durationMs)}): ${safeErr}`);
        await updateBanner(page, `${label} — FAILED`, true);
        state.results.push({ name, status: "fail", durationMs });
        throw err;
    }
}

/**
 * Put a red border on the element for 400 ms before clicking or typing.
 */
async function highlight(locator, durationMs = 400) {
    try {
        await locator.evaluate((el, ms) => {
            const prevOutline = el.style.outline;
            const prevOffset = el.style.outlineOffset;
            el.style.outline = "3px solid #ef4444";
            el.style.outlineOffset = "2px";
            setTimeout(() => {
                el.style.outline = prevOutline;
                el.style.outlineOffset = prevOffset;
            }, ms);
        }, durationMs);
        await locator.page().waitForTimeout(durationMs);
    } catch {
        // Ignore if element detaches during transition
    }
}

async function highlightClick(locator) {
    await highlight(locator, 400);
    await locator.click();
    await locator.page().waitForTimeout(3000).catch(() => {});
}

async function highlightFill(locator, value) {
    await highlight(locator, 400);
    await locator.fill(value);
}

/**
 * Print an organized box summary of the test case and each step's status and time.
 */
function printSummaryTable(title = "Run Summary") {
    if (state.results.length === 0) return;

    const caseLabel = state.caseName || title;
    const totalMs = Date.now() - state.startedAt;
    const passedCount = state.results.filter((r) => r.status === "pass").length;
    const overallStatus = passedCount === state.results.length ? "PASS" : "FAIL";

    const nameWidth = Math.max(16, caseLabel.length + 11, ...state.results.map((r) => r.name.length));
    const statusWidth = 6;
    const timeWidth = 8;

    const top = `┌─${"─".repeat(nameWidth)}─┬─${"─".repeat(statusWidth)}─┬─${"─".repeat(timeWidth)}─┐`;
    const mid = `├─${"─".repeat(nameWidth)}─┼─${"─".repeat(statusWidth)}─┼─${"─".repeat(timeWidth)}─┤`;
    const bot = `└─${"─".repeat(nameWidth)}─┴─${"─".repeat(statusWidth)}─┴─${"─".repeat(timeWidth)}─┘`;
    const row = (n, s, t) =>
        `│ ${n.padEnd(nameWidth)} │ ${s.padEnd(statusWidth)} │ ${t.padStart(timeWidth)} │`;

    console.log(`\n${top}`);
    console.log(row(`Result: ${caseLabel}`, overallStatus, formatDuration(totalMs)));
    console.log(mid);
    console.log(row("Step Name", "Status", "Time"));
    console.log(mid);
    for (const r of state.results) {
        console.log(row(r.name, r.status, formatDuration(r.durationMs)));
    }
    console.log(bot);
}

module.exports = {
    formatTime,
    highlight,
    highlightClick,
    highlightFill,
    initWatch,
    printSummaryTable,
    step,
    updateBanner,
};
