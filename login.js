const assert = require("assert/strict");
const {
    assertLoggedIn,
    assertNoCaptcha,
    highlightClick,
    highlightFill,
    loadConfig,
    step,
    withBrowser,
} = require("./packly-helpers");

async function runLogin(options = {}) {
    const { baseUrl, phone, testData } = loadConfig();

    await withBrowser(
        "login",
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
                const phoneInput = page.getByPlaceholder("Enter your mobile number");
                await highlightFill(phoneInput, phone);
            });

            const loginHeading = page.getByText("Login to Continue");
            await step(page, "Click Continue", async () => {
                await highlightClick(page.getByRole("button", { name: "Continue", exact: true }));
                await assertNoCaptcha(page);
                await loginHeading.waitFor({ state: "visible" });
                assert.equal(await loginHeading.isVisible(), true, "Expected Login to Continue password step");
            });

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
        },
        { ...options, totalSteps: 7 }
    );
}

if (require.main === module) {
    const isWatch = process.argv.includes("--watch");
    const options = isWatch ? { headless: false } : {};
    runLogin(options).catch((err) => {
        console.error(err.message);
        process.exit(1);
    });
}

module.exports = { runLogin };
