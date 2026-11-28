/* ============================================================
   ODERO PRODUCTIONS PORTAL — data.js

   Two things live here:

   1. ODERO_SEED: the dropdown lists used across the portal. These are
      settings, not records: changing a word here changes it everywhere.
      Records already saved with an old value keep it.

   2. ODERO_DEMO: the made-up clients, projects, invoices and so on that
      fill the portal while it runs without a database. Every name,
      email and number below is invented. Dates are worked out from
      today, so the demo always looks current.

   Change a demo record, then bump ODERO_DEMO.version so browsers that
   already opened the portal pick up the new demo instead of their
   saved copy.
   ============================================================ */

window.ODERO_SEED = {

  // The project pipeline, in order. The client's progress stepper
  // walks these left to right, so order is meaningful.
  statuses: ["Booked", "Shoot scheduled", "Shot", "In edit", "Review", "Delivered"],

  projectTypes: ["Event coverage", "Brand film", "Interviews & testimonials", "Social content", "Photography"],

  // Task categories. "Post" is the content-posting schedule.
  taskTypes: ["Shoot prep", "Edit", "Post", "Admin", "Invoice", "Other"],

  // Who an event or task is for. "Both" is offered too; blank means anyone.
  team: ["Christopher", "Crew"],

  // Standalone calendar entries (anything not driven by a project)
  eventTypes: ["Shoot", "Meeting", "Recce", "Edit day", "Away", "Personal", "Other"],

  // Content planner
  postPlatforms: ["Instagram Reel", "Instagram Post", "LinkedIn", "TikTok", "YouTube", "Other"],
  postStatuses: ["Idea", "Drafted", "Ready", "Posted"],

  // CRM: where someone is, in order, and what sort of contact they are
  contactStatuses: ["To contact", "Messaged", "Replied", "In talks", "Client", "Not now"],
  contactKinds: ["Business", "Events & venues", "Agency", "Charity", "Founder", "Media", "Other"],

  // Ledger categories. The expense list loosely follows the HMRC
  // self-assessment headings, so the yearly total maps onto the form.
  txCategories: {
    income: ["Shoots & retainers", "Photography", "Licensing", "Other income"],
    expense: ["Equipment", "Equipment hire", "Software & subscriptions", "Travel & fuel",
              "Insurance", "Marketing", "Phone & internet", "Training", "Fees & admin",
              "Other expense"]
  }
};

