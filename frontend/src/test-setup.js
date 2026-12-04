import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { session } from './data/session';

// jsdom lacks matchMedia, scrollIntoView and modal <dialog>; minimal stand-ins. Real behaviour (Escape,
// focus return) belongs to the browser and is not covered by these stubs.
window.matchMedia ??= (query) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} });

Element.prototype.scrollIntoView ??= function () {};

HTMLDialogElement.prototype.showModal ??= function () {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function () {
  this.open = false;
};

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  session.reset();
  delete document.documentElement.dataset.theme;
});
