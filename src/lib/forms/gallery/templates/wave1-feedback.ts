// Wave 1: feedback, surveys, polls, testimonials and evaluations across industries.
import { agree, AGREE5, company, date, drop, email, file, files, fullName, HEARD, hidden, jobTitle, long, many, matrix, nps, one, rank, scale, stars, statement, text, time, tpl, url, website, when, yesno, slider, points, times, between } from "./build.ts";

const RATE4 = ["Poor", "Fair", "Good", "Great"];
const WHERE = ["Fully in the office", "Mostly in the office", "Equal mix of office and remote", "Mostly remote", "Fully remote"];
const DISHES = ["Smoked brisket sandwich", "Roasted vegetable bowl", "Spicy chicken tacos", "Mushroom risotto", "Fish and chips"];
const SERVICE_TIMES = ["Saturday evening", "Sunday 8:00 am", "Sunday 10:00 am", "Sunday 12:00 pm", "Sunday evening", "Midweek evening"];

export const WAVE1_FEEDBACK = [
  // SaaS
  tpl("saas.in-app-nps", "saas", "In-app NPS", ["survey", "feedback"], "Ask active users how likely they are to recommend your product.", {
    cats: "nps product-feedback survey",
    teams: "success product",
    added: "2026-11-03",
    mode: "screens",
    fields: [
      hidden("User ID", { key: "user_id" }),
      hidden("Plan", { key: "plan" }),
      nps("How likely are you to recommend us to a colleague?", { required: true, minLabel: "Not likely", maxLabel: "Very likely", key: "score", save: "nps" }),
      long("What do you like most?", { show: when("score", "gte", 9) }),
      long("What is one thing we could do better?", { show: when("score", "lte", 8) }),
      one("What should we focus on next?", ["Speed", "Ease of use", "More integrations", "Better reports", "Support", "Pricing"]),
      yesno("May we contact you about your response?"),
    ],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "Your response goes directly to our product team."],
  }),
  tpl("saas.feature-vote", "saas", "Feature vote", ["survey", "feedback"], "Let users distribute 100 points among the features they would like next.", {
    cats: "poll feature-request",
    teams: "product",
    added: "2026-11-03",
    intro: "Help us decide what to build next. This form takes about a minute.",
    fields: [
    points("Distribute 100 points among the features you would like next", ["Mobile app", "Custom dashboards", "Two-way calendar sync", "Bulk edit", "Audit log"], { required: true, key: "votes" }),
    slider("Hours per week you use the product", 0, 40, { unit: "hours", key: "hours" }),
    long("Which features are missing from this list?", { key: "missing" }),
    yesno("Would you like to test these features early?", { key: "test_early" }), email(undefined, { show: { key: "test_early", op: "is", value: true } }),
  ],
    submit: "Submit vote",
    end: ["Your vote has been received", "We will share the results with everyone who voted."],
  }),
  tpl("saas.beta-feedback", "saas", "Beta feedback", ["feedback", "survey"], "Collect feedback on a beta feature before its general release.", {
    cats: "product-feedback bug-report feature-request",
    teams: "product support",
    added: "2026-11-03",
    fields: [
      email("Email"),
      text("Which feature are you testing?", { required: true }),
      scale("How easy was it to use?", "Very hard", "Very easy", { required: true }),
      scale("How useful is it for your work?", "Not useful", "Very useful", { required: true }),
      yesno("Did you experience any errors or unexpected behavior?", { key: "did_anything_break_or_act", required: true }),
      long("Please describe what happened", { required: true, show: when("Did you experience any errors or unexpected behavior?", "is", true) }),
      file("Screenshot or recording", { show: when("Did you experience any errors or unexpected behavior?", "is", true) }),
      long("What would you add before launch?"),
      one("Would you continue using it after the beta?", ["Yes", "Maybe", "No"]),
    ],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "Your feedback goes to the team building this feature."],
  }),

  // Ecommerce
  tpl("ecommerce.post-purchase", "ecommerce", "Post-purchase survey", ["survey", "feedback"], "Rate the order and delivery, and learn how buyers found you.", {
    cats: "csat nps market-research",
    teams: "marketing success",
    added: "2026-11-03",
    fields: [
      text("Order number", { half: true }),
      stars("How satisfied are you with your order?", { required: true }),
      matrix("Please rate each part of your experience", ["Finding what you wanted", "Checkout", "Delivery time", "Packaging", "Product quality"], RATE4, { key: "rate_each_part" }),
      nps("How likely are you to recommend our store to a friend?", { minLabel: "Not likely", maxLabel: "Very likely", save: "nps" }),
      one("How did you first hear about us?", HEARD, { save: "heard_from" }),
      one("Why did you choose us today?", ["Price", "Product range", "Fast delivery", "Reviews", "A brand I trust", "Other"]),
      long("Is there anything we could improve?", { key: "anything_we_could_do_better" }),
      email("Email", { required: false }),
    ],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "Your responses help us improve future orders."],
  }),
  tpl("ecommerce.subscription-cancel", "ecommerce", "Subscription cancellation survey", ["survey", "feedback"], "Learn why subscribers cancel and offer a pause instead.", {
    cats: "exit feedback",
    teams: "success marketing",
    added: "2026-11-03",
    fields: [
      email("Email"),
      one(
        "What is your primary reason for canceling?",
        ["Too expensive", "More product than needed", "Dissatisfied with the products", "Delivery problems", "Switching to another brand", "Needed only for a limited time", "Other"],
        { required: true, key: "reason", save: "cancel_reason" },
      ),
      one("Would any of these options suit you better?", ["Skip the next delivery", "Receive deliveries less often", "Switch to different products", "Pay a lower price", "No, please cancel"], { key: "would_one_of_these_help",
        show: when("reason", "any", ["Too expensive", "More product than needed", "Dissatisfied with the products"]),
      }),
      text("Which brand are you switching to?", { show: when("reason", "is", "Switching to another brand") }),
      long("Please describe the delivery problem", { key: "what_went_wrong_with_delivery", show: when("reason", "is", "Delivery problems") }),
      stars("How would you rate the products overall?"),
      yesno("Would you consider subscribing again in the future?", { key: "would_you_come_back_in" }),
      long("Is there anything else we should know?"),
    ],
    submit: "Submit responses",
    end: ["Your responses have been received", "We will confirm any change to your subscription by email."],
  }),
  tpl("ecommerce.product-suggestion", "ecommerce", "Product suggestion", ["feedback", "survey"], "Ask shoppers which products you should stock or make next.", {
    cats: "feature-request market-research",
    teams: "product marketing",
    added: "2026-11-03",
    fields: [
      text("What product would you like us to carry?", { required: true }),
      drop("Category", ["Clothing", "Home", "Beauty", "Food and drink", "Electronics", "Gifts", "Other"]),
      long("How would you use this product?", { key: "what_would_you_use_it" }),
      one("What would you expect to pay for it?", ["Under $25", "$25–$50", "$50–$100", "Over $100"], { key: "what_would_you_pay_for" }),
      one("How often would you buy it?", ["Once", "A few times a year", "Monthly", "Weekly"]),
      url("Link to an example"),
      yesno("Would you like us to email you if we add it?", { key: "should_we_email_you_if" }),
      email("Email", { show: when("Would you like us to email you if we add it?", "is", true) }),
    ],
    submit: "Submit suggestion",
    end: ["Thank you for your suggestion", "We review every suggestion when we plan new products."],
  }),

  // Hospitality
  tpl("hospitality.mid-stay-check", "hospitality", "Mid-stay check-in", ["feedback", "survey"], "Identify and resolve concerns while guests are still staying with you.", {
    cats: "csat feedback",
    teams: "operations support",
    subs: "hotels",
    added: "2026-11-03",
    intro: "Please tell us how your stay is going so we can address any concerns right away.",
    fields: [
      text("Room number", { required: true, half: true }),
      text("Last name", { half: true }),
      scale("How is your stay so far?", "Poor", "Excellent", { required: true, key: "stay" }),
      many("Does anything need our attention?", ["Room temperature", "Noise", "Cleaning", "Wi-Fi", "Towels or supplies", "Other", "No concerns"]),
      long("Details of your concern", { show: when("stay", "lte", 3) }),
      yesno("Would you like the front desk to call your room?"),
      time("Best time to call", { show: when("Would you like the front desk to call your room?", "is", true) }),
    ],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "If you requested a call, the front desk will contact you soon."],
  }),
  tpl("hospitality.tour-review", "hospitality", "Tour review", ["feedback"], "Collect reviews and photos from guests after each tour.", {
    cats: "testimonial feedback",
    teams: "marketing",
    subs: "tours",
    added: "2026-11-03",
    pages: [
      {
        title: "Your tour",
        fields: [
          text("Which tour did you take?", { required: true, half: true }),
          date("Tour date", { half: true }),
          stars("Overall rating", { required: true }),
          stars("How was your guide?"),
          text("Guide's name"),
          long("Your review", { required: true, placeholder: "What did you enjoy most about the tour?" }),
          files("Photos from the tour"),
        ],
      },
      {
        title: "Your details",
        fields: [
          fullName("Name to show with your review"),
          email("Email"),
          agree("You may share my review and photos on your website and social media."),
        ],
      },
    ],
    submit: "Submit review",
    end: ["Thank you for your review", "We will let you know if we share it."],
  }),

  // Healthcare
  tpl("healthcare.video-visit-survey", "healthcare", "Video visit survey", ["survey", "feedback"], "Ask patients to rate the technology, wait time and care in a video visit.", {
    cats: "csat survey",
    teams: "care operations",
    subs: "clinics",
    added: "2026-11-03",
    fields: [
      one("How did you join the visit?", ["Phone", "Computer", "Tablet"], { required: true }),
      scale("How easy was it to join?", "Very hard", "Very easy", { required: true }),
      matrix("How much do you agree?", ["The video and sound worked well", "I was seen within a reasonable time", "My provider listened to me", "I understand my next steps"], AGREE5),
      stars("How would you rate your visit overall?", { required: true }),
      yesno("Would you choose a video visit again?"),
      long("What would improve our video visits?"),
    ],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "Your responses help us improve visits for everyone."],
  }),

  // Education
  tpl("education.teacher-evaluation", "education", "Teacher evaluation", ["survey", "feedback"], "Anonymous end-of-term feedback from students on each class.", {
    cats: "evaluation survey",
    teams: "teachers",
    subs: "schools",
    added: "2026-11-03",
    intro: "Your answers are anonymous and help your teacher improve the class.",
    fields: [
      text("Class", { required: true, half: true }),
      text("Teacher", { required: true, half: true }),
      matrix("How much do you agree?", ["The teacher explained things clearly", "I received timely feedback on my work", "I felt comfortable asking questions", "Grading was fair", "Class time was well used"], AGREE5, { required: true }),
      scale("How much did you learn in this class?", "Very little", "A lot", { required: true }),
      one("How would you describe the pace of the class?", ["Too slow", "About right", "Too fast"]),
      long("What did the teacher do well?"),
      long("What would improve this class?"),
    ],
    submit: "Submit evaluation",
    end: ["Thank you for your evaluation", "Your teacher will see combined results, never names."],
  }),
  tpl("education.parent-survey", "education", "Parent satisfaction survey", ["survey", "feedback"], "Collect family feedback on teaching, safety and school communication.", {
    cats: "questionnaire survey csat",
    teams: "teachers operations",
    subs: "schools childcare",
    added: "2026-11-03",
    fields: [
      drop("Your child's grade", ["Pre-K", "Kindergarten", "Grades 1–5", "Grades 6–8", "Grades 9–12"]),
      matrix("How satisfied are you with the following?", ["Teaching", "Updates from the school", "Safety", "Homework load", "Clubs and activities"], ["Not satisfied", "Somewhat satisfied", "Satisfied", "Very satisfied"], { key: "how_satisfied_are_you_with", required: true }),
      one("How would you prefer to hear from us?", ["Email", "Text message", "School app", "Notes sent home"]),
      rank("What should we improve first?", ["Updates to families", "Buildings and grounds", "After-school programs", "School meals", "Safety"]),
      yesno("Do you feel welcome at the school?"),
      long("Is there anything else you would like the school to know?", { key: "anything_else_youd_like_the" }),
    ],
    submit: "Submit survey",
    end: ["Thank you for your feedback", "We will share the findings and planned changes at the next family meeting."],
  }),
  tpl("education.graduate-story", "education", "Graduate success story", ["feedback"], "Gather results and quotes from course graduates for your site.", {
    cats: "testimonial",
    teams: "marketing teachers",
    subs: "online-courses",
    added: "2026-11-03",
    pages: [
      {
        title: "Your story",
        fields: [
          text("Course you completed", { required: true, half: true }),
          date("When did you complete the course?", { half: true }),
          long("What was your situation before the course?", { required: true }),
          long("What changed after the course?", { required: true, placeholder: "For example, a new job, a raise or a skill you use every day" }),
        ],
      },
      {
        title: "About you",
        fields: [
          fullName(),
          email("Email"),
        ],
      },
      {
        title: "Sharing",
        fields: [
          scale("How much did the course help?", "A little", "A lot"),
          url("LinkedIn profile"),
          file("Your photo"),
          agree("You may use my story, name and photo in your marketing."),
        ],
      },
    ],
    submit: "Submit story",
    end: ["Thank you for sharing your story", "We will send you the final version before it is published."],
  }),

  // HR
  tpl("hr.pulse-survey", "hr", "Weekly pulse survey", ["survey"], "Ask employees each week about their workload, support and morale.", {
    cats: "engagement survey",
    teams: "hr",
    internal: true,
    added: "2026-11-03",
    mode: "screens",
    fields: [
      scale("How was your week?", "Difficult", "Great", { required: true }),
      one("Your workload this week", ["Too light", "About right", "Too heavy"], { required: true }),
      yesno("Did you receive the support you needed?", { key: "did_you_get_the_help", required: true }),
      long("What obstacles did you encounter?", { show: when("Did you receive the support you needed?", "is", false) }),
      scale("How connected do you feel to your team?", "Not connected", "Very connected"),
      long("Is there anything you would like leadership to know?"),
    ],
    submit: "Submit survey",
    end: ["Thank you for your feedback", "Responses are anonymous and shared as team totals."],
  }),
  tpl("hr.enps", "hr", "Employee NPS", ["survey"], "Ask employees the anonymous eNPS question and the reasons for their score.", {
    cats: "nps engagement",
    teams: "hr",
    internal: true,
    added: "2026-11-03",
    fields: [
      nps("How likely are you to recommend working here to a friend?", { required: true, minLabel: "Not likely", maxLabel: "Very likely", key: "enps" }),
      long("What is the primary reason for your score?", { key: "whats_the_main_reason_for" }),
      long("What one change would raise your score?", { show: when("enps", "lte", 8) }),
      many("What do you value most here?", ["The people", "The work", "Pay and benefits", "Flexibility", "Growth", "Our mission"]),
      drop("Your team", ["Sales", "Marketing", "Product", "Engineering", "Operations", "Customer support", "Finance", "Other"]),
      one("How long have you worked here?", ["Less than 1 year", "1–2 years", "3–5 years", "Over 5 years"]),
    ],
    submit: "Submit response",
    end: ["Thank you for your feedback", "Your response is anonymous."],
  }),
  tpl("hr.manager-feedback", "hr", "Upward feedback for managers", ["survey", "feedback"], "Let team members rate their manager without giving their names.", {
    cats: "evaluation engagement",
    teams: "hr",
    internal: true,
    added: "2026-11-03",
    fields: [
      text("Manager's name", { required: true }),
      matrix("My manager", ["Sets clear goals", "Gives useful feedback", "Recognizes good work", "Supports my growth", "Is there when I need help"], AGREE5, { required: true }),
      stars("How would you rate your manager overall?", { required: true }),
      one("How often do you have one-on-one meetings?", ["Every week", "Every two weeks", "Monthly", "Rarely", "Never"], { key: "how_often_do_you_have" }),
      long("What should your manager continue doing?", { key: "what_should_they_keep_doing" }),
      long("What should your manager start or stop doing?"),
    ],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "Your feedback is combined with your team's before your manager sees it."],
  }),

  // Government
  tpl("government.budget-priorities", "government", "Community budget vote", ["survey"], "Let residents allocate the budget and rank community projects.", {
    cats: "poll survey",
    teams: "operations",
    added: "2026-11-03",
    intro: "Help decide how next year's budget is spent. This form takes three minutes.",
    fields: [
    points("How would you allocate next year's budget?", ["Roads and sidewalks", "Parks and recreation", "Public safety", "Libraries", "Housing"], { required: true, key: "split", help: "Please allocate 100 points in total." }),
    rank("Rank these projects in order of priority", ["Repave main streets", "New playground", "More street lighting", "Longer library hours"], { required: true, key: "projects" }),
    slider("Years you have lived in the community", 0, 50, { unit: "years", key: "years" }), text("ZIP code", { half: true }), long("Another project we should consider"),
    yesno("Would you like updates on the results?", { key: "updates" }), email("Email", { show: { key: "updates", op: "is", value: true } }),
  ],
    submit: "Submit vote",
    end: ["Your vote has been received", "The results will go to the council before the budget vote."],
  }),

  // Media
  tpl("media.reader-survey", "media", "Reader survey", ["survey", "feedback"], "Learn who your readers are, which topics they want and what they pay for.", {
    cats: "market-research questionnaire",
    teams: "marketing",
    added: "2026-11-03",
    pages: [
      {
        title: "Your reading",
        fields: [
          one("How often do you read our publication?", ["Every day", "A few times a week", "Weekly", "Less often"], { required: true }),
          many("How do you usually read our publication?", ["Website", "App", "Newsletter", "Print", "Social media", "Podcast"]),
          many("Which topics would you like more of?", ["Local news", "Business", "Politics", "Culture", "Sports", "Food", "Opinion"]),
          scale("How much do you trust our reporting?", "Not at all", "Completely"),
          nps("How likely are you to recommend us to a friend?", { minLabel: "Not likely", maxLabel: "Very likely" }),
        ],
      },
      {
        title: "About you",
        fields: [
          one("Do you currently pay for news?", ["Yes, for this publication", "Yes, for another outlet", "No"], { key: "pays" }),
          one("What would encourage you to subscribe?", ["Lower price", "Fewer ads", "More local stories", "Improved app", "None of these"], { show: when("pays", "not", "Yes, for this publication") }),
          one("Age range", ["Under 25", "25–34", "35–44", "45–54", "55–64", "65 or over"]),
          long("What topics should we add to our coverage?"),
          email("Email", { required: false }),
        ],
      },
    ],
    submit: "Submit survey",
    end: ["Thank you for your feedback", "Your responses help shape our future coverage."],
  }),

  // Retail
  tpl("retail.shopper-survey", "retail", "In-store shopper survey", ["survey", "feedback"], "Ask shoppers the reason for their visit and how they would rate it.", {
    cats: "csat market-research",
    teams: "marketing operations",
    added: "2026-11-03",
    fields: [
      one("What is the reason for your visit today?", ["A specific item", "General browsing", "A sale or offer", "An online order pickup", "A gift"], { required: true }),
      yesno("Did you find what you were looking for?", { required: true }),
      text("What were you looking for?", { show: when("Did you find what you were looking for?", "is", false) }),
      matrix("Please rate each part of your visit", ["Staff help", "Store layout", "Prices", "Checkout wait", "Cleanliness"], RATE4, { key: "rate_your_visit" }),
      stars("Overall rating of your visit", { required: true }),
      one("Where else do you shop for these products?", ["Another local store", "A large retail chain", "Online marketplaces", "Nowhere else"], { key: "where_else_do_you_shop" }),
      one("How often do you visit us?", ["First time", "Monthly", "Weekly", "More than once a week"]),
      email("Email", { required: false }),
    ],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "We look forward to your next visit."],
  }),

  // Food
  tpl("food.menu-vote", "food", "New menu vote", ["survey", "feedback"], "Let guests vote on dishes before they join the menu.", {
    cats: "poll market-research",
    teams: "marketing operations",
    subs: "restaurants",
    added: "2026-11-03",
    fields: [
      rank("Please rank the new dishes, starting with your favorite", DISHES, { required: true }),
      stars("How would you rate our current menu?"),
      one("What would you expect to pay for a main dish?", ["Under $15", "$15–$20", "$20–$25", "Over $25"]),
      many("Dietary needs we should plan for", ["Vegetarian", "Vegan", "Gluten free", "Dairy free", "Nut free", "None"]),
      one("When do you usually visit?", ["Lunch", "Dinner", "Weekend brunch", "Takeout"]),
      text("Dish you would like to see on the menu", { key: "a_dish_youd_love_to" }),
    ],
    submit: "Submit vote",
    end: ["Thank you for voting", "The winning dishes will join the menu next season."],
  }),

  // Sports
  tpl("sports.season-survey", "sports", "End-of-season survey", ["survey", "feedback"], "Ask players and parents to rate the coaches, fields and season.", {
    cats: "nps csat evaluation",
    teams: "operations volunteers",
    added: "2026-11-03",
    fields: [
      one("Which best describes you?", ["Player", "Parent of a player", "Coach or volunteer"], { required: true }),
      drop("Team or age group", ["Under 8", "Under 10", "Under 12", "Under 14", "Under 16", "Adult"]),
      nps("How likely are you to recommend the club to a friend?", { required: true, minLabel: "Not likely", maxLabel: "Very likely", save: "nps" }),
      matrix("Please rate this season", ["Coaching", "Training schedule", "Fields and equipment", "Updates from the club", "Value for the fees"], RATE4),
      stars("How would you rate your coach?"),
      one("Do you plan to sign up next season?", ["Yes", "Maybe", "No"], { key: "next_season", save: "next_season" }),
      long("What would encourage you to return?", { show: when("next_season", "not", "Yes") }),
      long("What could the club improve?", { key: "what_should_the_club_change" }),
      email("Email", { required: false }),
    ],
    submit: "Submit survey",
    end: ["Thank you for a great season", "We will share sign-up dates for next season soon."],
  }),

  // Faith
  tpl("faith.service-time-poll", "faith", "Service time poll", ["survey"], "Let members select every service time they would attend.", {
    cats: "poll questionnaire",
    teams: "operations volunteers",
    added: "2026-11-03",
    fields: [
    times("Services you would attend", ["Saturday", "Sunday", "Wednesday"], ["8 am", "10 am", "Noon", "5 pm", "7 pm"], { required: true, key: "services" }),
    one("How do you usually attend?", ["In person", "Online stream", "Both"], { required: true, key: "how_you_join" }),
    one("Who usually attends with you?", ["No one, I attend alone", "Spouse or partner", "Family with children", "Friends"]),
    yesno("Would you use childcare during services?", { key: "childcare" }),
    long("Is there anything else we should consider?", { key: "anything_else" }),
  ],
    submit: "Submit response",
    end: ["Thank you for your response", "We will share the new schedule once the results are complete."],
  }),

  // Nonprofit
  tpl("nonprofit.lapsed-donor", "nonprofit", "Lapsed donor survey", ["survey", "feedback"], "Ask past donors why they stopped giving and what would encourage them to return.", {
    cats: "exit survey",
    teams: "marketing",
    added: "2026-11-03",
    fields: [
      email("Email"),
      one(
        "What is the main reason you have not given recently?",
        ["Current financial circumstances", "Now giving to other causes", "Unsure how my gift was used", "Too many donation requests", "Unintentional lapse", "Other"],
        { required: true, save: "lapse_reason" },
      ),
      scale("How well did we show the impact of your gift?", "Not well", "Very well"),
      many("What would encourage you to give again?", ["Updates on results", "Fewer requests", "A smaller monthly option", "Matching gifts", "Volunteering first"]),
      one("How would you like to hear from us?", ["Email", "Mail", "Phone", "Please do not contact me"], { save: "contact_pref" }),
      long("Is there anything else you would like us to know?"),
    ],
    submit: "Submit responses",
    end: ["Thank you for your feedback", "We are grateful for every gift you have made."],
  }),

  // IT
  tpl("it.app-issue", "it", "Internal app feedback", ["request", "feedback"], "Let staff report problems or suggest improvements for the tools they use at work.", {
    cats: "bug-report feature-request it-request",
    teams: "it support",
    internal: true,
    added: "2026-11-03",
    fields: [
      fullName("Your name"),
      drop("Which application is this about?", ["Email and calendar", "Chat", "CRM", "HR system", "Finance system", "Intranet", "Other"], { required: true }),
      one("Type of feedback", ["Problem", "Idea or request"], { required: true, key: "type" }),
      long("Please describe the problem", { required: true, show: when("type", "is", "Problem") }),
      one("How much does it affect your work?", ["Minor impact", "Moderate impact, slows my work", "Severe impact, unable to work"], { show: when("type", "is", "Problem") }),
      file("Screenshot", { show: when("type", "is", "Problem") }),
      long("What would you like the application to do?", { key: "what_would_you_like_it", required: true, show: when("type", "is", "Idea or request") }),
      long("How would this help your team?", { show: when("type", "is", "Idea or request") }),
    ],
    submit: "Submit feedback",
    end: ["Your feedback has been recorded", "IT reviews new reports every working day."],
  }),

  // General
  tpl("general.concept-test", "general", "Concept test", ["survey", "feedback"], "Measure interest, purchase intent and an acceptable price for a new product idea.", {
    cats: "market-research product-feedback",
    teams: "product marketing founders",
    added: "2026-11-03",
    fields: [
    statement("Describe your product idea here in two or three sentences."),
    slider("How appealing is this product idea?", 0, 10, { required: true, key: "appeal" }),
    slider("How likely would you be to buy it?", 0, 10, { required: true, key: "likely" }),
    between("A fair price would be between ($)", 5, 200, { step: 5, key: "fair_price" }),
    rank("What matters most to you?", ["Price", "Quality", "Ease of use", "Appearance"], { key: "matters" }),
    long("What might prevent you from buying it?"),
    yesno("May we contact you when it launches?", { key: "contact_ok" }), email("Email", { show: { key: "contact_ok", op: "is", value: true } }),
  ],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "Your responses help us decide what to build."],
  }),
  tpl("general.website-feedback", "general", "Website feedback", ["feedback", "request"], "Let visitors report broken links, typos and pages that do not work.", {
    cats: "bug-report product-feedback feedback",
    teams: "marketing product",
    added: "2026-11-03",
    fields: [
      url("Which page is this about?"),
      one("Type of feedback", ["Broken link or button", "Typo or wrong information", "Slow page", "Difficulty finding information", "Idea or suggestion", "Other"], { required: true }),
      long("Please provide further details", { key: "tell_us_more", required: true }),
      drop("Device", ["Computer", "Phone", "Tablet"]),
      file("Screenshot"),
      scale("How easy is our site to use?", "Very hard", "Very easy"),
      email("Email", { required: false }),
    ],
    submit: "Submit feedback",
    end: ["Thank you for your feedback", "We review every report and correct what we can."],
  }),
  tpl("general.hybrid-work-survey", "general", "Hybrid work survey", ["survey"], "Ask staff where they work best and what the office needs.", {
    cats: "engagement questionnaire",
    teams: "hr operations",
    internal: true,
    added: "2026-11-03",
    fields: [
      one("Where do you work most weeks?", WHERE, { required: true }),
      one("Where would you prefer to work?", WHERE, { required: true }),
      many("Which days work best in the office?", ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]),
      matrix("How much do you agree?", ["I can focus at home", "I can focus in the office", "Meetings work well with remote colleagues", "I have the tools I need at home"], AGREE5),
      rank("What would improve the office?", ["Quiet space", "Better meeting rooms", "Food and coffee", "Parking or transit assistance", "More team days"], { key: "what_would_make_the_office" }),
      long("Other comments about how we work"),
    ],
    submit: "Submit survey",
    end: ["Thank you for your feedback", "We will share the results and any changes with everyone."],
  }),
  tpl("general.case-study", "general", "Case study questionnaire", ["feedback"], "Collect results, quotes and approval for a customer story.", {
    cats: "testimonial questionnaire",
    teams: "marketing success",
    added: "2026-11-03",
    pages: [
      {
        title: "Your story",
        fields: [
          long("What problem were you trying to solve?", { required: true }),
          text("What solution did you use before ours?"),
          long("What results have you seen?", { required: true, placeholder: "Time saved, revenue, fewer errors" }),
          long("Quote we may use"),
          one("May we use your company logo?", ["Yes", "No", "Please ask me first"]),
          agree("I approve this story for use once I have reviewed the draft."),
        ],
      },
      { title: "About you", fields: [fullName(), email(), company(undefined, { required: true, half: true }), jobTitle(undefined, { half: true }), website()] },
    ],
    submit: "Submit story",
    end: ["Thank you for sharing your story", "We will send a draft for your review within two weeks."],
  }),
  tpl("general.trial-exit", "general", "Trial exit survey", ["survey", "feedback"], "Learn why trial users did not purchase and what they chose instead.", {
    cats: "exit market-research",
    teams: "sales product",
    added: "2026-11-03",
    fields: [
      email("Email"),
      one(
        "What is your primary reason for not continuing?",
        ["Price", "Missing a required feature", "Difficult to set up", "Not enough time to evaluate it", "Chose another product", "Not the right time", "Other"],
        { required: true, key: "reason", save: "trial_exit_reason" },
      ),
      text("Which product did you choose?", { show: when("reason", "is", "Chose another product") }),
      text("Which feature was missing?", { show: when("reason", "is", "Missing a required feature") }),
      yesno("Would a longer trial be helpful?", { key: "would_a_longer_trial_help", show: when("reason", "is", "Not enough time to evaluate it") }),
      scale("How closely did the product meet your needs?", "Not closely", "Very closely"),
      yesno("May we follow up in a few months?", { key: "can_we_follow_up_in" }),
    ],
    submit: "Submit feedback",
    end: ["Thank you for trying our product", "We will use your responses to improve the product."],
  }),
];
