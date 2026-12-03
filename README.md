# GAT Auto Login (Android)

Phone version of the GAT Auto Login Chrome extension (v2.2).

**First launch:** the app asks for your USN, date of birth and which website to open
(Student Portal, Parent Portal, OE Portal or E-Results). After that it opens the site and signs you in.

- Header: back, home, reload (left), GAT logo (tap = switch website), settings (right)
- Footer: one line credit
- Student portal: auto sign-in + "select for all questions" feedback panel
- Parent portal: "Create Report" button, opens the progress report (Print / Save as PDF works)
- E-Results: fills USN + date of birth and signs in (see note below)
- Settings: change details, default website, auto sign-in on/off, "ask me every time", clear data
- Updates: pop-up with "Update now". After 7 days it becomes required.
- Colours: logo navy #2E2C75 and gold #D8C820

Needs Android 10 or newer.

## E-Results note
The e-results page could not be inspected while building, so the app finds the login boxes by
their ids, names and placeholders (date box, dd/mm/yyyy dropdowns or one text box). If the page has a
captcha, the app fills USN and date of birth and you type the captcha. If it does not fill properly,
send the login form's HTML and the autofill can be matched exactly.

## Steps
See UPDATES.md (one-time setup, first install, releasing updates).
