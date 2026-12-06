// The composer's copy (§7.6.3, §7.6.6) and the address, in a leaf module: the engine imports it directly (§9.2: engine
// strings come from src/content) without loading the rest of `site`. `site.contactUnit` and `site.email` are these.

export const email = 'aashishg2003@gmail.com';

/** The EmailJS keys (§7.6.6), here so the engine's send needs no `site` import; `site.emailjs` re-exports them. */
export const emailjs = { serviceId: 'service_wwbtyhd', templateId: 'template_o9xra08', publicKey: '15xmVfRvzX3r1PCbD' } as const;

export const contactUnit = {
  engraving: 'AASHISH · COMPOSER · 01',
  legends: { ask: 'ASK', send: 'SEND', suggest: 'SUGGEST', topic: 'TOPIC', email: 'EMAIL', copied: 'COPIED' },
  // An inline mailto link's copy (owner, 2026-11-29): the tag beside the link (the trace reads `trace.copied`).
  mail: { copied: 'Copied ✓' },
  aria: {
    ask: 'Ask Aashish: open the plate',
    // PLATE's knob reads ASK and asks (batch E 3a, WCAG 2.5.3: the name holds the visible word).
    askPlate: 'Ask',
    send: 'Send',
    suggest: 'Suggest a question',
    topic: (t: string) => `Topic: ${t}, press to change`,
    email: 'Copy email address',
    minimise: 'Minimise',
    closeForm: 'Close form',
    field: 'Ask a question', // proposed
    removeQ: 'Remove your question', // proposed
    formGroup: 'Message form', // proposed
    pause: 'Pause animation',
    play: 'Play animation',
    close: 'Close', // proposed
    expNav: 'Experience', // proposed
    // A media strip's keys (strip A, research 2 mock `strip.html?v=a`).
    prevSlide: 'Previous slide',
    nextSlide: 'Next slide',
  },
  placeholder: { first: 'Ask about my work', next: 'Ask a follow-up' },
  // Batch F item 3 (owner, Dec 6): "can I hire you?" is no longer a starter (it only ever got the human hand-off).
  starters: ['what did you build at Leena?', 'how do you test agents?', 'tell me about crewmate'],
  // Batch F item 4 (owner, Dec 6): "a role" is no longer a topic.
  topics: ['building agents', 'one of the projects', 'something else'],
  trace: {
    firstIdle: '› routing runs in your browser · nothing is generated',
    nextIdle: "› ask about my projects, my work or what I've written",
    filled: '› Enter to ask',
    starter: (k: number, n: number) => `› starter ${k} of ${n} · press ASK`,
    copied: (addr: string) => `› address copied: ${addr}`, // owner, EMAIL feedback
    // The clipboard refused: the address itself, to select, and a mailto opens (mockup :1790; owner, EMAIL feedback).
    address: (addr: string) => `› ${addr} · copy failed, select it`,
    // SEND with an empty field (mockup :1771).
    typeFirst: '› type a question first, or press SUGGEST',
    // TOPIC pressed in FORM (mockup :1784).
    topic: (t: string) => `› about · ${t}`,
    formIdle: '› to Aashish · SEND delivers it to my inbox', // proposed
    formValid: '› ready · SEND delivers it to my inbox', // proposed
    sending: '› sending', // proposed
    sent: (visitor: string) => `› sent to Aashish · I'll reply to ${visitor}`, // proposed
    failed: (addr: string) => `› not sent · your message is still here · or write to ${addr}`, // proposed
    throttled: '› sent a moment ago · try again in 30 s', // proposed
    timedOut: (addr: string) => `› no answer from the mail service · it may still arrive · if not, write to ${addr}`, // proposed
    invalid: (reason: string) => `› not sent · ${reason}`, // proposed
    formClosed: '› form closed · Write a message opens it again', // proposed
    routed: (agent: string, what: string) => `› last: ${agent} · ${what}`,
    noOwner: '› no agent owns this · asking a human',
  },
  invalid: {
    name: 'add your name',
    emailEmpty: 'add your email, so I can reply',
    emailBad: "That email doesn't look complete: it needs a name, an @ and a domain",
    message: 'write a message of at least 10 characters',
  },
  writeMessage: 'Write a message',
  // proposed (§7.6.6): /contact/'s own line.
  pageLine: 'Want to compare notes on building agents? Write to me in the form below. SEND delivers it to my inbox.',
  // With JavaScript off there is no form, only the email link below (§3.5).
  pageLineNoJs: 'Want to compare notes on building agents? Email me at the address below.',
} as const;
