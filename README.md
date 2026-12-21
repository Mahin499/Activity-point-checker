# PointUp KTU

PointUp is an independent personal activity tracker for the KTU 2024 curriculum. AI assessment and issuer confirmation are separate from official university credit. Keep the original evidence.

## Run the app

Use Node 26 and npm. In a new checkout, copy `.env.example` to `.env.local` once and preserve existing local values.

```powershell
npm ci
npm install -g appwrite-cli@latest
appwrite client --endpoint="<your-appwrite-endpoint>" --project-id="<your-appwrite-project-id>"
appwrite login
npm run seed
.\scripts\appwrite-setup.ps1
.\scripts\sfa-migrate.ps1
npm run dev -- --port 3001
```

Open http://localhost:3001. Configure `NEXT_PUBLIC_APPWRITE_ENDPOINT`, `NEXT_PUBLIC_APPWRITE_PROJECT_ID`, `NEXT_PUBLIC_SITE_URL`, and server-only `APPWRITE_API_KEY` from `.env.example` in `.env.local` (pointing to your Appwrite Cloud project and endpoint). Create a long-lived `APPWRITE_API_KEY` in Appwrite Console (**Settings -> View API keys -> Create API key**) with `sessions.write`, `users.read`, `users.write`, `rows.read`, `rows.write`, `files.read`, and `files.write` scopes. Never hardcode or commit keys or project IDs. Configure the server-only Groq key and vision model from `.env.example`, and set `GROQ_SEARCH_MODEL=openai/gpt-oss-120b`.

The database `pointup` (`TablesDB`: `students`, `scans`, `events`, `research`, `issuers`, `limits`, `rules`, `roles`, `ledger`) and private storage bucket `certificates` are provisioned via `scripts/appwrite-setup.ps1`. All tables keep empty client permissions (`rowSecurity: false`) so only server routes using `APPWRITE_API_KEY` access records, while `certificates` enforces per-file `Permission.read(Role.user(uid))`. Use `npm run seed` to generate `tmp/appwrite-public.json` before `scripts/appwrite-setup.ps1` upserts public catalog rules and events.

For an aggregate read-only point ledger summary (counts and totals by group and status without student IDs or PII):

```powershell
node --env-file=.env.local scripts/assessment-summary.mjs
```

## Staff Faculty Advisor setup

For an existing PointUp project, sign into the Appwrite CLI, check the project ID and run only `.\scripts\sfa-migrate.ps1` from PowerShell 7. It creates missing private tables and checks existing permissions. It never clears student data, sessions, uploaded files or ledger rows. The database must already contain the base PointUp tables. Use `node tests/appwrite.mjs` to check anonymous access.

- `faculty`, `sfa_codes`, `assignments` and `rosters` contain advisor identities, code lookup hashes, one active assignment per student and the reverse index. Roles are in the existing server-only `roles` table.
- `verifications` contains each student's current review records. Each review is also stored on the student entry for the shared rule engine. `verification_history` and `sfa_audit` record submissions, decisions, evidence references and administrative changes. The original files stay in private Appwrite Storage. Decisions, ledger, history and student notices commit together in a TablesDB transaction.
- `sfa_inbox` stores the last 100 faculty notices. Active browser tabs refresh every 20 seconds and on focus. Sign out when leaving a shared device.

### Faculty registration and administrator approval

1. From **Faculty (SFA) → Register as faculty** at `/login?faculty=1`, enter a new institutional email and verify the Appwrite OTP. Enter full name, college, department, designation, faculty ID, password and password confirmation. If interrupted, use **Sign in with OTP** under Faculty to resume. Existing student accounts keep their roles.
2. The private `faculty_applications` table stores the application and decision. `faculty_ids` reserves a normalized staff number at the selected college, including the ASIET shorthand. Only a verified applicant may submit an application. Pending and rejected applicants see their status and cannot read student files, link students or review certificates.
3. To bootstrap the registration administrator, identify a **dedicated** enabled, email-verified Appwrite user with a full name, no student record and no assigned role. A trusted administrator can register an ordinary account and sign out immediately after verifying email, before saving a student profile. Independently verify the person's authority. Copy their Appwrite user ID from Auth and run this once from a trusted workstation with the server key in the ignored `.env.local`.

