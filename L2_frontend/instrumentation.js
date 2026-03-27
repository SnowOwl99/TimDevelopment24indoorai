/**
 * Disable Next.js trace file writing in development to avoid EPERM on Windows
 * (e.g. when antivirus or another process locks .next/trace).
 */
function register() {
  if (process.env.NODE_ENV !== 'development') return;
  try {
    const report = require('next/dist/trace/report/index.js');
    if (report && report.reporter) {
      report.reporter.report = () => {};
      report.reporter.flushAll = () => Promise.resolve();
    }
  } catch (_) {
    // Ignore if path or module structure changes
  }
}

module.exports = { register };
