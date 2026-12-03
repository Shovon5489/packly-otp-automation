const { runAuth } = require("./auth");
const { runForgotPassword } = require("./forgot-password");
const { runNegativeTests } = require("./test");

async function runAll() {
    const isWatch = process.argv.includes("--watch");
    const withForgotPassword = process.argv.includes("--with-forgot-password");
    const options = isWatch ? { headless: false } : {};

    console.log("=== [1/2] Negative & OTP Validation Tests ===");
    await runNegativeTests();

    if (withForgotPassword) {
        console.log("\n=== [2/3] Forgot Password OTP Reset Flow ===");
        await runForgotPassword(options);
    }

    const finalStage = withForgotPassword ? "[3/3]" : "[2/2]";
    console.log(`\n=== ${finalStage} Final Login & Home Page (wait 3s then minimize) ===`);
    await runAuth({
        ...options,
        endWaitMs: 3000,
        minimizeAtEnd: true,
    });

    console.log("\n=== Full Automation Flow Completed ===");
}

runAll().catch((err) => {
    console.error("FULL FLOW FAILED:", err.message);
    process.exit(1);
});
