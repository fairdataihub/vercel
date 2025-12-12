/**
 * Rate limit tracking and handling utilities
 */

export interface RateLimitInfo {
  limit: number;
  remaining: number;
  reset: number; // UTC epoch seconds
}

export class RateLimitError extends Error {
  constructor(
    message: string,
    public readonly rateLimitInfo: RateLimitInfo | null,
    public readonly resetTime: number
  ) {
    super(message);
    this.name = "RateLimitError";
  }
}

/**
 * Extracts rate limit information from response headers
 */
export function extractRateLimitInfo(response: Response): RateLimitInfo | null {
  const limit = response.headers.get("X-RateLimit-Limit");
  const remaining = response.headers.get("X-RateLimit-Remaining");
  const reset = response.headers.get("X-RateLimit-Reset");

  if (limit && remaining && reset) {
    return {
      limit: parseInt(limit, 10),
      remaining: parseInt(remaining, 10),
      reset: parseInt(reset, 10),
    };
  }

  return null;
}

/**
 * Checks if an error is a rate limit error (429)
 */
export function isRateLimitError(error: unknown): boolean {
  if (error && typeof error === "object") {
    // Check if it's an HTTP error with status 429
    if ("status" in error && error.status === 429) {
      return true;
    }
    // Check if it's a Response object with status 429
    if (error instanceof Response && error.status === 429) {
      return true;
    }
    // Check error message for rate limit indicators
    if ("message" in error && typeof error.message === "string") {
      const msg = error.message.toLowerCase();
      return (
        msg.includes("rate limit") ||
        msg.includes("too many requests") ||
        msg.includes("429")
      );
    }
  }
  return false;
}

/**
 * Parses rate limit error response body
 */
export async function parseRateLimitError(
  response: Response
): Promise<{ code: string; message: string } | null> {
  try {
    const contentType = response.headers.get("content-type");
    if (contentType?.includes("application/json")) {
      const body = await response.json();
      if (body?.error) {
        return {
          code: body.error.code || "too_many_requests",
          message: body.error.message || "Rate limit exceeded",
        };
      }
    }
  } catch {
    // Ignore parsing errors
  }
  return null;
}

/**
 * Calculates the delay in milliseconds until the rate limit resets
 */
export function calculateResetDelay(resetTime: number): number {
  const now = Math.floor(Date.now() / 1000); // Current time in seconds
  const delaySeconds = Math.max(0, resetTime - now);
  return delaySeconds * 1000; // Convert to milliseconds
}

/**
 * Waits until the rate limit resets
 */
export async function waitForRateLimitReset(
  resetTime: number,
  onWait?: (remainingMs: number) => void
): Promise<void> {
  const delayMs = calculateResetDelay(resetTime);
  if (delayMs <= 0) {
    return;
  }

  const waitSeconds = Math.ceil(delayMs / 1000);
  console.log(
    `⏸️  Rate limit exceeded. Waiting ${waitSeconds} second(s) until reset...`
  );

  // Update progress every second
  const interval = setInterval(() => {
    const remaining = calculateResetDelay(resetTime);
    if (remaining > 0 && onWait) {
      onWait(remaining);
    } else {
      clearInterval(interval);
    }
  }, 1000);

  await new Promise((resolve) => {
    setTimeout(() => {
      clearInterval(interval);
      resolve(undefined);
    }, delayMs);
  });
}

/**
 * Rate limit tracker that maintains current rate limit state
 */
export class RateLimitTracker {
  private currentLimit: RateLimitInfo | null = null;

  /**
   * Updates the rate limit info from a response
   */
  updateFromResponse(response: Response): void {
    const info = extractRateLimitInfo(response);
    if (info) {
      this.currentLimit = info;
      if (env.LOG_LEVEL === "debug") {
        console.log(
          `📊 Rate limit: ${info.remaining}/${
            info.limit
          } remaining, resets at ${new Date(info.reset * 1000).toISOString()}`
        );
      }
    }
  }

  /**
   * Gets the current rate limit info
   */
  getCurrentLimit(): RateLimitInfo | null {
    return this.currentLimit;
  }

  /**
   * Checks if we're approaching the rate limit (less than 10% remaining)
   */
  isApproachingLimit(): boolean {
    if (!this.currentLimit) {
      return false;
    }
    const threshold = Math.max(1, Math.floor(this.currentLimit.limit * 0.1));
    return this.currentLimit.remaining <= threshold;
  }

  /**
   * Gets the recommended delay before the next request
   */
  getRecommendedDelay(): number {
    if (!this.currentLimit || this.currentLimit.remaining > 0) {
      // If we have remaining requests, use a small random delay
      return Math.floor(Math.random() * 500) + 200; // 200-700ms
    }
    // If we're out of requests, wait until reset
    return calculateResetDelay(this.currentLimit.reset);
  }
}

// Import env for logging
import { env } from "./env.js";
