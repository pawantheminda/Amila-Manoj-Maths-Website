# Put the site online with Railway

The site runs on Railway, comes from GitHub, and opens at `https://amilamanoj.lk`. Do the parts in order. It takes about an hour, and then up to a day of waiting for the domain.

Checked against Railway's documentation on 30 December 2026. If a button has another name now, look for the closest one.

**You need**

- the GitHub account that has this project
- a bank card for Railway. Use the **Hobby** plan (5 US dollars a month, more if the site uses a lot). The free plan has too little space
- the login of the `.lk` domain, at https://www.domains.lk
- a free Cloudflare account, https://dash.cloudflare.com. Railway needs a DNS service that lets a name without `www` point to it, and Cloudflare does

**Never** put `.env`, the `data` folder, a password or a backup on GitHub or in a chat.

## 1. Make the site on Railway

1. In VS Code, commit and push all changes to GitHub.
2. Open https://railway.com, log in with GitHub, and choose the Hobby plan.
3. Press **New Project > GitHub repo**, and pick `Amila-Manoj-Maths-Website`. Let Railway see the repository if it asks.
4. The first start fails with "The site did not start". That is right: the settings are not there yet.

## 2. Add the volume (do not skip this)

The volume is the disk that keeps the students, payments and all uploaded files. An update or a restart does not change it.

1. In the project, right-click an empty place and choose **Volume**. Pick the service of the site.
2. Write `/data` as the mount path.

The site finds the volume by itself. Without a volume it does not start, so data is never lost by mistake.

## 3. Write the settings

Click the service, open **Variables**, and add these with **New Variable**:

| Name | What to put there |
| --- | --- |
| `SITE_URL` | `https://amilamanoj.lk` with no slash at the end |
| `ADMIN_PASSWORD` | A new password for sir, 12 characters or more. Three or four words that do not belong together are good. Names, "maths" and "password" with numbers are refused |
| `RAILPACK_NODE_VERSION` | `24` |
| `RAILWAY_DEPLOYMENT_DRAINING_SECONDS` | `15`. Gives the site time to finish before an update |
| `PAYMENTS_LK_SECRET_KEY` | The key from payments.lk, **Dashboard > Developers**. `sk_test_...` for trying, `sk_live_...` for real money. Leave this setting out if there is no card payment yet |
| `PAYMENTS_LK_WEBHOOK_SECRET` | On payments.lk, add the webhook address `https://amilamanoj.lk/api/webhook`, and copy the secret it gives. A live key needs this |

Do **not** add `PORT`, `DATA_DIR` or `TRUST_PROXY`. Railway gives the port, and the site knows the rest.

To hide a value for good, press the three dots next to it and choose **Seal**.

Then open **Settings** of the service:

| Setting | Value |
| --- | --- |
| Custom Start Command | `node server.js` |
| Healthcheck Path | `/health` |
| Region | Southeast Asia (Singapore), the nearest one |
| Serverless | Off |
| Replicas | 1 |

Press **Deploy** in the bar with the waiting changes. Open **Deployments** and the newest one, and read its log. It must say **Website running at https://amilamanoj.lk**. If it says "The site did not start", it also says which setting to fix.

## 4. Connect amilamanoj.lk

**Move the DNS to Cloudflare**

1. On Cloudflare, press **Onboard a domain**, write `amilamanoj.lk`, and choose the Free plan. It shows two name servers.
2. Log in at https://www.domains.lk, open your domain, and choose **Edit Records** with the type **Name Server**. Remove the old name servers and add the two from Cloudflare. If you cannot find it, write to hostmaster@domains.lk.
3. Wait until Cloudflare shows the domain as **Active**. It can take a day.

**Join it to Railway**

4. On Railway: service > **Settings > Public Networking > Custom Domain**. Add `amilamanoj.lk`. It shows two records, a **CNAME** and a **TXT**.
5. On Cloudflare: **DNS > Records**. Remove old A, AAAA or CNAME records for `@` and `www`. Then add both records from Railway:
   - CNAME: name `@`, target as Railway shows it, Proxy **on** (orange cloud)
   - TXT: name and value exactly as Railway shows them
