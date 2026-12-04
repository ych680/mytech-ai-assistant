// TEST-only deterministic policy. Product evidence always comes from the
// generated Master Dataset; aliases describe requests, never product facts.
function normalizeCatalogueUsage(value) {
  return value.normalize("NFKC").toLowerCase()
    .replace(/[\u2010-\u2015_-]/g, " ").replace(/[.,;!?()[\]"]/g, " ")
    .replace(/[&+/]/g, " and ").replace(/\s+/g, " ").trim();
}

function parseCatalogueUsage(requestedUsage, catalogue, compatibility, category) {
  if (typeof requestedUsage !== "string" || !requestedUsage.trim() || requestedUsage.length > 300) {
    return { valid: false, error: "A non-empty, supported main usage is required." };
  }
  const normalize = normalizeCatalogueUsage;
  const vocabulary = new Map();
  for (const entry of Object.values(catalogue)) {
    for (const tag of entry.main_usage) {
      vocabulary.set(normalize(tag), { tag: normalize(tag) });
    }
  }
  for (const group of Object.keys(compatibility)) {
    vocabulary.set(normalize(group), { group });
  }
  const aliases = {
    Gaming: ["game", "games", "play game", "play games", "playing games", "play a game", "playing a game", "video games", "videogames", "video gaming", "play video games", "playing video games", "playing computer games", "casual gaming"],
    Study: ["studying", "studies", "school", "schoolwork", "school work", "coursework", "homework", "student", "classes", "classwork", "taking notes", "take notes"],
    Office: ["work", "working", "office work", "office tasks", "business", "documents", "document editing", "spreadsheets"],
    Creative: ["design", "designing", "graphic design", "illustration", "video editing", "photo editing", "photo and video editing"],
    Photography: ["photo", "photos", "take photos", "taking photos", "photo taking", "take pictures", "taking pictures", "camera quality"],
    Media: ["movies", "videos", "watch movies", "watching movies", "watch videos", "watching videos", "video streaming", "streaming"],
    Music: ["listen to music", "listening to music", "listening", "audio", "songs", "podcasts"],
    Calls: ["call", "calling", "video calls", "voice calls"],
    Travel: ["travelling", "traveling", "commuting", "portable", "portability", "on the go"],
    Fitness: ["exercise", "exercising", "workout", "workouts", "working out", "daily health", "health monitoring"],
    Development: ["programming", "coding", "software development", "software programming", "software engineering"],
    Productivity: ["productive work", "multi tasking"],
    Typing: ["type documents"],
    "Noise cancellation": ["noise cancelling", "noise canceling", "active noise cancellation", "anc"],
    Daily: ["everyday", "everyday use", "basic use", "normal use", "casual use"]
  };
  for (const [group, phrases] of Object.entries(aliases)) {
    for (const phrase of phrases) {
      // Explicit dataset phrases take priority over aliases with broader meaning.
      if (!vocabulary.has(phrase)) vocabulary.set(phrase, { group });
    }
  }
  // Complete, category-scoped phrases: a qualitative Gaming preference, not
  // evidence of benchmarks. Never make 'good' or 'performance' filler words.
  if (category === "Laptop") {
    for (const phrase of ["gaming good performance", "gaming and good performance", "gaming with good performance", "good performance for gaming"]) {
      vocabulary.set(phrase, { tag: "gaming" });
    }
  }
  const phrases = [...vocabulary.keys()].sort((a, b) => b.split(" ").length - a.split(" ").length || b.length - a.length);
  const fillers = new Set(["i", "am", "would", "like", "want", "need", "looking", "it", "this", "device", "my", "mainly", "mostly", "primarily", "for", "to", "the", "a", "an", "and", "also", "use", "using", "with", "please", "only"]);
  const words = normalize(requestedUsage).split(" ");
  const requirements = [];
  for (let index = 0; index < words.length;) {
    const phrase = phrases.find(candidate => {
      const parts = candidate.split(" ");
      return parts.every((part, offset) => words[index + offset] === part);
    });
    if (phrase) {
      requirements.push(vocabulary.get(phrase));
      index += phrase.split(" ").length;
    } else if (fillers.has(words[index])) {
      index += 1;
    } else {
      // Includes unknown qualifiers, negation and ambiguous 'or' expressions.
      // A recognized substring must never hide unsupported request wording.
      return { valid: false, error: "Unrecognized or ambiguous main usage; please restate the intended use." };
    }
  }
  if (!requirements.length) return { valid: false, error: "A supported main usage is required." };
  return { valid: true, requirements };
}

function checkCatalogueUsage(product, requestedUsage, catalogue, compatibility) {
  const parsed = parseCatalogueUsage(requestedUsage, catalogue, compatibility, product.category);
  if (!parsed.valid) return parsed;
  const normalize = normalizeCatalogueUsage;
  const tags = product.main_usage.map(normalize);
  const supported = parsed.requirements.every(requirement => requirement.tag
    ? tags.includes(requirement.tag)
    : tags.some(tag => compatibility[requirement.group].some(term =>
      (" " + tag + " ").includes(" " + normalize(term) + " "))));
  return { valid: supported, error: supported ? "" : "The product's Master Dataset usage tags do not support the requested usage." };
}

// OFFLINE Phase 3 policy. Catalogue eligibility diagnoses omissions; it never
// manufactures recommendations or substitutes catalogue facts for retrieval.
function completionControlMessage(value) {
  const text = String(value || "").trim().replace(/[.!?]+$/, "");
  if (/^(?:hi|hello|hey)(?:\s+(?:hi|hello|hey|there|mytech))*$/i.test(text)) return true;
  const withoutGreeting = text.replace(/^(?:(?:hi|hello|hey)(?:\s+(?:there|mytech))?[,!]?\s+)+/i, "");
  // Whole capability questions only: no individual shopping category, budget,
  // usage qualifier or appended purchase clause is swallowed by this grammar.
  const capability = /^(?:(?:what|which) (?:(?:types|kinds) of )?(?:products|devices|electronics|electronic products|(?:product )?categories) (?:can|do|does) (?:you|mytech) (?:recommend|support)|what (?:can you|can mytech|do you|does mytech) (?:do|recommend|support|help(?: me)? with)|how can (?:you|mytech) help(?: me)?|(?:can|could) you help(?: me)?)$/i;
  if (capability.test(withoutGreeting)) return true;
  return /^(?:(?:hi|hello|hey)(?:\s+(?:hi|hello|hey|there|mytech))*|what (?:can you|can mytech|do you) (?:do|help(?: me)? with|recommend)|what (?:products|categories) (?:do you|does mytech) support|which (?:product )?categories can you recommend|(?:please )?(?:tell me a joke|write (?:me )?(?:an? |my )?essay|help me with my homework)|what(?:'s| is) the weather|(?:please )?(?:translate|quote|repair)\b.*)$/i.test(withoutGreeting)
    || /^(?:i (?:need|want)|(?:can you )?recommend)\s+(?:an?\s+)?(?:cameras?|printers?|televisions?|tvs?|routers?|speakers?|projectors?|consoles?)\b/i.test(withoutGreeting);
}
