const assert = require("assert/strict");
const {
    assertNoCaptcha,
    checkHealth,
    clearOtp,
    fillOtpBoxes,
    highlightClick,
    highlightFill,
    loadConfig,
    step,
    waitForOtpWithCountdown,
    withBrowser,
} = require("./packly-helpers");

async function openForgotPasswordOtpWithSteps(page, baseUrl, phone) {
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

    await step(page, "Click Continue", async () => {
        await highlightClick(page.getByRole("button", { name: "Continue", exact: true }));
        await assertNoCaptcha(page);
        await page.getByText("Login to Continue").waitFor({ state: "visible" });
    });

    const otpHeading = page.getByText("OTP Verification");
    await step(page, "Click Forgot Password", async () => {
        await clearOtp();
        await highlightClick(page.getByText("Forgot Password?", { exact: true }));
        await assertNoCaptcha(page);
        const continueBtn = page.getByRole("button", { name: "Continue", exact: true });
        await Promise.race([
            otpHeading.waitFor({ state: "visible" }),
            continueBtn.waitFor({ state: "visible" }),
        ]);
        if (await continueBtn.isVisible().catch(() => false)) {
            await highlightClick(continueBtn);
        }
        await otpHeading.waitFor({ state: "visible" });
    });

    return otpHeading;
}

async function testResendOtp() {
    await checkHealth();
    const { baseUrl, phone } = loadConfig();

    await withBrowser(
        "resend-otp",
        async (page) => {
            const otpHeading = await openForgotPasswordOtpWithSteps(page, baseUrl, phone);

            const firstOtp = await step(page, "Wait for first SMS OTP", async () => {
                return await waitForOtpWithCountdown(page, { timeoutMs: 90000, intervalMs: 2000 });
            });

            const resendControl = page
                .getByRole("button", { name: /resend otp/i })
                .or(page.getByText("Resend OTP", { exact: true }))
                .first();

            await step(page, "Wait for Resend OTP", async () => {
                await resendControl.waitFor({ state: "visible", timeout: 130000 });
            });

            await step(page, "Click Resend OTP", async () => {
                await clearOtp();
                await highlightClick(resendControl);
            });

            const secondOtp = await step(page, "Wait for new SMS OTP", async () => {
                const otp = await waitForOtpWithCountdown(page, {
                    timeoutMs: 90000,
                    intervalMs: 2000,
                    label: "Waiting for OTP (resent)",
                });
                assert.notEqual(otp, firstOtp, "Expected Resend OTP to deliver a new OTP");
                return otp;
            });

            void secondOtp;

            await step(page, "Type old OTP", async () => {
                await fillOtpBoxes(page, firstOtp);
            });

            await step(page, "Check old OTP rejected", async () => {
                const err = page.getByText(/invalid|expired|wrong|incorrect|error|failed/i).first();
                await err.waitFor({ state: "visible", timeout: 10000 });
                assert.equal(await otpHeading.isVisible(), true, "Expected old OTP to be rejected after Resend OTP");
                console.log("PASS: Resend OTP delivered a new OTP and old OTP was rejected.");
            });
        },
        { totalSteps: 11 }
    );
}

async function testWrongOtpThreeTimes() {
    await checkHealth();
    const { baseUrl, phone } = loadConfig();

    await withBrowser(
        "wrong-otp-3",
        async (page) => {
            const otpHeading = await openForgotPasswordOtpWithSteps(page, baseUrl, phone);

            for (let attempt = 1; attempt <= 3; attempt++) {
                await step(page, `Try wrong OTP (attempt ${attempt}/3)`, async () => {
                    await fillOtpBoxes(page, "000000");
                    const err = page.getByText(/invalid|wrong|incorrect|expired|limit|block|too many|error|failed/i).first();
                    await err.waitFor({ state: "visible", timeout: 10000 });
                    const msg = (await err.innerText()).trim().replace(/\s+/g, " ");
                    console.log(`Attempt ${attempt} error: ${msg}`);
                });
            }

            await step(page, "Check OTP modal state", async () => {
                const stillOnOtp = await otpHeading.isVisible().catch(() => false);
                console.log(`PASS: Completed 3 wrong OTP attempts. Still on OTP modal: ${stillOnOtp}`);
            });
        },
        { totalSteps: 9 }
    );
}

async function main() {
    if (process.argv.includes("--resend")) {
        await testResendOtp();
    } else if (process.argv.includes("--wrong-otp-3")) {
        await testWrongOtpThreeTimes();
    } else {
        console.log("Specify --resend or --wrong-otp-3");
        process.exit(1);
    }
}

main().catch((err) => {
    console.error("TEST FAILED:", err.message);
    process.exit(1);
});
