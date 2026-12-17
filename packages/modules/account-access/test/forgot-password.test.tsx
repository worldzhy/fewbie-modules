import { describe, expect, it, vi } from "vitest";

import { expectNoViolations } from "@testing/a11y";
import { makeLabels } from "@testing/labels";
import { render, screen, userEvent, waitFor } from "@testing/render";
import { ForgotPasswordPage } from "../features/forgot-password/forgot-password";
import type { ForgotPasswordLabels, ForgotPasswordPort } from "../features/forgot-password/types";

function setup(
  overrides: Partial<ForgotPasswordPort> = {},
  props: { onReset?: () => void; onError?: (message: string) => void } = {},
) {
  const port: ForgotPasswordPort = {
    sendVerificationCode: vi.fn().mockResolvedValue({}),
    resetPassword: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  const labels = makeLabels<ForgotPasswordLabels>();
  const view = render(
    <ForgotPasswordPage labels={labels} port={port} onReset={props.onReset} onError={props.onError} />,
  );
  return { port, view, user: userEvent.setup() };
}

describe("forgot-password conformance", () => {
  it("renders the request form from host labels", () => {
    setup();
    expect(screen.getByText("label:forgotTitle")).toBeInTheDocument();
    expect(screen.getByLabelText("label:forgotEmailLabel")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "label:forgotGetCode" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "label:forgotResetButton" })).toBeInTheDocument();
  });

  it("blocks an empty submission with validation errors", async () => {
    const { port, user } = setup();
    await user.click(screen.getByRole("button", { name: "label:forgotResetButton" }));
    expect(screen.getByText("label:forgotEmailRequired")).toBeInTheDocument();
    expect(screen.getByText("label:forgotCodeRequired")).toBeInTheDocument();
    expect(screen.getByText("label:forgotPasswordRequired")).toBeInTheDocument();
    expect(port.resetPassword).not.toHaveBeenCalled();
  });

  it("requests a code through the port and starts the cooldown", async () => {
    const { port, user } = setup();
    await user.type(screen.getByLabelText("label:forgotEmailLabel"), "user@example.com");
    await user.click(screen.getByRole("button", { name: "label:forgotGetCode" }));
    await waitFor(() => expect(port.sendVerificationCode).toHaveBeenCalledWith("user@example.com"));
    expect(await screen.findByText("60s")).toBeInTheDocument();
  });

  it("shows the live password checklist once typing starts", async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText("label:forgotNewPasswordLabel"), "abc");
    expect(screen.getByText("label:forgotPasswordRuleLength")).toBeInTheDocument();
    expect(screen.getByText("label:forgotPasswordRuleSymbol")).toBeInTheDocument();
  });

  it("reports a failed reset", async () => {
    const { user } = setup({ resetPassword: vi.fn().mockRejectedValue(new Error("boom")) });
    await user.type(screen.getByLabelText("label:forgotEmailLabel"), "user@example.com");
    await user.type(screen.getByLabelText("label:forgotCodeLabel"), "123456");
    await user.type(screen.getByLabelText("label:forgotNewPasswordLabel"), "Abcdef1!");
    await user.click(screen.getByRole("button", { name: "label:forgotResetButton" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("label:forgotResetFailed");
  });

  it("reports a failed code request", async () => {
    const { user } = setup({ sendVerificationCode: vi.fn().mockRejectedValue(new Error("boom")) });
    await user.type(screen.getByLabelText("label:forgotEmailLabel"), "user@example.com");
    await user.click(screen.getByRole("button", { name: "label:forgotGetCode" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("label:forgotRequestFailed");
  });

  it("hands failures to the host when onError is provided", async () => {
    const onError = vi.fn();
    const { user } = setup({ resetPassword: vi.fn().mockRejectedValue(new Error("boom")) }, { onError });
    await user.type(screen.getByLabelText("label:forgotEmailLabel"), "user@example.com");
    await user.type(screen.getByLabelText("label:forgotCodeLabel"), "123456");
    await user.type(screen.getByLabelText("label:forgotNewPasswordLabel"), "Abcdef1!");
    await user.click(screen.getByRole("button", { name: "label:forgotResetButton" }));
    await waitFor(() => expect(onError).toHaveBeenCalledWith("label:forgotResetFailed"));
    expect(screen.queryByText("label:forgotResetFailed")).not.toBeInTheDocument();
  });

  it("calls onReset after a successful reset", async () => {
    const onReset = vi.fn();
    const { port, user } = setup({}, { onReset });
    await user.type(screen.getByLabelText("label:forgotEmailLabel"), "user@example.com");
    await user.type(screen.getByLabelText("label:forgotCodeLabel"), "123456");
    await user.type(screen.getByLabelText("label:forgotNewPasswordLabel"), "Abcdef1!");
    await user.click(screen.getByRole("button", { name: "label:forgotResetButton" }));
    await waitFor(() => expect(onReset).toHaveBeenCalledOnce());
    expect(port.resetPassword).toHaveBeenCalledWith({
      email: "user@example.com",
      verificationCode: "123456",
      newPassword: "Abcdef1!",
    });
  });

  it("has no accessibility violations", async () => {
    const { view } = setup();
    await expectNoViolations(view.container);
  });
});
