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

async function runAuth(options = {}) {
    const { baseUrl, phone, testData } = loadConfig();

    await withBrowser(
        "auth",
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
                await clearOtp().catch(() => {});
                await highlightFill(page.getByPlaceholder("Enter your mobile number"), phone);
            });

            const loginHeading = page.getByText("Login to Continue");
            const otpHeading = page.getByText("OTP Verification");

            const flowMode = await step(page, "Click Continue", async () => {
                await highlightClick(page.getByRole("button", { name: "Continue", exact: true }));
                await assertNoCaptcha(page);

                await Promise.race([
                    otpHeading.waitFor({ state: "visible" }),
                    loginHeading.waitFor({ state: "visible" }),
                ]);

                if (await otpHeading.isVisible().catch(() => false)) {
                    return "signup";
                }
                if (await loginHeading.isVisible().catch(() => false)) {
                    return "login";
                }
                throw new Error("Neither OTP Verification nor Login to Continue appeared after Continue");
            });

            if (flowMode === "signup") {
                console.log("New number detected -> running Sign Up flow.");
                await checkHealth();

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
                    console.log("Sign-up succeeded! Account created and logged in.");
                });
            } else {
                console.log("Registered number detected -> running Login flow.");

                await step(page, "Enter password", async () => {
                    await highlightFill(page.getByPlaceholder("Enter Password"), testData.password);
                });

                await step(page, "Click Login", async () => {
                    await highlightClick(page.getByRole("button", { name: "Login", exact: true }));
                    await loginHeading.waitFor({ state: "hidden" });
                });

                await step(page, "Check logged in", async () => {
                    await assertLoggedIn(page);
                    console.log("Login succeeded! Modal closed and logged-in state confirmed.");
                });
            }

            await step(page, "Go to home page", async () => {
                await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
                await assertLoggedIn(page);
            });
        },
        { ...options, totalSteps: 0 }
    );
}

if (require.main === module) {
    const isWatch = process.argv.includes("--watch");
    const options = isWatch ? { headless: false } : {};
    runAuth(options).catch((err) => {
        console.error(err.message);
        process.exit(1);
    });
}

module.exports = { runAuth };
