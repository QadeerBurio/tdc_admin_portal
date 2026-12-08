import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import CandidatesManager from "./CandidateManager";

jest.mock("axios", () => ({ get: jest.fn() }));

beforeEach(() => axios.get.mockReset());

test("loads shortlisted candidates a page at a time", async () => {
  axios.get.mockImplementation(async (url, { params }) => ({
    data: {
      candidates: [{ _id: String(params.page), fullName: `Candidate on page ${params.page}`, status: "shortlisted" }],
      page: params.page,
      totalPages: 2,
      total: 9,
      counts: { total: 12, shortlisted: 9 },
    },
  }));
  render(<CandidatesManager token="test" initialStatus="shortlisted" />);

  await screen.findByText("Candidate on page 1");
  fireEvent.click(screen.getByRole("button", { name: "Next Page" }));
  await screen.findByText("Candidate on page 2");
  expect(axios.get.mock.calls.map(([, { params }]) => params)).toEqual([
    { page: 1, limit: 8, status: "shortlisted", search: "", sort: "recent" },
    { page: 2, limit: 8, status: "shortlisted", search: "", sort: "recent" },
  ]);
});

test("offers a retry when candidate loading fails", async () => {
  axios.get.mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce({
    data: { candidates: [], page: 1, totalPages: 1, total: 0, counts: { total: 0 } },
  });
  render(<CandidatesManager token="test" />);

  await screen.findByText("Candidates unavailable");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText("No candidates found");
  await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(2));
});
