import { describe, expect, it, vi } from "vitest";

import { expectNoViolations } from "@testing/a11y";
import { deferred } from "@testing/deferred";
import { makeLabels } from "@testing/labels";
import { render, screen, userEvent, waitFor } from "@testing/render";
import { LoginPage } from "../features/login-page/login-page";
import { LoginShell } from "../features/login-page/login-shell";
import type {
  LoginLabels,
  LoginMethod,
  LoginOAuthProvider,
  LoginPort,
  LoginResult,
} from "../features/login-page/types";

const PROVIDERS = [
  { id: "nightwatch", href: "/auth/login-by-nightwatch" },
  { id: "lark", href: "/auth/login-by-lark" },
] as const satisfies readonly LoginOAuthProvider[];

interface OptionalLoginProps {
  onSignedIn?: () => void;
  onError?: (message: string) => void;
  onForgotPassword?: (email: string) => void;
  methods?: readonly [LoginMethod, ...LoginMethod[]];
  oauthProviders?: readonly LoginOAuthProvider[];
  beforeMethods?: React.ReactNode;
  notices?: React.ReactNode;
}

function setup(overrides: Partial<LoginPort> = {}, props: OptionalLoginProps = {}) {
  const port: LoginPort = {
    signIn: vi.fn().mockResolvedValue({ status: "signedIn" } satisfies LoginResult),
    sendVerificationCode: vi.fn().mockResolvedValue({}),
    ...overrides,
  };
  const labels = makeLabels<LoginLabels>();
  const view = render(<LoginPage labels={labels} port={port} {...props} />);
  return { port, labels, view, user: userEvent.setup() };
}

async function fillPasswordForm(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.type(screen.getByLabelText("label:loginEmail"), "user@example.com");
  await user.type(screen.getByLabelText("label:loginPassword"), "correct-horse");
}