```powershell
node --env-file=.env.local --import tsx scripts/faculty.ts authorize-admin "<verified-admin-user-id>"
```

4. The administrator signs in via **Faculty (SFA)** to see the registration queue. Only a dedicated `faculty_admin` account has this access. The opportunity publisher role carries no registration privileges. Before approving, compare the email, identity, appointment, college and number against institutional records. Rejection requires an explanation and releases the ID reservation. Disable the Appwrite account to suspend access.
5. Approval rechecks the verified Appwrite identity and atomically records the decision, SFA role, profile, random 64-bit linking code and audit record. Approval status refreshes automatically. The advisor can use **Copy Code** on their dashboard. A code cannot authenticate a session.
6. Students go to **Profile → Staff Faculty Advisor**, verify the code and confirm the displayed college, department and name. Eight attempts per ten minutes are allowed per student. The check compares the saved college name with the faculty record. It does not authenticate enrollment with a university registry. Linking routes older pending certificates without another upload. Existing confirmed records keep their credit.

Only a trusted operator can transfer a linked student. Verify the new advisor and student identity, then record a reason. The command checks the same college and retains all prior decisions.

```powershell
node --env-file=.env.local --import tsx scripts/faculty.ts reassign "<new-faculty-user-id>" "<student-user-id>" "<reason>"
```

### Review and points

New provisional estimates and eligible activities whose handbook evidence explicitly calls for an SFA enter the queue. Other eligible activities keep the normal tracker workflow. Blue points count toward confirmed progress, amber estimates appear separately and red rejections remain in history at zero. Official KTU credit remains separate.

Open **Certificate Verification** to check the original and supporting files. Category corrections use compatible classifier candidates from the same group. Document the evidence for changes and any required KTU approval. Preview the award before approving. The server recomputes current balances, eligibility and duplicate checks on final submission. Faculty cannot enter a point amount. If more evidence is requested, the student opens **Certificates → Edit**, appends files, and runs the AI check on the full set. Completed decisions are locked.

### Check and deploy

Run `npm run check`, `npm run lint`, `npm test`, `npm run test:profile` and `npm run build`. For an opt-in integration test, use a provisioned test project with Chrome installed and a production build served on port 3001. Set `NEXT_PUBLIC_SITE_URL=http://localhost:3001` for build and start. In a second shell run the following commands.

```powershell
$env:SFA_LIVE="1"
node --env-file=.env.local --import tsx tests/sfa-live.ts
```

To exercise the registration flow with temporary Appwrite accounts, also run the following commands.

```powershell
$env:REGISTRATION_LIVE="1"
node --env-file=.env.local --import tsx tests/registration-live.ts
```

The registration test uses the server SDK to issue a fresh real Appwrite OTP for an isolated test address and binds it to a signed browser challenge. It exercises the OTP verification endpoint, application, approval, login, code generation and student linking. Inbox delivery requires a separate check with a working institutional mailbox. Never log authentication tokens.

The certificate test creates isolated temporary Appwrite identities and private images, supplies synthetic cached scan results and exercises the real application endpoints and browser. It removes its fixtures on exit. It does not send images to Groq.

Apply the migration first. Keep the existing Vercel project and configure production `NEXT_PUBLIC_SITE_URL` to the exact HTTPS origin, plus the Appwrite and Groq variables above. Keep `APPWRITE_API_KEY` and `GROQ_API_KEY` server-only. Push the tested main branch to the connected GitHub repository, check the deployment for that commit, or run `npx vercel deploy --prod` from the linked project if automatic deployment is disabled. Check that signed-out `/faculty` redirects to faculty login and `/api/faculty` returns 401.

## Account and evidence handling

