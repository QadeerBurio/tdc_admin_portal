// Meta consent sheet A/B test card (flag metaSheetEarlyV1): the two yes rates from GET /api/app/meta-sheet/results.
import React from "react";
import { render, screen, act } from "@testing-library/react";
import MetaSheetAbCard, { rateText } from "./MetaSheetAbCard";
import api from "../services/api";

jest.mock("../services/api", () => ({ __esModule: true, default: { get: jest.fn() } }));
jest.mock("./kit", () => ({
  Card: ({ title, children }) => <section aria-label={title}>{children}</section>,
}));

const g = (shown, yes, notNow) => ({ shown, yes, notNow, noAnswer: shown - yes - notNow, yesRate: shown ? yes / shown : null });

beforeEach(() => api.get.mockReset());

test("shows both yes rates and the counts", async () => {
  api.get.mockResolvedValue({ data: { flag: "metaSheetEarlyV1", groups: { A: g(40, 10, 20), B: g(8, 6, 1) } } });
  render(<MetaSheetAbCard />);
  expect(await screen.findByLabelText("group A yes rate")).toHaveTextContent("25.0%");
  expect(screen.getByLabelText("group B yes rate")).toHaveTextContent("75.0%");
  expect(screen.getByTestId("meta-ab-A")).toHaveTextContent("shown 40 · yes 10 · not now 20 · no answer 10");
  expect(screen.getByTestId("meta-ab-B")).toHaveTextContent("shown 8 · yes 6 · not now 1 · no answer 1");
  expect(api.get).toHaveBeenCalledWith("/app/meta-sheet/results");
});

test("no results yet: says so", async () => {
  api.get.mockResolvedValue({ data: { flag: "metaSheetEarlyV1", groups: { A: g(0, 0, 0), B: g(0, 0, 0) } } });
  render(<MetaSheetAbCard />);
  expect(await screen.findByText(/no results yet/)).toBeInTheDocument();
});

test("an older server (404) or no permission (403): nothing shown", async () => {
  for (const status of [404, 403]) {
    api.get.mockRejectedValueOnce({ response: { status } });
    const { container, unmount } = render(<MetaSheetAbCard />);
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
    unmount();
  }
});

test("other errors: a short message", async () => {
  api.get.mockRejectedValue({ response: { status: 500 } });
  render(<MetaSheetAbCard />);
  expect(await screen.findByRole("alert")).toHaveTextContent("results could not be loaded");
});

test("rateText", () => {
  expect(rateText({ shown: 0, yes: 0 })).toBe("–");
  expect(rateText(undefined)).toBe("–");
  expect(rateText({ shown: 3, yes: 1 })).toBe("33.3%");
});
