# GAT Auto Login (Android)

Phone version of the GAT Auto Login Chrome extension (v2.2).

**First launch:** the app asks for your USN, date of birth and which website to open
(Student Portal, Parent Portal, OE Portal or E-Results). After that it opens the site and signs you in.

- Header: back, home, reload (left), GAT logo (tap = switch website), settings (right)
- Footer: one line credit
- Student portal: auto sign-in + "select for all questions" feedback panel
- Settings: change details, default website, auto sign-in on/off, "ask me every time", clear data
- Updates: pop-up with "Update now". After 7 days it becomes required.
- Colours: logo navy #2E2C75 and gold #D8C820

Needs Android 10 or newer.

## Native Parent and E-Results screens (website is not shown)
A hidden browser inside the app signs in and reads the pages; the app shows its own screens.

- **E-Results:** the app loads the security code image, you type it, then see the exam list, then the
  result (SGPA, CGPA, credits, every course). "Download marksheet (PDF)" creates a Provisional Grade Card
  in your Downloads folder. "Download official copy" appears if the site offers a print link.
- **Parent portal:** signs in with USN + date of birth, then shows overall attendance, courses below 80%,
  fees status and every course with attendance and CIE marks. "Progress report" opens the printable report.
- Student and OE portals still open as websites.

The result pages were built from the text you shared, not the page source. If a screen says it could not
read a page, tap "Open the website instead" and send the page's HTML so the reader can be matched exactly.
The generated PDF has no photo, father's name or full branch name, because those are not on the result pages.

## Notifications (Settings > Notifications)
- **New results published:** pick your branch and semester; checks the public results list every ~30 min.
- **Attendance below 80%** and **New CIE marks:** checked whenever you open the app, and in the background about
  every 2 hours (best effort, Android may delay it). The first check only saves a copy, so you are not flooded.
- **App updates:** notified when a newer version is released.
- If the background sign-in fails once (wrong date of birth), it stops trying until you change your details.
- Android 13+ asks for permission the first time. Use "Send a test notification" to check it works.

## Steps
See UPDATES.md (one-time setup, first install, releasing updates).
