// Gabungan kedua worker, dipakai oleh Node, Docker, Netlify, Deno.
import { handleQris } from './shared/qris.js';
import { handleNotif } from './shared/notif.js';
export default {
  fetch(req, env) {
    return new URL(req.url).pathname.replace(/\/$/, '').endsWith('/qris') ? handleQris(req, env) : handleNotif(req, env);
  }
};
