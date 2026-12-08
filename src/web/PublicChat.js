import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import chatbotLogo from "./assets/tdc-chatbot.svg";
import "./PublicChat.css";
import { API_ORIGIN } from "../config/api";

const app = "/#app";
const deals = "/OfferImagesGallery";
const topics = {
  app: { title: "Get the app", href: app, reply: "Open the app section below, choose the App Store or Google Play, then sign in or create a student account." },
  brands: { title: "Browse student deals", href: deals, reply: "You can preview partner brands here. To find an offer you can use, check the brand in the tdc. app.", steps: ["Open tdc. and go to Brands.", "Search for the brand or browse by category and city.", "Open an offer to check its discount, eligible branches, and whether it works online or in-store."] },
  redeem: { title: "Open the app section", href: app, reply: "Open tdc. and sign in to claim a student discount.", steps: ["In Brands, open the offer and read its terms.", "For an in-store offer, follow the claim and QR instructions in the app when you?re at the counter.", "For an online offer, check My Discounts for the code and use it as the offer directs."] },
  online: { title: "Open the app section", href: app, reply: "Check that the offer is marked Online in the tdc. app. After claiming it, open My Discounts to find the code. The offer tells you whether to enter it at checkout or show it to the brand." },
  partner: { title: "For Brands", href: "/brands", reply: "Use the Brand Portal to offer discounts to students.", steps: ["Apply for a Brand account and wait for approval.", "Open Discounts and choose Create Offer.", "Set the discount and redemption terms, then check the offer?s status in the portal."] },
  events: { title: "Open the app section", href: app, reply: "Open Events in the tdc. app. All Events lists public events. My Campus shows events for the university saved to your profile. Open an event to see registration and ticket details." },
  organizer: { title: "Organize an event", href: "/for-events", reply: "Apply for Events access. After your workspace is approved, create an event, choose Public or University, and submit it for review." },
  employer: { title: "For Employers", href: "/company_profile", reply: "Register as an employer to post internships or entry-level roles and review applications in the Employer Portal." },
  career: { title: "Open the app section", href: app, reply: "Open Career Hub in the app to browse internships and entry-level jobs. Use Resume Studio to prepare a CV before applying." },
  scholarship: { title: "Open the app section", href: app, reply: "Open Study Abroad in the app to browse scholarships. Check the listing for eligibility, deadlines, and the application link." },
  support: { title: "Contact support", href: "/#contact", reply: "Visit the contact section to get help from the tdc. team." },
};

const intents = [
  ["organizer", /\b(host|organi[sz]e|create|publish)\b.*\b(events?|workshops?)\b|\bevent creator\b/i],
  ["partner", /\b(my brand|own a (brand|shop|store)|add (my |a )?brand|join as a brand|brand portal|brand account|partner as a brand|create (an? )?offer|set up (an? )?(offer|discount))\b/i],
  ["employer", /\b(hire|hiring|employers?|recruit|post a job)\b/i],
  ["online", /\b(online|checkout|promo code|coupon code)\b/i],
  ["redeem", /\b(redeem|claim|scan|voucher|use (a |my |the )?(discount|offer|deal)|discounts? (work|set|use))\b/i],
  ["brands", /\b(brands?|deals?|discounts?|offers?)\b/i],
  ["app", /\b(download|install|app store|play store|android|iphone|sign up|signup)\b/i],
  ["events", /\b(events?|tickets?|my campus|workshops?)\b/i],
  ["scholarship", /\b(scholarships?|study abroad|admissions?)\b/i],
  ["career", /\b(jobs?|internships?|cv|resume|career)\b/i],
  ["support", /\b(contact|support|password|problem|error)\b/i],
];

