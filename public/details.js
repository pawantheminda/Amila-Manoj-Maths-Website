/*
  STARTING VALUES FOR SIR'S DETAILS.
  Sir changes the class details, contact and bank account on the /admin page. Once he saves a grade there,
  that grade here is no longer used. The same goes for "Contact and bank", "Settings" and "Website pages". Everything else is changed only here.
  Type between the "quotes" and save.
  Anything left empty is hidden on the site, or shows as "will be added soon".
*/
const DETAILS = {
  // Contact. Write WhatsApp with 94 and no + or spaces, for example "94771234567".
  whatsapp: "",
  phone: "",            // as people should read it, for example "077 123 4567"
  facebook: "",         // full link, starting with https://
  youtube: "",          // full link, starting with https://

  // Top of the page
  students: "",         // for example "500+"

  // Why Us page. Sir changes these, the results, lessons, maps, place and photos under "Website pages" on /admin.
  degree: "",
  university: "",
  startYear: "",        // the year teaching started
  message: "",          // a short message from sir
  // Why learn with us: a short title, then : and one line about it
  reasons: [
    "Live Zoom classes: Join from home with one button.",
    "Physical classes: Learn face to face.",
    "Recordings: Watch a lesson again.",
    "Quizzes and marks: See progress after every quiz.",
    "Homework checked: Send a photo and get it marked.",
    "Ask questions: Ask when a step is not clear."
  ],
  quote: "",            // what a student said
  quoteName: "",

  // Results page, one for each exam: { year: 2025, exam: "O/L", sat: "", a: "", b: "", c: "", note: "" }
  results: [],

  // Contact page
  place: "",
  placeMap: "",

  // Lessons of each grade and the map of its physical class: { 8: { lessons: ["Fractions"], map: "https://..." } }
  about: {},

  // Classes. Everyone can see these without logging in.
  // Online class: day "Friday", start "16:00", end "18:00" (24 hour clock, Sri Lanka time). The countdown uses these.
  // price is for a month, for example "2,000".
  // Physical class: hallDay "Saturday", hallTime "8.00 AM to 10.00 AM", hall "Town, institute name".
  // If a grade has no physical class, write hall: "none".
  classes: {
    6:  { day: "", start: "", end: "", price: "", hallDay: "", hallTime: "", hall: "" },   // for example day: "Saturday", time: "4.00 to 6.00 PM", price: "2,000"
    7:  { day: "", start: "", end: "", price: "", hallDay: "", hallTime: "", hall: "" },
    8:  { day: "", start: "", end: "", price: "", hallDay: "", hallTime: "", hall: "" },
    9:  { day: "", start: "", end: "", price: "", hallDay: "", hallTime: "", hall: "" },
    10: { day: "", start: "", end: "", price: "", hallDay: "", hallTime: "", hall: "" },
    11: { day: "", start: "", end: "", price: "", hallDay: "", hallTime: "", hall: "" }
  },

  // Enrolment fee, paid once by each student before the first enrolment. Sir turns it on under Settings on /admin.
  // Creating an account is always free.
  enrolFeeOn: false,
  enrolFee: "",         // for example "500"

  // The Zoom button opens this many minutes before the class. Sir adds the links on the /admin page.
  openMinutesBefore: 15,

  // Write true to keep the Zoom button closed until this month's fee is paid.
  feeBeforeZoom: false,

  // Bank account for transfers. Students see this on the payment page.
  bank: {
    bankName: "",
    branch: "",
    accountName: "",
    accountNumber: ""
  },

  // The Store button appears in the menu only when a link is written here.
  storeLink: ""
};
