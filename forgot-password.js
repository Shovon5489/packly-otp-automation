const assert = require("assert/strict");
const {
    assertLoggedIn,
    assertNoCaptcha,
    checkHealth,
    clearOtp,
    fillOtpBoxes,
    highlightClick,
    highlightFill,
    loadConfig,
    loginWithPassword,
    openLoginModal,
    saveTestData,
    step,
    submitPhone,
    waitForOtpWithResend,
    withBrowser,
} = require("./packly-helpers");

async function runForgotPassword(options = {}) {
    await checkHealth();
    const { baseUrl, phone, httpCredentials, testData } = loadConfig();
    if (!testData.newPassword) {
        throw new Error("Missing newPassword in test-data.json");
    }

    await withBrowser(
        "forgot-password",
        async (page, context) => {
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
                assert.equal(await otpHeading.isVisible(), true, "Expected OTP Verification step");
            });

            const otp = await step(page, "Wait for SMS OTP", async () => {
                return await waitForOtpWithResend(page);
            });

            const newPassInput = page.getByPlaceholder("Enter New Password");
            await step(page, "Type OTP", async () => {
                await fillOtpBoxes(page, otp);
                await newPassInput.waitFor({ state: "visible" });
            });

            await step(page, "Set new password", async () => {
                await highlightFill(newPassInput, testData.newPassword);
                await highlightFill(page.getByPlaceholder("Enter Confirm Password"), testData.newPassword);
                await highlightClick(page.getByRole("button", { name: "Submit", exact: true }));
                await newPassInput.waitFor({ state: "hidden" });
            });

            await step(page, "Verify login with new password", async () => {
                const browser = context.browser();
                const verifyContext = await browser.newContext(httpCredentials ? { httpCredentials } : {});
                try {
                    const verifyPage = await verifyContext.newPage();
                    verifyPage.setDefaultTimeout(20000);
                    await openLoginModal(verifyPage, baseUrl);
                    await submitPhone(verifyPage, phone);
                    await loginWithPassword(verifyPage, testData.newPassword);
                    await verifyPage.getByText("Login to Continue").waitFor({ state: "hidden" });
                    await assertLoggedIn(verifyPage);
                } finally {
                    await verifyContext.close();
                }

                const updated = {
                    ...testData,
                    password: testData.newPassword,
                    newPassword: testData.password,
                };
                saveTestData(updated);
                console.log("Password reset verified and test-data.json passwords swapped.");
            });
        },
        { ...options, totalSteps: 9 }
    );
}

if (require.main === module) {
    const isWatch = process.argv.includes("--watch");
    const options = isWatch ? { headless: false } : {};
    runForgotPassword(options).catch((err) => {
        console.error(err.message);
        process.exit(1);
    });
}

module.exports = { runForgotPassword };