describe("login-page conformance", () => {
  it("renders the idle state from host labels", () => {
    setup();
    expect(screen.getByText("label:loginTitle")).toBeInTheDocument();
    expect(screen.getByText("label:loginDescription")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "label:loginSubmit" })).toBeEnabled();
  });

  it("reports validation errors before calling the port", async () => {
    const { port, user } = setup();
    await user.click(screen.getByRole("button", { name: "label:loginSubmit" }));
    expect(screen.getByText("label:loginEmailRequired")).toBeInTheDocument();
    expect(screen.getByText("label:loginPasswordRequired")).toBeInTheDocument();
    expect(port.signIn).not.toHaveBeenCalled();
  });

  it("disables the submit button while the port is pending", async () => {
    const pending = deferred<LoginResult>();
    const { user } = setup({ signIn: vi.fn().mockReturnValue(pending.promise) });
    await fillPasswordForm(user);
    const submit = screen.getByRole("button", { name: "label:loginSubmit" });
    await user.click(submit);
    await waitFor(() => expect(submit).toBeDisabled());
    pending.resolve({ status: "signedIn" });
    await waitFor(() => expect(submit).toBeEnabled());
  });

  it("surfaces a rejected sign-in as an error state", async () => {
    const { user } = setup({ signIn: vi.fn().mockResolvedValue({ status: "rejected" } satisfies LoginResult) });
    await fillPasswordForm(user);
    await user.click(screen.getByRole("button", { name: "label:loginSubmit" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("label:loginInvalidCredentials");
  });

  it("reports a thrown transport failure as a sign-in failure", async () => {
    const { user } = setup({ signIn: vi.fn().mockRejectedValue(new Error("boom")) });
    await fillPasswordForm(user);
    await user.click(screen.getByRole("button", { name: "label:loginSubmit" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("label:loginFailed");
  });

  it("calls onSignedIn on a successful sign-in", async () => {
    const onSignedIn = vi.fn();
    const { port, user } = setup({}, { onSignedIn });
    await fillPasswordForm(user);
    await user.click(screen.getByRole("button", { name: "label:loginSubmit" }));
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledOnce());
    expect(port.signIn).toHaveBeenCalledWith({ account: "user@example.com", password: "correct-horse" });
  });

  it("requests a verification code through the port and starts the cooldown", async () => {
    const { port, user } = setup();
    await user.click(screen.getByRole("tab", { name: "label:loginTabVerificationCode" }));
    await user.type(screen.getByLabelText("label:loginEmail"), "user@example.com");
    await user.click(screen.getByRole("button", { name: "label:loginGetCode" }));
    await waitFor(() => expect(port.sendVerificationCode).toHaveBeenCalledWith("user@example.com"));
    expect(await screen.findByText("60s")).toBeInTheDocument();
  });

  it("navigates to password recovery with the typed email", async () => {
    const onForgotPassword = vi.fn();
    const { user } = setup({}, { onForgotPassword });
    await user.type(screen.getByLabelText("label:loginEmail"), "user@example.com");
    await user.click(screen.getByRole("button", { name: "label:loginForgotPassword" }));
    expect(onForgotPassword).toHaveBeenCalledWith("user@example.com");
  });

  it("hands failures to the host when onError is provided", async () => {
    const onError = vi.fn();
    const { user } = setup(
      { signIn: vi.fn().mockResolvedValue({ status: "rejected" } satisfies LoginResult) },
      { onError },
    );
    await fillPasswordForm(user);
    await user.click(screen.getByRole("button", { name: "label:loginSubmit" }));
    await waitFor(() => expect(onError).toHaveBeenCalledWith("label:loginInvalidCredentials"));
    expect(screen.queryByText("label:loginInvalidCredentials")).not.toBeInTheDocument();
  });

  it("has no accessibility violations in the idle state", async () => {
    const { view } = setup();
    await expectNoViolations(view.container);
  });
});

describe("login-page built-in methods", () => {
  it("offers both methods in tab order by default", () => {
    setup();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["label:loginTabPassword", "label:loginTabVerificationCode"]);
  });

  it("drops the tab list for a single method", async () => {
    const { user, port } = setup({}, { methods: ["verificationCode"] });
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("label:loginEmail"), "user@example.com");
    await user.type(screen.getByLabelText("label:loginVerificationCode"), "123456");
    await user.click(screen.getByRole("button", { name: "label:loginSubmit" }));
    await waitFor(() =>
      expect(port.signIn).toHaveBeenCalledWith({ account: "user@example.com", verificationCode: "123456" }),
    );
  });

  it("renders only third-party entries when no built-in method is offered", () => {
    render(
      <LoginPage
        labels={makeLabels<LoginLabels>()}
        port={{ signIn: vi.fn().mockResolvedValue({ status: "signedIn" }), sendVerificationCode: vi.fn() }}
        methods={[]}
        oauthProviders={PROVIDERS}
      />,
    );
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("label:loginEmail")).not.toBeInTheDocument();
    expect(screen.queryByText("label:loginOrContinueWith")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "NightWatch" })).toHaveAttribute("href", "/auth/login-by-nightwatch");
  });

  it("follows the order the host passes", () => {
    const methods = ["verificationCode", "password"] as const satisfies readonly LoginMethod[];
    setup({}, { methods });
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["label:loginTabVerificationCode", "label:loginTabPassword"]);
    expect(screen.getByLabelText("label:loginVerificationCode")).toBeInTheDocument();
    expect(screen.queryByLabelText("label:loginPassword")).not.toBeInTheDocument();
  });

  it("places the host slot after the notices and before the tabs", () => {
    setup({}, { notices: <div data-testid="notice" />, beforeMethods: <div data-testid="before-methods" /> });
    const notice = screen.getByTestId("notice");
    const slot = screen.getByTestId("before-methods");
    const tab = screen.getByRole("tablist");
    expect(notice.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(slot.compareDocumentPosition(tab) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("login-page second factor", () => {
  it("swaps the forms for the authenticator challenge and hides the tabs", async () => {
    const signIn = vi
      .fn()
      .mockResolvedValueOnce({ status: "multiFactorRequired", totpToken: "challenge" } satisfies LoginResult)
      .mockResolvedValueOnce({ status: "signedIn" } satisfies LoginResult);
    const onSignedIn = vi.fn();
    const { user } = setup({ signIn }, { onSignedIn });

    await fillPasswordForm(user);
    await user.click(screen.getByRole("button", { name: "label:loginSubmit" }));

    expect(await screen.findByLabelText("label:loginTotpLabel")).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("label:loginPassword")).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("label:loginTotpLabel"), "123456");
    await user.click(screen.getByRole("button", { name: "label:loginTotpSubmit" }));
    await waitFor(() => expect(signIn).toHaveBeenLastCalledWith({ totpToken: "challenge", code: "123456" }));
    expect(onSignedIn).toHaveBeenCalledOnce();
  });
});

describe("login-page provider catalog", () => {
  function renderWithProviders(locale?: "en" | "zh") {
    return render(
      <LoginPage
        labels={makeLabels<LoginLabels>()}
        port={{ signIn: vi.fn().mockResolvedValue({ status: "signedIn" }), sendVerificationCode: vi.fn() }}
        oauthProviders={PROVIDERS}
        locale={locale}
      />,
    );
  }

  it("renders the brand name from the catalog, not from host labels", () => {
    renderWithProviders();
    expect(screen.getByRole("link", { name: "NightWatch" })).toHaveAttribute("href", "/auth/login-by-nightwatch");
    expect(screen.getByRole("link", { name: "Lark" })).toHaveAttribute("href", "/auth/login-by-lark");
  });

  it("localises the brand name from the locale prop", () => {
    renderWithProviders("zh");
    expect(screen.getByRole("link", { name: "飞书" })).toBeInTheDocument();
  });

  it("hides the divider when the host enables no provider", () => {
    render(<LoginPage labels={makeLabels<LoginLabels>()} port={{ signIn: vi.fn(), sendVerificationCode: vi.fn() }} />);
    expect(screen.queryByText("label:loginOrContinueWith")).not.toBeInTheDocument();
  });
});

describe("login-shell palette", () => {
  it("renders the default palette", () => {
    const { container } = render(<LoginShell>sign-in</LoginShell>);
    const root = container.firstElementChild as HTMLElement;
    expect(root.style.getPropertyValue("--login-backdrop")).toBe("#070c17");
    expect(root.style.getPropertyValue("--primary")).toBe("#3b82f6");
  });

  it("overrides only the keys a host passes", () => {
    const { container } = render(<LoginShell palette={{ "--primary": "#ff0000" }}>sign-in</LoginShell>);
    const root = container.firstElementChild as HTMLElement;
    expect(root.style.getPropertyValue("--primary")).toBe("#ff0000");
    expect(root.style.getPropertyValue("--card")).toBe("#151b24");
  });
});
