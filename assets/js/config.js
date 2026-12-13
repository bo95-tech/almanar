/**
 * config.js — the one place a switch is flipped.
 *
 * sheetEndpoint: the Google Apps Script web app URL (…/exec) the teacher
 *   deploys from his own Sheet (see tools/apps-script/README.md). Empty today:
 *   attempts stay on the device and the quiz keeps its self-marking.
 * ingestToken: the public token from that script. It can only append an attempt
 *   and ask the Sheet to grade one; it can never read results.
 * googleClientId: an OAuth 2.0 Web client ID. While empty the start screen asks
 *   for the student's name and nothing else, and every part of the quiz works.
 */
export const CONFIG = {
  // اتركه فارغًا: المشاركة تذهب إلى قائمة المشاركة في الجهاز. ضع رقمًا دوليًا (بلا +) لفتح واتساب مباشرة.
  whatsappNumber: '',
  sheetEndpoint: '',
  ingestToken: '',
  googleClientId: '',
};

window.ALMANAR_CONFIG = CONFIG;
