import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { session } from './data/session';

// jsdom lacks matchMedia and modal <dialog>; minimal stand-ins. Real behaviour (Escape,
// focus return) belongs to the browser and is not covered by these stubs.
window.matchMedia ??= (query: string) =>
  ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList;

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.open = false;
};

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  session.reset();
  delete document.documentElement.dataset.theme;
});
