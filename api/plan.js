// Vercel runs this as a function; everywhere else server.js serves the same route itself.
import { server } from '../server.js';

export default (req, res) => server.emit('request', req, res);
