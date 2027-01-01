# Enjoy with Mathematics, the website of Amila Manoj's maths classes

## Run it in VS Code

1. Install Node.js 22.13 or newer from https://nodejs.org.
2. In VS Code choose **File > Open Folder** and pick this folder.
3. Open **Terminal > New Terminal** and type `npm install`. This is needed once, and again after an update that adds a library.
4. Copy `.env.example` to a new file named `.env` and write a password of 8 letters or more after `ADMIN_PASSWORD=`.
5. Type `npm start` (or press F5), then open http://localhost:3000.

Everyone logs in at http://localhost:3000/account.html. Students use their WhatsApp number. Sir types the user name `sir` and the password from step 4 (until they are changed, see **Sir's login**), and goes to his page, http://localhost:3000/admin.
Press Ctrl+C in the terminal to stop. After changing `server.js` or `.env`, stop and start again. Other files only need a page refresh.

Live Server or double-clicking a file shows the pages, but accounts, Zoom links and payment work only with `npm start`.

## What is where

| File | What it does |
| --- | --- |
| `public/details.js` | Starting values for class times, prices, contact and bank account, and the other settings |
| `public/index.html` | Home page. Anyone can see it |
| `public/account.html` | Log in for students and sir. Create account, for students only |
| `public/courses.html` | All classes. Anyone can see it without logging in |
| `public/physical.html`, `public/online.html` | Physical Classes and Online Classes |
| `public/grade.html` | The page of one grade: its colour and maths tool, class times, fee, lessons, and the 3 newest papers the visitor may open. The server makes `/grade-6.html` to `/grade-11.html` from it |
| `public/results.html`, `public/students.html`, `public/why.html`, `public/contact.html` | The other public pages |
| `public/pages.js` | Fills these pages, and their previews on the home page |
| `public/site.js` | The menu, class times and Contact page |
| `public/classes.html`, `public/classes.js` | A student's home page: next class, to do, and the last marks. It keeps this address, so phones that have the site still open it |
| `public/my-classes.html`, `public/my-classes.js` | The Classes page: each class with its countdown, fee, recordings and latest announcement, and adding a class. Old links such as `classes.html#grade-8` come here |
| `public/class-tools.js` | What these two pages share: the countdown, the Zoom button and the fee |
| `public/student.js`, `public/shell.js` | The menu of the student pages with the profile button at the top right, and the icons, question boxes and ⋯ menus they share with sir's page |
| `public/tools.js` | The pictures: a maths tool for each grade, and the pi sign. Change a drawing here. `offline.html` holds a copy of the pi sign |
| `public/profile.html`, `public/profile.js` | A student's profile: photo, QR card, name, number and password, and this month's progress |
| `public/my-photo.js` | Choosing or taking a profile photo, and moving and zooming it |
| `public/marks-graph.js` | The progress graph on the Marks page |
| `public/announcements.html`, `public/announcements.js` | A student's announcements. Opening the page marks them as read |
| `public/pay.html`, `public/thanks.html` | Payment |
| `public/privacy.html` | What the site keeps and why. Change it when the site starts keeping something new |
| `public/style.css` | Colours and layout |
| `public/words.js` | All the text of the public and student pages, in English and Sinhala. The site shows only English now |
| `public/language.js` | Finds the text, dates and times in the chosen language, for the pages and the server |
| `public/app.js` | The language button (off now), new versions, and the "Add to phone" tip |
| `public/images/logo.svg` | The logo, in the menus and at the bottom of the pages |
| `public/app.webmanifest`, `public/images/logo-*.png` | Name, colours and icons on a phone. `logo-192.png` is also the icon of the browser tab. They are pictures of `logo.svg` on white |
| `public/sw.js`, `public/offline.html` | The page shown when there is no internet |
| `HOSTING.md` | How to put the site online, update it and go back |
| `hosting.js` | Checks the settings before the site starts online, finds the visitor's address, and stops the site cleanly |
| `samples.js` | Sample albums for Our Students and sample words for Why Us, only on your own computer |
| `backup.js` | Makes the full backup and puts it back |
| `admin.html`, `public/admin.js`, `public/admin.css` | Sir's page. The list of screens, for the menu and the search box, is `SCREENS` in `admin.js` |
| `public/admin-today.js`, `public/admin-classes.js` | Today, and class times, changes and recordings |
| `public/admin-announcements.js` | Announcements on sir's page |
| `public/admin-students.js`, `public/admin-payments.js`, `public/admin-settings.js` | Students, payments with Not paid and cash, and Settings |
| `public/admin-tests.js` | The Quizzes and Marks parts of sir's page |
| `public/admin-work.js` | The Homework and Questions parts of sir's page |
| `public/admin-papers.js`, `public/admin-report.js` | The Papers part of sir's page, and the monthly reports |
| `public/admin-website.js` | Website pages on sir's page |
| `public/admin-attendance.js`, `public/admin-staff.js` | Attendance and QR cards, and assistants on sir's page |
| `public/admin-scan.js` | The QR scanner on the Attendance page. Where the browser cannot read QR codes itself (iPhone), it uses the `jsqr` library from our own server |
| `public/checkin.html` | Opens when a QR card is scanned with the phone's own camera app |
| `public/problem.html` | Shown with the reason when an address does not open, for example a class that has not started |
| `public/qr-tools.js` | Draws the QR cards as pictures, and the large QR code on the student's screen, with the `qrcode-generator` library from our own server |
| `public/papers.html`, `public/papers.js` | Past papers as cards, with grade buttons, search, year and lesson. Anyone can open it. A student sees the same cards beside the student menu |
| `public/report.html` | A student's monthly reports, for the family |
| `public/report-tools.js` | Draws the report and writes the WhatsApp summary, for the family and sir |
| `public/homework.html`, `public/questions.html` | A student's homework (all, or one with `?id=`), and their questions to sir |
| `public/photo-tools.js` | Makes photos smaller before sending, for students and sir |
| `public/quiz.html`, `public/marks.html` | A student's quizzes (all, or one with `?id=`), and their marks with a graph |
| `public/quiz-tools.js` | Draws questions and simple maths, for students and sir |
| `server.js` | Accounts, enrolling, Zoom links and payments |
| `data` | Made by the site. Holds students' details, payments, attendance, slips (`data/slips`), PDFs of past papers (`data/files`), quiz pictures (`data/pictures`), homework and question photos (`data/work`) and what sir saved on `/admin` |

