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

async function testExpiredOtp() {
    await checkHealth();
    const { baseUrl, phone } = loadConfig();

    await withBrowser(
        "expired-otp",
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

            const otp = await step(page, "Wait for SMS OTP", async () => {
                return await waitForOtpWithCountdown(page, { timeoutMs: 90000, intervalMs: 2000 });
            });

            await step(page, "Wait 125s for OTP expiry", async () => {
                await page.waitForTimeout(125000);
            });

            await step(page, "Type expired OTP", async () => {
                await fillOtpBoxes(page, otp);
            });

            await step(page, "Check expired OTP rejected", async () => {
                const err = page.getByText(/expired|invalid|wrong|incorrect|error|failed/i).first();
                await err.waitFor({ state: "visible", timeout: 10000 });
                assert.equal(await otpHeading.isVisible(), true, "Expected to stay on OTP Verification after expired OTP");
                console.log("PASS: Expired OTP was rejected with an error.");
            });
        },
        { totalSteps: 9 }
    );
}

testExpiredOtp().catch((err) => {
    console.error("EXPIRED OTP TEST FAILED:", err.message);
    process.exit(1);
});
