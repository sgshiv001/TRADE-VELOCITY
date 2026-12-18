# TradeVelocity

<img src="docs/assets/tradevelocity-icon.png" width="72" height="72" alt="TradeVelocity silver TV logo">

TradeVelocity is a paper trading simulator we built for our Advanced Data Structures and Algorithms project at Bennett University. Start with ₹10 lakh in virtual funds, place limit orders, and see how the shared order book handles each fill. PostgreSQL saves your live account across the web, Windows, and Android. All trading is simulated.

[Open the live app](https://gettradevelocity.onrender.com/app) · [Create an account](https://gettradevelocity.onrender.com/signup) · [Sign in](https://gettradevelocity.onrender.com/login) · [Downloads](#downloads) · [Project website](https://sgshiv001.github.io/TRADE-VELOCITY/)

![TradeVelocity 2.1.2 trading terminal with a sample shared order and historical market data](docs/assets/trading-preview.webp)

## Create an account and sign in

1. Open the signup page and enter a username, password, and an email address you can access. Select **Send email code**. [Create an account](https://gettradevelocity.onrender.com/signup)
2. Enter the six-digit code within 10 minutes and select **Verify and create account**. Check your spam folder if the message is missing.
3. Use your verified email or username and password to open the same account. Existing accounts without a verified email can use their username. [Sign in](https://gettradevelocity.onrender.com/login)

The live Render backend sends signup codes through Google Apps Script. The sender account's quota is 100 email recipients per day. Code requests and resends draw from that shared quota, and new signup emails can pause when it runs out. On 17 December 2026, a production test confirmed delivery to Gmail, registration with the code, and sign-in to the same workspace using the verified email. [Google sending quotas](https://developers.google.com/apps-script/guides/services/quotas) · [Developer setup](docs/tradevelocity-2.0.md#email-signup-verification)

## Try a paper trade

1. Sign in and follow or skip the first-run tutorial. You can reopen it from **Help**.
2. Open **Explore Markets** and select a stock to see its chart, timestamped reference price, and **Shared trader orders**. Choose **Buy** or **Sell** to enter a limit order. Use the action on a bid or offer to match that order at its displayed price.
3. Check **Orders**, **Trade history**, and **Portfolio** to see what filled, what remains open, and how the fill changed your virtual balance.

To check syncing, open the same stock from a second trader account in another browser profile or on another device. Both screens show the open quantities. Ask your teammate to sell some shares directly into your bid, then fill or cancel the remainder. A fully filled order leaves the shared book and appears under **Orders → Completed**. The [two-account walkthrough](https://sgshiv001.github.io/TRADE-VELOCITY/#shared-orders) has the steps.

Open **Crypto Markets** to view USD spot prices and daily candles from Kraken for BTC, ETH, SOL, XRP, ADA, and DOGE. Crypto limit orders use the same virtual INR balance as stocks. The ticket shows the coin amount per lot and the INR price per lot.

## What you can explore

| Area | What you can do |
| --- | --- |
| Trading terminal | Open the chart, ticket, and shared book together. On phones, Buy and Sell stay at the bottom of the screen and open the ticket for the selected instrument. Orders show open, partially filled, filled, and closed states. |
| Market research | Browse supported NSE stocks and chart intraday quote observations or adjusted daily history. The terminal shows the quote source and timestamp and labels older quotes and refresh failures. |
| Portfolio and funds | See spendable cash, cash reserved for open buys, and transfer activity together. Review a virtual top-up or withdrawal before confirming. |
| Profile | Open your account from the avatar to edit your display name and see your username and verified email. |
| Appearance | Use the sun or moon in the top bar to switch between light and dark mode. |
| AI Analyst and Assistant | Explore technical indicators, view forecast ranges when available, and get explanations of the evidence. |

The [matching engine](src/stock_engine/) uses heaps for best-price lookup, AVL trees for ordered depth, FIFO queues at each price, hash tables for order lookup, and a Fenwick tree for volume queries. The [architecture notes](docs/architecture.md) explain the trade-offs and complexity. This is an educational simulator with no brokerage connection.

## Downloads

| Device | Open or download | Preview details |
| --- | --- | --- |
| Web | [Open TradeVelocity](https://gettradevelocity.onrender.com) | The free host may take a moment to wake up. |
| Windows x64 | [Download TradeVelocity 2.1.3](https://github.com/sgshiv001/TRADE-VELOCITY/releases/download/v2.1.3/TradeVelocity-2.1.3-Windows-x64.exe) | Standalone portable EXE that waits for the live server at startup. Choose View → Offline demo to use the bundled engine. The build is unsigned. |
| Android | [Download TradeVelocity 2.1.3 for Android](https://github.com/sgshiv001/TRADE-VELOCITY/releases/download/android-v2.1.3/TradeVelocity-2.1.3-Android.apk) | Native bottom tabs open the live workspace, orders, portfolio, and profile. Requires Android 7.0 or later and an internet connection. |

The web and Android order tickets offer Intraday and Long term limit orders. The choice is saved in Orders. Close Intraday positions yourself. The simulator also supports cancelling resting shares and withdrawing available virtual funds.

Double-click the EXE. For your live account, choose **Continue in browser** and approve the displayed code. For the local exercise, choose **View → Offline demo**. The [downloads page](https://gettradevelocity.onrender.com/download) links the checksum and release notes.

## Run it locally

Use Python 3.10+, Node.js 22, and pnpm 11.25.0. From the repository root in PowerShell:

~~~powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[app,test,postgres,accounts]"
pnpm install --frozen-lockfile
pnpm build:web
$env:TRADEVELOCITY_WEB_DIR = Join-Path (Get-Location) 'apps/web/out'
.\.venv\Scripts\python.exe scripts/browser_test_server.py --port 8804
~~~

Open `http://127.0.0.1:8804` for the local practice workspace. See [hosted setup](docs/hosted-workspace.md) for PostgreSQL and connected accounts, and the [2.0 release guide](docs/tradevelocity-2.0.md) for staging and deployment.

Run the Python tests with `.\.venv\Scripts\python.exe -m pytest -q` and the shared client tests with `pnpm test:shared`. [GitHub Actions](https://github.com/sgshiv001/TRADE-VELOCITY/actions) shows current build and test results.

## Team

We are **Hash Syndicate**. We built TradeVelocity together and focused on these areas of the project.

| Member | Project contribution |
| --- | --- |
| Shivanshu Gupta | Project concept, application design, core order-matching engine, and admin dashboard |
| Aditya Verma | Backend development, database integration, and support for app operations |
| Sourabh Gupta | Trading frontend development and testing of order placement and execution |
| Harshit Sharma | AI feature development and model training for the in-app assistant |

[Team page](docs/team.md) · [Evaluation results](docs/evaluation.md) · [AI calibration](docs/ai-calibration-report.md) · [Development log](docs/development-log.md) · [MIT license](LICENSE)
