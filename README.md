# MeroNotes — Student Notebook (local Wi-Fi edition)

MeroNotes is a simple student-friendly notebook. It runs on your laptop and lets your phone see the same notes over your home Wi-Fi. Your files stay in the project's `data` folder. There is no Supabase, cloud account, cloud database, or `.env` setup.

## What's included

- Login code: `0489`
- Separate subjects: IIT, Digital Logic, Mathematics, Physics, and C Programming
- No separate title is needed. Each saved question becomes its own note heading.
- Both the question and answer/solution are required before a note can be saved. There is no separate title field.
- Add optional PDF or image attachments (up to 30 MB)
- Search, edit, delete, and reopen saved questions and answers
- Full-page reading mode for the question and answer, with larger/smaller text and browser full-screen mode
- Light mode and dark mode, with your choice remembered on each device
- Live math preview while typing. Type fractions as `1/2`, `3/4`, `(x+1)/(x-2)`, `1/(x+2)` or `(a+b)/2`; they display as stacked fractions with the numerator above the denominator. Type powers as `x^2`. No LaTeX commands are needed for ordinary fractions.
- Automatic rolling backups of the previous notes file are kept in `data/backups/` (up to 10 versions).
- Notes are saved to `data/notes.json`; attachments are saved to `data/uploads/`.

## Run it on Windows

1. Download and extract the ZIP into a new folder, for example `C:\MeroNotes-New`.
2. Open that folder in File Explorer. Open the folder that contains `package.json` (not the outer download folder).
3. Click the File Explorer address bar, type `cmd`, and press Enter.
4. Run these commands:

   ```bat
   npm install
   npm start
   ```

5. Keep the terminal window open. It prints the address for your laptop and the Wi-Fi address for your phone.
6. On your laptop, open `http://localhost:3000` in Chrome or Edge.
7. Connect your phone to the same Wi-Fi and open the phone URL printed in the terminal.
8. Enter `0489` to open the notebook.

**Start it with `npm start` or `npm run dev`.** Both commands launch the same local server.

## Important: keep existing notes

If you have already saved notes in an older MeroNotes folder, stop the old server with `Ctrl + C`. Copy the old folder's entire `data` folder into the new project folder, replacing the new empty `data` folder if one exists. This keeps both `notes.json` and uploaded PDFs/images. Do not delete the old folder until you have checked that your notes appear in the new version.

## If the old screen still appears

The browser may have cached the older page. After starting the new version, press `Ctrl + Shift + R` on your laptop. On a phone, close and reopen the browser tab. The updated service-worker cache has a new version name, so it should replace the older app shell.

## Windows Firewall and Wi-Fi

The first time Node.js runs, Windows may ask whether to allow network access. Allow Node.js on **Private networks** so your phone can connect. Do not allow public-network access on a network you do not trust. Both devices must be on the same Wi-Fi, and the laptop must stay on with `npm start` running while the phone uses the notebook.

## Backup

Stop the server with `Ctrl + C`, then copy the entire `data` folder somewhere safe. To restore your notes, put that saved `data` folder back into the project and start the app again.

The `0489` code is a simple access gate, not strong security against someone with direct access to your laptop or project files. Use MeroNotes on a trusted private Wi-Fi network.