Appwrite handles six-digit email verification / OTP tokens (`createEmailToken`), recovery OTP (`createRecoveryOTP`), password login, and optional Google OAuth2 (`NEXT_PUBLIC_APPWRITE_GOOGLE=true` with exact callback URL `/api/auth/callback`). Server routes enforce shared rate limits in the `limits` table (`PointUpDB.throttle`) and verify email delivery before wider rollout. The server derives profile email from the verified Appwrite identity. A new student starts with an empty ledger. B.Tech students can select S1–S8. The admission date determines the year. The college name determines whether the ASIET industrial visit rules apply. PointUp explains any industrial visit policy conflict alongside its estimate. Recommendations prioritize the largest remaining group deficits and respect category caps.

Uploaded documents use file IDs owned by the authenticated user via `Permission.read(Role.user(uid))` and verified by `ownedFile` before server reads or Groq processing. JPEG, PNG and unlocked PDF uploads are limited to 6 MiB each, 12 PDF pages and six files per claim. Local OCR uses Tesseract and PDF.js. After consent, Groq [vision](https://console.groq.com/docs/vision) extracts facts from the selected documents. A claim covers one activity and its supporting documents. Eligible and qualifying provisional claims save cleanly. Local OCR and manual entries alone cannot award points. Keep external processing disabled for documents you lack permission to share.

For rules requiring a level, [Groq browser search](https://console.groq.com/docs/tool-use/built-in-tools/browser-search) receives filtered public event fields only. One pass searches official publications and registration eligibility. Another searches indexed LinkedIn posts without opening profiles or signing in. Dates are optional for searching. Posts need a matching name, host and edition or year before they contribute. Only canonical post references, disclosed institutions and geographic summaries are retained.

### Participation estimates

PointUp uses conservative estimates when official event scope is missing. Distinct colleges spanning three Kerala districts suggest state reach, three Indian states suggest national reach and two countries suggest international reach. These thresholds are app heuristics. An authoritative event source takes precedence. The scanner distinguishes explicit certificate scope, independent confirmation and provisional estimates. A matching notice can supplement a certificate. The ledger gives eligible records priority and limits provisional points to the remaining cap. Qualifying Rule 2.3 participation with campus evidence supports a 2-point minimum estimate. Unknown scope without campus evidence shows the remaining possible range. Organizer promises never override handbook rules.

Appwrite shares event-level research in `pointup.research` by an edition-specific key. Authoritative results expire after seven days and provisional results after one day. Unconfirmed searches can be retried after a minute. On sign-in the authenticated reassessment endpoint (`/api/reassess`) uses previously consented private scans and shared evidence to refresh prior assessments in place without making external searches. Files without a usable cached extraction can be rechecked in the scanner with consent.

QR codes and verification links are references. The app never fetches arbitrary certificate URLs. Only a matching active record in the restricted `issuers` table can establish issuer verification. Populate this registry only from authoritative issuer data, including the exact document hash, HTTPS reference, issuer, holder, serial, title and date. No third-party issuer feed is bundled.

The server recomputes eligibility and points from the authenticated student's cached document scans using `lib/assessment.ts` and `lib/engine.ts`. Group targets are 40 each for regular, 30 for lateral entry and 20 for PwD. Surplus in another group cannot cover a gap. The rules use the supplied KTU handbook and ASIET IV guidelines.

Administrators publish source-checked opportunities (`roles` table `"admin"`). Set the original source, eligibility, official registration URL and dates. Include the published approval list and hours for approved courses. General recommendations are handbook categories. Live listings age out after 30 days or their deadline. Planned registrations generate in-app reminders during the last seven days. Read state is private to the student.

## Classifier and 2024 rules

The server uses a 63-class TF-IDF and multinomial logistic regression model. Groq supplies the activity, parent event, issuer, achievement and evidence. The candidate list combines model suggestions with evidence-based alternatives. The handbook controls the award and shared limits. Rule 2.1 carries a conditional 20 points for a national technical festival. Rules 2.1–2.4 share 40 points. A national hackathon participation certificate cannot earn Rule 3.15 prize points.

- [Structured rules](ml/rules.json) include handbook PDF pages, evidence, synonyms, point schedules and scope limits. Regenerate with `npm run seed`. Keep existing versions when migrating.
- [Training data](ml/train.psv) and [context examples](ml/context.psv) contain 301 synthetic excerpts. [Evaluation data](ml/test.psv) has 73 held-out excerpts spanning all 63 categories. The [evaluation](ml/evaluation.json) reports the standalone model's rankings. These results do not establish real-world certificate accuracy, authenticity or KTU approval.
- To reproduce, install scikit-learn 1.8.0 in a Python environment, run `python ml/train.py`, then `npm test`. Vercel uses exported weights and TypeScript inference. The model contains no student records. The Flowvision fixture uses a fictional holder and retains only public event context.

## Antigravity

Configure your Appwrite Cloud project ID and endpoint in `.env.local` and ignored `appwrite.config.json`. Merge this entry into `mcpServers` in `~/.gemini/config/mcp_config.json` and `~/.gemini/antigravity/mcp_config.json`, preserving existing entries:

```json
"appwrite": { "serverUrl": "https://mcp.appwrite.io" }
```

Restart Antigravity, authorize the connection via OAuth in the Appwrite MCP prompt, and verify `appwrite_get_context` and `pointup` database access before making changes. See the [Appwrite Antigravity MCP docs](https://appwrite.io/docs/tooling/ai/agents/antigravity.md).

## Test and release

```powershell
npm run lint
npm run check
npm test
npm run test:profile
npx playwright-core install webkit
node tests/navigation.mjs
npm run build
node --env-file=.env.local tests/appwrite.mjs
npm run model
npm run vision
npm run test:research
npm run test:participation
$env:TEST_SITE = "https://pointup-ktu.vercel.app"
node tests/production.mjs
npm run browser
```

The Appwrite unit tests use `tests/appwrite-memory.ts` to exercise `PointUpDB`, transactions, optimistic concurrency, role isolation, bucket permissions, research caching, notifications, and ledger calculation without touching production data. The profile browser test exercises setup, saving, reloading and editing in Chrome against `PointUpDB`. The Flowvision Chrome test exercises Rule 2.1 provisional points, OCR corrections, dashboard totals, and automatic conversion. `tests/appwrite.mjs` checks live anonymous denial on Appwrite Cloud tables and storage. The vision script sends three synthetic certificates to Groq and consumes quota. The research test uses a synthetic certificate for a real event, consumes live Groq vision and search quota and requires a matching published source. Never run interactive write tests with a real student's account.

Before opening registration to students, test signup and inbox receipt, resend, expired codes, password and Google login, recovery, session refresh and logout. With two dedicated accounts verify cross-account denial for API data and private storage. Confirm zero initial points, upload and edit evidence, check automatic credit, evidence requests, duplicates and category balances, download reports and check that deletion removes the object. Verify an actual phone camera and PWA installation. Never paste credentials or verification codes into chat.

### GitHub & Vercel

The Vercel project is `pointup-ktu` under the personal workspace. Production variables are configured separately from Git. In a new checkout run `npx -y vercel link --project pointup-ktu`. Configure `NEXT_PUBLIC_APPWRITE_ENDPOINT`, `NEXT_PUBLIC_APPWRITE_PROJECT_ID`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_APPWRITE_GOOGLE`, `APPWRITE_API_KEY`, `GROQ_API_KEY`, `GROQ_MODEL`, and `GROQ_SEARCH_MODEL` in Vercel. Keep `APPWRITE_API_KEY` and `GROQ_API_KEY` sensitive. Register exact web platforms (`localhost` and production domain) in Appwrite Console. Use `npx -y vercel deploy --prod` after testing. See [Vercel environment variables](https://vercel.com/docs/cli/env).

## Previous data

No legacy student records should be deleted blindly without owner verification. Keep imports isolated and re-verify owners through Appwrite Auth before migrating historical student records, checking counts, per-group totals, private file hashes and cross-account isolation.
