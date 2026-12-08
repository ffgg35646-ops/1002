'use strict';

// Root-level adapter: allows the existing Vercel project URL to serve the owner-control API
// without requiring its Vercel Root Directory to be changed.
module.exports = require('../remote-control-vercel/api/index.js');
