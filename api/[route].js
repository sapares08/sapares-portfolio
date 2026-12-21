import { handler } from '../app.js';

export default async function api(req, res) {
  // The media rewrite supplies the image ID as a query parameter.
  const url = new URL(req.url, 'https://localhost');
  if (url.pathname === '/api/media' && url.searchParams.has('id')) {
    req.url = '/media/' + encodeURIComponent(url.searchParams.get('id'));
  }
  return handler(req, res);
}
