import { afterEach, describe, expect, it, vi } from "vitest";

import { makeLabels } from "@testing/labels";
import { render, screen, userEvent, waitFor } from "@testing/render";
import { OAuthCallback } from "../features/oauth-callback/oauth-callback";
import type {
  OAuthCallbackLabels,
  OAuthCallbackNavigation,
  OAuthCallbackPort,
  OAuthCallbackProps,
} from "../features/oauth-callback/types";
import { OAUTH_PROOF_COOKIE, parseOAuthCallback } from "../lib/oauth-callback";

function hashFor(params: Record<string, string>): string {
  return `#${new URLSearchParams(params).toString()}`;
}

function writeCallbackHash(params: Record<string, string>, cookieProof = "proof"): void {
  document.cookie = `${OAUTH_PROOF_COOKIE}=${encodeURIComponent(cookieProof)}; Path=/`;
  window.history.replaceState(null, "", `/callback?keep=1${hashFor(params)}`);
}

function setup(mode: OAuthCallbackProps["mode"], overrides: Partial<OAuthCallbackPort> = {}) {
  const port: OAuthCallbackPort = {
    adoptSession: vi.fn(),
    validateSession: vi.fn().mockResolvedValue({ id: "user-1" }),
    completeTotp: vi.fn().mockResolvedValue({ token: "totp-session", expiresIn: 120 }),
    discardSession: vi.fn(),
    ...overrides,
  };
  const navigation: OAuthCallbackNavigation = { replace: vi.fn(), loginPath: "/account/login" };
  const notice = { success: vi.fn() };
  const onSessionEstablished = vi.fn();
  const labels = makeLabels<OAuthCallbackLabels>();
  render(
    <OAuthCallback
      mode={mode}
      labels={labels}
      port={port}
      defaultRedirect="/fallback"
      navigation={navigation}
      notice={notice}
      shell={(children) => <section data-testid="auth-shell">{children}</section>}
      onSessionEstablished={onSessionEstablished}
    />,
  );
  return { port, navigation, notice, onSessionEstablished, user: userEvent.setup() };
}

afterEach(() => {
  document.cookie = `${OAUTH_PROOF_COOKIE}=; Path=/; Max-Age=0`;
  window.history.replaceState(null, "", "/");
});

describe("oauth-callback parser", () => {
  it("verifies the proof and parses the host session fields", () => {
    const result = parseOAuthCallback(
      hashFor({ token: "session", expiresIn: "3600", proof: "proof", redirectUrl: "/projects" }),
      `${OAUTH_PROOF_COOKIE}=proof`,
      "/fallback",
    );
    expect(result).toEqual({
      status: "verified",
      token: "session",
      totpToken: null,
      expiresIn: 3600,
      redirectUrl: "/projects",
    });
  });

  it("rejects a missing or mismatched browser proof", () => {
    expect(parseOAuthCallback(hashFor({ token: "session" }), "", "/fallback")).toEqual({
      status: "unverified",
    });
    expect(
      parseOAuthCallback(hashFor({ token: "session", proof: "other" }), `${OAUTH_PROOF_COOKIE}=proof`, "/fallback"),
    ).toEqual({
      status: "unverified",
    });
  });

  it.each(["https://evil.example", "//evil.example", "/\\evil.example", "/unsafe\npath"])(
    "falls back instead of navigating to unsafe redirect %s",
    (redirectUrl) => {
      const result = parseOAuthCallback(
        hashFor({ token: "session", proof: "proof", redirectUrl }),
        `${OAUTH_PROOF_COOKIE}=proof`,
        "/fallback",
      );
      expect(result).toMatchObject({ status: "verified", redirectUrl: "/fallback" });
    },
  );

  it("drops an invalid session lifetime", () => {
    const result = parseOAuthCallback(
      hashFor({ token: "session", expiresIn: "invalid", proof: "proof" }),
      `${OAUTH_PROOF_COOKIE}=proof`,
      "/fallback",
    );
    expect(result).toMatchObject({ status: "verified", expiresIn: undefined });
  });
});

