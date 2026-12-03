const assert = require("assert/strict");
const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });
const { chromium } = require("playwright");
const { checkHealth, clearOtp, getOtp } = require("./otp-helper");
const {
    formatTime,
    highlight,
    highlightClick,
    highlightFill,
    initWatch,
    printSummaryTable,
    step,
    updateBanner,
} = require("./watch");

const TEST_DATA_PATH = path.resolve(__dirname, "test-data.json");

function loadConfig() {
    const baseUrl = process.env.PACKLY_BASE_URL;
    const phone = process.env.TEST_PHONE;
    const authUser = process.env.QA_AUTH_USER;
    const authPass = process.env.QA_AUTH_PASS;

    if (!baseUrl) throw new Error("Missing PACKLY_BASE_URL in .env");
    if (!phone) throw new Error("Missing TEST_PHONE in .env");

    const testData = JSON.parse(fs.readFileSync(TEST_DATA_PATH, "utf8"));
    if (!testData.password) {
        throw new Error("Missing password in test-data.json");
    }

    const httpCredentials = authUser && authPass ? { username: authUser, password: authPass } : undefined;
    return { baseUrl, phone, httpCredentials, testData };
}

function saveTestData(data) {
    fs.writeFileSync(TEST_DATA_PATH, JSON.stringify(data, null, 2) + "\n", "utf8");
}

function getBrowserOptions(options = {}) {
    const envHeadless = process.env.HEADLESS === "true";
    const envSlowMo = Number(process.env.SLOW_MO);
    const headless = options.headless !== undefined ? options.headless : envHeadless;
    const slowMo = options.slowMo !== undefined ? options.slowMo : Number.isFinite(envSlowMo) ? envSlowMo : 600;
    return { headless, slowMo };
}

async function assertNoCaptcha(page) {
    const hasCaptcha = await page.locator("iframe").evaluateAll((frames) =>
        frames.some((f) =>
            /captcha|turnstile|recaptcha|hcaptcha/i.test(
                `${f.getAttribute("src") || ""} ${f.getAttribute("title") || ""}`
            )
        )
    );
    if (hasCaptcha) {
        throw new Error("CAPTCHA or bot check detected. Stopping without bypassing.");
    }
}

async function minimizeBrowserWindow(page) {
    try {
        const cdp = await page.context().newCDPSession(page);
        const { windowId } = await cdp.send("Browser.getWindowForTarget");
        await cdp.send("Browser.setWindowBounds", {
            windowId,
            bounds: { windowState: "minimized" },
        });
    } catch {
        // Ignore in headless mode or if window already closed
    }
}

async function withBrowser(name, fn, options = {}) {
    const { httpCredentials } = loadConfig();
    const { headless, slowMo } = getBrowserOptions(options);
    const artifactsDir = path.resolve(__dirname, "artifacts");
    fs.mkdirSync(artifactsDir, { recursive: true });

    if (options.initWatch !== false) {
        initWatch(options.totalSteps || 0, name);
    }

    const browser = await chromium.launch({
        headless,
        slowMo,
        args: ["--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessPermissionPrompt"],
    });
    const contextOptions = {
        permissions: ["local-network-access"],
        ...(httpCredentials ? { httpCredentials } : {}),
    };
    const context = await browser.newContext(contextOptions);
    await context.tracing.start({ screenshots: true, snapshots: true });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);

    try {
        const result = await fn(page, context);
        await context.tracing.stop();
        const endWaitMs = options.endWaitMs !== undefined ? options.endWaitMs : 5000;
        await page.waitForTimeout(endWaitMs);
        if (options.minimizeAtEnd) {
            await minimizeBrowserWindow(page);
            await page.waitForTimeout(500);
        }
        return result;
    } catch (err) {
        const stamp = new Date().toISOString().replace(/[:.]/g, "-");
        const screenshotPath = path.join(artifactsDir, `${name}-failure-${stamp}.png`);
        const tracePath = path.join(artifactsDir, `${name}-trace-${stamp}.zip`);
        await page.screenshot({ path: screenshotPath, fullPage: true }).catch(() => {});
        await context.tracing.stop({ path: tracePath }).catch(() => {});
        console.error(`Saved failure screenshot: ${screenshotPath}`);
        console.error(`Saved failure trace: ${tracePath}`);
        throw err;
    } finally {
        if (options.printSummary !== false) {
            printSummaryTable(`Summary: ${name}`);
        }
        await browser.close();
    }
}

async function openLoginModal(page, baseUrl) {
    await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
    const loginTrigger = page.getByText("Login/SignUp").first();
    await loginTrigger.waitFor({ state: "visible" });
    await assertNoCaptcha(page);
    await highlightClick(loginTrigger);
    const phoneInput = page.getByPlaceholder("Enter your mobile number");
    await phoneInput.waitFor({ state: "visible" });
    return phoneInput;
}

