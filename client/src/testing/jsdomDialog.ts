/**
 * jsdom implements neither showModal nor close on <dialog> (a
 * long-standing gap); stub the two methods ConfirmDialog touches.
 * Idempotent — suites can call it at module scope.
 */
export function stubJsdomDialog(): void {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
}
