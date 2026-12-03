import React from "react";
import axios from "axios";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AccountSettingsLayout } from "./AccountSettingsLayout";
import { uploadImage } from "../screens/events/eventsApi";

jest.mock("axios");
jest.mock("./kit", () => ({ ...jest.requireActual("./kit"), toast: jest.fn() }));
jest.mock("../screens/events/eventsApi", () => ({
  IMAGE_TYPES: ["image/png"],
  MAX_IMAGE_BYTES: 5000000,
  uploadImage: jest.fn(),
}));

test("settings uploads a hosted image and saves its URL to the account", async () => {
  const photo = "https://example.test/profile.png";
  uploadImage.mockResolvedValue(photo);
  axios.post.mockResolvedValue({ data: { user: { profileImage: photo } } });
  const { container } = render(
    <AccountSettingsLayout screen="employer-settings" name="Example company" role="Employer" token="token" imageLabel="Change logo">
      <section>Company details</section>
    </AccountSettingsLayout>
  );
  expect(screen.getByRole("heading", { name: "Example company" })).toBeTruthy();
  const file = new File(["image"], "logo.png", { type: "image/png" });
  fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [file] } });
  await waitFor(() => expect(container.querySelector(".ps-avatar img")?.getAttribute("src")).toBe(photo));
  expect(uploadImage).toHaveBeenCalledWith(file);
  expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/profile\/update-profile$/), { profileImage: photo }, { headers: { Authorization: "Bearer token" } });
});