async function submitPhone(page, phone) {
    const phoneInput = page.getByPlaceholder("Enter your mobile number");
    await highlightFill(phoneInput, phone);
    await highlightClick(page.getByRole("button", { name: "Continue", exact: true }));
    await assertNoCaptcha(page);
}

async function fillOtpBoxes(page, otp) {
    for (let i = 0; i < otp.length; i++) {
        await highlightFill(page.getByLabel(`Please enter OTP character ${i + 1}`), otp[i]);
    }
    await page.waitForTimeout(1500);
    const verifyBtn = page.getByRole("button", { name: "Verify", exact: true });
    if (await verifyBtn.isVisible().catch(() => false)) {
        await highlightClick(verifyBtn);
    }
}

async function waitForOtpWithCountdown(page, { timeoutMs = 60000, intervalMs = 2000, label = "Waiting for OTP" } = {}) {
    let lastSec = -1;
    try {
        const otp = await getOtp({
            timeoutMs,
            intervalMs,
            onTick: (remainingSec) => {
                if (remainingSec === lastSec) return;
                lastSec = remainingSec;
                const msg = `${label}... ${remainingSec}s`;
                process.stdout.write(`\r[${formatTime()}] ${msg}   `);
                updateBanner(page, `[${formatTime()}] ${msg}`, false);
            },
        });
        process.stdout.write("\n");
        const receivedMsg = "OTP received from phone";
        console.log(`[${formatTime()}] ${receivedMsg}`);
        await updateBanner(page, `[${formatTime()}] ${receivedMsg}`, false);
        return otp;
    } catch (err) {
        if (lastSec !== -1) {
            process.stdout.write("\n");
        }
        throw err;
    }
}

async function waitForOtpWithResend(page) {
    try {
        return await waitForOtpWithCountdown(page, {
            timeoutMs: 60000,
            intervalMs: 2000,
            label: "Waiting for OTP",
        });
    } catch (firstErr) {
        const resendControl = page
            .getByRole("button", { name: /resend otp/i })
            .or(page.getByText("Resend OTP", { exact: true }))
            .first();

        const canResend = await resendControl.isVisible().catch(() => false);
        if (!canResend) {
            console.error("No OTP received in 60s and Resend OTP is not available.");
            console.error("Checklist: Check MacroDroid log, phone Wi-Fi, PC IP");
            throw firstErr;
        }

        console.log("No OTP after 60s. Clicking Resend OTP once and waiting 60s more...");
        await highlightClick(resendControl);

        try {
            return await waitForOtpWithCountdown(page, {
                timeoutMs: 60000,
                intervalMs: 2000,
                label: "Waiting for OTP (resent)",
            });
        } catch (secondErr) {
            console.error("Checklist: Check MacroDroid log, phone Wi-Fi, PC IP");
            throw secondErr;
        }
    }
}

async function loginWithPassword(page, password) {
    const loginHeading = page.getByText("Login to Continue");
    await loginHeading.waitFor({ state: "visible" });
    await highlightFill(page.getByPlaceholder("Enter Password"), password);
    await highlightClick(page.getByRole("button", { name: "Login", exact: true }));
}

async function assertLoggedIn(page) {
    const loginLink = page.getByText("Login/SignUp").first();
    await loginLink.waitFor({ state: "hidden" });
    const stillVisible = await loginLink.isVisible().catch(() => false);
    assert.equal(stillVisible, false, "Expected Login/SignUp to disappear when logged in");
}

async function triggerForgotPasswordOtp(page, baseUrl, phone) {
    await openLoginModal(page, baseUrl);
    await submitPhone(page, phone);

    const loginHeading = page.getByText("Login to Continue");
    await loginHeading.waitFor({ state: "visible" });

    await clearOtp();
    await highlightClick(page.getByText("Forgot Password?", { exact: true }));
    await assertNoCaptcha(page);

    const otpHeading = page.getByText("OTP Verification");
    const continueBtn = page.getByRole("button", { name: "Continue", exact: true });
    await Promise.race([
        otpHeading.waitFor({ state: "visible" }),
        continueBtn.waitFor({ state: "visible" }),
    ]);

    if (await continueBtn.isVisible().catch(() => false)) {
        await highlightClick(continueBtn);
    }

    await otpHeading.waitFor({ state: "visible" });
    return otpHeading;
}

module.exports = {
    assertLoggedIn,
    assertNoCaptcha,
    checkHealth,
    clearOtp,
    fillOtpBoxes,
    getBrowserOptions,
    getOtp,
    highlight,
    highlightClick,
    highlightFill,
    initWatch,
    loadConfig,
    loginWithPassword,
    openLoginModal,
    printSummaryTable,
    saveTestData,
    step,
    submitPhone,
    triggerForgotPasswordOtp,
    updateBanner,
    waitForOtpWithCountdown,
    waitForOtpWithResend,
    withBrowser,
};
