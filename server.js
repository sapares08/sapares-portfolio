import http from 'node:http';
import { handler } from './app.js';

const port = Number(process.env.PORT || 3000);
http.createServer(handler).listen(port, process.env.HOST || '127.0.0.1', () => {
  console.log('Portfolio running on port ' + port);
  console.log('Storage: ' + (process.env.DATABASE_URL ? 'PostgreSQL' : 'local files'));
});
