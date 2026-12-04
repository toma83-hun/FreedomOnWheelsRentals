// Seed copy. All legal/policy text is DRAFT and must be reviewed by the owner (and ideally a California attorney).

export const AGREEMENT_TEMPLATE_V1 = `# Parties
This RV Rental Agreement ("Agreement") is made on {{agreement_date}} between **{{business_legal_name}}** ("Owner") and **{{customer_name}}** ({{customer_email}}, {{customer_phone}}) ("Renter").

# Vehicle
{{vehicle_description}} ("{{vehicle_name}}"), together with the equipment and accessories listed in the check-out inspection ("Vehicle").

# Rental period
- Pickup: {{pickup_date}} {{pickup_time}}
- Return: {{return_date}} {{return_time}}
- Nights: {{nights}}
- Booking reference: {{booking_ref}}

# Charges
{{price_breakdown}}

**Total rental charges: {{rental_total}}**

# Mileage and generator
- Included mileage: {{mileage_allowance}}. Additional miles are charged at {{extra_mile_rate}} per mile.
- Generator: {{generator_allowance}}. Additional generator hours are charged at {{extra_generator_rate}} per hour.
- Odometer and generator hour readings are recorded at pickup and return.

# Security deposit
A refundable security deposit of {{security_deposit}} is held or collected before pickup. It may be applied to damage, excess mileage or generator use, fuel, cleaning, tolls, citations or other charges under this Agreement. The balance is released after the return inspection.

# Drivers
Only drivers approved in writing by Owner may operate the Vehicle. Each driver must be at least {{min_driver_age}} years old and hold a valid driver's license. Renter is responsible for all approved drivers.

# Insurance
{{insurance_requirement}}

# Use of the vehicle
- No smoking or vaping inside the Vehicle.
- No off-road driving, towing, racing or illegal use.
- Pets only with prior written approval.
- Renter must follow all campground, road and park rules and is responsible for tickets, tolls and fines incurred during the rental.

# Condition, fuel and cleaning
The Vehicle is delivered clean with tanks as recorded at check-out. Renter will return it in the same condition, with fuel and propane at the recorded levels and waste tanks emptied, or pay the applicable charges.

# Breakdowns and accidents
Renter must notify Owner immediately of any accident, breakdown, damage or warning light, and must not authorize repairs without Owner approval except in an emergency.

# Cancellation
{{cancellation_policy}}

# Liability
[Owner to complete with counsel: limitation of liability, indemnification, damage responsibility, and dispute resolution.]

# Governing law
This Agreement is governed by the laws of the State of California.

# Electronic signature
By signing electronically, Renter agrees that this electronic signature has the same effect as a handwritten signature and consents to conduct this transaction electronically.`;

export const FAQS: { category: string; q: string; a: string; published: boolean }[] = [
  { category: "Booking", published: true, q: "How does booking directly with FreedomOnWheels work?", a: "Choose your dates on an RV's page to see an itemized quote, then send a reservation request. We review every request personally — usually quickly — and once we approve it you'll get a secure link to pay the reservation payment, which confirms your dates." },
  { category: "Booking", published: true, q: "Why book direct instead of through a rental marketplace?", a: "When you book directly you deal with the owner from start to finish: one point of contact, transparent pricing with every fee shown up front, and no marketplace service fees added to your total." },
  { category: "Booking", published: true, q: "Are my dates held while you review my request?", a: "Yes. When you submit a request, the dates are held for you for a limited time while we review it. If the request isn't approved or paid within the hold window, the dates are released." },
  { category: "Payments", published: true, q: "When do I pay?", a: "A reservation payment confirms your booking after we approve your request. The remaining balance is due before your trip — the exact amounts and due date are shown in your quote. Trips that start soon are paid in full at confirmation." },
  { category: "Payments", published: true, q: "Is my payment information secure?", a: "Payments are processed by Stripe, a PCI-DSS certified payment provider. Your card details are entered on Stripe's secure checkout and are never stored on our servers." },
  { category: "Payments", published: true, q: "How does the security deposit work?", a: "A refundable security deposit is held or collected shortly before pickup and released after the RV is returned and inspected. The deposit amount is shown in your quote." },
  { category: "Trip", published: true, q: "Do you offer Starlink internet?", a: "Yes — the Fleetwood Fortis 33HB is equipped with Starlink satellite internet, plus a WiFi Ranger and a Winegard Air 360." },
  { category: "Trip", published: false, q: "Do I need a special license to drive a Class A motorhome in California?", a: "DRAFT — owner to verify wording: California generally allows non-commercial motorhomes under 40 feet to be driven with a standard Class C license. Confirm current DMV rules before publishing." },
  { category: "Policies", published: false, q: "What is your cancellation policy?", a: "DRAFT — owner to supply the official cancellation policy." },
  { category: "Policies", published: false, q: "Are pets allowed?", a: "DRAFT — owner to confirm pet policy and pet fee." },
];

