# GAT Auto Login: full process

## A. One-time setup (about 15 minutes)

1. Create a PUBLIC repository on GitHub named  gat-auto-login  (empty: no README, no .gitignore).
   If your username or repo name is different, edit REPO in
   app/src/main/java/com/bhuvan/gatlogin/Updater.java  ->  REPO = "username/repo".

2. Push this folder (run inside the folder that contains `app` and `.github`):
       git init
       git branch -M main
       git add .
       git commit -m "GAT Auto Login app"
       git remote add origin https://github.com/Bhuvan-A-R/gat-auto-login.git
       git push -u origin main
   (If asked to sign in, use your username and a personal access token as the password.)

3. Signing key. You can REUSE the key you made for the VTU app (same release.jks, same four secret values),
   a key can sign many apps. To make a new one:
       keytool -genkeypair -v -keystore release.jks -alias gat -keyalg RSA -keysize 2048 -validity 10000
   Keep release.jks OUTSIDE the project and back it up. If you lose it, nobody can update.

4. Turn the key into text:
   Windows PowerShell:  [Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\AndroidSigning\release.jks")) | Set-Clipboard
   Mac / Linux:         base64 -w0 release.jks

5. GitHub repo > Settings > Secrets and variables > Actions > New repository secret. Add four:
       KEYSTORE_B64        (the text from step 4)
       KEYSTORE_PASSWORD   (keystore password)
       KEY_ALIAS           (the alias: vtu if reusing, gat if new)
       KEY_PASSWORD        (key password)

## B. First release and install

1. GitHub repo > Actions > "Release APK" > Run workflow. Version 1.0.0, note "First version". Wait about 5 minutes.
2. Repo > Releases > v1.0.0 > download gat-auto-login.apk.
3. Send it to your phone and install it (allow "Install unknown apps" for the app you opened it from).
4. Open the app. It asks for USN, date of birth, and which website.

## C. Every update after that

1. Change the code, then:
       git add .
       git commit -m "what changed"
       git push
2. Actions > Release APK > Run workflow > new version (1.0.1) and a short note.
3. Phones with the app show "Update available" the next time it opens.
   After 7 days the pop-up has no "Remind me later" and cannot be dismissed.

## D. Build in Android Studio instead (for testing)
Open this folder, wait for Gradle sync, press Run with your phone connected (USB debugging on).
A build made this way is signed with a different key, so uninstall it before installing a release APK.

## E. If a build fails
Open the failed run in the Actions tab, copy the red error text, and send it over.