## Sir's page

The menu is on the left, in three groups: Teaching, People and Site (`AREAS` in `admin.js`). On a phone it is at the bottom, and **More** has every screen. **Find a screen** finds a screen by a word, for example `bank`. Tabs at the top open the screens of one part. A red number shows where something is waiting.

| Menu | Screens |
| --- | --- |
| Today | **Scan QR cards** at the top, which opens the scanner for today's physical class, or asks which one. Four numbers that open their screens: students, this month's income, fees not paid and slips to check. Today's classes with **Start** and **Scan QR** buttons, what is waiting, the income of the last 6 months, quick actions and the next classes. The income shows as dots until the eye button is pressed, and is hidden again each time Today opens. **Finish setting up** is a bar that opens the list of what is missing. It shows until class times, fees, Zoom links, contact, bank details and the website pages are filled in |
| Classes | Class times (with fee, place and Zoom link), Cancel or move, Recordings |
| Attendance | Attendance with **Scan QR cards**, Online attendance, QR cards. Only for people with Attendance turned on |
| Students | Finds students by name, town or number, shows Paid, Not paid or Waiting for a month. The ⋯ button has the report, cash, QR card, edit, new password, adding a brother or sister, and delete |
| Payments | Payments and slips to check, Not paid, Cash |
| Learning | Quizzes, Marks, Homework, Questions, Papers |
| Announcements | Announcements |
| Reports | Monthly reports |
| Website pages | Why Us, Results, Lessons and maps, Photo albums, Contact page |
| Assistants | Assistants, Who recorded what |
| Settings | Class rules and fees, Contact details, Bank details, Login details, Backup |