(function () {
  "use strict";

  // A date this many days from today, as YYYY-MM-DD
  function d(days) {
    var t = new Date();
    t.setHours(12, 0, 0, 0);
    t.setDate(t.getDate() + days);
    return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0");
  }

  // Fixed ids so records can point at each other
  var C = {
    law: "11111111-0000-4000-8000-000000000001",
    summit: "11111111-0000-4000-8000-000000000002",
    physio: "11111111-0000-4000-8000-000000000003",
    build: "11111111-0000-4000-8000-000000000004"
  };
  var P = {
    summit: "22222222-0000-4000-8000-000000000001",
    summitSocial: "22222222-0000-4000-8000-000000000002",
    lawFilm: "22222222-0000-4000-8000-000000000003",
    lawInterviews: "22222222-0000-4000-8000-000000000004",
    physio: "22222222-0000-4000-8000-000000000005",
    build: "22222222-0000-4000-8000-000000000006",
    buildPhotos: "22222222-0000-4000-8000-000000000007"
  };

  var TERMS_NOTE = "\n\nStandard terms and usage licence apply (payment within 14 days, one round of changes per video, " +
    "licence for your own channels once paid). Full terms are in the agreement sent with this contract.";

  window.ODERO_DEMO = {
    version: 1,

    clients: [
      { id: C.law, name: "Harbour & Vale Solicitors", kind: "Law firm", contactName: "Priya Shah", email: "priya@harbourvale.example", phone: "01903 000 101" },
      { id: C.summit, name: "Southdown Business Summit", kind: "Conference", contactName: "Tom Ellis", email: "tom@southdownsummit.example", phone: "01273 000 202" },
      { id: C.physio, name: "Brightwater Physio", kind: "Healthcare", contactName: "Megan Hart", email: "megan@brightwaterphysio.example", phone: "01903 000 303" },
      { id: C.build, name: "Coastline Building Co.", kind: "Construction", contactName: "Dan Moore", email: "dan@coastlinebuild.example", phone: "07700 900 404" }
    ],

    projects: [
      { id: P.summit, clientId: C.summit, title: "Summit 2026 highlights film", type: "Event coverage", status: "In edit",
        shootDate: d(-9), deadline: d(5), notes: "Two cameras. Keynote recorded in full, highlights film of 2 to 3 minutes, 3 vertical cutdowns." },
      { id: P.summitSocial, clientId: C.summit, title: "Speaker cutdowns for LinkedIn", type: "Social content", status: "Review",
        shootDate: d(-9), deadline: d(2), reviewLink: "https://example.com/review/summit-speakers",
        notes: "Six 30-second clips, one per speaker, subtitled." },
      { id: P.lawFilm, clientId: C.law, title: "Who we are: firm film", type: "Brand film", status: "Shoot scheduled",
        shootDate: d(8), deadline: d(24), notes: "Homepage film. Office in Worthing, partners and two associates on camera." },
      { id: P.lawInterviews, clientId: C.law, title: "Client testimonial interviews", type: "Interviews & testimonials", status: "Delivered",
        shootDate: d(-40), deadline: d(-27), deliveryLink: "https://example.com/delivery/harbour-vale-testimonials",
        notes: "Three client interviews, 60 to 90 seconds each." },
      { id: P.physio, clientId: C.physio, title: "Clinic tour and team intros", type: "Social content", status: "Booked",
        shootDate: d(19), deadline: d(33), notes: "Half-day shoot. Vertical edits for Instagram and a short clinic tour." },
      { id: P.build, clientId: C.build, title: "Seafront apartments: build progress", type: "Brand film", status: "Shot",
        shootDate: d(-3), deadline: d(12), notes: "Drone not included. Monthly site visit, this is visit two." },
      { id: P.buildPhotos, clientId: C.build, title: "Completed project photography", type: "Photography", status: "Delivered",
        shootDate: d(-55), deadline: d(-48), deliveryLink: "https://example.com/delivery/coastline-photos", notes: "40 edited photos." }
    ],

    invoices: [
      { clientId: C.law, number: "OP-1041", amount: 1450, status: "paid", issued: d(-27), due: d(-13), paidDate: d(-15),
        items: [{ description: "Client testimonial interviews (3 people)", qty: 1, price: 1250 }, { description: "Extra edit: combined film", qty: 1, price: 200 }],
        notes: "Thank you, it was a pleasure filming with the team.", payment: "Bank transfer to: Odero Productions\nSort code: 00-00-00\nAccount number: 00000000" },
      { clientId: C.build, number: "OP-1042", amount: 650, status: "paid", issued: d(-48), due: d(-34), paidDate: d(-36) },
      { clientId: C.summit, number: "OP-1043", amount: 1200, status: "paid", issued: d(-30), due: d(-16), paidDate: d(-20),
        items: [{ description: "Summit 2026 coverage: 50% deposit", qty: 1, price: 1200 }] },
      { clientId: C.summit, number: "OP-1044", amount: 1200, status: "unpaid", issued: d(-2), due: d(12),
        items: [{ description: "Summit 2026 coverage: balance", qty: 1, price: 1200 }] },
      { clientId: C.law, number: "OP-1045", amount: 900, status: "unpaid", issued: d(-1), due: d(13),
        items: [{ description: "Firm film: 50% deposit", qty: 1, price: 900 }] },
      { clientId: C.build, number: "OP-1046", amount: 450, status: "unpaid", issued: d(-20), due: d(-6),
        items: [{ description: "Build progress film: site visit one", qty: 1, price: 450 }] }
    ],

    contracts: [
      { clientId: C.summit, projectId: P.summit, title: "Event coverage agreement", status: "signed",
        sentDate: d(-35), signedDate: d(-33), signerName: "Tom Ellis",
        body: "This agreement is between Odero Productions and Southdown Business Summit for coverage of Summit 2026.\n\n" +
          "THE EVENT\nDate: the summit day, crew on site from 7.30am to 6pm\nCrew: 1 camera operator and 1 photographer\n\n" +
          "WHAT YOU RECEIVE\nHighlights film of 2 to 3 minutes, 3 vertical cutdowns, keynote recorded in full, 150+ edited photos.\n\n" +
          "FEES\nTotal fee: £2,400. Deposit of 50% to confirm, balance due within 14 days of delivery." + TERMS_NOTE },
      { clientId: C.law, projectId: P.lawFilm, title: "Brand film agreement", status: "sent", sentDate: d(-1),
        body: "This agreement is between Odero Productions and Harbour & Vale Solicitors for a homepage film.\n\n" +
          "THE FILM\nLength: 90 seconds to 2 minutes, plus 3 cutdowns of 15 to 30 seconds.\nFormats: 16:9 for web, 1:1 and 9:16 for social.\n\n" +
          "HOW IT RUNS\nA written plan and shot list for you to approve, one shoot day at your Worthing office, first edit within 10 working days.\n\n" +
          "FEES\nTotal fee: £1,800. 50% to confirm the booking, balance due within 14 days of delivery." + TERMS_NOTE },
      { clientId: C.physio, projectId: P.physio, title: "Monthly content agreement", status: "sent", sentDate: d(-4),
        body: "This agreement is between Odero Productions and Brightwater Physio for regular content each month.\n\n" +
          "THE WORK, EACH MONTH\nOne half-day shoot, 6 vertical edits, 30+ edited photos.\n\n" +
          "FEES AND TERM\nMonthly fee: £750. Minimum term 3 months, then rolling month to month." + TERMS_NOTE }
    ],

    briefs: [
      { clientId: C.law, projectId: P.lawFilm, status: "requested", requestedDate: d(-1) },
      { clientId: C.summit, projectId: P.summit, status: "submitted", requestedDate: d(-20), submittedDate: d(-15),
        answers: {
          goal: "Sell tickets for next year and give sponsors something to share",
          mustCapture: "Opening keynote, the panel on regional growth, the sponsor stands and the networking lunch",
          access: "Loading bay at the back of the venue from 7am. Ask for Tom at reception. Keynote starts at 9.15.",
          handles: "@southdownsummit",
          extra: "Please avoid filming anyone with a red lanyard."
        } }
    ],

    testimonials: [
      { clientId: C.law, projectId: P.lawInterviews, rating: 5, date: d(-20), allowPublic: true,
        quote: "Relaxed on the day and the interviews came out better than we hoped. Our clients sounded like themselves." }
    ],

    activity: [
      { clientId: C.summit, date: d(-1), text: "An edit is ready for your review: Speaker cutdowns for LinkedIn" },
      { clientId: C.summit, date: d(-2), text: "New invoice OP-1044 for £1,200" },
      { clientId: C.summit, date: d(-9), text: "Summit 2026 highlights film moved to Shot" },
      { clientId: C.summit, date: d(-15), text: "You sent your pre-shoot brief. Thank you." },
      { clientId: C.law, date: d(-1), text: "A contract is ready to sign: Brand film agreement" },
      { clientId: C.law, date: d(-1), text: "We'd like a few details before the shoot. Fill in the pre-shoot brief." },
      { clientId: C.law, date: d(-27), text: "Your delivery is ready: Client testimonial interviews" },
      { clientId: C.physio, date: d(-4), text: "A contract is ready to sign: Monthly content agreement" },
      { clientId: C.physio, date: d(-6), text: "Clinic tour and team intros is booked in" },
      { clientId: C.build, date: d(-3), text: "Seafront apartments: build progress moved to Shot" }
    ],

    transactions: [
      { kind: "expense", date: d(-26), description: "Adobe Creative Cloud", category: "Software & subscriptions", amount: 56.98 },
      { kind: "expense", date: d(-24), description: "Lens hire for summit (weekend)", category: "Equipment hire", amount: 85 },
      { kind: "expense", date: d(-18), description: "Fuel: Brighton and back", category: "Travel & fuel", amount: 22.4 },
      { kind: "expense", date: d(-12), description: "2 x V90 memory cards", category: "Equipment", amount: 159 },
      { kind: "expense", date: d(-10), description: "Public liability insurance (monthly)", category: "Insurance", amount: 18.5 },
      { kind: "expense", date: d(-5), description: "Music licence subscription", category: "Software & subscriptions", amount: 16.99 },
      { kind: "income", date: d(-16), description: "Photo licence: venue brochure", category: "Licensing", amount: 120, clientId: C.summit }
    ],

    events: [
      { title: "Call with Harbour & Vale: film plan", type: "Meeting", date: d(1), time: "10:00", endTime: "10:30", who: "Christopher", clientId: C.law },
      { title: "Recce at Harbour & Vale office", type: "Recce", date: d(4), time: "14:00", endTime: "15:00", who: "Christopher", clientId: C.law },
      { title: "Edit day: summit highlights", type: "Edit day", date: d(2), who: "Christopher" },
      { title: "Second shooter booked for firm film", type: "Shoot", date: d(8), time: "08:30", endTime: "17:00", who: "Crew", notes: "Confirm kit list the day before" },
      { title: "Away", type: "Away", date: d(26), endDate: d(29), who: "Christopher", notes: "Out of office" }
    ],

    tasks: [
      { title: "Send summit highlights first cut", type: "Edit", due: d(3), done: false, projectId: P.summit, who: "Christopher" },
      { title: "Chase OP-1046 (Coastline)", type: "Invoice", due: d(-1), done: false, who: "Christopher" },
      { title: "Shot list for firm film", type: "Shoot prep", due: d(5), done: false, projectId: P.lawFilm, who: "Christopher" },
      { title: "Charge batteries and clear cards", type: "Shoot prep", due: d(7), done: false, projectId: P.lawFilm, who: "Crew" },
      { title: "Back up summit footage to second drive", type: "Admin", due: d(-8), done: true, projectId: P.summit, who: "Christopher" },
      { title: "Colour grade build progress film", type: "Edit", due: d(9), done: false, projectId: P.build, who: "Christopher" },
      { title: "Book clinic shoot time with Megan", type: "Admin", due: d(6), done: false, projectId: P.physio, who: "Christopher" }
    ],

    posts: [
      { title: "Summit behind the scenes", platform: "Instagram Reel", date: d(2), time: "18:00", status: "Ready", projectId: P.summit, notes: "Use the crowd shot from the opening" },
      { title: "Testimonial clip: Harbour & Vale", platform: "LinkedIn", date: d(4), time: "08:30", status: "Drafted", projectId: P.lawInterviews },
      { title: "How we plan an event shoot", platform: "Instagram Post", date: d(9), status: "Idea", notes: "Carousel: running order to shot list" },
      { title: "Build progress teaser", platform: "TikTok", date: d(14), status: "Idea", projectId: P.build },
      { title: "Kit list for a two-camera conference", platform: "Instagram Reel", date: d(-4), time: "19:00", status: "Posted" }
    ],

    notifications: [
      { date: d(-1), text: "Speaker cutdowns sent for review: Southdown Business Summit", read: false },
      { date: d(-15), text: "Pre-shoot brief submitted", read: true },
      { date: d(-20), text: "New review left by a client", read: true },
      { date: d(-33), text: "Contract signed: Event coverage agreement", read: true }
    ],

    contacts: [
      { name: "Worthing Chamber of Commerce", kind: "Business", sport: "Membership organisation", instagram: "@example_chamber", email: "events@chamber.example",
        relationship: "New", status: "Messaged", who: "Christopher", lastContact: d(-6), followUp: d(1), notes: "Ask about filming the spring networking breakfast", source: "LinkedIn" },
      { name: "The Assembly Hall venue team", kind: "Events & venues", sport: "Event venue", email: "hello@venue.example",
        relationship: "New", status: "To contact", who: "Christopher", followUp: d(3), notes: "Preferred supplier list for conferences", source: "Walked past" },
      { name: "Sussex Growth Agency", kind: "Agency", sport: "Marketing agency", instagram: "@example_growth", followers: 2400,
        relationship: "New", status: "In talks", who: "Christopher", lastContact: d(-2), followUp: d(5), notes: "Overflow video work for their clients", source: "Referral" },
      { name: "Coastal Food Bank", kind: "Charity", sport: "Charity", instagram: "@example_foodbank", followers: 3100,
        relationship: "New", status: "Replied", who: "Christopher", lastContact: d(-4), notes: "Christmas appeal film, small budget", source: "Instagram" },
      { name: "Harbour & Vale Solicitors", kind: "Business", sport: "Law firm", relationship: "Existing", status: "Client", who: "Christopher",
        lastContact: d(-1), notes: "Firm film booked. Possible recruitment film in spring.", source: "Website enquiry" },
      { name: "Lena Park, founder", kind: "Founder", sport: "Skincare brand", instagram: "@example_lena", followers: 18600,
        relationship: "New", status: "Not now", who: "Christopher", lastContact: d(-30), followUp: d(60), notes: "Revisit before their summer launch", source: "Instagram" },
      { name: "Shoreline Estates", kind: "Business", sport: "Estate agent", instagram: "@example_shoreline", followers: 5200,
        relationship: "New", status: "To contact", who: "Crew", notes: "Property tours, monthly", source: "Lead list" }
    ]
  };
})();
