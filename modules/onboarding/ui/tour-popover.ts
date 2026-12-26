import { driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import './tour-popover.css';
import type { TourStep } from './GuidedTour';

/** Lights up one target with its step beside it. Loaded with the tour, so no page carries driver.js. */
export function showTourStep({
  element,
  steps,
  index,
  onNext,
  onBack,
  onClose,
}: {
  element: HTMLElement;
  steps: readonly TourStep[];
  index: number;
  onNext: () => void;
  onBack: () => void;
  onClose: () => void;
}): { destroy: () => void } {
  const originalId = element.id;
  // When there is no space on any side, driver.js covers the highlight. A short screen
  // can still show both if the target scrolls to the top instead of the middle.
  let popup: HTMLElement | undefined;
  let frame = 0;
  const fit = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (!popup?.isConnected) return;
      const a = element.getBoundingClientRect();
      const b = popup.getBoundingClientRect();
      const obscured = a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      if (obscured || a.top < 0 || a.bottom > window.innerHeight) {
        element.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    });
  };
  const tour = driver({
    animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    overlayColor: '#0f172a',
    overlayOpacity: 0.6,
    stagePadding: 8,
    stageRadius: 8,
    // The step tells; it doesn't ask for a click on what it points at.
    disableActiveInteraction: true,
    showProgress: true,
    progressText: '{{current}} of {{total}}',
    nextBtnText: 'Next',
    prevBtnText: 'Back',
    doneBtnText: 'Finish',
    popoverClass: 'tour-popover',
    onPopoverRender: (popover) => {
      popup = popover.wrapper;
      // The driver's header and footer otherwise become extra page landmarks.
      const heading = document.createElement('h2');
      heading.id = popover.title.id;
      heading.className = popover.title.className;
      heading.textContent = popover.title.textContent;
      popover.title.replaceWith(heading);
      popover.title = heading;
      popover.footer.setAttribute('role', 'none');
      popover.wrapper.setAttribute('aria-modal', 'true');
      // Announce the highlighted figure and position in the tour with its explanation.
      element.id ||= 'tour-highlight';
      popover.progress.id = 'tour-progress';
      popover.wrapper.setAttribute('aria-describedby', `${popover.progress.id} ${popover.description.id} ${element.id}`);
      fit();
      // It would focus its first button, Close; Enter should go on.
      setTimeout(() => popover.nextButton.focus());
    },
    onNextClick: onNext,
    onPrevClick: onBack,
    onCloseClick: onClose,
    // Escape and a click outside.
    onDestroyStarted: onClose,
    // Only this step's target is on this page; the others are there for the count.
    steps: steps.map(({ title, text }, i) => ({
      ...(i === index && { element }),
      popover: { title, description: text },
    })),
  });
  tour.drive(index);
  // The highlighted element is an example, not the control that opened the dialog.
  element.removeAttribute('aria-haspopup');
  element.removeAttribute('aria-expanded');
  element.removeAttribute('aria-controls');
  window.addEventListener('resize', fit);
  return {
    destroy() {
      window.removeEventListener('resize', fit);
      cancelAnimationFrame(frame);
      tour.destroy();
      if (!originalId) element.removeAttribute('id');
    },
  };
}
