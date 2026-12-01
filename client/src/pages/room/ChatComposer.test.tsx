// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_CHAT_LENGTH } from "@amphi/shared/protocol";
import "../../i18n"; // initializes i18next for useTranslation
import { ChatComposer } from "./ChatComposer";

afterEach(cleanup);

const PLACEHOLDER = "Write a message…";

function renderComposer(onSend = vi.fn()) {
  render(<ChatComposer onSend={onSend} />);

  return {
    onSend,
    textarea: screen.getByRole<HTMLTextAreaElement>("textbox", { name: PLACEHOLDER }),
    send: screen.getByRole<HTMLButtonElement>("button", { name: "Send" }),
  };
}

describe("ChatComposer (task 13)", () => {
  it("Enter sends the draft at once and clears it", () => {
    const { onSend, textarea } = renderComposer();

    fireEvent.change(textarea, { target: { value: "hello room" } });
    fireEvent.keyDown(textarea, { key: "Enter" });

    expect(onSend).toHaveBeenCalledWith("hello room");
    expect(textarea.value).toBe("");
  });

  it("Shift+Enter inserts a newline and does not send", () => {
    const { onSend, textarea } = renderComposer();

    fireEvent.change(textarea, { target: { value: "two" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: true });

    expect(onSend).not.toHaveBeenCalled();
    expect(textarea.value).toBe("two");
  });

  it("Enter during an IME composition does not send — isComposing, or Safari's 229", () => {
    const { onSend, textarea } = renderComposer();

    fireEvent.change(textarea, { target: { value: "にほんご" } });
    fireEvent.keyDown(textarea, { key: "Enter", isComposing: true });
    fireEvent.keyDown(textarea, { key: "Enter", keyCode: 229 });

    expect(onSend).not.toHaveBeenCalled();
    expect(textarea.value).toBe("にほんご");
  });

  it("a blank draft never sends — by Enter or by the disabled button", () => {
    const { onSend, textarea, send } = renderComposer();

    fireEvent.change(textarea, { target: { value: "   " } });
    fireEvent.keyDown(textarea, { key: "Enter" });

    expect(send.disabled).toBe(true);
    fireEvent.click(send);

    expect(onSend).not.toHaveBeenCalled();
  });

  it("the button sends once there is something to send", () => {
    const { onSend, textarea, send } = renderComposer();

    fireEvent.change(textarea, { target: { value: "  hello  " } });

    expect(send.disabled).toBe(false);
    fireEvent.click(send);

    expect(onSend).toHaveBeenCalledWith("  hello  ");
    expect(textarea.value).toBe("");
  });

  it("caps the draft at the wire's limit", () => {
    const { textarea } = renderComposer();

    expect(textarea.maxLength).toBe(MAX_CHAT_LENGTH);
  });
});
