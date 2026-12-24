import { fullName, email, phone, company, website, jobTitle, text, long, one, many, drop, yesno, agree, matrix, stars, nps, scale, file, rows, DAYS, times, slider, points, when, TIMELINE, BUDGET, tpl, THANKS } from "./build.ts";

export const GENERAL = [
  tpl("general.contact-us", "general", "Contact us", ["lead"], "A simple way for anyone to reach your team.", {
    featured: true,
    intro: "Send us a note and the right person will reply.",
    fields: [
      drop("What's this about?", ["Sales", "Support", "Partnerships", "Press", "Careers", "Something else"], { required: true }),
      long("Message", { required: true, placeholder: "How can we help?" }),
      fullName(),
      email("Email"),
      company("Company", { half: true }),
      phone("Phone", { half: true }),
    ],
    submit: "Send my message",
    end: THANKS(),
  }),
  tpl("general.newsletter", "general", "Newsletter sign-up", ["lead"], "Grow your list with a short, friendly sign-up.", {
    featured: true,
    intro: "One useful email a week. No spam.",
    fields: [email("Email"), text("First name", { map: "first_name", key: "first_name" }), many("What would you like to hear about?", ["Product news", "Guides and tips", "Events", "Customer stories"], { save: "interests" })],
    submit: "Subscribe",
    end: ["You're on the list", "Look out for our next email."],
  }),
  tpl("general.book-a-call", "general", "Book a call", ["booking", "lead"], "Tap the times you're free and say what the call is about.", {
    featured: true,
    parts: [
      ["Your times",
        times("When are you free this week?", DAYS, ["9 am", "11 am", "1 pm", "3 pm"], { required: true }), drop("How long do you need?", ["15 minutes", "30 minutes", "An hour"]),
      ],
      ["The call", long("What would you like to cover?"), fullName(), email(), company()],
    ],
    submit: "Request my call", end: { title: "Thanks, we got it", text: "We'll reach out within one business day to set a time that suits you." },
  }),
  tpl("general.customer-feedback", "general", "Customer feedback", ["feedback", "survey"], "Learn what customers love and what to fix.", {
    featured: true,
    fields: [
      stars("How would you rate your experience?", { required: true }),
      long("What went well?"),
      long("What could we do better?"),
      yesno("May we follow up with you?"),
      email("Email", { required: false, show: when("May we follow up with you?", "is", true) }),
    ],
    submit: "Send my feedback",
    end: ["Thank you", "Your feedback helps us get better."],
  }),
  tpl("general.nps", "general", "NPS survey", ["survey", "feedback"], "The one-question loyalty score, with the reason behind it.", {
    featured: true,
    fields: [
      nps("How likely are you to recommend us to a friend or colleague?", { required: true, minLabel: "Not likely", maxLabel: "Very likely", save: "nps" }),
      long("What's the main reason for your score?"),
      long("What would make it a 10?", { show: when("How likely are you to recommend us to a friend or colleague?", "lte", 8) }),
      email("Email", { required: false }),
    ],
    submit: "Send my score",
    end: ["Thanks for your score", "We read every answer."],
  }),
  tpl("general.waitlist", "general", "Waitlist", ["lead", "registration"], "Join in three sentences, with no boxes to work through.", {
    featured: true,
    parts: [
      ["What you're after",
        text("What you'd use it for", { required: true, key: "use", placeholder: "plan my week" }),
        drop("Where you heard about us", ["a friend", "a search", "social media", "an event", "somewhere else"], { key: "heard", placeholder: "where" }),
      ],
      ["Your details", fullName(), email("Email")],
    ],
    say: ["I'd use it to {use}.", "I heard about you from {heard}.", "I'm {name}. Write to {email} when it's my turn."],
    submit: "Join the waitlist", end: ["You're on the list", "We'll email you as soon as your spot opens."],
  }),
  tpl("general.referral", "general", "Referral", ["lead"], "Introduce several people at once, one line for each.", {
    comes: "multi",
    parts: [
      ["Who you know", rows("People to introduce", ["Name", "Email:email", "Company"], "Add a person", { required: true }), text("How do you know them?"), yesno("May we mention your name?")],
      ["About you", fullName(), email("Email")],
    ],
    submit: "Send my referral",
    end: ["Thanks for the referral", "We'll reach out to your friend within one business day and keep you posted."],
  }),
  tpl("general.partner-application", "general", "Partner application", ["application", "lead"], "Spread points over how you'd partner, and slide your numbers.", {
    parts: [
      ["How you'd partner",
        points("Where would most of our work together come from?", ["Referring clients", "Reselling", "Building something together", "Training"], { required: true }),
        slider("Clients you work with in a year", 0, 200), slider("Years in business", 0, 40, { unit: "years" }),
      ],
      ["Your company", company("Company", { required: true }), website(), text("Regions you serve")],
      ["You", long("Why do you want to partner with us?"), fullName(), email()],
    ],
    submit: "Send my application",
    end: { title: "Application received", text: "Our partner team reviews applications every week." },
  }),
  tpl("general.quote-request", "general", "Quote request", ["request", "lead"], "Get the details you need to price a job.", {
    fields: [
      text("Service you need", { required: true }),
      one("Budget", BUDGET, { save: "budget" }),
      one("When do you need it?", TIMELINE, { save: "timeline" }),
      long("Details", { placeholder: "Size, scope, anything special" }),
      file("Attach a file"),
      fullName(),
      email("Email"),
      company(undefined, { half: true }),
      phone(undefined, { half: true }),
    ],
    submit: "Get my quote",
    end: THANKS("with a quote within two business days"),
  }),
  tpl("general.callback-request", "general", "Callback request", ["request"], "Three taps and a number to call.", {
    kind: "tap",
    parts: [
      ["The call",
        one("When should we call?", ["In the next hour", "This afternoon", "This evening", "Tomorrow"], { required: true }),
        one("What's it about?", ["A new project", "Something I bought", "A bill", "Something else"], { required: true }),
        one("Language", ["English", "Spanish", "French", "Another"]),
      ],
      ["Your number", fullName(), phone("Phone", { required: true }), email("Email")],
    ],
    submit: "Request a call", end: ["We'll call you", "Expect a call at the time you picked."],
  }),
  tpl("general.email-preferences", "general", "Email preferences", ["survey"], "Yes or no to each kind of email, and how often.", {
    parts: [
      ["What you'd like", matrix("What should we send you?", ["Product news", "Tips and guides", "Events near you", "Offers"], ["Yes please", "No thanks"], { required: true })],
      ["How often", one("How often is right?", ["Every week", "Once a month", "Only big news"], { required: true }), email("Email")],
    ],
    submit: "Save preferences", end: ["Preferences saved", "You'll only get what you picked."],
  }),
  tpl("general.testimonial-request", "general", "Testimonial request", ["feedback"], "Collect quotes you can use on your site.", {
    fields: [
      long("What would you tell a friend about us?", { required: true }),
      file("Your photo (optional)"),
      fullName(),
      email("Email"),
      jobTitle("Role", { half: true }),
      company(undefined, { half: true }),
      agree("You may use my words, name and photo in your marketing."),
    ],
    submit: "Send my testimonial",
    end: ["Thank you", "We'll send you the final version before it goes live."],
  }),
  tpl("general.cancellation-survey", "general", "Cancellation survey", ["survey", "feedback"], "Learn why customers leave and what might keep them.", {
    fields: [
      one("Why are you leaving?", ["Too expensive", "Missing features", "Hard to use", "Switching to another tool", "No longer need it", "Other"], { required: true }),
      text("Which tool are you moving to?", { show: when("Why are you leaving?", "is", "Switching to another tool") }),
      long("What would have kept you?"),
      stars("Overall, how was your experience?"),
      email("Email", { required: false }),
    ],
    submit: "Send my answers",
    end: ["Thanks for telling us", "We're sorry to see you go. Your answers help us improve."],
  }),
  tpl("general.product-feedback", "general", "Product feedback", ["feedback"], "Gather ideas and pain points by product area.", {
    fields: [
      email("Email", { required: false }),
      drop("Which part of the product?", ["Getting started", "Reports", "Integrations", "Billing", "Mobile", "Something else"], { required: true }),
      scale("How useful is it today?", "Not useful", "Very useful", { required: true }),
      long("Your idea or problem", { required: true }),
      file("Screenshot (optional)"),
    ],
    submit: "Send my feedback",
    end: ["Thanks for the idea", "Our product team reads every one."],
  }),
  tpl("general.content-download", "general", "Content download", ["lead"], "Ask for a guide in two sentences.", {
    parts: [
      ["The guide",
        drop("Guide", ["the starter guide", "the buyer's checklist", "the pricing report", "the case studies"], { required: true, key: "guide", placeholder: "which guide" }),
        drop("What you do", ["a founder", "a marketer", "in sales", "in operations", "a student"], { key: "role", placeholder: "what you do" }),
      ],
      ["Where to send it", fullName(), company(), email()],
    ],
    say: ["Please send me {guide}.", "I'm {name}, {role} at {company}.", "My email is {email}."],
    submit: "Get the guide", end: ["It's on its way", "Check your inbox in the next few minutes."],
  }),
  tpl("general.webinar-registration", "general", "Webinar registration", ["registration", "lead"], "Tap every session you could join, and leave a question.", {
    parts: [
      ["The session", times("Sessions you could join live", ["Tuesday", "Wednesday", "Thursday"], ["10 am", "1 pm", "5 pm"], { required: true }), yesno("Send me the recording too?")],
      ["Your question", long("A question for the speaker")],
      ["Your details", fullName(), email(), company()],
    ],
    submit: "Save my seat", end: ["You're registered", "We'll email the link and a reminder before we start."],
  }),
];
