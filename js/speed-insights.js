// Speed Insights initialization
// This module imports and initializes Vercel Speed Insights for performance monitoring
import { injectSpeedInsights } from 'https://cdn.jsdelivr.net/npm/@vercel/speed-insights@1/dist/index.mjs';

// Initialize Speed Insights with default configuration
// When deployed to Vercel, this will automatically track Core Web Vitals
injectSpeedInsights({
  debug: false, // Set to true in development if you want to see debug logs
  sampleRate: 1, // Track 100% of page loads (adjust if needed)
});
