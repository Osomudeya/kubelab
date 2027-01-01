import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import WhatYouLearned from '../src/components/simulation/WhatYouLearned';
import Modal from '../src/components/Modal';
import { SIMULATIONS } from '../src/data/simulations';

afterEach(cleanup);
const { quiz } = SIMULATIONS['kill-pod'];
const option = (text) => screen.getByText((_, el) => el.tagName === 'BUTTON' && el.textContent.endsWith(text));

describe('quiz', () => {
  it('completes the lesson only on the right answer, and never reveals it after a wrong one', () => {
    const onPassed = vi.fn();
    render(<WhatYouLearned simId="kill-pod" onPassed={onPassed} onNext={() => {}} onDismiss={() => {}} />);
    const wrong = quiz.options.find((_, i) => i !== quiz.correct);

    fireEvent.click(option(wrong));
    expect(screen.getByText(/Not quite/)).toBeTruthy();
    expect(option(quiz.options[quiz.correct]).className).not.toMatch(/green/);
    expect(screen.queryByText(quiz.explanation)).toBe(null);
    expect(onPassed).not.toHaveBeenCalled();

    fireEvent.click(option(quiz.options[quiz.correct]));
    expect(onPassed).toHaveBeenCalledTimes(1);
    expect(screen.getByText(new RegExp(quiz.explanation.slice(0, 30)))).toBeTruthy();
  });
});

describe('dialog', () => {
  it('has a name, takes focus and closes on Escape', () => {
    const onClose = vi.fn();
    render(<Modal title="Kill everything" onClose={onClose}><button>Cancel</button></Modal>);
    expect(screen.getByRole('dialog', { name: 'Kill everything' })).toBeTruthy();
    expect(document.activeElement.textContent).toBe('Cancel');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
