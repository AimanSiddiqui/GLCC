import * as matchers from '@testing-library/jest-dom/matchers'
import type {} from '@testing-library/jest-dom/vitest'

// Extends the global expect. Importing the ready-made setup loads Vitest twice when
// Windows starts Node with a lowercase drive letter, and the matchers go missing.
expect.extend(matchers)

// jsdom has no modal dialogs yet.
HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
