# The website

The public website where tutors read about the app and open it: the home page (`index.html`), a
privacy policy and terms of use (both drafts), and a page for addresses that do not exist (`404.html`).
It goes online with the web app, which sits under `app/` on the same address: Log in and Start free
open it there (`app/#/login`, `app/#/signup`).

Plain HTML and one stylesheet in the web app's look (its graphite grey and one azure blue for what to press,
its Geist fonts, its soft cards).
No scripts, no cookies, no tracking, no build step, and nothing on any page moves. Light and dark
follow the visitor's phone or computer, and every app picture has a dark copy.

## Look at it locally

```powershell
python -m http.server 8099 --directory website
```

Then open http://127.0.0.1:8099/.

## Still to fill in

Everything still to be filled in is marked on the pages: `FILL-IN` in the text, shown in orange.

1. **The plan prices.** Basic and Pro say "Price soon", as the app does, until their prices are set
   in the developer app (Settings, Plans); a comment in the Pricing section says what to write then.
2. **The contact email**, in the footer of every page (a comment on the home page, until there is one)
   and in the privacy policy and terms.
3. **The privacy policy and terms** (`privacy.html`, `terms.html`). They are drafts. They describe
   what the app really does, checked against the code, and leave every decision (refunds, the law,
   parents' consent, how long payment records are kept, who runs the business) as a `FILL-IN`. Have
   a lawyer check them before tutors sign up, then remove the orange "Draft" box.
4. **The names in the pictures.** The app pictures show the sample names of the app's screen tests (a
   tuition called Priya Maths Classes, a student called Harini Venkatesh, and so on), which date from
   the app's first design work. Make sure none of them is a real person before publishing.
5. **The product's name** is AnyTutor (chosen on 24 November 2026). To change it,
   `node tools/rename-product.mjs "New Name"` renames the apps, the server's messages and these
   pages in one go, and `--check` says whether they agree.

## Online, with the web app

`.github/workflows/web-app.yml` puts this folder on Cloudflare Pages together with the web app: these
pages at the address itself and the app under `app/`. Every push to main that touches the website or
the app updates the dev site, https://dev.anytutor.pages.dev (kept out of search engines by Cloudflare);
the live one, https://anytutor.pages.dev (up since 29 November 2026), is a run started by hand. This
README stays out of the upload.

`404.html` carries its own styles, so it still looks right for a missing address deep inside the
site. Its link back to the home page is relative, which is right for an address one level down.

## Redraw the pictures

The pictures of the app on these pages are of the web app (`web/`), taken in a browser, in light and in dark:

- On a computer (`desk-home-*`, `desk-group-*`, since 25 November 2026): Home, and 10th Maths on its
  Students tab. A window of 1440 × 900 drawn at twice the size and scaled to 2400 × 1500.
- On a phone (`phone-paper-check-*`, `phone-student-test-*`, `phone-student-page-*`, since 26 November):
  a paper after AI has read it, a student writing a test, and a student's page for the tutor. A phone
  405 wide and 900 high, drawn at 8/3 the size and scaled to 540 × 1200.

The sample tuition of the phone app's screen tests (`app/test/shots/screens_test.dart`) stands in for the
server's replies, and the clock is set to Tuesday 24 November, 6:30 pm. The scripts that take them are
kept with the startup's notes, not here.

`tutor-home-*`, `paper-check-*`, `student-test-*` and `student-page-*` are the phone app's own screens,
which the repository's README shows; these pages do not use them. After the phone app's screens change,
draw them again (in `app/`: `SHOTS=1 flutter test test/shots/screens_test.dart`), then:

```powershell
python tools/website-pictures.py
```

It needs Python with Pillow. It cuts each phone screen to 1080 × 2400 from the top, scales it to 540 wide,
and copies the web app's icon (`web/public/icon-*.png`) and the fonts here.

## What the pages claim, and where it was checked (28 November 2026)

Checked against the web app in `web/`, which the website opens, and against the server's code in `api/`.
Re-check these when the app changes. None is ahead of the web app now: the three it lacked (QR codes, the price
before every AI job, deleting a tuition from a Google login) were added on 28 November.

- **Runs in a browser, nothing to install:** the web app, under `/app/` (the main README, "The web version"), on a
  computer, a tablet or a phone. A window at least 900 wide gets the sidebar (`--breakpoint-desk` in
  `web/src/styles.css`). The page no longer offers the Android app: its download link waits for a release
  (`tools/release-app.ps1`).
- **Photos, or a PDF of up to 20 pages:** Make tests takes pictures and PDFs, up to 20 pages a paper
  (`MAX_PAPER_PAGES` in `web/src/lib/pictures.ts`), and says to put the answer key at the end
  (`web/src/pages/tutor/make.tsx`). Its picture button asks the browser for any picture (`accept="image/*"`); what a
  phone's browser then offers, the camera among it, has not been tried on a phone.
- **English, Hindi and Tamil papers; a printed answer key comes first; two AI models answer and a third settles a
  tie:** the server. AI marks only the answers the paper does not print (`api/src/routes/papers.ts`), with a
  tiebreak model when two disagree (`api/src/lib/groq.ts`, `api/src/lib/votes.ts`). The screens are in English;
  the questions stay in the paper's language (`api/src/lib/text.ts`).
- **Choose which students write a test:** a test's settings offer its whole group or chosen students
  (`web/src/pages/tutor/test-editor.tsx`). A test made from a paper goes to the whole group, and can be changed
  there afterwards.
