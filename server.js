require("dotenv").config();
const express = require("express");

const API_KEY = process.env.API_KEY;
const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_SMS_SENDER = (process.env.ALLOWED_SMS_SENDER || "").trim();
const OTP_TTL_MS = 120000;

if (!API_KEY) {
    console.error("Missing API_KEY in environment");
    process.exit(1);
}

const app = express();

app.use(
    express.json({
        verify: (req, _res, buf) => {
            req.rawBody = buf.toString("utf8");
        },
    })
);

let latestOtp = null;

function requireApiKey(req, res, next) {
    const key = req.headers["x-api-key"];
    if (!key || key !== API_KEY) {
        return res.status(401).json({ error: "Unauthorized" });
    }
    next();
}

/**
 * Attempt to recover { sender, message } when MacroDroid sends unescaped
 * newlines or double quotes inside the JSON "message" field.
 */
function tryParseLenientSmsBody(rawBody) {
    if (typeof rawBody !== "string") {
        return null;
    }

    const escapedNewlines = rawBody.replace(/\r/g, "\\r").replace(/\n/g, "\\n").replace(/\t/g, "\\t");
    try {
        const parsed = JSON.parse(escapedNewlines);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            return parsed;
        }
    } catch {
        // Fall through to regex extraction for unescaped quotes in message
    }

    const match = rawBody.match(/^\s*\{\s*"sender"\s*:\s*"([^"]*)"\s*,\s*"message"\s*:\s*"([\s\S]*)"\s*\}\s*$/);
    if (match) {
        return { sender: match[1], message: match[2] };
    }

    return null;
}

function handleSms(req, res) {
    const { sender, message } = req.body || {};

    if (typeof message !== "string") {
        return res.status(400).json({ error: "Message is required" });
    }

    if (ALLOWED_SMS_SENDER) {
        const allowed = ALLOWED_SMS_SENDER.toLowerCase();
        const senderMatches = typeof sender === "string" && sender.toLowerCase().includes(allowed);
        const messageMatches = message.toLowerCase().includes(allowed);
        if (!senderMatches && !messageMatches) {
            console.log("SMS ignored: sender/text not allowed");
            return res.status(403).json({ error: "SMS sender not allowed" });
        }
    }

    const match = message.match(/\b\d{4,8}\b/);
    if (!match) {
        console.log("SMS received, but no OTP found");
        return res.status(400).json({ error: "OTP not found" });
    }

    latestOtp = { otp: match[0], sender: typeof sender === "string" ? sender : "", time: Date.now() };
    console.log("SMS received, OTP stored");
    return res.json({ success: true });
}

app.get("/health", (_req, res) => {
    res.status(200).send("ok");
});

app.post("/sms", requireApiKey, handleSms);

app.get("/otp", requireApiKey, (_req, res) => {
    if (!latestOtp || Date.now() - latestOtp.time > OTP_TTL_MS) {
        latestOtp = null;
        return res.status(404).json({ error: "OTP not available" });
    }

    const otp = latestOtp.otp;
    latestOtp = null;
    console.log("OTP retrieved");
    return res.json({ otp });
});

app.post("/otp/clear", requireApiKey, (_req, res) => {
    latestOtp = null;
    console.log("OTP cleared");
    return res.json({ success: true });
});

app.use((err, req, res, next) => {
    if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
        if (req.path === "/sms" && req.headers["x-api-key"] === API_KEY) {
            const recovered = tryParseLenientSmsBody(req.rawBody);
            if (recovered) {
                req.body = recovered;
                return handleSms(req, res);
            }
        }
        console.log("Invalid JSON received");
        return res.status(400).json({ error: "Invalid JSON" });
    }
    console.error("Unexpected server error");
    return res.status(500).json({ error: "Internal server error" });
});

app.listen(PORT, "0.0.0.0", () => {
    console.log(`OTP API running on port ${PORT}`);
});