export const CONTENT_BLOCKS: Record<string, string> = {
  "home.hero.eyebrow": "Luxury RV rentals · San Diego County",
  "home.hero.title": "Your Road. Your Adventure. Your Freedom.",
  "home.hero.subtitle": "Owner-operated Class A motorhome rentals from San Marcos, California — with Starlink, serious solar power and transparent pricing when you book direct.",
  "home.why.title": "Book direct. Travel better.",
  "about.title": "A small, owner-run RV rental company in North County San Diego",
  "about.body": "FreedomOnWheels Rentals is based in San Marcos, California. We rent our own motorhomes, maintain them ourselves and hand over the keys personally.\n\n[Owner: add your story here — how you started, why you love RV travel, and what guests can expect from you.]",
};

export const GUIDE_DRAFTS = [
  {
    type: "guide",
    slug: "first-time-motorhome-rental-guide",
    title: "First-Time Motorhome Rental: A Practical Guide",
    excerpt: "What to expect when you rent a Class A motorhome for the first time — from pickup and driving tips to tanks, power and campground etiquette.",
    seoTitle: "First-Time Motorhome Rental Guide | Tips for Renting an RV in San Diego",
    seoDescription: "Practical advice for first-time motorhome renters: planning, pickup walkthrough, driving a Class A, tanks, power, and campground basics.",
    body: `Renting a motorhome for the first time can feel like a lot. This guide covers what actually matters so you can relax and enjoy the trip.

## Plan your route around the RV
- Keep daily drives shorter than you would in a car — 3 to 4 hours of driving leaves time to set up camp in daylight.
- Check campground length limits before you book a site. Many older public campgrounds have sites too short for a 35-foot motorhome.
- Look up fuel stops in advance in remote areas, and note that a large motorhome needs room to enter and exit a station.

## The pickup walkthrough
Plan for about an hour at pickup. We'll walk through driving controls, slide-outs, the generator, power system, water and waste tanks, and appliances. Take photos or video of anything you want to remember.

## Driving a Class A
- Take turns wide and watch your tail swing.
- Leave extra following distance — a motorhome needs more room to stop.
- Know your height and avoid low clearances and drive-throughs.
- Use a spotter when backing up, and agree on hand signals first.

## Water, waste and power basics
- **Fresh water** is what you drink and shower with. Fill up before you head off-grid.
- **Gray water** is from sinks and the shower; **black water** is from the toilet. Empty black first, then gray, at a dump station.
- Off-grid, the solar and battery system powers most things; the generator covers heavy loads like air conditioning.

## Campground etiquette
Respect quiet hours, keep your site tidy, run the generator only during allowed hours, and leave the site cleaner than you found it.

## Before you return
Empty the tanks if your agreement requires it, top off fuel to the recorded level, and leave time to tidy up so the return is quick.`,
  },
  {
    type: "guide",
    slug: "joshua-tree-rv-trip-from-san-diego",
    title: "Joshua Tree by RV from San Diego",
    excerpt: "Planning a Joshua Tree National Park road trip in a motorhome: when to go, where RVs can camp, and how to make the most of the desert.",
    seoTitle: "Joshua Tree RV Trip from San Diego | Camping & Planning Guide",
    seoDescription: "How to plan a Joshua Tree National Park RV trip from San Diego: best seasons, RV camping options, off-grid tips and what to bring.",
    body: `Joshua Tree National Park is one of the most rewarding RV destinations within a few hours of San Diego — desert landscapes, huge boulder piles and some of the darkest night skies in Southern California.

## When to go
Spring and fall are the most comfortable seasons. Summer daytime heat is extreme, and winter nights can drop below freezing. Check the National Park Service website for current conditions before you go.

## Camping with a motorhome
- Campgrounds inside the park are popular and several require reservations in busy seasons — check Recreation.gov well in advance.
- Many sites have length limits and no hookups. Confirm the maximum vehicle length for any site you book.
- Private RV parks and campgrounds in the surrounding towns offer hookups if you prefer them.

## Why an off-grid RV shines here
In-park campgrounds generally don't offer electric hookups, which is exactly where solar power, a large battery system and a big fresh water tank make a difference. Plan your water use and fill up before entering the park.

## What to bring
- More water than you think you need
- Layers for cold nights
- Sun protection and closed-toe shoes for hiking
- A red flashlight for stargazing

> Owner to add: favorite campgrounds, personal tips, and a suggested 2–3 day itinerary.`,
  },
];