- **What waits for the tutor:** AI answers that disagree, a figure AI needs, a part it could not read (a paper's
  page; the labels are in `web/src/lib/papers.ts`).
- **Opening and closing times, a time limit, and mixing the questions up for each student:** a choice, so "if you
  choose" ("Shuffled for each student" in Make tests, and a switch in a test's settings).
- **Marks and the right answers as soon as a student hands in** (Make tests, a test's settings and the student's
  Home say so).
- **Fix an answer once and everyone is marked again:** a test's page ("A new right answer marks every test handed
  in again").
- **The student page:** average marks, weakest chapters, tests written and missed (`web/src/pages/tutor/student.tsx`).
- **Students make their own accounts**, with a username and password or with Google (`web/src/pages/auth.tsx`,
  `web/src/components/google.tsx`), and ask to join with the tuition's code or a group's or course's link
  (`web/src/pages/tutor/joining.tsx`); a tutor lets them in. The app keeps no email address
  (`api/src/lib/google.ts` keeps only Google's account number and the name).
- **QR codes** (the home page's "Invite students with a link or a QR code" and its FAQ, and the terms): Invite
  students, on a group's or course's page, and Link and QR code on Invite students, show the link's QR code and save
  it as a 1080 × 1350 picture with the group's name, the tuition and the code to type, as the Android app does
  (`web/src/pages/tutor/class-page.tsx`, `web/src/components/qr.tsx`). Read back from the screen and the saved
  picture on 28 November by a reader written from the QR standard; not yet scanned with a phone. The link opens the
  server's page, which offers the web app first where the API has `WEB_APP_URL` set (on dev since 28 November, on live since 29 November),
  then the Android app and the code to type in Join a tuition.
- **Other tutors** are added in Settings, each with a login of their own.
- **Plans:** Free (20 students, 1 tutor, ₹20 of AI to start), Basic (100 students, 3 tutors, ₹300 of AI a month) and Pro (300 students, 10 tutors, ₹900 of AI a month), from `api/migrations/040_plans.sql`. Sizes and prices are set in the developer app (Settings, Plans); **the Pricing section's plan prices are FILL-INs until they are set there**, and when anything changes, change the Pricing section too. A plan is paid for by UPI, for 1, 3, 6 or 12 months (`PLAN_MONTHS` in `api/src/lib/plans.ts`).
- **AI prices:** ₹2.40 a page, ₹0.60 a question, ₹0.40 a worked solution (`credit_*_paise` in the developer app's AI credit settings).
- **The price before every AI job** (the Pricing section and the terms): Make tests shows what the pages cost and
  what is left after them before AI reads any (`web/src/pages/tutor/make.tsx`, `web/src/lib/price.ts`). A credit
  that does not cover them all is said, with how far it goes and where more AI comes from; AI then reads until it
  runs out, and the button is off only when the credit pays for no page. (The Android app refuses to start instead.) A paper's page prices the pages not
  read yet before Read with AI or Try again, and so does a paper that stopped in Make tests. Writing questions and
  worked solutions show their price before they start (`web/src/pages/tutor/chat-test.tsx`,
  `web/src/pages/tutor/solutions.tsx`). Not priced again: a paper opened with pages left carries on reading at once,
  the work its tutor saw priced when it started; and finding the answers costs nothing (only pages are charged,
  `api/src/lib/credit.ts`).
- **No top-ups:** AI credit is not sold on its own; more AI comes with a bigger plan or the plan's next month (`plans_only` in `api/src/routes/credit.ts`).
- **Unused AI does not carry over:** each plan month tops the credit up to the plan's AI, not on top of what is left
  (`refillPlanCredit` in `api/src/lib/plans.ts`). When a plan ends the tuition is on Free again and nothing is
  deleted (the same file).
- **Only finished work is charged:** a page is charged in the same step that saves its questions (`api/src/lib/credit.ts`).
- **The owner can delete the tuition** from Settings, with their password, or from a Google login by choosing the
  same Google account again, which the server checks as it checks a student deleting their account
  (`POST /teacher/tuition/delete` in `api/src/routes/tuition.ts`). The app shows the credit that will be lost and a
  plan that ends with it, and waits while a plan payment is still to be checked (`DeleteTuitionPage` in
  `web/src/pages/tutor/settings.tsx`). The Android app still asks for a password, so a Google-login owner deletes
  the tuition in the browser.
- **Not claimed:** push notifications (they need Firebase, which is not set up) and particular classes or boards.

The privacy policy's facts come from the database tables and the server's code: no email addresses,
phone numbers or IP addresses are kept; passwords are kept as salted hashes; sign-in records
are deleted after 90 days and server error records after 30. That deletion runs whenever the
developer app shows its Overview tab (`GET /admin/overview`), the tab it opens on, so it happens
each time you open the developer app.

Its paragraph on the web app comes from a record of every site the built web app asked for anything
(28 November 2026): signed out on the pages to log in and sign up, then as a tutor with a PDF picked, and as
a student, on each of their main pages. Besides its own site and the server, it asked only Google, for the
sign-in button (`accounts.google.com`, `ssl.gstatic.com`). The code loads that button on those two pages, and
when a student's account or a tuition is deleted from a Google login (`GoogleAgain` in
`web/src/components/google.tsx`); nothing else in the built app names another site to load from.