describe("oauth-callback session branch", () => {
  it("clears the sensitive hash, adopts then validates the session, and navigates", async () => {
    writeCallbackHash({ token: "session", expiresIn: "3600", proof: "proof", redirectUrl: "/projects" });
    const { port, navigation, notice, onSessionEstablished } = setup("session", {
      adoptSession: vi.fn(() => expect(window.location.hash).toBe("")),
    });

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/projects"));
    expect(port.adoptSession).toHaveBeenCalledWith({ token: "session", expiresIn: 3600 });
    expect(vi.mocked(port.adoptSession).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(port.validateSession).mock.invocationCallOrder[0],
    );
    expect(onSessionEstablished).toHaveBeenCalledOnce();
    expect(notice.success).toHaveBeenCalledWith("label:oauthLoginSuccess");
    expect(window.location.hash).toBe("");
    expect(window.location.search).toBe("?keep=1");
    expect(document.cookie).not.toContain(OAUTH_PROOF_COOKIE);
  });

  it("rejects proof mismatch without adopting a session and keeps the error after hash cleanup", async () => {
    writeCallbackHash({ token: "session", proof: "other" });
    const { port, navigation } = setup("session");

    expect(await screen.findByRole("alert")).toHaveTextContent("label:oauthProofMismatch");
    await waitFor(() => expect(window.location.hash).toBe(""));
    expect(screen.getByRole("alert")).toHaveTextContent("label:oauthProofMismatch");
    expect(port.adoptSession).not.toHaveBeenCalled();
    expect(port.validateSession).not.toHaveBeenCalled();
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it("shows a missing-token error for a verified callback without a session", async () => {
    writeCallbackHash({ proof: "proof" });
    const { port } = setup("session");

    expect(await screen.findByRole("alert")).toHaveTextContent("label:oauthMissingToken");
    expect(port.adoptSession).not.toHaveBeenCalled();
  });

  it("discards an adopted session when account validation fails", async () => {
    writeCallbackHash({ token: "session", proof: "proof" });
    const { port, navigation, notice, onSessionEstablished } = setup("session", {
      validateSession: vi.fn().mockRejectedValue(new Error("inactive")),
    });

    expect(await screen.findByRole("alert")).toHaveTextContent("label:oauthLoginFailed");
    expect(port.adoptSession).toHaveBeenCalledWith({ token: "session", expiresIn: undefined });
    expect(port.discardSession).toHaveBeenCalledOnce();
    expect(onSessionEstablished).not.toHaveBeenCalled();
    expect(notice.success).not.toHaveBeenCalled();
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it("uses the host fallback for an unsafe callback redirect", async () => {
    writeCallbackHash({ token: "session", proof: "proof", redirectUrl: "https://evil.example" });
    const { navigation } = setup("session");

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/fallback"));
  });
});

describe("oauth-callback TOTP branch", () => {
  it("completes the challenge, adopts the returned session, and navigates", async () => {
    writeCallbackHash({ totpToken: "challenge", proof: "proof", redirectUrl: "/projects" });
    const { port, navigation, onSessionEstablished, user } = setup("totp");

    await user.type(await screen.findByLabelText("label:oauthTotpLabel"), "123456");
    await user.click(screen.getByRole("button", { name: "label:oauthTotpSubmit" }));

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/projects"));
    expect(port.completeTotp).toHaveBeenCalledWith({ token: "challenge", code: "123456" });
    expect(port.adoptSession).toHaveBeenCalledWith({ token: "totp-session", expiresIn: 120 });
    expect(vi.mocked(port.completeTotp).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(port.adoptSession).mock.invocationCallOrder[0],
    );
    expect(onSessionEstablished).toHaveBeenCalledOnce();
    expect(screen.getByTestId("auth-shell")).toBeInTheDocument();
  });

  it("discards the session when TOTP completion fails", async () => {
    writeCallbackHash({ totpToken: "challenge", proof: "proof" });
    const { port, navigation, user } = setup("totp", {
      completeTotp: vi.fn().mockRejectedValue(new Error("invalid code")),
    });

    await user.type(await screen.findByLabelText("label:oauthTotpLabel"), "123456");
    await user.click(screen.getByRole("button", { name: "label:oauthTotpSubmit" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("label:oauthLoginFailed");
    expect(port.discardSession).toHaveBeenCalledOnce();
    expect(port.adoptSession).not.toHaveBeenCalled();
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it("shows a missing-challenge error", async () => {
    writeCallbackHash({ proof: "proof" });
    const { port } = setup("totp");

    expect(await screen.findByRole("alert")).toHaveTextContent("label:mfaMissing");
    expect(port.completeTotp).not.toHaveBeenCalled();
  });

  it("uses the host login route for the TOTP back action", async () => {
    writeCallbackHash({ totpToken: "challenge", proof: "proof" });
    const { navigation, user } = setup("totp");

    await user.click(await screen.findByRole("button", { name: "label:oauthBack" }));
    expect(navigation.replace).toHaveBeenCalledWith("/account/login");
  });
});
