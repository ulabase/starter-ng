import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, effect, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RhAuthService } from '@ulabase/kit-ng';

/**
 * What the page shows while the session is being restored, outside the router outlet, since the
 * guard is what waits (issue 23): a countdown when the service is busy and the kit waits before
 * trying again, a quiet "Loading…" when the check takes more than 300 ms, and "try again" when
 * the service did not answer at all. The user stays signed in through all of it.
 */
@Component({
  selector: 'app-session-status',
  templateUrl: './session-status.html',
  styleUrl: './session-status.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionStatus {
  private readonly auth = inject(RhAuthService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly retrying = this.auth.retrying;
  protected readonly unavailable = computed(() => !this.auth.isAuthenticated() && !this.auth.retrying() && this.auth.unavailable() !== null);

  private readonly now = signal(Date.now());
  /** Seconds left before the next attempt, counted down once a second. */
  protected readonly secondsLeft = computed(() => {
    const wait = this.retrying();
    return wait ? Math.max(0, Math.ceil((wait.until - this.now()) / 1000)) : 0;
  });

  /** "Loading…" only after 300 ms, so a fast check shows nothing. */
  protected readonly slow = signal(false);

  constructor() {
    if (!this.browser) return;
    let ticker: ReturnType<typeof setInterval> | undefined;
    let delay: ReturnType<typeof setTimeout> | undefined;

    effect(() => {
      clearInterval(ticker);
      if (this.retrying()) {
        this.now.set(Date.now());
        ticker = setInterval(() => this.now.set(Date.now()), 1000);
      }
    });

    effect(() => {
      clearTimeout(delay);
      if (this.auth.checking() && !this.retrying()) {
        delay = setTimeout(() => this.slow.set(true), 300);
      } else {
        this.slow.set(false);
      }
    });

    inject(DestroyRef).onDestroy(() => {
      clearInterval(ticker);
      clearTimeout(delay);
    });
  }

  protected tryAgain(): void {
    location.reload();
  }
}