- **Start** opens the Zoom link of that grade. It does not mark attendance.
- Back and refresh stay on the same screen. Leaving a form that is not saved asks first.
- **Cancel or move a class** changes one date for one grade. The student's countdown and Zoom button follow it, and the next week is normal again. **Back to normal** undoes it. The weekly time on the home page does not change.
- **Announcements** are for one grade, several grades or everyone. **Preview** shows one as students will see it, and then it can be posted. Without a last day it shows until it is deleted. Students see the newest unread one at the top of their home page, and all of them under **Announcements** (the bell at the top on a phone). Changing one does not make it unread again. Notices from before are kept here.
- **Recordings** are https links, for example YouTube or Drive. Only students enrolled in that grade now can open them. After a link opens, a student can still copy and share it.
- The site has no tutes any more. The old address `/tutes.html` goes to Past papers. If the data folder or an old backup has saved tutes, they and their files stay there and in the full backup, but the site does not show them.
- **Not paid** lists enrolled students with no payment for this month. Students whose slip is waiting are left out. Record money given by hand as cash, or the student stays in this list. The WhatsApp button only writes the reminder; sir presses send.
- **Online attendance** is marked the first time a student presses the Zoom button for a class. It does not show how long they stayed. Deleting a student also deletes their attendance.

## Website pages

Under **Website pages**, sir fills in the public pages. A part that is empty is hidden on the website, and **Finish setting up** on Today shows what is missing.

- **Why Us:** photo, degree, university, the year teaching started, number of students taught, a short message, **Why learn with us**, and a student's words. Each reason is one line: a short title, then `:` and one line about it. A new site starts with six reasons, from `public/details.js`.
- **Results:** one box for each exam, with the numbers of A, B and C passes.
- **Lessons and maps:** the lessons on each grade's page, and the Google Maps link of its physical class. When the place of a class changes, its map is removed, so add the new one.
- **Photo albums:** for Our Students. The arrows change the order. An album is hidden until sir ticks that it can be shown and that the parents gave permission. **Get that permission before posting a photo of a child, and do not write student names in the title.**
- **Samples:** `npm run samples:add` puts 3 albums with free Pexels photos on Our Students, and words such as `[Degree]` in the empty parts of Why Us, to see how the pages look. When sir fills in a part, its sample is gone. It makes a backup of the database in `data/backups` first. `npm run samples:remove` deletes them, and never anything sir added. They have a **Sample** label, and work only when `SITE_URL` is this computer (`localhost`). Online the add command stops, and samples from an old backup stay hidden.
- **Contact page:** the place and its map. Phone and WhatsApp are under **Settings > Contact details**. A card shows only when its detail is saved. **Have a question?** needs the WhatsApp number. It opens WhatsApp with the message written, and the site keeps nothing.

Days, times, places and the monthly fee come from **Classes**. The browser makes photos smaller, and the server removes the place, time and camera from them. All photos together can use 200 MB. They are in the database, so the backup has them.

The menu is written in every page of `public`, and must be the same in all of them. `npm test` checks this. The footer of the public pages is also written in each page, and must be the same in all of them. `public/site.js` adds the year, WhatsApp number, place and Store link to it, and a part that is empty stays hidden. The student pages have their own small footer, made by `public/student.js`. `public/papers.html` has both, because visitors and students use it.

## Cash payments

Under **Payments > Cash**, or **Record cash payment** behind ⋯ on a student, choose the grade, student, month, amount and date. It counts as paid at once: in Not paid, reports, totals, the student's page and the CSV. It is for class fees only, not the enrolment fee.

A mistake is not deleted. Under **Payments**, press ⋯ on it, then **Cancel payment**, and write the reason. It stays in the list as cancelled and does not count any more.

## Physical classes and QR cards

1. **Before printing**, the site must be online, with its address after `SITE_URL=` in `.env`. The address is inside each QR code, so cards printed with another address do not work. While it is still the address of your computer, the QR cards page shows a warning.
2. Under **Attendance > QR cards**, choose a grade and press **Print the cards**. **QR card** behind ⋯ on a student shows one card. Students have it in the menu of the profile button, at the top right of their pages.
3. At the class, log in on the phone. Press **Scan QR cards** on Today, or choose the grade and date under **Attendance** and press it there. The first time, the browser asks to use the camera: press **Allow**.
4. Hold each card in the frame, one after another. Nothing has to be pressed. Each result shows for about 2 seconds with the photo, name, grade, and paid or not paid. **Green:** marked present. **Yellow:** already marked. **Red:** not in this grade, an old card or an unknown code, and nobody is marked.
5. Press **Close** at the end. The camera goes off.

