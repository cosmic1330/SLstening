/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { REMEMBERED_EMAIL_KEY } from "../auth/service";
import i18n from "../i18n";
import Login from "../pages/Login";
import Register from "../pages/Register";

const auth = vi.hoisted(() => ({ signInWithPassword: vi.fn(), signUp: vi.fn() }));
vi.mock("../supabase", () => ({ supabase: { auth } }));
vi.mock("../context/UserContext", () => ({ useUser: () => ({ oauthCallbackStatus: "idle" }) }));

function renderAuth(path: string) {
  render(
    <MemoryRouter initialEntries={[{ pathname: path, state: { from: "/dashboard/market" } }]}>
      <Routes>
        <Route path="/auth/login" element={<Login />} />
        <Route path="/auth/register" element={<Register />} />
        <Route path="/dashboard/market" element={<div>Market destination</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Authentication screens", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    localStorage.clear();
    await i18n.changeLanguage("en");
  });

  it("preserves the intended route and remembers only the email after password sign-in", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: { session: { user: {} } }, error: null });
    localStorage.setItem("slitenting-password", "old-test-password");
    renderAuth("/auth/login");

    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "sample@example.test" } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "test-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    expect(await screen.findByText("Market destination")).toBeTruthy();
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: "sample@example.test", password: "test-password" });
    expect(localStorage.getItem(REMEMBERED_EMAIL_KEY)).toBe("sample@example.test");
    expect(localStorage.getItem("slitenting-password")).toBeNull();
  });

  it("keeps password mismatch feedback and shows the email confirmation step on signup", async () => {
    auth.signUp.mockResolvedValue({ data: { session: null }, error: null });
    renderAuth("/auth/register");

    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "sample@example.test" } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "test-password" } });
    const confirmation = screen.getByLabelText(/^Confirm Password/);
    fireEvent.change(confirmation, { target: { value: "mismatch" } });
    const register = screen.getByRole("button", { name: "Register" });
    fireEvent.click(register);
    expect(screen.getByRole("alert").textContent).toBe("Passwords do not match.");
    expect(auth.signUp).not.toHaveBeenCalled();

    fireEvent.change(confirmation, { target: { value: "test-password" } });
    fireEvent.click(register);
    expect((await screen.findByRole("status")).textContent).toContain("Check your email");
    expect(screen.queryByLabelText(/^Password/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Already have an account/ }));
    expect(await screen.findByRole("heading", { name: "Welcome Back" })).toBeTruthy();
  });
});
