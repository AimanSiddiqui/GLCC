import '@testing-library/jest-dom/vitest'

// jsdom has no modal dialogs yet.
HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
