const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });

function getConfig() {
    const rawUrl = process.env.OTP_SERVER_URL || `http://127.0.0.1:${process.env.PORT || 3000}`;
    const baseUrl = rawUrl.replace(/\/+$/, "");
    const apiKey = process.env.API_KEY;

    if (!apiKey) {
        throw new Error("Missing API_KEY in environment (.env)");
    }

    return { baseUrl, apiKey };
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Verify that GET /health returns 200 "ok".
 */
async function checkHealth() {
    const { baseUrl } = getConfig();
    let res;
    try {
        res = await fetch(`${baseUrl}/health`);
    } catch (err) {
        throw new Error(`OTP server unreachable at ${baseUrl}/health (${err.message}). Start server.js first.`);
    }

    const body = (await res.text()).trim();
    if (!res.ok || body !== "ok") {
        throw new Error(`OTP server health check failed at ${baseUrl}/health (HTTP ${res.status}, body: ${body}).`);
    }

    return true;
}

/**
 * Clear any previously stored OTP on the server so a stale OTP is never reused.
 */
async function clearOtp() {
    const { baseUrl, apiKey } = getConfig();
    const res = await fetch(`${baseUrl}/otp/clear`, {
        method: "POST",
        headers: {
            "x-api-key": apiKey,
        },
    });

    if (!res.ok) {
        throw new Error(`Failed to clear OTP (HTTP ${res.status})`);
    }

    return true;
}

/**
 * Poll GET /otp until an OTP is returned or timeoutMs elapses.
 * Ignores network errors and 404s while polling.
 */
async function getOtp({ timeoutMs = 120000, intervalMs = 2000, onTick } = {}) {
    const { baseUrl, apiKey } = getConfig();
    const deadline = Date.now() + timeoutMs;
    let nextPollAt = Date.now();

    while (true) {
        const now = Date.now();
        const remaining = deadline - now;

        if (typeof onTick === "function") {
            onTick(Math.max(0, Math.ceil(remaining / 1000)));
        }

        if (now >= nextPollAt) {
            nextPollAt = now + intervalMs;
            try {
                const res = await fetch(`${baseUrl}/otp`, {
                    method: "GET",
                    headers: {
                        "x-api-key": apiKey,
                    },
                });

                if (res.status === 401) {
                    throw new Error("Unauthorized: invalid API_KEY when fetching OTP");
                }

                if (res.ok) {
                    const data = await res.json();
                    if (data && data.otp) {
                        return String(data.otp);
                    }
                }
            } catch (err) {
                if (err && typeof err.message === "string" && err.message.startsWith("Unauthorized:")) {
                    throw err;
                }
                // Ignore network/transient errors and keep polling until timeout.
            }
        }

        const timeLeft = deadline - Date.now();
        if (timeLeft <= 0) {
            throw new Error(`Timed out after ${timeoutMs}ms waiting for OTP`);
        }

        const stepMs = typeof onTick === "function" ? 1000 : intervalMs;
        await sleep(Math.min(stepMs, timeLeft));
    }
}

module.exports = {
    checkHealth,
    clearOtp,
    getOtp,
};
