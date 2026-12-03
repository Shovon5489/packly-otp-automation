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
    step,
    waitForOtpWithResend,
    withBrowser,
} = require("./packly-helpers");

async function runSignup(options = {}) {
    await checkHealth();
    const { baseUrl, phone, testData } = loadConfig();

    await withBrowser(
        "signup",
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
                await clearOtp();
                const phoneInput = page.getByPlaceholder("Enter your mobile number");
                await highlightFill(phoneInput, phone);
            });

            const otpHeading = page.getByText("OTP Verification");
            await step(page, "Click Continue", async () => {
                await highlightClick(page.getByRole("button", { name: "Continue", exact: true }));
                await assertNoCaptcha(page);

                const loginHeading = page.getByText("Login to Continue");
                await Promise.race([
                    otpHeading.waitFor({ state: "visible" }),
                    loginHeading.waitFor({ state: "visible" }),
                ]);

                if (await loginHeading.isVisible().catch(() => false)) {
                    throw new Error("Phone number is already registered (site asked for password). Stopping without modifying any account.");
                }

                assert.equal(await otpHeading.isVisible(), true, "Expected OTP Verification step to be visible");
            });

            const otp = await step(page, "Wait for SMS OTP", async () => {
                return await waitForOtpWithResend(page);
            });

            const setPasswordHeading = page.getByText("Set your Password");
            await step(page, "Type OTP", async () => {
                await fillOtpBoxes(page, otp);
                await setPasswordHeading.waitFor({ state: "visible" });
                assert.equal(await setPasswordHeading.isVisible(), true, "Expected Set your Password form to be visible");
            });

            await step(page, "Set password", async () => {
                await highlightFill(page.getByPlaceholder("Enter New Password"), testData.password);
                await highlightFill(page.getByPlaceholder("Enter Confirm Password"), testData.password);
                await highlightClick(page.getByRole("button", { name: "Submit", exact: true }));
                await setPasswordHeading.waitFor({ state: "hidden" });
            });

            await step(page, "Check account created", async () => {
                await assertLoggedIn(page);
                console.log("Sign-up and registration succeeded! Account created and logged in.");
            });
        },
        { ...options, totalSteps: 8 }
    );
}

if (require.main === module) {
    const isWatch = process.argv.includes("--watch");
    const options = isWatch ? { headless: false } : {};
    runSignup(options).catch((err) => {
        console.error(err.message);
        process.exit(1);
    });
}

module.exports = { runSignup };