- The code is random. A scan marks a student only when sir, or an assistant with Attendance turned on, is logged in. Anyone else sees no name.
- A student who is not in the chosen grade is not marked, and the page says so.
- Below the camera are the count and the latest names, each with **Undo**. **Switch camera** and **Light** show only if the device has them. The sound can be turned off.
- With no internet, a yellow line shows, the card waits, and the scanner tries again. A student shows as marked only after the server has saved it.
- The camera works only on an `https` address (or `localhost`). It goes off when the scanner is closed, or when another page or app is opened. The camera picture stays on the device and is never saved or sent. The server sends a `Permissions-Policy` header that allows the camera only on the admin page, for those with Attendance, and on the student pages, for a profile photo.
- **With the phone's own camera app:** on the same page, open **Scan with the phone's own camera app instead** and press the button. Then scan each card and open the link, in the browser where you logged in. The chosen class ends after 12 hours, or when the site restarts. Press the button again.
- Names can also be ticked by hand, and a tick can be taken away.
- **Download card** in the QR card window saves the card as a PNG picture. It is made in the browser and not kept on the server. For a card in the size of a bank card, print it 54 mm wide. On an iPhone the Share list opens, with **Save Image**. If that does not work, the picture opens large, to hold and save.
- The student's screen shows the QR code large, with the name and grade under it. The picture and the printed cards have the card design with the photo. All are drawn by `public/qr-tools.js`. The band has the colour of the first grade. The phone number is not on the card.
- **Lost? Make a new card** stops the old card and its downloaded picture at once. The scanner then says **Old card**, and nobody is marked.
- Physical and online classes are separate, on this page and in the monthly report. A physical class counts only if at least one student was marked.

## Assistants

Under **Assistants**, press **Add assistant**. There can be up to 5 people, each with a phone number if sir wants. Each logs in on the Login page with their own user name and password. Everything is off until sir ticks it: attendance, payments, homework, questions, quizzes and marks, papers, announcements, classes.

- Income and payments show only to sir and assistants with **Payments**. The number of students shows only to sir.
- **Add student** on Today has the link to send to a new family, who make their own account. A brother or sister is added under **Students**.
- An assistant with Attendance also sees the students' photos there. Nobody else does.
- An assistant can never open Students, reports, Settings, login details, assistants or the backup, delete a student, or change a price. The server checks this for every address. The list is `ACCESS` in `server.js`; an address that is not in it is for sir only.
- Turning the switch off, a new password or **Delete** logs the assistant out at once. A part that is unticked closes at once too.
- **Who recorded what** shows the last 200 payments, marks and attendance, with who recorded them and when. A deleted student's name goes from this list.

## Homework

1. Under **Learning > Homework**, press **New homework**. Choose the grade, the due date and time (Sri Lanka time) and the total marks. Add instructions, a PDF or picture, or both.
2. Students open it under **Homework** in their menu and send up to 6 photos or one PDF (10 MB). They can replace their work until the due time.
3. Press **See work** to see who sent it and who did not, then **Start marking**. Zoom, rotate or drag the photo, write the mark and a comment, and press **Save and next**.

- With **Allow late work** on, a student who sent nothing can still send once after the due time. It is marked **Late**. If sir moves the due time later, work sent before the new time is not late any more.
- If a student replaces work that already has a mark, the mark and comment go and it waits for sir again.
- After a student has sent work, the grade cannot change and the due time can only be later.
- Marks go to the **Marks** page by themselves once the first one is given. A student who sent nothing by the due time shows as **Did not send** and is not in the average. One who joined the class after that shows as **Joined the class later**.

## Questions

Students press **Questions** in their menu. Each question is **New** until sir answers it. Only that family and sir can see it.

**Share with all of Grade ...** shows the question and answer to the students of that grade, without the student's name or photo. Sir can change the question's words for the grade first. Take out any name written in the question or answer. A photo sir adds to the answer is shared.

## Student profile

The **profile button** is at the top right of every student page: the photo, the first name and the grade. With more than one class, it is the grade of the next class. On a phone only the photo shows. It opens a menu with **My profile**, **QR card**, **Switch to** a brother or sister if there is one, and **Log out**. While there is no photo, the small camera on it opens **Add photo**. The profile opens only from this button, not from the menu at the side or the bottom.

Names are shown with capital first letters, on every page, in messages and in the CSV files. The saved name stays as it was typed, and that is what the edit boxes show. Places are tidied the same way: `gampaha,ganemulla` shows as Gampaha, Ganemulla.

