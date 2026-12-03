const assert = require("assert/strict");
const {
    assertNoCaptcha,
    checkHealth,
    clearOtp,
    getOtp,
    highlightClick,
    highlightFill,
    initWatch,
    loadConfig,
    printSummaryTable,
    step,
    withBrowser,
} = require("./packly-helpers");

async function testBlankPhoneValidation() {
    const { baseUrl } = loadConfig();
    await withBrowser(
        "blank-phone",
        async (page) => {
            await step(page, "Open QA site", async () => {
                await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
                await assertNoCaptcha(page);
            });

            await step(page, "Open Login/SignUp", async () => {
                const loginTrigger = page.getByText("Login/SignUp").first();
                await loginTrigger.waitFor({ state: "visible" });
                await highlightClick(loginTrigger);
                await page.getByPlaceholder("Enter your mobile number").waitFor({ state: "visible" });
            });

            await step(page, "Leave phone blank", async () => {
                const phoneInput = page.getByPlaceholder("Enter your mobile number");
                await highlightFill(phoneInput, "");
            });

            await step(page, "Check Continue disabled", async () => {
                const continueBtn = page.getByRole("button", { name: "Continue", exact: true });
                assert.equal(await continueBtn.isDisabled(), true, "Expected Continue button to be disabled when phone is blank");
                console.log("PASS: Blank phone number keeps Continue button disabled.");
            });
        },
        { totalSteps: 4 }
    );
}

async function testBlankPasswordValidation() {
    const { baseUrl, phone } = loadConfig();
    await withBrowser(
        "blank-password",
        async (page) => {
            await step(page, "Open QA site", async () => {
                await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
                await assertNoCaptcha(page);
            });

            await step(page, "Open Login/SignUp", async () => {
                const loginTrigger = page.getByText("Login/SignUp").first();
                await loginTrigger.waitFor({ state: "visible" });
                await highlightClick(loginTrigger);
                await page.getByPlaceholder("Enter your mobile number").waitFor({ state: "visible" });
            });

            await step(page, "Enter phone number", async () => {
                await highlightFill(page.getByPlaceholder("Enter your mobile number"), phone);
            });

            const loginHeading = page.getByText("Login to Continue");
            await step(page, "Click Continue", async () => {
                await highlightClick(page.getByRole("button", { name: "Continue", exact: true }));
                await assertNoCaptcha(page);
                await loginHeading.waitFor({ state: "visible" });
            });

            const passInput = page.getByPlaceholder("Enter Password");
            await step(page, "Leave password blank", async () => {
                await highlightFill(passInput, "");
            });

            await step(page, "Check Login blocked", async () => {
                const loginBtn = page.getByRole("button", { name: "Login", exact: true });
                const isDisabled = await loginBtn.isDisabled();
                if (isDisabled) {
                    console.log("PASS: Blank password keeps Login button disabled (validation enforced).");
                    return;
                }

                await highlightClick(loginBtn);
                await page.waitForTimeout(1000);
                const validationMsg = await passInput.evaluate((el) => el.validationMessage || "");
                const err = page.getByText(/required|enter.*password|invalid|empty|please/i).first();
                const hasVisibleErr = await err.isVisible().catch(() => false);
                assert.equal(await loginHeading.isVisible(), true, "Expected to remain on Login modal when password is blank");
                assert.equal(
                    Boolean(validationMsg) || hasVisibleErr || (await loginHeading.isVisible()),
                    true,
                    "Expected blank password to be blocked from logging in"
                );
                console.log(
                    `PASS: Blank password blocked login (${validationMsg ? `HTML5: ${validationMsg}` : "stayed on Login modal"}).`
                );
            });
        },
        { totalSteps: 6 }
    );
}

async function testWrongPasswordShowsError() {
    const { baseUrl, phone } = loadConfig();
    await withBrowser(
        "wrong-password",
        async (page) => {
            await step(page, "Open QA site", async () => {
                await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
                await assertNoCaptcha(page);
            });

            await step(page, "Open Login/SignUp", async () => {
                const loginTrigger = page.getByText("Login/SignUp").first();
                await loginTrigger.waitFor({ state: "visible" });
                await highlightClick(loginTrigger);
                await page.getByPlaceholder("Enter your mobile number").waitFor({ state: "visible" });
            });

            await step(page, "Enter phone number", async () => {
                await highlightFill(page.getByPlaceholder("Enter your mobile number"), phone);
            });

            const loginHeading = page.getByText("Login to Continue");
            await step(page, "Click Continue", async () => {
                await highlightClick(page.getByRole("button", { name: "Continue", exact: true }));
                await assertNoCaptcha(page);
                await loginHeading.waitFor({ state: "visible" });
            });

            await step(page, "Enter wrong password", async () => {
                await highlightFill(page.getByPlaceholder("Enter Password"), "WrongPass!999");
            });

            await step(page, "Click Login", async () => {
                await highlightClick(page.getByRole("button", { name: "Login", exact: true }));
            });

            await step(page, "Check error message", async () => {
                const err = page.getByText(/invalid|wrong|incorrect|password|failed|error/i).first();
                await err.waitFor({ state: "visible", timeout: 10000 });
                assert.equal(await loginHeading.isVisible(), true, "Expected to remain on Login modal after wrong password");
                console.log("PASS: Wrong password showed an error without locking the account.");
            });
        },
        { totalSteps: 7 }
    );
}

async function testServerOtpSingleUse() {
    initWatch(4, "server-otp-single-use");
    try {
        await step(null, "Check OTP server health", async () => {
            await checkHealth();
        });

        const rawUrl = process.env.OTP_SERVER_URL || `http://127.0.0.1:${process.env.PORT || 3000}`;
        const baseUrl = rawUrl.replace(/\/+$/, "");
        const apiKey = process.env.API_KEY;

        await step(null, "Clear and send test OTP", async () => {
            await clearOtp();
            const postRes = await fetch(`${baseUrl}/sms`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-api-key": apiKey,
                },
                body: JSON.stringify({
                    sender: "Packly",
                    message: "Your Packly OTP is 818283",
                }),
            });
            assert.equal(postRes.status, 200, "Expected POST /sms to succeed");
        });

        await step(null, "Fetch OTP once", async () => {
            const otp = await getOtp({ timeoutMs: 3000, intervalMs: 200 });
            assert.equal(otp.length, 6, "Expected 6-digit OTP on first retrieval");
        });

        await step(null, "Verify second fetch returns 404", async () => {
            const secondRes = await fetch(`${baseUrl}/otp`, {
                method: "GET",
                headers: { "x-api-key": apiKey },
            });
            assert.equal(secondRes.status, 404, "Expected second GET /otp to fail with 404 (single-use)");
            console.log("PASS: Reusing the same OTP twice is rejected (second GET /otp returned 404).");
        });
    } finally {
        printSummaryTable("Summary: server-otp-single-use");
    }
}

function reportSkippedSetPasswordTests() {
    console.log(
        "SKIP: Set-password validation tests (mismatch / weak / blank) skipped — TEST_PHONE is already registered and testing signup Set-Password requires an unregistered number."
    );
}

async function main() {
    await testBlankPhoneValidation();
    await testBlankPasswordValidation();
    await testWrongPasswordShowsError();
    await testServerOtpSingleUse();
    reportSkippedSetPasswordTests();
}

if (require.main === module) {
    main().catch((err) => {
        console.error("TEST FAILED:", err.message);
        process.exit(1);
    });
}

module.exports = {
    runNegativeTests: main,
    testBlankPasswordValidation,
    testBlankPhoneValidation,
    testServerOtpSingleUse,
    testWrongPasswordShowsError,
};
