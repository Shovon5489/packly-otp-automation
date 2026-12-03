# Packly QA Sign-Up, Login & SMS OTP Automation

Automates Packly QA (`https://qa-ecommerce.packlybd.com/`) sign-up, login, forgot-password OTP reset, and negative/OTP validation tests using Playwright and a local Express OTP server.

## Project Structure

- `server.js` — Express server (`POST /sms`, `GET /otp`, `POST /otp/clear`, `GET /health`)
- `otp-helper.js` — Reusable OTP client (`checkHealth()`, `clearOtp()`, `getOtp()`)
- `packly-helpers.js` — Shared Playwright helpers (HTTP Basic Auth, CAPTCHA check, modal/OTP/login helpers, failure artifacts)
- `signup.js` — Sign-up & registration flow (`npm run signup`)
- `login.js` — Registered user login flow (`npm run login`)
- `forgot-password.js` — Forgot password with OTP reset + login verification (`npm run forgot-password`)
- `test.js` — Negative & single-use OTP tests (`npm test`)
- `test-expired.js` — Expired OTP test (`npm run test:expired`)
- `test-otp-flows.js` — Resend OTP and 3x wrong OTP tests (`npm run test:resend`, `npm run test:wrong-otp`)
- `test-data.json` — Disposable test data (`password`, `newPassword`, etc.)
- `.env.example` — Template for required environment variables

## Setup

1. **Install dependencies**:
   ```bash
   npm install
   npx playwright install chromium
   ```

2. **Create `.env`** from `.env.example`:
   ```bash
   copy .env.example .env
   ```
   Set `API_KEY`, `PORT`, `OTP_SERVER_URL`, `PACKLY_BASE_URL`, `TEST_PHONE`, `ALLOWED_SMS_SENDER`, `QA_AUTH_USER`, and `QA_AUTH_PASS`.

3. **Allow inbound port `3000` in Windows Firewall** (PowerShell as Administrator):
   ```powershell
   netsh advfirewall firewall add rule name="OTP API" dir=in action=allow protocol=TCP localport=3000 profile=any
   ```

## Commands

Start the OTP server first in its own terminal:
```bash
npm run server
```
Verify it is healthy:
```bash
curl http://localhost:3000/health
```

Run automation flows:
- **`npm run signup`** — Full sign-up & registration for an unregistered `TEST_PHONE` (checks `/health`, waits 60s + 1 `Resend OTP` retry if needed, saves screenshot/trace to `artifacts/` on failure).
- **`npm run login`** — Logs in with `TEST_PHONE` and `password` from `test-data.json`.
- **`npm run forgot-password`** — Clicks `Forgot Password?`, verifies SMS OTP, sets `newPassword`, verifies login with `newPassword`, and swaps `password` and `newPassword` in `test-data.json`.

Run tests (wait at least 60s between SMS-sending test runs, max 2 SMS in a row):
- **`npm test`** — Runs blank-phone, blank-password, wrong-password, and server OTP single-use tests (0 real SMS).
- **`npm run test:expired`** — Requests an OTP, waits 125s for expiry, and checks that the expired OTP is rejected.
- **`npm run test:resend`** — Requests an OTP, waits for `Resend OTP`, verifies a new OTP arrives and the old one is rejected.
- **`npm run test:wrong-otp`** — Enters a wrong OTP 3 times and logs the site's error/lockout behavior.

To watch the browser UI instead of running headless:
```powershell
$env:HEADLESS="false"; npm run login
```

## Troubleshooting

- **PC IP changed after router restart**: Run `ipconfig` on Windows, update the MacroDroid HTTP POST URL (`http://<PC_IP>:3000/sms`), or set a router DHCP reservation.
- **MacroDroid killed in background (OriginOS / Android)**: Enable **Autostart**, set battery usage to **Allow background power usage / Unrestricted**, and ensure **SMS** permissions are granted.
- **No OTP arrives**: Check MacroDroid log, phone Wi-Fi, and PC IP.
- **`403 SMS sender not allowed`**: Clear or adjust `ALLOWED_SMS_SENDER` in `.env`.
- **Failure artifacts**: Check `artifacts/` for failure screenshots and Playwright traces (`npx playwright show-trace artifacts/<trace>.zip`).