- **Photo:** the family chooses one or takes one, and moves and zooms it inside a circle. Without a photo, the maths tool of the grade shows. The browser cuts it to 400 by 400 pixels. The server takes only a small square JPG or PNG (150 KB) and removes the place, time and camera from it.
- The photo opens only for that family, sir, and assistants with **Attendance**. It shows in **Students**, on **Edit details** of a student, in **Attendance** and when a QR card is scanned. It is never on a public page.
- To remove a photo that is not suitable: **Students**, ⋯, **Edit details**, **Remove the photo**.
- Photos are in the database, so the backup has them. Deleting a student deletes the photo.
- The small camera on the photo opens a menu: choose a photo, take a photo, or remove it.
- **My progress** shows only what the site has: attendance and homework of this month, counted as in the monthly report, the average of all marks, and this month's fee. Where there is nothing, it says "Nothing yet".
- **Name, number and password:** a family can correct a name. A new number or password needs the password used now, and is for everyone on that number. A new password logs out their other phones.
- **Brothers and sisters:** only sir can add one. Under **Students**, press ⋯ and **Add a brother or sister**, or use the same button on **Edit details**. They share the number and password. Someone who creates an account with a number that is already used is told to log in, or to ask sir on WhatsApp.

## Photos and files from students

- The browser makes photos smaller before sending. The server checks what is inside each file, allows 2 MB for a photo, and removes the place, time and camera details from it. A PDF is kept as it was sent.
- One student can keep 300 MB of photos and files, and ask 10 questions a day. One family can send 60 times an hour. Deleting old homework frees space.
- The files are in `data/work`, never in `public`. Each one opens only for sir and that family.

## Quizzes and marks

1. Under **Learning > Quizzes**, press **New quiz**. Choose the grade, when it opens and closes (Sri Lanka time) and the time limit.
2. Add questions with 2 to 5 answers. Mark the correct one with the circle. A picture and an explanation can be left out.
3. **Save draft** keeps it hidden from students, even with parts missing. **Preview** shows what students will see. **Save and publish** shows it to the students of that grade.

| Type | Shows |
| --- | --- |
| `3/4` or `[x+1/2]` | A fraction |
| `x^2` or `2^(n+1)` | A power |
| `sqrt(50)` or `√50`, `cbrt(8)` | A root, a cube root |
| `90 deg`, `pi` | 90°, π |

The buttons above the questions type these signs too.

- Each student gets one try. The server keeps the time. Closing the page does not stop it, and answers are saved as they are chosen. When the time ends, the quiz is handed in by itself. A student who starts late gets only the time left before it closes.
- The mark shows after finishing. Correct answers and explanations are sent to students only after the quiz closes.
- Once a student has started, only the title can change, and the quiz can close later. After it closes nothing can change. Use **Copy** to use it again or for another grade.
- Under **Marks**, quiz marks come by themselves. **Add a paper test** is for marks on paper. Leave a mark empty if it is not marked yet, or tick **Absent**. Absent students are not in the average.
- Students see only their own marks, on their home page and under **Marks**.

## Past papers

1. Under **Learning > Papers**, press **New paper**. Write the title, year and lesson names, choose the term or O/L, and tick the grades.
2. Add the paper as a PDF up to 10 MB or an https link. A marking scheme can be added the same way, now or later with **Edit**.
3. **Hide it until** keeps the marking scheme closed until the start of that day in Sri Lanka. Students see only the date.
4. Choose who sees the paper: students enrolled in one of its grades, or everyone, also without logging in.

The cards are newest year first. **Year** and **Lesson** show only when there is more than one to choose. A visitor who is not logged in is told when there are papers only for enrolled students, but not which ones.

Students open **Papers** in the menu. PDFs are in `data/files`, never in `public`, and the server checks every download. After a link opens, a student can still share it, so use a PDF for papers that are only for enrolled students.

## Monthly reports

1. Under **Reports > Monthly reports**, press **Open report** on a student and choose the month.
2. Write a short comment, tick **Ready** if the family can see it on their page, and press **Save**. Without **Ready**, only sir sees the report.
3. **Print or save as PDF** opens the print window. **Send on WhatsApp** opens a chat to the family's number with a short summary. Sir presses send.

