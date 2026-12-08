import { answerPublicChat } from "./PublicChat";

jest.mock("react-router-dom", () => ({ Link: "a" }), { virtual: true });

test("distinguishes student discount questions from brand offer setup", () => {
  const browse = answerPublicChat("How do I find brands and discounts?");
  expect(browse.topic).toBe("brands");
  expect(browse.answer.steps[0]).toMatch(/go to Brands/);
  expect(answerPublicChat("How do I set up a discount for my brand?").topic).toBe("partner");
});

test("follows up on discount instructions and avoids treating online events as discounts", () => {
  expect(answerPublicChat("How do I use it?", "brands").topic).toBe("redeem");
  expect(answerPublicChat("Can I use it online?", "redeem").topic).toBe("online");
  expect(answerPublicChat("Are there online events?").topic).toBe("events");
});

test("answers with a brand name from the live deals list", () => {
  const { answer } = answerPublicChat("Is Dear Croissant available?", null, [{ name: "Dear Croissant" }]);
  expect(answer.reply).toContain("Dear Croissant appears in the current public deals list");
});