6. Do steps 4 and 5 again for `www.amilamanoj.lk`, with the CNAME name `www`. The site sends `www` visitors to `https://amilamanoj.lk`.
7. On Cloudflare: **SSL/TLS** > set the mode to **Full**. Not Flexible, and not Full (strict).
8. Wait until Railway shows a green tick for both names. It can take up to 72 hours, but it is often quick.

## 5. Check it

1. Open `https://amilamanoj.lk/health`. It must show `{"ok":true}`.
2. Open `https://www.amilamanoj.lk`. The address must change to `https://amilamanoj.lk`.
3. Log in as `sir`, and set your own user name and password under **Settings > Login details**.
4. Make a test student on a phone with mobile data, and send a bank slip and a homework photo.
5. On Railway, press the three dots of the newest deployment and choose **Restart**. The student, slip and photo must still be there. Then delete the test student.
6. Print QR cards only now, because they have the address of the site in them.

## 6. Bring the data from your computer (only if you have real data there)

1. On your computer, open **Settings > Backup** on sir's page and press **Download full backup**.
2. Put it on Railway as in **Put a backup back** below.

The login of sir comes with the backup, so use the one from your computer.

## Backups

Do both:

- **Railway, by itself:** click the volume or the service, open **Backups**, and turn on **Daily** and **Weekly**.
- **Your own copy, once a week:** sir's page > **Settings > Backup > Download full backup**. It has the database and all slips, PDFs, homework, questions and pictures. Keep it private, not in this folder and not on GitHub.

Railway stops a download after 15 minutes. If a big backup does not finish on slow internet, use a faster connection.

### Put a backup back

This replaces everything on the site with what is in the backup.

1. Install Railway's tool once. In the VS Code terminal:
   ```
   npm i -g @railway/cli
   railway login
   railway link
   ```
   Pick this project and the service of the site.
2. Look at the volume. You must see `site.db` in the list:
   ```
   railway volume files list /
   ```
3. Send the backup there. Write the real path of your file, and keep the name `/restore.tar`:
   ```
   railway volume files upload "C:\path\to\your-backup.tar" /restore.tar
   ```
4. On Railway, **Restart** the newest deployment. The log says **The backup is back**.

The site checks the whole file first. If it is damaged, the log says **The backup was NOT put back**, and nothing changes. The data from before stays in a folder named `before-restore-...` on the volume. It uses space and has students' details in it, so delete it with `railway volume browse` when you see that all is well.

A backup of only the database goes back the same way, with the name `/restore.db`. The uploaded files stay as they are.

On your own computer: put the file in the `data` folder, name it `restore.tar`, and stop and start the site.

## Update the site

1. Try the change on your computer: `npm test`, then `npm start`.
2. If the update is large, download a full backup first.
3. Commit and push to GitHub. Railway puts it online by itself. The site is away for a short time, so do not update during a class or a quiz.
4. Look at **Deployments**. The newest one must be green. Open the site.

Changing a setting in **Variables** needs **Deploy** too.

## Go back if an update breaks the site

1. On Railway, open the service > **Deployments**.
2. Find the last one that worked. Press its three dots, choose **Rollback**, and confirm.
3. Open the site and check it.
4. Correct the code on your computer before you push again, because the next push goes online. To take back the last commit: `git revert HEAD`, then push.

On the Hobby plan this works for updates from the last 72 hours. For an older one, use `git revert`.

A rollback brings back the code **and the settings** of that day. It does not bring back data: students and payments stay as they are now. If the data is wrong, put a backup back.

## If something is wrong

| What you see | What to do |
| --- | --- |
| "The site did not start" in the log | Fix the settings it names, and press Deploy |
| "Application failed to respond" | Read the log. Check that the start command is `node server.js`, and that `PORT` is not in Variables |
| Too many redirects | On Cloudflare, set SSL/TLS to **Full** and the proxy of both CNAME records to on |
| 404 from Railway on the domain | The TXT record is missing or wrong |
| Sir forgot the password | `railway ssh -- node server.js reset-login` shows a new one. The first time, it asks to add an SSH key |
| The volume is almost full | Delete old `before-restore-...` folders, or make the volume larger in its settings |