- The numbers are read fresh each time, so a report that is ready changes when sir marks more homework or a payment comes in.
- Online classes count only if at least one student pressed the Zoom button. Physical classes are shown separately.
- Homework is in the month it was due. A quiz is in the month the student finished it, or the month it closed if they did not try.
- **Not paid** can be wrong if the family paid by hand and it is not recorded. Record the cash first.
- Classes, quizzes and homework from before the student enrolled are left out. If a student leaves a class, only what they did in it stays in the report.

## English and Sinhala

**The site is English only now.** To bring Sinhala back, open `server.js`, change `TWO_LANGUAGES = false` to `true`, and restart the site. Then the button is back, and what each family chose before counts again. Run `npm test` after that: it lists the newer texts that have no Sinhala yet. Add them to `public/words.js`. While it is off, new text needs only English, and the WhatsApp messages are in English.

The rest of this part is for when it is on.

The **English / සිංහල** button in the menu changes the public and student pages. The choice is kept for a year in that browser, and with the family's account. Sir's page stays in English, and so do quizzes, papers, announcements and everything sir types.

**To correct a text**, open `public/words.js`, change the Sinhala on the right, save and refresh. The top of the file shows how to correct the English. For new text on a page, add it there too. `npm test` then fails if a text is missing in either language.

The WhatsApp messages the site writes for sir are in the language the family chose. A family that has not chosen gets English.

## On a phone, like an app

This works only when the site is online with https (see **Put it online**).

- **Android:** open the site in Chrome, log in, and press **Add to phone** on the student's home page, or use **Add to Home screen** in the browser's menu.
- **iPhone:** open the site in Safari, press **Share**, then **Add to Home Screen**.
- The tip on the student's home page can be closed. It does not come back in that browser.
- With no internet, a page says so. That page is the only thing kept for offline use. Classes, marks, payments, photos and Zoom links are never kept.
- After an update, students get the new version when they open a page or come back to the app. A page where something was typed, or a running quiz, is not refreshed.

## Change class details

Sir logs in, opens `/admin` and presses **Edit** on a grade under Classes (days, times, place, fee, Zoom link). **Contact details** and **Bank details** are under Settings. The home page, countdowns, Zoom buttons and payments use the new values straight away. Pages already open need a refresh.

- `public/details.js` has only the starting values. Once sir saves a grade, that grade in `details.js` is no longer used. The same goes for contact, bank and the enrolment fee.
- A new price is for new payments only. Payments already made, and card pages already opened, keep the old amount.
- **Settings > Class rules and fees** turns the enrolment fee on or off and sets the amount. It starts off. When it is on, an account is still free, but a new student pays once, by card or bank slip, before the first enrolment. A slip counts only after sir marks it as paid. Students already in a class when it is turned on do not pay.
- `storeLink` and the other settings are still changed in `details.js`.

## How it works

- Sir's login ends after 12 hours, when he presses **Log out**, or when the site restarts. A student login never opens `/admin`.
- A student's password has 6 letters or numbers or more, and sir's has 8 or more. Very easy ones like `123456` or `password`, and the student's own phone number, are refused. Student passwords made before this rule still work.
- After 10 wrong tries for `sir`, that network waits 15 minutes. A browser where sir has logged in during the last year has its own count, so a stranger's wrong tries cannot lock it, even on the same Wi-Fi. A browser sir has never used, on the same network as the stranger, still has to wait. Restarting the site also clears this.
- Class times, physical classes and prices need no login. An account is needed only to enrol.
- One WhatsApp number and password is one family account, for up to 5 students. Only sir adds a brother or sister, on `/admin`. A family with more than one student changes between them in the menu of the profile button. Classes, countdowns, homework, questions, payments, the enrolment fee, attendance and the "Not paid" list are separate for each one. A student can enrol in as many grades as they like.
- On `/admin`, **Delete** removes one student only. The number and password go when the last student is deleted. **New password** is for everyone who shares the number. **Edit** corrects a name, town, age or number.
- The Zoom button opens 15 minutes before the class. Until then the link is not in the page at all. Sir pastes the links on `/admin`.
- Settings in `public/details.js`: `openMinutesBefore` and `feeBeforeZoom` (off).
- A student who knows the password can change it on the Profile page. If a student forgets it, sir presses **New password** on `/admin` and sends it on WhatsApp.
- A detail that is empty is hidden, or shows as "will be added soon".

## Card payment

