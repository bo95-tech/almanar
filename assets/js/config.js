/**
 * config.js — the one place a switch is flipped.
 *
 * googleClientId: paste an OAuth 2.0 Web client ID here (Google Cloud console →
 * APIs & Services → Credentials → OAuth client ID → Web application, with
 * https://<owner>.github.io added to «Authorized JavaScript origins»).
 *
 * While it is empty the start screen asks for the student's name and nothing
 * else, and every part of the quiz works. Nothing is faked: there is no
 * pretend sign-in button and no invented account.
 */
export const CONFIG = {
  googleClientId: '',
  // Where a Google Sheet endpoint (Apps Script web app) would receive finished
  // attempts. Empty today: results stay on the student's device.
  sheetEndpoint: '',
};

window.ALMANAR_CONFIG = CONFIG;