// DRAFT legal pages — shown with a DRAFT banner until the owner ticks "Approved" in Admin → Website.
CONTENT_BLOCKS["page.policies"] = `[DRAFT — owner to review and complete every section.]

## Booking & approval
Reservation requests are reviewed by the owner. Requested dates are held for a limited time while we review your request. A booking is confirmed only once we approve it and the reservation payment is received.

## Payments
A reservation payment is due at confirmation and the remaining balance is due before pickup, as shown in your quote. Trips starting soon are paid in full at confirmation.

## Security deposit
A refundable security deposit is collected or held before pickup and released after the return inspection, less any charges described in the rental agreement.

## Cancellations
[Owner to insert the official cancellation policy.]

## Drivers
[Owner to confirm minimum age, license and approved-driver requirements.]

## Mileage & generator
Included mileage and any generator allowance are shown on each RV's page and in your quote. Additional usage is charged at the posted rates.

## Pets, smoking & events
[Owner to confirm pet policy, the no-smoking rule and any festival/event rules.]

## Insurance
[Owner to describe insurance requirements once commercial rental insurance is arranged.]`;

CONTENT_BLOCKS["page.terms"] = `[DRAFT — requires owner and legal review before launch.]

## About these terms
These terms govern your use of the FreedomOnWheels Rentals website and app operated by FreedomOnWheels Rentals Corp. in San Marcos, California. Each rental is also governed by a separate rental agreement signed before pickup, which controls if it conflicts with these terms.

## Accounts
You're responsible for keeping your login secure and for the accuracy of the information you provide.

## Quotes and pricing
Quotes are calculated from the rates in effect when you request a booking. We may correct obvious pricing errors before confirming a booking.

## Acceptable use
Don't misuse the website, attempt to access other people's information, or interfere with its operation.

## Liability
[To be completed with counsel.]

## Governing law
California law governs these terms.

## Contact
Questions about these terms can be sent through our contact page.`;

CONTENT_BLOCKS["page.privacy"] = `[DRAFT — describes how this platform actually handles data; owner and legal review required before launch.]

## Information we collect
- **Account and booking details** you provide: name, email, phone, trip dates, messages.
- **Documents** you upload, such as a driver's license or proof of insurance. These are stored privately and visible only to you and FreedomOnWheels Rentals.
- **Signed rental agreements**, including your typed name, drawn signature, timestamp and IP address, kept as a record of the agreement.
- **Payment information** is entered on Stripe's secure checkout. We never receive or store your full card number.
- **Website usage**: we use our own privacy-friendly analytics without cookies. Visits are counted with a daily-rotating, non-reversible identifier and are not used to track you across websites.

## How we use it
To process reservations and payments, communicate with you about your trip, meet legal and accounting obligations, and improve our website. With your permission only, to send occasional travel ideas and offers.

## Sharing
We share information only with service providers needed to run the business (payment processing, email delivery, hosting) and when required by law. We do not sell or share your personal information for advertising.

## Retention
Booking and payment records are kept as required for tax and accounting. Uploaded documents can be deleted on request once your rental is complete.

## Your rights
You can download your data or delete your account from your account page. California residents have rights under the CCPA/CPRA to know, delete and correct personal information. Contact us to exercise them.

## Contact
[Owner to add privacy contact email.]`;