1. Sir applies at https://payments.lk. Approval usually takes a few working days.
2. Put the test key from Dashboard > Developers in `.env`.
3. Pay with a test card from https://payments.lk/developers. Expiry 01/39 is approved and 05/39 is declined.
4. On payments.lk, add the webhook address `https://YOUR-SITE/api/webhook` and copy its secret to `.env`.
5. When it all works, change to the live key and the live webhook secret.

## Bank transfer

payments.lk does not document bank transfer, so the site does it. The student sends the money, then adds a photo of the slip. The browser makes a large photo smaller first. Sir looks at it on `/admin` and presses **Mark as paid**. Check that the money is in the account first, because a slip can be faked.

## Put it online

Follow **[HOSTING.md](HOSTING.md)**: Railway, the domain amilamanoj.lk, every setting, updates, and going back after a bad update.

- Online (on Railway, or when `SITE_URL` is an internet address), the site does not start with a weak or missing `ADMIN_PASSWORD`, a wrong `SITE_URL`, or no volume. It says what to fix. On your own computer these checks are off.
- On Railway, all data goes on the volume by itself. On any other host, set `DATA_DIR` to a folder that stays between restarts, and `TRUST_PROXY=1` if there is a proxy in front of the site.
- `public/privacy.html` says that Railway hosts the site. Change it there and in `public/words.js` if you move to another host.
- Never put `data`, `.env` or a backup on GitHub (`.gitignore` already keeps them out).

## Sir's login

Sir changes the user name and password under **Settings > Login details**. All other devices are logged out. The password is kept hashed in the database. From then on, `sir` and `ADMIN_PASSWORD` in `.env` no longer work.

**Forgot the password?** On the computer that runs the site, open a terminal in this folder and type:

```
npm run reset-login
```

It shows the user name and a new random password. The site can keep running, and older logins end at once. Log in with it, then set your own password under **Login details**. Anyone who can run commands on that computer can do this, so keep that computer safe.

Putting back an old backup also puts back the login from that day.

## Backup

**Settings > Backup > Download full backup** saves everything in one `.tar` file: the database and all slips, PDFs, quiz pictures, homework and question photos. It holds students' details, so keep it private. **Download only the database** is smaller, for slow internet, and has no uploaded files.

To put a full backup back: copy it into the `data` folder, name it `restore.tar`, and stop and start the site. For a database-only backup the name is `restore.db`. The file is checked first, and a damaged one changes nothing. The data from before is kept in `data/before-restore-...`, so delete that folder once you see that everything works. For the site online, see [HOSTING.md](HOSTING.md).

The first start after family accounts were added changes the database. Before that, the site saves the old one in `data/backups`. It has students' details in it, so delete it once you see that everything works.

## Tests

`npm test` checks accounts, the Classes page and its old links, the profile page with its progress numbers, and who can open a student's photo, changing and recovering sir's login, families (only sir adds a brother or sister, a family sees and changes only its own students), the change of an older database, sir's login (visitors and students are refused on every admin address, strangers cannot lock sir out), class details, the enrolment fee, enrolling, Zoom links, cancelled and moved classes, announcements (who sees each one, unread ones, and old notices), recordings, that tutes cannot be added and saved ones are kept, attendance, quizzes (time, one try, hidden answers, pictures), homework (due time, late work, replacing, marks), past papers (who can open them, hidden marking schemes), cash payments, QR cards, the QR scanner and physical attendance, which pages may use the camera, assistants (every admin address against each part), monthly reports (numbers, and only for that family once ready), questions and sharing, photo checks and location data, marks, the website pages (what sir can type, albums, photos, who can see them), the not paid list, downloads and payments against a stand-in for payments.lk. `test/hosting.test.js` checks what the site needs online: the settings, the port and the volume, visitors' addresses behind the proxy, https, health, stopping cleanly, Sri Lanka time, and the full backup with putting it back. `test/words.test.js` checks that every text is there in English and Sinhala, the language choice, that every page has the same menu, and the phone app: only the no internet page is kept.

The font is Archivo: 900 for main headings and card titles, 700 for smaller headings and buttons, 600 for the menu at the top, 500 for other menus and labels, 400 for normal text. Kalam is only for the short line under the main heading of the public pages (`.intro` in `style.css`), and Noto Sans Sinhala is for Sinhala. All are on our own server, licence in `public/fonts/OFL.txt`.
