// Phase 2: the audience field (Admin Events and the Event Creator form) and the admin form's audience logic.
import React, { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import AudienceFields, { audienceError, EMPTY_AUDIENCE } from "./AudienceFields";
import { emptyForm, formFromEvent, validateForm, buildPayload } from "../screens/events/formLogic";

jest.mock("./UniversitySelect", () => ({ __esModule: true, default: ({ id, value, onChange }) => require("react").createElement("button", { type: "button", id, onClick: () => onChange("Institute of Business Administration", { id: "64b000000000000000000001" }) }, value || "pick university") }));

function Harness({ initial = EMPTY_AUDIENCE, locked = false, onValue }) {
  const [v, setV] = useState(initial);
  return <AudienceFields idPrefix="t" value={v} locked={locked} error={audienceError(v)} onChange={(x) => { setV(x); onValue?.(x); }} />;
}

test("public by default; choosing university asks for a directory university", () => {
  const seen = [];
  render(<Harness onValue={(v) => seen.push(v)} />);
  expect(screen.getByRole("radio", { name: "public" })).toBeChecked();
  expect(screen.getByText(/Every student and guest sees it/)).toBeInTheDocument();
  expect(screen.queryByText("pick university")).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "university" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Choose the university from the list");
  expect(screen.getByLabelText("university *")).toBeInTheDocument();
  fireEvent.click(screen.getByText("pick university"));
  expect(seen[seen.length - 1]).toEqual({ audience: "university", universityId: "64b000000000000000000001", universityName: "Institute of Business Administration" });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText(/Only students whose saved university is this one/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("radio", { name: "public" }));
  expect(seen[seen.length - 1]).toEqual({ audience: "public", universityId: "", universityName: "" }); // switching back clears it
});

test("locked once students registered: read only, says why", () => {
  render(<Harness locked initial={{ audience: "university", universityId: "u1", universityName: "LUMS" }} />);
  expect(screen.queryByRole("radio")).toBeNull();
  expect(screen.getByText(/University: LUMS \(My Campus\)/)).toBeInTheDocument();
  expect(screen.getByText(/can't change/)).toBeInTheDocument();
});

describe("Admin Events form logic", () => {
  const templates = { categories: [{ name: "Workshops", createFields: [], registrationFields: [] }], generic: { name: "General", generic: true, createFields: [], registrationFields: [] } };
  const filled = (f) => ({ ...f, values: { ...f.values, title: "Career Fair", organizer: "tdc", city: "Karachi", description: "x", date: "Sat" } });

  test("a new event is public; the request says so", () => {
    const f = filled(emptyForm(templates, "Workshops"));
    expect(f.audience).toEqual({ audience: "public", universityId: "", universityName: "" });
    const body = buildPayload(templates, f, "", { isCreate: true });
    expect(body.audience).toBe("public");
    expect(body.audienceUniversityId).toBeUndefined();
  });

  test("university without a university: a form error; with one: sent", () => {
    const f = filled(emptyForm(templates, "Workshops"));
    f.audience = { audience: "university", universityId: "", universityName: "" };
    expect(validateForm(templates, f).audience).toBe("Choose the university from the list");
    f.audience = { audience: "university", universityId: "64b000000000000000000001", universityName: "IBA" };
    expect(validateForm(templates, f).audience).toBeUndefined();
    const body = buildPayload(templates, f, "", { isCreate: true });
    expect(body).toMatchObject({ audience: "university", audienceUniversityId: "64b000000000000000000001" });
  });

  test("an older event (no audience) opens as public; a university event with registrations is locked and not sent", () => {
    const old = formFromEvent(templates, { _id: "e1", type: "Workshops", title: "Old", registeredCount: 0 }, null);
    expect(old.audience.audience).toBe("public");
    expect(old.audienceLocked).toBe(false);
    const booked = formFromEvent(templates, { _id: "e2", type: "Workshops", title: "IBA fair", audience: "university", audienceUniversity: "u1", audienceUniversityName: "IBA", registeredCount: 3 }, null);
    expect(booked.audience).toEqual({ audience: "university", universityId: "u1", universityName: "IBA" });
    expect(booked.audienceLocked).toBe(true);
    const body = buildPayload(templates, filled(booked), "", { isCreate: false });
    expect(body.audience).toBeUndefined();
    expect(body.audienceUniversityId).toBeUndefined();
  });
});
