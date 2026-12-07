import React from "react";
import { Link } from "react-router-dom";
import { Arrow, IconTile, ICONS, PageHero, WebFooter, WebNav, usePage } from "../../web/site";
import "./EventsProfile.css";

const SIGNUP = "/signup?portal=events";
const LOGIN = "/login?portal=events";

const features = [
  { icon: ICONS.cap, title: "Reach the right students", text: "Publish a public event in All Events, or choose one university so its students see it in My Campus." },
  { icon: ICONS.doc, title: "Set up registrations", text: "Set the registration deadline, capacity, and questions students answer in the app." },
  { icon: ICONS.qr, title: "Run event day", text: "Track registrations and tickets from your Events Portal. Use check-in when it is available in your workspace." },
];

const steps = [
  { icon: ICONS.userPlus, title: "Apply for access", text: "Tell tdc. about your society or organization. You can also request access from an existing partner account." },
  { icon: ICONS.calendar, title: "Create and submit an event", text: "Add your event details and cover, select an audience, then submit the draft for review." },
  { icon: ICONS.users, title: "Welcome your attendees", text: "Approved events appear in the student app. Follow registrations from your workspace." },
];

const questions = [
  { title: "Who can apply?", text: "University societies, companies, and other organizations can apply to organize events for students." },
  { title: "Does saving a draft publish it?", text: "Drafts stay private. Submit your event for review, and it appears in the app after tdc. approves it." },
  { title: "Can I host a paid event?", text: "Free events are supported. Paid ticketing is available in eligible workspaces, with payment instructions and a refund policy reviewed before publication." },
  { title: "Where do students register?", text: "Students browse and register in the tdc. app. University events appear under My Campus when the student's saved university matches." },
];

function EventsPreview() {
  return (
    <div className="events-public-preview">
      <div className="events-preview-heading">
        <IconTile d={ICONS.calendar} />
        <div>
          <strong>Campus workshop</strong>
          <span>Example event</span>
        </div>
      </div>
      <dl className="events-preview-facts">
        <div><dt>Audience</dt><dd>My Campus</dd></div>
        <div><dt>Registration</dt><dd>Free</dd></div>
        <div><dt>Publication</dt><dd>Ready for review</dd></div>
      </dl>
    </div>
  );
}

export default function EventsProfile() {
  usePage("for events", "Organize public and university events for students on tdc. Create events, manage registrations, and track tickets from the Events Portal.");

  return (
    <div className="tdcw">
      <WebNav />
      <main>
        <PageHero eyebrow="for event organizers" title="Bring your event to campus" lead="From society meetups to workshops and competitions, create an event and let students register in the tdc. app." aside={<EventsPreview />}>
          <div className="hero-ctas">
            <Link to={SIGNUP} className="btn btn-primary">Apply for Events access <Arrow /></Link>
            <Link to={LOGIN} className="btn btn-secondary">Events Portal log in</Link>
          </div>
        </PageHero>

        <section className="wrap section">
          <div className="section-head"><h2 className="h-lg">Plan and manage your event<span className="dot" aria-hidden="true">.</span></h2></div>
          <div className="grid grid-3">
            {features.map(({ icon, title, text }) => (
              <div className="card" key={title}><IconTile d={icon} /><h3>{title}</h3><p>{text}</p></div>
            ))}
          </div>
        </section>

        <section className="wrap section">
          <div className="band-soft">
            <div className="section-head"><h2 className="h-md">How it works<span className="dot" aria-hidden="true">.</span></h2></div>
            <div className="grid grid-3">
              {steps.map(({ icon, title, text }, index) => (
                <div className="card" key={title}><IconTile d={icon} n={index + 1} /><h3>{title}</h3><p>{text}</p></div>
              ))}
            </div>
          </div>
        </section>

        <section className="wrap section">
          <div className="grid-2">
            <h2 className="h-lg">Organizer questions<span className="dot" aria-hidden="true">.</span></h2>
            <div className="faq">
              {questions.map(({ title, text }) => <details key={title}><summary>{title}</summary><p>{text}</p></details>)}
            </div>
          </div>
        </section>

        <section className="wrap section">
          <div className="cta-box">
            <div><h2>Ready to host an event<span className="dot">?</span></h2><p>Apply for an organizer workspace or log in to manage your events.</p></div>
            <div className="events-public-cta">
              <Link to={SIGNUP} className="btn btn-accent">Apply for Events access</Link>
              <Link to={LOGIN} className="btn btn-ghost-dark">Events Portal log in</Link>
            </div>
          </div>
        </section>
      </main>
      <WebFooter />
    </div>
  );
}