export function answerPublicChat(message, previousTopic, liveBrands = []) {
  const text = message.toLowerCase().replace(/[?']/g, "").trim();
  const namedBrand = liveBrands.find((brand) => brand.name?.length >= 4 &&
    ` ${text.replace(/[^a-z0-9]+/g, " ")} `.includes(` ${brand.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `));
  let topic = intents.find(([, pattern]) => pattern.test(text))?.[0];

  if (topic === "online" && !["brands", "redeem", "online"].includes(previousTopic) && !/\b(discounts?|deals?|offers?|code|checkout)\b/.test(text) && !namedBrand) {
    topic = intents.find(([id, pattern]) => id !== "online" && pattern.test(text))?.[0];
  }
  if (namedBrand && (!topic || topic === "brands")) {
    return { topic: "brands", trackedTopic: "brands", answer: { ...topics.brands, reply: `${namedBrand.name} appears in the current public deals list. Open tdc., go to Brands, and search for it to see the current offer and eligible branches.`, steps: undefined } };
  }
  if (!topic && previousTopic && /^(how|where|what next|can i|do i|show me|yes)\b/.test(text)) {
    topic = previousTopic === "brands" ? "redeem" : previousTopic;
  }
  if (topic) return { topic, trackedTopic: topic, answer: topics[topic] };
  if (/^(hi|hello|hey|salam)\b/.test(text)) {
    return { topic: previousTopic, trackedTopic: "greeting", answer: { reply: "Hi! I can walk you through finding a brand, claiming a discount, or setting up a partner account. What would you like to do?" } };
  }
  return { topic: previousTopic, trackedTopic: "unmatched", answer: { ...topics.support, reply: "Could you tell me what you?re trying to do? For example, ask how to find a brand, redeem an offer, or create a discount for your business." } };
}

const prompts = [
  { label: "Find brands and discounts", question: "How do I find brands and discounts?" },
  { label: "Use a discount", question: "How do I redeem an offer?" },
  { label: "Set up brand offers", question: "How do I set up a discount for my brand?" },
];

export default function PublicChat({ liveBrands = [] }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState([]);
  const sessionId = useRef("");
  const launcher = useRef(null);
  const input = useRef(null);
  const log = useRef(null);
  const closeButton = useRef(null);

  useEffect(() => { if (open) closeButton.current?.focus(); }, [open]);
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [open, messages]);

  const close = () => { setOpen(false); launcher.current?.focus(); };
  const track = (event) => {
    if (!sessionId.current) sessionId.current = window.crypto?.randomUUID?.() || "";
    if (!sessionId.current) return;
    fetch(`${API_ORIGIN}/api/analytics/public-chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: sessionId.current, ...event }),
      keepalive: true,
      credentials: "omit",
    }).catch(() => {});
  };

  const send = (value, source = "typed") => {
    const message = value.trim();
    if (!message) return;
    const reply = answerPublicChat(message, messages.at(-1)?.topic, liveBrands);
    track({ kind: "prompt", source, topic: reply.trackedTopic, answered: reply.trackedTopic !== "unmatched" });
    setMessages((previous) => [...previous.slice(-39), { message, ...reply }]);
    setDraft("");
  };

  return (
    <div className="tdc-public-chat">
      {open && (
        <section id="tdc-public-chat" className="tdc-chat-panel" aria-labelledby="tdc-chat-title" onKeyDown={(event) => { if (event.key === "Escape") close(); }}>
          <header className="tdc-chat-head">
            <img className="tdc-chat-avatar" src={chatbotLogo} alt="" width={42} height={42} />
            <div className="tdc-chat-heading"><h2 id="tdc-chat-title">Ask tdc<span className="dot">.</span></h2><p>App and partner help</p></div>
            <button type="button" className="tdc-chat-close" ref={closeButton} aria-label="Close chat" onClick={close}>×</button>
          </header>
          <div className="tdc-chat-log" role="log" aria-label="Chat conversation" ref={log}>
            <p className="tdc-chat-answer">Hi! What would you like to do in tdc.?</p>
            {messages.map(({ message, answer }, index) => (
              <div key={index} className="tdc-chat-turn">
                <p className="tdc-chat-message">{message}</p>
                <div className="tdc-chat-answer">
                  <p>{answer.reply}</p>
                  {answer.steps?.length > 0 && <ol>{answer.steps.map((step) => <li key={step}>{step}</li>)}</ol>}
                  {answer.href && (answer.href.startsWith("/#") ? <a href={answer.href} onClick={close}>{answer.title}</a> : <Link to={answer.href} onClick={close}>{answer.title}</Link>)}
                </div>
              </div>
            ))}
          </div>
          <div className="tdc-chat-suggestions" aria-label="Suggested questions">
            {prompts.map(({ label, question }) => (
              <button key={label} type="button" onClick={() => send(question, "suggested")}>{label}</button>
            ))}
          </div>
          <form className="tdc-chat-compose" onSubmit={(event) => { event.preventDefault(); send(draft); }}>
            <input ref={input} aria-label="Your question" placeholder="Type a question" maxLength={300} value={draft} onChange={(event) => setDraft(event.target.value)} />
            <button type="submit" disabled={!draft.trim()}>Send</button>
          </form>
        </section>
      )}
      <button ref={launcher} type="button" className="tdc-chat-launcher" aria-label={open ? "Close Ask tdc." : "Open Ask tdc."} aria-expanded={open} aria-controls={open ? "tdc-public-chat" : undefined} onClick={() => { if (open) close(); else { track({ kind: "open" }); setOpen(true); } }}><img src={chatbotLogo} alt="" width={58} height={58} /></button>
    </div>
  );
}
