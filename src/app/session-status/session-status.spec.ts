import { TestBed } from '@angular/core/testing';
import { computed, signal } from '@angular/core';
import { RhAuthService, type ApiError, type RetryWait } from '@ulabase/kit-ng';
import { SessionStatus } from './session-status';

// The component only reads the session state: RhAuthService is replaced by these signals.
const retrying = signal<RetryWait | null>(null);
const unavailable = signal<ApiError | null>(null);
const checking = signal(false);
const authenticated = signal(false);
const auth = { retrying, unavailable, checking, isAuthenticated: computed(() => authenticated()) };

function render() {
  const fixture = TestBed.createComponent(SessionStatus);
  fixture.detectChanges();
  return fixture;
}

describe('SessionStatus', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    retrying.set(null);
    unavailable.set(null);
    checking.set(false);
    authenticated.set(false);
    TestBed.configureTestingModule({ providers: [{ provide: RhAuthService, useValue: auth }] });
  });
  afterEach(() => vi.useRealTimers());

  it('counts down while the service is busy, with the attempt', () => {
    retrying.set({ status: 429, attempt: 1, attempts: 4, seconds: 5, until: Date.now() + 5000 });
    const fixture = render();
    const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text()).toContain('The service is busy. Trying again in 5 s.');
    expect(text()).toContain('Attempt 2 of 4.');

    vi.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(text()).toContain('Trying again in 3 s.');
  });

  it('says the service is not answering, with try again, when the check gave up', () => {
    unavailable.set({ status: 503, message: 'down' });
    const el = render().nativeElement as HTMLElement;
    expect(el.textContent).toContain('The service is not answering right now.');
    expect(el.querySelector('button')?.textContent?.trim()).toBe('Try again');
  });

  it('shows nothing about the service to a user already signed in', () => {
    unavailable.set({ status: 503, message: 'down' });
    authenticated.set(true);
    expect((render().nativeElement as HTMLElement).textContent?.trim()).toBe('');
  });

  it('shows Loading only after 300 ms of session check', () => {
    checking.set(true);
    const fixture = render();
    const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text()).not.toContain('Loading…');
    vi.advanceTimersByTime(300);
    fixture.detectChanges();
    expect(text()).toContain('Loading…');
  });
});
